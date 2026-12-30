import { registerTrash, type TrashItem } from '../command/trash.ts';
import { restoreSavedDiscussion, withdrawSavedDiscussion } from './discussion-retention.ts';
import { randomUUID } from 'node:crypto';
import { noEffect, principalCommandIdentity, runCommand } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { lockErasureFence } from './erasure-fence.ts';
import type { AnchoredPosition, ReadContext, RequestContext } from './model.ts';
import { readContentAnchors } from './partition-anchors.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import {
  encodeThreadPostsCursor,
  readThread,
  readThreadPositionTargets,
  snapshot,
  threadPostsCursorBinding,
} from './reads.ts';
import { requireCurrentWatchSession } from './watch-management.ts';
import {
  declareWatchHistory,
  watchOwner,
  watchReadOptions,
  watchAuthorization,
  watchReceipt,
  requireWatchOwner,
  type WatchDependencies,
} from './watch-authority.ts';

const kind = 'content.thread.read_frontier.set';
const event = 'com.rezics.content.thread.read-frontier.changed.v1';
const windowSize = 20;

type Mark = { postId: string; edge: 'through' | 'from' };
type Change = { expectedVersion: string | null; mark: Mark | null };
type Row = { post_id: string; include_post: boolean; version: string };
type Next = { state: 'unread'; postId: string } | { state: 'more'; cursor: string } | { state: 'caught_up' };
type Frontier =
  | { state: 'none' }
  | { state: 'restart'; version: string }
  | { state: 'marked'; version: string; mark: Mark; next: Next };

async function requireOpening(deps: WatchDependencies, threadId: string, context: ReadContext) {
  const thread = await readThread(deps, threadId, context);
  if (thread.value?.availability !== 'available' || thread.value.firstPost.availability !== 'available')
    throw new ProblemError('not_found');
  return thread.anchor;
}

export const FRONTIER_PAGE_SIZE = 4;
type ReadingRow = Row & { thread_id: string };
type Listed = {
  threadId: string;
  title: string | null;
  kind: 'discussion' | 'review';
  frontier: Exclude<Frontier, { state: 'none' }>;
};

type Candidate = { thread_id: string; opening: string; id: string; at: string };

// One indexed seek per mark in one source snapshot. Keep PostgreSQL microseconds intact.
// A mark set "from here" points to that post itself and requires no successor lookup.
async function selectRanges(deps: WatchDependencies, rows: readonly ReadingRow[], deadline: number) {
  const marks = rows.map((row) => {
    const route = routeOf(row.thread_id);
    if (route === null || routeOf(row.post_id) !== route) throw new ProblemError('dependency_unavailable');
    return { route, thread_id: row.thread_id, post_id: row.post_id, include_post: row.include_post };
  });
  return withBoundedReadOnlyTransaction(
    deps.pool,
    deadline,
    async (client) => {
      const homes = [...new Set(marks.map((row) => partitionOf(row.route)))];
      const anchors = await readContentAnchors(client, homes);
      const selected = await client.query<Candidate>(
        `SELECT m.thread_id, t.first_post_id AS opening, reply.post_id AS id,
                to_char(reply.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at
           FROM jsonb_to_recordset($1::jsonb) AS m(route int, thread_id uuid, post_id uuid, include_post boolean)
           JOIN content.thread t USING (route, thread_id)
           JOIN content.post p ON (p.route,p.thread_id,p.post_id) = (m.route,m.thread_id,m.post_id)
           CROSS JOIN LATERAL (
             SELECT r.post_id, r.created_at FROM content.post r
              WHERE r.route=m.route AND r.thread_id=m.thread_id AND NOT m.include_post
                AND (r.created_at, r.post_id) > (p.created_at, p.post_id)
              ORDER BY r.created_at, r.post_id LIMIT $2
           ) reply
          ORDER BY m.thread_id, reply.created_at, reply.post_id`,
        [JSON.stringify(marks), windowSize + 1],
      );
      return rows.map((row, i) => {
        const threadId = row.thread_id;
        const partition = anchors.get(partitionOf(marks[i]!.route))!;
        const keys = selected.rows.filter((item) => item.thread_id === threadId);
        const nextKey = keys.length > windowSize ? keys[windowSize - 1]! : null;
        const ids = keys
          .slice(0, windowSize)
          .filter((item) => item.id !== item.opening)
          .map((item) => item.id);
        return { threadId, epoch: partition.epoch, ids, nextKey, row };
      });
    },
    watchReadOptions,
  );
}

