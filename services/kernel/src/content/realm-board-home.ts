import { isDeepStrictEqual } from 'node:util';
import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { deadlineClient } from './access-port.ts';
import { withConnection } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import { selectRealmBoardPage, type ContentBoardDependencies } from './boards.ts';
import {
  ContentNotFoundError,
  observeBoardRecords,
  readRealmRecentActionEvidence,
  withViewerReactions,
} from './reads.ts';
import {
  boardParticipationAdvice,
  boardThreadActions,
  readBoardInteractionProjection,
  type BoardOpeningDependencies,
} from './board-page.ts';
import type { BoardRecord, ReadContext } from './model.ts';
import { BoardRecordSchema } from './schemas.ts';
import { observeRealmCommunity, RealmCommunityRecentSchema, type RealmCommunityRecent } from './realm-community.ts';

export const REALM_HOME_BOARD_LIMIT = 20;
type RealmDiscussionPreview = BoardRecord & { recent: RealmCommunityRecent | { state: 'unavailable' } };
export type RealmHomeBoardPage = Readonly<{
  items: readonly RealmDiscussionPreview[];
  defaultDiscussion?: RealmDiscussionPreview;
  next: string | null;
}>;
export type RealmHomeBoardObservation = Readonly<{
  page: RealmHomeBoardPage;
  current: () => Promise<boolean>;
}>;
const closed = { additionalProperties: false } as const;
export const RealmHomeBoardQuerySchema = t.Object(
  { cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })) },
  closed,
);
export function RealmHomeBoardPageSchema() {
  return memoizedValue(RealmHomeBoardPageSchema, () => {
    const preview = t.Object(
      {
        ...BoardRecordSchema.properties,
        recent: t.Union([RealmCommunityRecentSchema(), t.Object({ state: t.Literal('unavailable') }, closed)]),
      },
      closed,
    );
    return t.Unsafe<RealmHomeBoardPage>(
      t.Object(
        {
          items: t.Array(preview, { maxItems: REALM_HOME_BOARD_LIMIT }),
          defaultDiscussion: t.Optional(preview),
          next: t.Union([t.String(), t.Null()]),
        },
        closed,
      ),
    );
  });
}

/** The ordinary raw board window and exact-key native disclosure, without a
 * second community presentation or a refill after concealed rows. */
export function createRealmHomeBoardObservationReader(
  deps: ContentBoardDependencies & Pick<BoardOpeningDependencies, 'realmParticipation'>,
) {
  return async (
    realmId: string,
    context: ReadContext,
    query: { cursor?: string; includeDefaultDiscussion?: boolean } = {},
  ): Promise<RealmHomeBoardObservation> => {
    const selected = await selectRealmBoardPage(deps, realmId, context, {
      ...query,
      limit: REALM_HOME_BOARD_LIMIT,
    });
    const ids = selected.defaultDiscussionId ? [...selected.ids, selected.defaultDiscussionId] : selected.ids;
    const observation = await observeBoardRecords(deps, ids, context);
    if (observation.records.some(({ anchor }) => anchor.epoch !== selected.anchor.epoch))
      throw new AccessUnavailableError('contention');
    const admitted = observation.records.flatMap(({ value }) => (value?.realmId === realmId ? [value] : []));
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
        return new Map(
          threadIds.map((id) => [id, boardThreadActions(context.actor, participation.status, evidence?.get(id))]),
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
    const previews: readonly RealmDiscussionPreview[] = admitted.map((board) => {
      const recent = community.recent.get(board.id);
      return {
        ...board,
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
      };
    });
    const defaultDiscussion = previews.find(({ id }) => id === selected.defaultDiscussionId);
    return {
      page: {
        items: previews.filter(({ id }) => id !== selected.defaultDiscussionId),
        ...(defaultDiscussion ? { defaultDiscussion } : {}),
        next: selected.next,
      },
      async current() {
        if (projected) {
          // Aggregate totals already have a per-target watermark. Confirm the
          // viewer slot and action access without restarting on another user's vote.
          if (!isDeepStrictEqual(actions, await readActions())) return false;
          const viewers = await withViewerReactions(
            deps,
            context.actor,
            threadIds.map((id) => ({ id })),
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
        if (!(await observation.current())) return false;
        const partition = await withConnection(deps.pool, (connection) =>
          readPartition(deadlineClient(connection, context.deadline), selected.anchor.partition.partitionNo),
        );
        return partition !== null && partition.writeState !== 'moved' && partition.epoch === selected.anchor.epoch;
      },
    };
  };
}

function realmDiscussionPreview(board: RealmDiscussionPreview) {
  return {
    ...board,
    recent:
      board.recent.state === 'current'
        ? { ...board.recent, threads: board.recent.threads.map((thread) => ({ ...thread })) }
        : { ...board.recent },
  };
}

export function realmHomeBoardResponse(page: RealmHomeBoardPage) {
  return {
    items: page.items.map(realmDiscussionPreview),
    ...(page.defaultDiscussion ? { defaultDiscussion: realmDiscussionPreview(page.defaultDiscussion) } : {}),
    next: page.next,
  };
}
