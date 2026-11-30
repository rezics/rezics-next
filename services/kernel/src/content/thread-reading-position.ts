import { noEffect, principalCommandIdentity, runCommand } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { lockErasureFence } from './erasure-fence.ts';
import type { RequestContext } from './model.ts';
import { readPostMetadata, readThread } from './reads.ts';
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
  const postId = await withBoundedReadConnection(
    deps.pool,
    deadline,
    async (client) => {
      const result = await client.query<{ post_id: string }>(
        'SELECT post_id::text FROM content.thread_reading_position WHERE route=$1 AND account_id=$2 AND thread_id=$3',
        [owner.route, owner.id, threadId],
      );
      return result.rows[0]?.post_id;
    },
    watchReadOptions,
  );
  // Metadata uses native thread, board and ancestor disclosure without fetching the post body.
  if (postId) {
    const post = await readPostMetadata(deps, threadId, postId, { actor, deadline });
    if (post.value) {
      const value: ThreadReadingPosition = { state: 'saved', postId };
      return { value, anchor: post.anchor };
    }
  }
  const thread = await readableThread(deps, actor, threadId, deadline);
  const value: ThreadReadingPosition = { state: postId ? 'restart' : 'none' };
  return { value, anchor: thread.anchor };
}

export async function setThreadReadingPosition(
  deps: WatchDependencies,
  actor: Actor,
  threadId: string,
  postId: string | null,
  context: RequestContext,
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
      receipt: watchReceipt(actor, commandKind, context.idempotencyKey, [threadId, postId]),
    },
    async (tx) => {
      if (await lockErasureFence(tx, owner.id)) throw new ProblemError('not_found');
      const current = await tx.query<{ post_id: string }>(
        `SELECT post_id::text FROM content.thread_reading_position
         WHERE route=$1 AND account_id=$2 AND thread_id=$3 FOR UPDATE`,
        [owner.route, owner.id, threadId],
      );
      const changed = (current.rows[0]?.post_id ?? null) !== postId;
      const accounts = [{ accountId: owner.id, accountRoute: owner.route, roles: ACCOUNT_ROLE_BITS.owner }];
      await declareCommandHistory(tx, commandKind, {
        response: { artifactType: 'command-receipt/v1', accounts },
        events: changed ? [{ artifactType: 'outbox-event/v1', accounts }] : [],
      });
      if (!changed) return noEffect(null);

      if (postId === null) {
        await tx.query(
          'DELETE FROM content.thread_reading_position WHERE route=$1 AND account_id=$2 AND thread_id=$3',
          [owner.route, owner.id, threadId],
        );
      } else {
        await tx.query(
          `INSERT INTO content.thread_reading_position (route,account_id,thread_id,post_id) VALUES ($1,$2,$3,$4)
           ON CONFLICT (route,account_id,thread_id) DO UPDATE SET post_id=EXCLUDED.post_id`,
          [owner.route, owner.id, threadId, postId],
        );
      }
      return { value: null, events: [{ type: changedEvent, subject: owner.id, data: {} }] };
    },
  );
}
