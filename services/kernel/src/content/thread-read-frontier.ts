import { randomUUID } from 'node:crypto';
import { noEffect, principalCommandIdentity, runCommand } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { lockErasureFence } from './erasure-fence.ts';
import type { AnchoredPosition, ReadContext, RequestContext } from './model.ts';
import { pagePostCandidates } from './post-pages.ts';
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

// Only a disclosed mark or reply may leave the source home. The encrypted continuation
// is the ordinary reading-page cursor after a sparse window, never a raw predecessor.
async function locate(
  deps: WatchDependencies,
  threadId: string,
  row: Row,
  context: ReadContext,
): Promise<{ value: Frontier; anchor: AnchoredPosition }> {
  const restart: Frontier = { state: 'restart', version: row.version };
  const selected = await snapshot(deps, threadId, context, async (client) => {
    const target = await client.query<{ opening: string; at: string }>(
      `SELECT t.first_post_id AS opening,
              to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at
         FROM content.thread t JOIN content.post p USING (route, thread_id)
        WHERE t.route=$1 AND t.thread_id=$2 AND p.post_id=$3`,
      [routeOf(threadId), threadId, row.post_id],
    );
    const point = target.rows[0];
    if (!point) return null;
    if (row.include_post) return { ids: [] as string[], nextKey: null };
    const page = await pagePostCandidates(client, {
      threadId,
      after: { id: row.post_id, at: point.at },
      limit: windowSize,
    });
    return { ids: page.candidates.map(({ id }) => id).filter((id) => id !== point.opening), nextKey: page.nextKey };
  });
  if (!selected.value) return { value: restart, anchor: await requireOpening(deps, threadId, context) };
  const { ids, nextKey } = selected.value;
  const [current, ...candidates] = await readThreadPositionTargets(
    deps,
    [row.post_id, ...ids].map((postId) => ({ threadId, postId })),
    context,
  );
  if (!current) throw new ProblemError('not_found');
  const { anchor, item } = current;
  if (anchor.epoch !== selected.anchor.epoch) throw new ProblemError('partition_unavailable');
  if (item.position.state !== 'saved' || item.position.postId !== row.post_id) return { value: restart, anchor };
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
      cursor: await encodeThreadPostsCursor(deps, threadPostsCursorBinding(threadId, context.actor), anchor.epoch, nextKey),
    };
  }
  return { value: { state: 'marked', version: row.version, mark, next }, anchor };
}

export async function readThreadFrontier(deps: WatchDependencies, actor: Actor, threadId: string, deadline: number) {
  if (routeOf(threadId) === null) throw new ProblemError('not_found');
  const owner = await requireWatchOwner(deps, actor, deadline);
  const context = { actor, deadline };
  const select = () =>
    snapshot(deps, owner.id, context, async (client) => {
      const result = await client.query<Row>(
        'SELECT post_id, include_post, version FROM content.thread_read_frontier WHERE route=$1 AND account_id=$2 AND thread_id=$3',
        [owner.route, owner.id, threadId],
      );
      return result.rows[0];
    });
  const observed = await select();
  const result = observed.value
    ? await locate(deps, threadId, observed.value, context)
    : { value: { state: 'none' as const }, anchor: await requireOpening(deps, threadId, context) };
  const current = await select();
  if (current.anchor.epoch !== observed.anchor.epoch) throw new ProblemError('partition_unavailable');
  if (current.value?.version !== observed.value?.version) throw new ProblemError('dependency_unavailable');
  await requireWatchOwner(deps, actor, deadline, owner.id);
  await requireCurrentWatchSession(deps, actor, owner.route, owner.id, deadline);
  return { value: result.value, anchors: [current.anchor, result.anchor] };
}

export async function setThreadFrontier(
  deps: WatchDependencies,
  actor: Actor,
  threadId: string,
  { expectedVersion, mark }: Change,
  context: RequestContext,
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
      receipt: watchReceipt(actor, kind, context.idempotencyKey, [threadId, expectedVersion, mark?.postId, mark?.edge]),
    },
    async (tx) => {
      // The account fence also serializes two first writes where no frontier row exists yet.
      if (await lockErasureFence(tx, owner.id)) throw new ProblemError('not_found');
      const key = [owner.route, owner.id, threadId];
      const result = await tx.query<Row>(
        'SELECT post_id, include_post, version FROM content.thread_read_frontier WHERE route=$1 AND account_id=$2 AND thread_id=$3 FOR UPDATE',
        key,
      );
      const previous = result.rows[0];
      if ((previous?.version ?? null) !== expectedVersion) throw new ProblemError('conflict');
      const include = mark?.edge === 'from';
      const changed = mark ? previous?.post_id !== mark.postId || previous.include_post !== include : !!previous;
      await declareWatchHistory(tx, kind, owner, changed);
      if (!changed) return noEffect(null);
      if (!mark) {
        await tx.query('DELETE FROM content.thread_read_frontier WHERE route=$1 AND account_id=$2 AND thread_id=$3', key);
      } else {
        await tx.query(
          `INSERT INTO content.thread_read_frontier (route, account_id, thread_id, post_id, include_post, version)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (route, account_id, thread_id) DO UPDATE
             SET post_id=EXCLUDED.post_id, include_post=EXCLUDED.include_post, version=EXCLUDED.version`,
          [...key, mark.postId, include, randomUUID()],
        );
      }
      return { value: null, events: [{ type: event, subject: owner.id, data: {} }] };
    },
  );
}