// The account list and single-thread control share the same disclosure. The first reference
// in each group is the marker. The position reader omits a group if the opening is lost.
async function locate(deps: WatchDependencies, rows: readonly ReadingRow[], context: ReadContext) {
  const items: Listed[] = [];
  const anchors: AnchoredPosition[] = [];
  if (!rows.length) return { items, anchors };
  const ranges = await selectRanges(deps, rows, context.deadline);
  const targets = await readThreadPositionTargets(
    deps,
    ranges.flatMap(({ threadId, ids, row }) => [row.post_id, ...ids].map((postId) => ({ threadId, postId }))),
    context,
  );
  const groups = Map.groupBy(targets, (target) => target.item.threadId);
  for (const { threadId, epoch, row, nextKey } of ranges) {
    const [current, ...candidates] = groups.get(threadId) ?? [];
    if (!current) continue;
    const { anchor, item } = current;
    if (anchor.epoch !== epoch) throw new ProblemError('partition_unavailable');
    anchors.push(anchor);
    const { title, kind } = item;
    if (item.position.state !== 'saved' || item.position.postId !== row.post_id) {
      items.push({ threadId, title, kind, frontier: { state: 'restart', version: row.version } });
      continue;
    }
    const mark: Mark = { postId: row.post_id, edge: row.include_post ? 'from' : 'through' };
    const first = row.include_post
      ? item.position
      : candidates.find((candidate) => candidate.item.position.state === 'saved')?.item.position;
    let next: Next = { state: 'caught_up' };
    if (first?.state === 'saved') {
      next = { state: 'unread', postId: first.postId };
    } else if (nextKey) {
      next = {
        state: 'more',
        cursor: await encodeThreadPostsCursor(deps, threadPostsCursorBinding(threadId, context.actor), epoch, {
          id: nextKey.id,
          at: nextKey.at,
        }),
      };
    }
    items.push({ threadId, title, kind, frontier: { state: 'marked', version: row.version, mark, next } });
  }
  return { items, anchors };
}

export async function listThreadFrontiers(
  deps: WatchDependencies,
  actor: Actor,
  cursor: string | undefined,
  deadline: number,
) {
  const owner = await requireWatchOwner(deps, actor, deadline);
  const binding = {
    route: 'GET /v1/me/thread-read-frontiers',
    viewer: owner.id,
    query: {
      limit: FRONTIER_PAGE_SIZE,
      clientId: owner.actor.clientId,
      requestedBy: owner.actor.requestedBy,
      authnEpoch: owner.actor.authnEpoch,
    },
  };
  let after = '00000000-0000-0000-0000-000000000000';
  let epoch: number | undefined;
  if (cursor !== undefined) {
    const decoded = await decodeListCursor(deps.tokens, binding, cursor, deps.clock());
    if (
      !decoded.ok ||
      decoded.after.length !== 1 ||
      typeof decoded.after[0] !== 'string' ||
      routeOf(decoded.after[0]) === null
    )
      throw new ProblemError('invalid_cursor');
    after = decoded.after[0];
    epoch = decoded.epoch;
  }
  const select = () =>
    snapshot(deps, owner.id, { deadline }, async (client) => {
      const result = await client.query<ReadingRow>(
        `SELECT thread_id, post_id, include_post, version FROM content.thread_read_frontier
        WHERE route=$1 AND account_id=$2 AND thread_id>$3::uuid AND deletion_id IS NULL
        ORDER BY thread_id LIMIT $4`,
        [owner.route, owner.id, after, FRONTIER_PAGE_SIZE + 1],
      );
      return result.rows;
    });
  const initial = await select();
  if (epoch !== undefined && initial.anchor.epoch !== epoch) throw new ProblemError('invalid_cursor');
  const page = initial.value.slice(0, FRONTIER_PAGE_SIZE);
  const { items, anchors } = await locate(deps, page, { actor, deadline });
  const final = await select();
  if (initial.anchor.epoch !== final.anchor.epoch) throw new ProblemError('partition_unavailable');
  if (
    initial.value.length !== final.value.length ||
    initial.value.some((row, index) => {
      const now = final.value[index];
      return row.thread_id !== now?.thread_id || row.version !== now.version;
    })
  )
    throw new ProblemError('dependency_unavailable');
  const next =
    final.value.length > FRONTIER_PAGE_SIZE
      ? await encodeListCursor(
          deps.tokens,
          binding,
          { epoch: final.anchor.epoch, after: [page.at(-1)!.thread_id] },
          deps.clock(),
        )
      : null;
  await requireWatchOwner(deps, actor, deadline, owner.id);
  await requireCurrentWatchSession(deps, actor, owner.route, owner.id, deadline);
  return { value: { items, next }, anchors: [final.anchor, ...anchors] };
}

