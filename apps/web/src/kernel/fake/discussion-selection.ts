import type { SelectionSearchPage } from '@rezics/client';
import {
  documentTextOutsideSpoilers,
  normalizeReplyText,
  visibleTextExcerpt,
  type DocumentSnapshot,
} from '@rezics/document';

type Post = { id: string; revisionId: string | null; body: DocumentSnapshot | null };
type Opening = { id: string; title: string | null; firstPost: Post };
type Visit = {
  phrase: string;
  includeOpenings: boolean;
  cursor?: string;
  selection: {
    sort?: string;
    kind?: string;
    query?: string;
    questionsOnly?: 'yes';
    questionStatus?: string;
  };
};

function match(post: Post, phrase: string) {
  for (const text of post.body ? documentTextOutsideSpoilers(post.body) : []) {
    const excerpt = visibleTextExcerpt(text, phrase);
    if (excerpt) return excerpt;
  }
}

export function exampleDiscussionHit(
  thread: Pick<Opening, 'id' | 'title'>,
  post: Post,
  opening: boolean,
  phrase: string,
): SelectionSearchPage['matches'][number] | undefined {
  if (!post.revisionId || !post.body) return;
  const excerpt = match(post, phrase);
  if (excerpt)
    return {
      threadId: thread.id,
      title: thread.title,
      kind: opening ? 'opening' : 'reply',
      postId: post.id,
      revisionId: post.revisionId,
      excerpt,
    };
  if (!opening || !thread.title) return;
  const text = visibleTextExcerpt(thread.title, phrase);
  if (text) return { kind: 'title', threadId: thread.id, title: thread.title, excerpt: text };
}

/** The opening and replies come from the same admitted fixtures as their destinations. */
export async function searchExampleDiscussions<T extends Opening>(
  request: Request,
  discussions: readonly T[],
  replies: (thread: T, selection: Visit['selection']) => readonly Post[] | undefined,
) {
  const input = (await request.json()) as Visit;
  const phrase = normalizeReplyText(input.phrase).toLowerCase();
  const { selection } = input;
  const openingQuery = normalizeReplyText(selection.query ?? '').toLowerCase();
  const candidates = discussions.flatMap((thread) => {
    if (openingQuery && !visibleTextExcerpt(thread.title ?? '', openingQuery) && !match(thread.firstPost, openingQuery))
      return [];
    const selected = replies(thread, selection);
    if (!selected) return [];
    return [thread.firstPost, ...selected].map((post) => ({ thread, post }));
  });
  const start = input.cursor ? Number(input.cursor) : 0;
  if (!Number.isInteger(start) || start < 0 || start > candidates.length)
    return { status: 400, code: 'invalid_cursor' };
  // Exercise a short window before a later reply, even when the first window contains no match.
  const end = start + 8;
  const matches = candidates.slice(start, end).flatMap(({ thread, post }) => {
    const opening = thread.firstPost.id === post.id;
    if (opening && !input.includeOpenings) return [];
    const hit = exampleDiscussionHit(thread, post, opening, phrase);
    return hit ? [hit] : [];
  });
  return { status: 200, matches, coverage: 'current', nextCursor: end < candidates.length ? String(end) : null };
}
