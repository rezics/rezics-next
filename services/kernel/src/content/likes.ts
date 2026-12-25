import { limit, orderBy, where } from 'reylo';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { RECORD_WINDOW, recordWindow, type RecordSelection } from '../tokens/record-window.ts';
import { readPublicViews } from './access-port.ts';
import type { FavoriteDependencies } from './favorite-authority.ts';
import { discloseFavoriteTargets } from './favorites.ts';
import likes from './like-page.sql';
import type { LikeAudience, ReactionTarget } from './reactions.ts';
import containingThread from './read-containing-post-thread.sql';
import { requireWatchOwner, watchReadOptions } from './watch-authority.ts';

export const LIKE_PAGE_SIZE = RECORD_WINDOW;
type LikeRequest = RecordSelection & { accountId?: string; targetId?: string };
type LikeItem = ReactionTarget & { audience: LikeAudience; threadId: string | null; title: string | null };

/** Public reads use only the account's published Likes and targets currently open to an anonymous reader.
 * An account id always selects this view, including when the owner opens their own public profile. */
export async function listLikes(deps: FavoriteDependencies, actor: Actor, input: LikeRequest, deadline: number) {
  const profile = input.accountId !== undefined;
  if ((profile && input.audience === 'private') || (input.targetId && (profile || input.cursor || input.audience)))
    throw new ProblemError('invalid_request');
  const id = input.accountId ?? (await requireWatchOwner(deps, actor, deadline)).id;
  const route = routeOf(id);
  if (route === null) throw new ProblemError('not_found');
  const audience = profile ? 'public' : input.audience;
  const viewer: Actor = profile ? { kind: 'anonymous' } : actor;
  const admit = () =>
    withBoundedReadConnection(
      deps.pool,
      deadline,
      async (client) => {
        const partition = await readPartition(client, partitionOf(route));
        if (!partition || partition.writeState === 'moved') throw new ProblemError('partition_unavailable');
        if (profile && !(await readPublicViews(client, [id])).get(id)?.collections) return null;
        return partition.epoch;
      },
      watchReadOptions,
    );
  const epoch = await admit();
  if (epoch === null) return { entries: [], nextCursor: null };
  const { page, next, refresh } = await recordWindow(
    deps.tokens,
    deps.clock(),
    'GET /v1/likes',
    viewer.kind === 'account' ? viewer.accountId : null,
    id,
    profile ? { ...input, audience: 'public' } : input,
    epoch,
    (after) => {
      const order = orderBy`${likes.$savedAt} DESC, ${likes.$id} DESC`;
      const take = limit(RECORD_WINDOW + 1);
      const statement = input.targetId
        ? likes.extend(where`${likes.$id} = ${input.targetId}::uuid`, order, limit(1))
        : after && audience
          ? likes.extend(
              where`${likes.$audience} = ${audience}::text AND (${likes.$savedAt}, ${likes.$id}) < (${after.savedAt}::timestamptz, ${after.id}::uuid)`,
              order,
              take,
            )
          : after
            ? likes.extend(
                where`(${likes.$savedAt}, ${likes.$id}) < (${after.savedAt}::timestamptz, ${after.id}::uuid)`,
                order,
                take,
              )
            : audience
              ? likes.extend(where`${likes.$audience} = ${audience}::text`, order, take)
              : likes.extend(order, take);
      return withBoundedReadConnection(
        deps.pool,
        deadline,
        (client) => nativeSourceQuery(client, statement, { route, account_id: id }),
        watchReadOptions,
      );
    },
  );
  if (!page.length) return { entries: [], nextCursor: null };

  const keys = page.flatMap((row) =>
    row.targetKind === 'subject' ? [{ resourceKind: 'subject' as const, resourceId: row.id }] : [],
  );
  if (keys.length && !deps.favoritePages) throw new ProblemError('dependency_unavailable');
  const subjects = keys.length ? await deps.favoritePages!(viewer, keys, deadline) : [];
  if (subjects.length !== keys.length) throw new ProblemError('dependency_unavailable');
  const targets: { threadId: string; postId: string | null }[] = [];
  for (const row of page) {
    if (row.targetKind === 'thread') targets.push({ threadId: row.id, postId: null });
    if (row.targetKind === 'post') {
      const post = await withBoundedReadConnection(
        deps.pool,
        deadline,
        (client) => nativeSourceQuery(client, containingThread, { route: routeOf(row.id)!, id: row.id }),
        watchReadOptions,
      );
      if (post) targets.push({ threadId: post.thread_id, postId: row.id });
    }
  }
  const discussions = await discloseFavoriteTargets(deps, viewer, deadline, targets, 'like');
  // Disclosure may cross partitions. Recheck the owner, audience and exact membership before returning any labels.
  if (!profile) await requireWatchOwner(deps, actor, deadline);
  const current = await refresh();
  if (!current.length) return { entries: [], nextCursor: null };
  const finalEpoch = await admit();
  if (finalEpoch === null) return { entries: [], nextCursor: null };
  if (finalEpoch !== epoch) throw new ProblemError('partition_unavailable');
  const entries: LikeItem[] = [];
  let subject = 0;
  for (const { id: targetId, targetKind, audience } of page) {
    const item =
      targetKind === 'subject'
        ? subjects[subject++]
        : discussions.find((row) => row && (row.postId ?? row.threadId) === targetId);
    if (
      !item ||
      (audience !== 'private' && audience !== 'public') ||
      (targetKind !== 'subject' && targetKind !== 'thread' && targetKind !== 'post')
    )
      continue;
    if (!current.some((row) => row.id === targetId && row.audience === audience)) continue;
    entries.push({
      targetId,
      targetKind,
      audience,
      title: item.title,
      threadId: 'threadId' in item && typeof item.threadId === 'string' ? item.threadId : null,
    });
  }
  return { entries, nextCursor: next };
}
