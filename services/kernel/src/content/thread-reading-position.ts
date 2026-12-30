import { registerTrash, type TrashItem } from '../command/trash.ts';
import { restoreSavedDiscussion, withdrawSavedDiscussion } from './discussion-retention.ts';
import lockPosition from './thread-position-lock.sql';
import { noEffect, principalCommandIdentity, runCommand } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import { lockErasureFence } from './erasure-fence.ts';
import type { RequestContext } from './model.ts';
import { readPostMetadata, readThread, readThreadPositionTargets, snapshot } from './reads.ts';
import { requireCurrentWatchSession } from './watch-management.ts';
import {
  requireWatchOwner,
  watchAuthorization,
  watchOwner,
  watchReadOptions,
  watchReceipt,
} from './watch-authority.ts';
import type { WatchDependencies } from './watch-authority.ts';

const commandKind = 'content.thread.reading_position.set';
const changedEvent = 'com.rezics.content.thread.reading-position.changed.v1';

export type ThreadReadingPosition = { state: 'none' | 'restart' } | { state: 'saved'; postId: string };

async function readableThread(deps: WatchDependencies, actor: Actor, threadId: string, deadline: number) {
  if (routeOf(threadId) === null) throw new ProblemError('not_found');
  const thread = await readThread(deps, threadId, { actor, deadline });
  if (!thread.value) throw new ProblemError('not_found');
  return thread;
}

export async function readThreadReadingPosition(
  deps: WatchDependencies,
  actor: Actor,
  threadId: string,
  deadline: number,
) {
  if (routeOf(threadId) === null) throw new ProblemError('not_found');
  const owner = await requireWatchOwner(deps, actor, deadline);
  const readPostId = () =>
    withBoundedReadConnection(
      deps.pool,
      deadline,
      async (client) => {
        const result = await client.query<{ post_id: string }>(
          'SELECT post_id::text FROM content.thread_reading_position WHERE route=$1 AND account_id=$2 AND thread_id=$3 AND deletion_id IS NULL',
          [owner.route, owner.id, threadId],
        );
        return result.rows[0]?.post_id;
      },
      watchReadOptions,
    );
  const postId = await readPostId();
  // Metadata uses native thread, board and ancestor disclosure without fetching the post body.
  const post = postId ? await readPostMetadata(deps, threadId, postId, { actor, deadline }) : null;
  const admitted = post?.value ? post : await readableThread(deps, actor, threadId, deadline);
  // A save in a different tab may have replaced the target while we checked access.
  if ((await readPostId()) !== postId) throw new ProblemError('dependency_unavailable');
  await requireWatchOwner(deps, actor, deadline, owner.id);
  await requireCurrentWatchSession(deps, actor, owner.route, owner.id, deadline);
  const value: ThreadReadingPosition =
    postId && post?.value ? { state: 'saved', postId } : { state: postId ? 'restart' : 'none' };
  return { value, anchor: admitted.anchor };
}

export const THREAD_POSITION_PAGE_SIZE = 8;

