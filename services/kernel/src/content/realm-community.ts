import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { BOARD_RECENT_THREAD_LIMIT, type ContentBoardDependencies } from './boards.ts';
import type { BoardOpeningCard } from './board-page.ts';
import { contentRealmApplication } from './adapters/realm-binding.ts';
import type { BoardRecord, ReadContext } from './model.ts';
import { BoardOpeningCardSchema } from './schemas.ts';

export type RealmCommunityThread = Pick<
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

/** Native compatibility entry; the installed application owns orchestration. */
export function observeRealmCommunity(
  deps: ContentBoardDependencies,
  boards: readonly BoardRecord[],
  context: ReadContext,
) {
  return contentRealmApplication().community.observe(deps, boards, context);
}
