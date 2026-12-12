import type { Pool, PoolClient } from 'pg';
import { readAccount } from './access-port.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { ProblemError } from '../http/problem-error.ts';
import { newId, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { withConnection } from '../database/pool.ts';
import { readSubjectThreads, readThread, ContentNotFoundError, type ThreadView } from './reads.ts';
import { withReadConnection } from './read-connection.ts';
import selectedWatches from './watch-selected.sql';
import { withWritableNoticeRoute } from './notices.ts';

type Dependencies = Readonly<{ pool: Pool; access: Access; tokens: KeyRing; clock: () => Date }>;
type ThreadAnchor = Awaited<ReturnType<typeof readThread>>['anchor'];

async function readableThread(dependencies: Dependencies, actor: Actor, threadId: string, deadline: number) {
  if (routeOf(threadId) === null) throw new ContentNotFoundError();
  const result = await readThread(dependencies, threadId, { actor, deadline });
  if (!result.value) throw new ContentNotFoundError();
  return result;
}

async function requireLiveAccount(client: Pick<PoolClient, 'query'>, accountId: string) {
  const route = routeOf(accountId);
  if (route === null) throw new ProblemError('not_found');
  const account = await readAccount(client, route, accountId);
  if (!account || account.state === 'deleted' || account.state === 'pending') throw new ProblemError('not_found');
}

/** Bind the authenticated viewer's only edge. This constructs SQL arguments only.
 * Each caller must finish a fresh native Thread disclosure before dispatch. */
export function ownThreadWatchPoint(actor: AccountActor, threadId: string): [string, (string | number)[]] {
  return [
    `SELECT 1 FROM content.thread_watch
       WHERE route=$1 AND thread_id=$2 AND watcher_account_id=$3`,
    [routeOf(actor.accountId)!, threadId, actor.accountId],
  ];
}

/** Read only the caller's own current watch state, after the normal thread disclosure check. */
export async function readThreadWatchState(
  dependencies: Dependencies,
  actor: Actor,
  threadId: string,
  deadline: number,
): Promise<{ watching: boolean; anchor: ThreadAnchor }> {
  if (actor.kind !== 'account') throw new ProblemError('forbidden');
  const thread = await readableThread(dependencies, actor, threadId, deadline);
  const point = ownThreadWatchPoint(actor, threadId);
  const result = await withConnection(dependencies.pool, (client) => client.query(...point));
  return { watching: result.rowCount === 1, anchor: thread.anchor };
}

/** Reopen the bounded Subject interval before seeking only this actor's watch
 * edges. A missing disclosure is distinct from an authorized unwatched thread. */
export async function readSubjectThreadWatchStates(
  dependencies: Dependencies,
  actor: Actor,
  subjectId: string,
  placeId: string,
  threadIds: readonly string[],
  deadline: number,
) {
  if (actor.kind !== 'account') throw new ProblemError('forbidden');
  if (threadIds.length < 1 || threadIds.length > 20 || new Set(threadIds).size !== threadIds.length)
    throw new RangeError('Subject watch observations require 1 to 20 distinct threads');
  const route = routeOf(actor.accountId);
  if (route === null) throw new ProblemError('not_found');
  const ids = [...threadIds];
  const current = await readSubjectThreads(dependencies, ids, subjectId, placeId, { actor, deadline });
  if (current.length !== ids.length) throw new ProblemError('dependency_unavailable');
  const disclosed = new Map<string, { thread: ThreadView; anchor: ThreadAnchor; watching: boolean }>();
  for (const [index, { value, anchor }] of current.entries()) {
    if (!value || value.firstPost.availability === 'withheld') continue;
    if (value.id !== ids[index] || value.placeId !== placeId || !value.subjectIds.includes(subjectId))
      throw new ProblemError('dependency_unavailable');
    disclosed.set(value.id, { thread: value, anchor, watching: false });
  }
  if (!disclosed.size) return disclosed;
  const params = { route, thread_ids: [...disclosed.keys()], watcher_account_id: actor.accountId };
  const result = await withReadConnection(dependencies.pool, deadline, ({ client }) =>
    client.query<(typeof selectedWatches)['~reylo']['element']>(
      selectedWatches.sql,
      selectedWatches.params.map((name) => params[name as keyof typeof params]),
    ),
  );
  for (const row of result.rows) {
    if (!row.thread_id) throw new ProblemError('dependency_unavailable');
    const entry = disclosed.get(row.thread_id);
    if (!entry || entry.watching) throw new ProblemError('dependency_unavailable');
    entry.watching = true;
  }
  return disclosed;
}

/** Watching requires current thread access; the personal edge is unique and PUT is naturally idempotent. */
export async function watchThread(
  dependencies: Dependencies,
  actor: Actor,
  threadId: string,
  deadline: number,
): Promise<ThreadAnchor> {
  if (actor.kind !== 'account') throw new ProblemError('forbidden');
  const thread = await readableThread(dependencies, actor, threadId, deadline);
  const ownerRoute = routeOf(actor.accountId)!;
  await withWritableNoticeRoute(dependencies.pool, ownerRoute, async (client) => {
    await requireLiveAccount(client, actor.accountId);
    await client.query(
      `INSERT INTO content.thread_watch(route,thread_id,watcher_account_id,watch_id,created_at)
       VALUES ($1,$2,$3,$4,$5::timestamptz)
       ON CONFLICT (route,thread_id,watcher_account_id) DO NOTHING`,
      [ownerRoute, threadId, actor.accountId, newId(ownerRoute), dependencies.clock().toISOString()],
    );
  });
  return thread.anchor;
}

/** A caller may always clear their own edge, even if thread access has since been removed. */
export async function unwatchThread(dependencies: Dependencies, actor: Actor, threadId: string): Promise<void> {
  if (actor.kind !== 'account') throw new ProblemError('forbidden');
  const route = routeOf(threadId);
  const ownerRoute = routeOf(actor.accountId);
  if (route === null || ownerRoute === null) throw new ProblemError('not_found');
  await withWritableNoticeRoute(dependencies.pool, ownerRoute, async (client) => {
    await requireLiveAccount(client, actor.accountId);
    await client.query(`DELETE FROM content.thread_watch WHERE route=$1 AND thread_id=$2 AND watcher_account_id=$3`, [
      ownerRoute,
      threadId,
      actor.accountId,
    ]);
  });
}