export async function listThreadReadingPositions(
  deps: WatchDependencies,
  actor: Actor,
  cursor: string | undefined,
  deadline: number,
) {
  const owner = await requireWatchOwner(deps, actor, deadline);
  const binding = {
    route: 'GET /v1/me/thread-reading-positions',
    viewer: owner.id,
    query: {
      limit: THREAD_POSITION_PAGE_SIZE,
      clientId: owner.actor.clientId,
      requestedBy: owner.actor.requestedBy,
      authnEpoch: owner.actor.authnEpoch,
    },
  };
  const now = deps.clock();
  // The nil UUID sorts before every routed identity. Keep the native UUID comparison and index order.
  let after = '00000000-0000-0000-0000-000000000000';
  let epoch: number | undefined;
  if (cursor !== undefined) {
    const decoded = await decodeListCursor(deps.tokens, binding, cursor, now);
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

  const select = (limit: number) =>
    snapshot(deps, owner.id, { deadline }, async (client) => {
      const result = await client.query<{ threadId: string; postId: string }>(
        `SELECT thread_id AS "threadId", post_id AS "postId"
         FROM content.thread_reading_position
         WHERE route=$1 AND account_id=$2 AND thread_id>$3::uuid AND deletion_id IS NULL
         ORDER BY thread_id LIMIT $4`,
        [owner.route, owner.id, after, limit],
      );
      return result.rows;
    });
  const selected = await select(THREAD_POSITION_PAGE_SIZE);
  if (epoch !== undefined && epoch !== selected.anchor.epoch) throw new ProblemError('invalid_cursor');
  const rows = selected.value;
  const targets = await readThreadPositionTargets(deps, rows, { actor, deadline });
  // Confirm every examined position. A concurrent save beyond this page affects only continuation.
  const current = await select(THREAD_POSITION_PAGE_SIZE + 1);
  if (current.anchor.epoch !== selected.anchor.epoch) throw new ProblemError('partition_unavailable');
  const confirmed = current.value.slice(0, THREAD_POSITION_PAGE_SIZE);
  if (
    confirmed.length !== rows.length ||
    confirmed.some((row, i) => row.threadId !== rows[i]!.threadId || row.postId !== rows[i]!.postId)
  )
    throw new ProblemError('dependency_unavailable');

  // The last examined thread may be concealed. Only the encrypted list token carries that boundary.
  const next =
    current.value.length > rows.length
      ? await encodeListCursor(
          deps.tokens,
          binding,
          { epoch: current.anchor.epoch, after: [rows.at(-1)!.threadId] },
          now,
        )
      : null;
  await requireWatchOwner(deps, actor, deadline, owner.id);
  await requireCurrentWatchSession(deps, actor, owner.route, owner.id, deadline);
  return {
    value: { items: targets.map(({ item }) => item), next },
    anchors: [current.anchor, ...targets.map(({ anchor }) => anchor)],
  };
}

export async function setThreadReadingPosition(
  deps: WatchDependencies,
  actor: Actor,
  threadId: string,
  postId: string | null,
  context: RequestContext,
  retained?: TrashItem,
) {
  const owner = watchOwner(actor);
  const threadRoute = routeOf(threadId);
  if (threadRoute === null || (postId !== null && routeOf(postId) !== threadRoute)) throw new ProblemError('not_found');
  const base = watchAuthorization(deps, actor, context.deadline);
  const authorization = {
    ...base,
    async prepare(attempt: Parameters<NonNullable<typeof base.prepare>>[0]) {
      // An exact replay receives the same current disclosure checks as a fresh command.
      if (postId === null) {
        await readableThread(deps, actor, threadId, context.deadline);
      } else {
        const post = await readPostMetadata(deps, threadId, postId, { actor, deadline: context.deadline });
        if (!post.value) throw new ProblemError('not_found');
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
      receipt: watchReceipt(actor, commandKind, context.idempotencyKey, [threadId, postId, retained?.deletionId]),
    },
    async (tx) => {
      if (await lockErasureFence(tx, owner.id)) throw new ProblemError('not_found');
      const current = await lockPosition.run(tx, { route: owner.route, owner: owner.id, thread_id: threadId });
      if (retained && current) throw new ProblemError('conflict');
      const changed = (current?.post_id ?? null) !== postId;
      const accounts = [{ accountId: owner.id, accountRoute: owner.route, roles: ACCOUNT_ROLE_BITS.owner }];
      await declareCommandHistory(tx, commandKind, {
        response: { artifactType: 'command-receipt/v1', accounts },
        events: changed ? [{ artifactType: 'outbox-event/v1', accounts }] : [],
      });
      if (!changed) return noEffect(null);

      if (retained) {
        await restoreSavedDiscussion(tx, retained);
      } else if (postId === null) {
        const item = await registerTrash(tx, {
          route: owner.route,
          ownerId: owner.id,
          kind: 'thread_position',
          id: current!.row_id,
        });
        await withdrawSavedDiscussion(tx, item);
      } else {
        await tx.query(
          `INSERT INTO content.thread_reading_position (route,account_id,thread_id,post_id) VALUES ($1,$2,$3,$4)
           ON CONFLICT (route,account_id,thread_id) WHERE deletion_id IS NULL DO UPDATE SET post_id=EXCLUDED.post_id`,
          [owner.route, owner.id, threadId, postId],
        );
      }
      return { value: null, events: [{ type: changedEvent, subject: owner.id, data: {} }] };
    },
  );
}
