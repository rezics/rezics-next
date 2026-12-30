import { realmParticipationAnchor } from '../community/participation.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import { accessCheck, accountStandingCheck, deadlineClient } from './access-port.ts';
import { visibleReplies } from './discussion-activity.ts';
import type { ReadContext } from './model.ts';
import threadTargets from './presence-thread.sql';
import { type ContentReadDependencies, postReadableByAccount, readThreadPositionTargets, snapshot } from './reads.ts';

/**
 * Reuse the reading-position audience for the opening, exact targets and their
 * ancestry. A parent hidden from a reader must never become a per-post channel.
 * The independent whole-thread indicator contains no reference to a parent.
 */
export async function readPresenceThread(
  deps: ContentReadDependencies,
  reader: ReadContext,
  threadId: string,
  postIds: readonly string[],
  includeLatest: boolean,
) {
  const route = routeOf(threadId);
  if (route === null || reader.actor.kind !== 'account' || postIds.length > 49) return null;
  const requested = [...new Set(postIds.filter((id) => routeOf(id) === route))];
  const source = await snapshot(deps, threadId, reader, (client) =>
    nativeSourceQuery(client, threadTargets, { route, thread_id: threadId, post_ids: requested }),
  );
  const opening = source.value.find((row) => row.postId === row.openingId);
  if (!opening?.placeId || routeOf(opening.placeId) === null) return null;
  const positions = source.value.map(({ postId }) => ({ threadId, postId }));
  const visible = new Set<string>();
  for (const { item, anchor } of await readThreadPositionTargets(deps, positions, reader)) {
    if (anchor.epoch !== source.anchor.epoch) return null;
    if (item.position.state === 'saved') visible.add(item.position.postId);
  }
  if (!visible.has(opening.postId)) return null;
  const authors = new Map(source.value.map((row) => [row.postId, row.authorId]));
  const realmId = opening.placeId === GLOBAL_CONTEXT ? null : opening.placeId;
  let latestPostId: string | null | undefined;
  let latestPostAt: string | undefined;
  if (includeLatest) {
    try {
      const latest = (await visibleReplies(deps, reader, [threadId], undefined, undefined, 4)).get(threadId);
      if (latest && !latest.resume) {
        latestPostId = latest.latestReply?.postId ?? null;
        latestPostAt = latest.latestReply?.at;
      }
    } catch (error) {
      // A busy thread may have changed during the seek. An unknown cursor
      // must not become a false "no replies" baseline.
      if (!(error instanceof ProblemError && error.code === 'dependency_unavailable')) throw error;
    }
  }

  // One observation per account and action within this request only. The
  // authenticated writer uses the actual bearer. Peers supply no credentials.
  const decisions = new Map<string, Promise<boolean>>();
  const once = (key: string, check: () => Promise<boolean>) => {
    const result = decisions.get(key) ?? check();
    decisions.set(key, result);
    return result;
  };
  const check = (accountId: string, action: string, resource: () => Resource, id: string) =>
    once([accountId, action, id].join('/'), async () => {
      const context = { pool: deps.pool, deadline: reader.deadline };
      if (reader.actor.kind === 'account' && reader.actor.accountId === accountId) {
        if (!reader.actor.scopes.includes(action)) return false;
        const authorize = await accessCheck(deps.access, reader.actor, action, resource(), context);
        return authorize(deadlineClient(deps.pool, reader.deadline));
      }
      const result = await accountStandingCheck(deps.access, { accountId, action, target: resource(), context });
      return result[id] === true;
    });

  return {
    realmId,
    latestPostId,
    latestPostAt,
    readable: (postId: string) => visible.has(postId),
    async canCompose(accountId: string, editing: boolean, postId = opening.postId): Promise<boolean> {
      if (!visible.has(postId) || (editing ? authors.get(postId) !== accountId : !opening.repliesOpen)) return false;
      const id = editing ? postId : threadId;
      if (!(await check(accountId, editing ? 'post:revise' : 'post:create', () => ({ route, id }), id))) return false;
      if (
        realmId &&
        !(await check(
          accountId,
          'realm:participate',
          () => realmParticipationAnchor({ route: routeOf(realmId)!, id: realmId }).resource,
          realmId,
        ))
      )
        return false;
      if (reader.actor.kind === 'account' && reader.actor.accountId === accountId) return true;
      return once([accountId, 'read', postId].join('/'), () =>
        postReadableByAccount(deps, accountId, threadId, postId, { deadline: reader.deadline }),
      );
    },
  };
}
