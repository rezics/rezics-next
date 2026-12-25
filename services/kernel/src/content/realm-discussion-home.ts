import { isDeepStrictEqual } from 'node:util';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { deadlineClient } from './access-port.ts';
import { withConnection } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import {
  ContentNotFoundError,
  observeBoardRecords,
  readRealmRecentActionEvidence,
  readReplyClosures,
  withViewerReactions,
} from './reads.ts';
import {
  boardParticipationAdvice,
  boardThreadActions,
  readBoardInteractionProjection,
  type BoardOpeningDependencies,
} from './board-page.ts';

import { readPublicationPolicy } from './publication-policy.ts';
import type { ReadContext } from './model.ts';
import { observeRealmCommunity, type RealmCommunityRecent } from './realm-community.ts';
import type { ContentBoardDependencies } from './boards.ts';

type DiscussionObservation = {
  recent: RealmCommunityRecent | { state: 'unavailable' };
  current(): Promise<boolean>;
};

/** Realm Home observes only its discussion publication place. */
export function createRealmHomeDiscussionObservationReader(
  deps: ContentBoardDependencies & Pick<BoardOpeningDependencies, 'realmParticipation'>,
) {
  return async (realmId: string, context: ReadContext): Promise<DiscussionObservation> => {
    const resolve = () => readPublicationPolicy(deps.pool, { placeId: realmId, kind: 'discussion' }, context.deadline);
    const policy = await resolve();
    if (!policy) return { recent: { state: 'unavailable' }, current: async () => !(await resolve()) };
    const observation = await observeBoardRecords(deps, [policy], context);
    const record = observation.records[0];
    if (!record) throw new AccessUnavailableError('contention');
    const admitted = record.value?.realmId === realmId ? [record.value] : [];
    const community = await observeRealmCommunity(deps, admitted, context);
    const actionSelections = admitted.flatMap((board) => {
      const recent = community.recent.get(board.id);
      return recent?.threads.length ? [{ board, threadIds: recent.threads.map(({ thread }) => thread.id) }] : [];
    });
    const threadIds = actionSelections.flatMap(({ threadIds }) => threadIds);
    const readActions = async () => {
      try {
        const participation = await boardParticipationAdvice(deps, context.actor, realmId, context.deadline);
        const evidence =
          context.actor.kind === 'account' && participation.allowed
            ? await readRealmRecentActionEvidence(deps, actionSelections, context)
            : undefined;
        const closed = context.actor.kind === 'anonymous'
          ? (await readReplyClosures(deps, threadIds, context.deadline)).closed
          : undefined;
        return new Map(
          threadIds.map((id) => [id, boardThreadActions(context.actor, participation.status,
            closed?.has(id) ? { locked: true, reply: false, react: false } : evidence?.get(id))]),
        );
      } catch (error) {
        if (error instanceof ContentNotFoundError) throw new AccessUnavailableError('contention');
        throw error;
      }
    };
    const projected = threadIds.length
      ? await readBoardInteractionProjection(deps, context.actor, threadIds, context.deadline)
      : undefined;
    const actions = projected ? await readActions() : undefined;
    const recent = community.recent.get(policy);
    return {
      recent: recent
        ? {
            ...recent,
            threads: recent.threads.map((row) => ({
              ...row,
              interaction: projected!.interactions.get(row.target.id)!,
              actions: actions!.get(row.target.id)!,
            })),
          }
        : { state: 'unavailable' },
      async current() {
        if (projected) {
          // Aggregate totals already have a per-target watermark. Confirm the
          // viewer slot and action access without restarting on another user's vote.
          if (!isDeepStrictEqual(actions, await readActions())) return false;
          const viewers = await withViewerReactions(
            deps,
            context.actor,
            threadIds.map((id) => ({ id })),
            'thread',
            context.deadline,
          );
          if (
            viewers.some(({ id, viewerReaction }) => {
              const previous = projected.interactions.get(id)?.viewer;
              return viewerReaction !== (previous?.state === 'current' ? previous.reaction : undefined);
            })
          )
            return false;
        }
        if (!(await community.current())) return false;
        if (!(await observation.current()) || (await resolve()) !== policy) return false;
        const partition = await withConnection(deps.pool, (connection) =>
          readPartition(deadlineClient(connection, context.deadline), record.anchor.partition.partitionNo),
        );
        return partition !== null && partition.writeState !== 'moved' && partition.epoch === record.anchor.epoch;
      },
    };
  };
}
