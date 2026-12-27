import { routeOf } from '../route/route.ts';
import type { AccessClient } from '../request/access.ts';
import type { AuthorItemCandidate } from './author-item-candidates.ts';
import matchText from './author-contribution-text.sql';

export type ContributionTextMatch = {
  itemId: string;
  postId: string;
  revisionId: string;
  opening: boolean;
  title: string | null;
};

/** Native Content text predicate over a bounded locator set. This supplies no display or Access authority. */
export async function matchAuthorContributionText(
  client: AccessClient,
  candidates: readonly AuthorItemCandidate[],
  input: { accountId: string; query: string; view: 'posts' | 'comments' | 'discussion' },
): Promise<Map<string, ContributionTextMatch>> {
  const matches = new Map<string, ContributionTextMatch>();
  if (candidates.length === 0) return matches;
  const parameters = {
    keys: JSON.stringify(
      candidates.map(({ itemId, threadId }) => ({
        route: routeOf(threadId),
        item_id: itemId,
        thread_id: threadId,
        post_id: input.view === 'comments' ? itemId : null,
      })),
    ),
    author_id: input.accountId,
    query: input.query,
    reply_only: input.view === 'comments',
  };
  const rows = await client.query<ContributionTextMatch>(
    matchText.sql,
    matchText.params.map((name) => parameters[name as keyof typeof parameters]),
  );
  for (const row of rows.rows) matches.set(row.itemId, row);
  return matches;
}
