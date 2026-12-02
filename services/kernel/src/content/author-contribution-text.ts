import { documentTextWithoutSpoilers, type DocumentSnapshot } from '@rezics/document';
import { routeOf } from '../route/route.ts';
import type { AccessClient } from '../request/access.ts';
import type { AuthorItemCandidate } from './author-item-candidates.ts';
import matchText from './author-contribution-text.sql';
import matchVisibleText from './author-contribution-visible-text.sql';

export type ContributionTextMatch = {
  itemId: string;
  postId: string;
  revisionId: string;
  opening: boolean;
  title: string | null;
  verifySpoilers: boolean;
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

/** A marked revision needs its viewer-readable body projected before literal matching. */
export async function matchVisibleContributionText(
  client: AccessClient,
  body: DocumentSnapshot,
  title: string | null,
  query: string,
): Promise<boolean> {
  const text = documentTextWithoutSpoilers(body);
  const row = await matchVisibleText.run(client, { text: title ? title + '\n' + text : text, query });
  return row?.matches === true;
}
