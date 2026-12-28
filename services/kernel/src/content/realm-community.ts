import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { BOARD_RECENT_THREAD_LIMIT } from './contract/index.ts';
import type { ContentBoardDependencies } from './boards.ts';
import type { BoardOpeningCard, BoardOpeningDependencies } from './board-page.ts';
import type { ReadContext } from './model.ts';
import { BoardOpeningCardSchema } from './schemas.ts';

type RealmCommunityThread = Pick<
  BoardOpeningCard,
  'thread' | 'target' | 'comments' | 'interaction' | 'actions'
> &
  Readonly<{ pinned: boolean }>;
export type RealmCommunityRecent = Readonly<{
  state: 'current';
  pinRevision: string;
  threads: readonly RealmCommunityThread[];
  complete: boolean;
}>;
export type RealmHomeDiscussionDependencies = ContentBoardDependencies &
  Pick<BoardOpeningDependencies, 'realmParticipation'>;
type DiscussionObservation = {
  recent: RealmCommunityRecent | { state: 'unavailable' };
  current(): Promise<boolean>;
};
export type RealmHomeDiscussionReader = (realmId: string, context: ReadContext) => Promise<DiscussionObservation>;

const closed = { additionalProperties: false } as const;
export function RealmCommunityRecentSchema() {
  return memoizedValue(RealmCommunityRecentSchema, () =>
    t.Object(
      {
        state: t.Literal('current'),
        pinRevision: t.String({ pattern: '^(0|[1-9][0-9]{0,18})$' }),
        threads: t.Array(
          t.Object(
            {
              ...t.Pick(BoardOpeningCardSchema(), ['thread', 'target', 'comments', 'interaction', 'actions'])
                .properties,
              pinned: t.Boolean(),
            },
            closed,
          ),
          {
            maxItems: BOARD_RECENT_THREAD_LIMIT,
          },
        ),
        complete: t.Boolean(),
      },
      closed,
    ),
  );
}
