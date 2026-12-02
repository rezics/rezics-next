import type { AccessClient } from '../request/access.ts';
import type { AuthorItemCursorKey } from './author-item-cursor.ts';
import threadPage from './author-item-threads.sql';
import postPage from './author-item-posts.sql';

export type AuthorItemCandidate = AuthorItemCursorKey & { threadId: string };

/** Use the Content-owned exact-author keyset for public profiles and their Search consumer. */
export async function readAuthorItemCandidates(
  client: AccessClient,
  input: {
    route: number;
    accountId: string;
    list: 'threads' | 'posts';
    kind: 'discussion' | 'review' | null;
    after: AuthorItemCursorKey | null;
    limit: number;
  },
): Promise<AuthorItemCandidate[]> {
  const { route, accountId, list, kind, after, limit } = input;
  const parameters = {
    route,
    author_account_id: accountId,
    kind,
    has_after: after !== null,
    after_at: after?.createdAt ?? 'infinity',
    after_item_id: after?.itemId ?? '00000000-0000-0000-0000-000000000000',
    limit,
  };
  const page = list === 'threads' ? threadPage : postPage;
  const rows = await client.query<(typeof threadPage)['~reylo']['element']>(
    page.sql,
    page.params.map((name) => parameters[name as keyof typeof parameters]),
  );
  return rows.rows.map((row) => ({ itemId: row.item_id, threadId: row.thread_id, createdAt: row.created_at! }));
}
