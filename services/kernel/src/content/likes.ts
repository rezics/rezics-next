import { sameResource } from '@rezics/operations/resource';
import { limit, orderBy, where } from 'reylo';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { Actor } from '../request/access.ts';
import type { ResourceReader } from '../resource/reader.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { RECORD_WINDOW, recordWindow, type RecordSelection } from '../tokens/record-window.ts';
import { readPublicViews } from './access-port.ts';
import likes from './like-page.sql';
import { reactionResource } from './reaction-resource.ts';
import type { LikeAudience, ReactionTarget } from './reactions.ts';
import { requireWatchOwner, watchReadOptions, type WatchDependencies } from './watch-authority.ts';

export const LIKE_PAGE_SIZE = RECORD_WINDOW;
type LikeRequest = RecordSelection & { accountId?: string; targetId?: string };
type LikeItem = ReactionTarget & { audience: LikeAudience; threadId: string | null; title: string | null };

/** Public reads use only the account's published Likes and targets currently open to an anonymous reader.
 * An account id always selects this view, including when the owner opens their own public profile. */
export async function listLikes(
  deps: WatchDependencies & { readResources?: ResourceReader },
  actor: Actor,
  input: LikeRequest,
  deadline: number,
) {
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

  if (!deps.readResources) throw new ProblemError('dependency_unavailable');
  const targets = page.map(({ id, targetKind }) => {
    const target = reactionResource(targetKind, id);
    if (!target) throw new ProblemError('dependency_unavailable');
    return target;
  });
  const summaries = await deps.readResources(viewer, targets, deadline);
  if (summaries.length !== page.length) throw new ProblemError('dependency_unavailable');
  // Disclosure may cross partitions. Recheck the owner, audience and exact membership before returning any labels.
  if (!profile) await requireWatchOwner(deps, actor, deadline);
  const current = await refresh();
  if (!current.length) return { entries: [], nextCursor: null };
  const finalEpoch = await admit();
  if (finalEpoch === null) return { entries: [], nextCursor: null };
  if (finalEpoch !== epoch) throw new ProblemError('partition_unavailable');
  const entries: LikeItem[] = [];
  for (const [index, { id: targetId, family: targetKind }] of targets.entries()) {
    const { audience } = page[index]!;
    const item = summaries[index];
    if (!item || (audience !== 'private' && audience !== 'public')) continue;
    if (!sameResource(item, targets[index]!)) throw new ProblemError('dependency_unavailable');
    if (!current.some((row) => row.audience === audience && sameResource({ family: row.targetKind, id: row.id }, item)))
      continue;
    entries.push({
      targetId,
      targetKind,
      audience,
      title: item.title,
      threadId: targetKind === 'thread' ? targetId : (item.threadId ?? null),
    });
  }
  return { entries, nextCursor: next };
}