export async function readThreadFrontier(deps: WatchDependencies, actor: Actor, threadId: string, deadline: number) {
  if (routeOf(threadId) === null) throw new ProblemError('not_found');
  const owner = await requireWatchOwner(deps, actor, deadline);
  const context = { actor, deadline };
  const select = () =>
    snapshot(deps, owner.id, context, async (client) => {
      const result = await client.query<Row>(
        'SELECT post_id, include_post, version FROM content.thread_read_frontier WHERE route=$1 AND account_id=$2 AND thread_id=$3 AND deletion_id IS NULL',
        [owner.route, owner.id, threadId],
      );
      return result.rows[0];
    });
  const observed = await select();
  const located = observed.value
    ? await locate(deps, [{ thread_id: threadId, ...observed.value }], context)
    : { items: [], anchors: [await requireOpening(deps, threadId, context)] };
  const value: Frontier | undefined = observed.value ? located.items[0]?.frontier : { state: 'none' };
  if (!value) throw new ProblemError('not_found');
  const current = await select();
  if (current.anchor.epoch !== observed.anchor.epoch) throw new ProblemError('partition_unavailable');
  if (current.value?.version !== observed.value?.version) throw new ProblemError('dependency_unavailable');
  await requireWatchOwner(deps, actor, deadline, owner.id);
  await requireCurrentWatchSession(deps, actor, owner.route, owner.id, deadline);
  return { value, anchors: [current.anchor, ...located.anchors] };
}

export async function setThreadFrontier(
  deps: WatchDependencies,
  actor: Actor,
  threadId: string,
  { expectedVersion, mark }: Change,
  context: RequestContext,
  retained?: TrashItem,
) {
  const owner = watchOwner(actor);
  const route = routeOf(threadId);
  if (route === null || (mark && routeOf(mark.postId) !== route)) throw new ProblemError('not_found');
  const base = watchAuthorization(deps, actor, context.deadline);
  const authorization = {
    ...base,
    async prepare(attempt: Parameters<NonNullable<typeof base.prepare>>[0]) {
      const read = { actor, deadline: context.deadline };
      if (mark) {
        const [target] = await readThreadPositionTargets(deps, [{ threadId, postId: mark.postId }], read);
        if (target?.item.position.state !== 'saved') throw new ProblemError('not_found');
      } else {
        await requireOpening(deps, threadId, read);
      }
      return base.prepare!(attempt);
    },
  };
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(owner.route),
      deadline: context.deadline,
      clock: deps.clock,
      authorization,
      receipt: watchReceipt(actor, kind, context.idempotencyKey, [
        threadId,
        expectedVersion,
        mark?.postId,
        mark?.edge,
        retained?.deletionId,
      ]),
    },
    async (tx) => {
      // The account fence also serializes two first writes where no frontier row exists yet.
      if (await lockErasureFence(tx, owner.id)) throw new ProblemError('not_found');
      const key = [owner.route, owner.id, threadId];
      const result = await tx.query<Row>(
        'SELECT post_id, include_post, version FROM content.thread_read_frontier WHERE route=$1 AND account_id=$2 AND thread_id=$3 AND deletion_id IS NULL FOR UPDATE',
        key,
      );
      const previous = result.rows[0];
      if ((previous?.version ?? null) !== expectedVersion) throw new ProblemError('conflict');
      const include = mark?.edge === 'from';
      const changed = mark ? previous?.post_id !== mark.postId || previous.include_post !== include : !!previous;
      await declareWatchHistory(tx, kind, owner, changed);
      if (!changed) return noEffect(null);
      if (retained) {
        await restoreSavedDiscussion(tx, retained);
      } else if (!mark) {
        const item = await registerTrash(tx, {
          route: owner.route,
          ownerId: owner.id,
          kind: 'thread_frontier',
          id: previous!.version,
        });
        await withdrawSavedDiscussion(tx, item);
      } else {
        await tx.query(
          `INSERT INTO content.thread_read_frontier (route, account_id, thread_id, post_id, include_post, version)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (route, account_id, thread_id) WHERE deletion_id IS NULL DO UPDATE
             SET post_id=EXCLUDED.post_id, include_post=EXCLUDED.include_post, version=EXCLUDED.version`,
          [...key, mark.postId, include, randomUUID()],
        );
      }
      return { value: null, events: [{ type: event, subject: owner.id, data: {} }] };
    },
  );
}
