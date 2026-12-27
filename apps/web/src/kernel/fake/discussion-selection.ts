import {
  documentTextOutsideSpoilers,
  normalizeReplyText,
  visibleTextExcerpt,
  type DocumentSnapshot,
} from '@rezics/document';

type Post = { id: string; revisionId: string | null; body: DocumentSnapshot | null };
type Opening = { id: string; title: string | null; firstPost: Post };
type Publication = { id: string; publishedAt?: string; createdAt: string };

export function newestPublication(left: Publication, right: Publication) {
  return (
    (right.publishedAt ?? right.createdAt).localeCompare(left.publishedAt ?? left.createdAt) ||
    right.id.localeCompare(left.id)
  );
}

type Visit = {
  phrase: string;
  includeOpenings: boolean;
  cursor?: string;
  selection: {
    sort?: string;
    kind?: string;
    query?: string;
    questionsOnly?: 'yes';
    replyStatus?: string;
  };
};

export function exampleActivity(latest: { id: string; createdAt: string } | undefined, accepted = false) {
  if (!latest) return { replyStatus: 'no-replies' as const };
  return {
    replyStatus: accepted ? ('answered' as const) : ('unaccepted' as const),
    latestReply: { postId: latest.id, at: latest.createdAt },
  };
}

function match(post: Post, phrase: string) {
  for (const text of post.body ? documentTextOutsideSpoilers(post.body) : []) {
    const excerpt = visibleTextExcerpt(text, phrase);
    if (excerpt) return excerpt;
  }
}

/** The opening and replies come from the same admitted fixtures as their destinations. */
export async function searchExampleDiscussions<T extends Opening>(
  request: Request,
  discussions: readonly T[],
  replies: (thread: T, selection: Visit['selection']) => readonly Post[] | undefined,
  answersEnabled?: boolean,
  pin?: T,
) {
  const input = (await request.json()) as Visit;
  const phrase = normalizeReplyText(input.phrase).toLowerCase();
  const { selection } = input;
  if (answersEnabled === false && selection.replyStatus === 'answered') return { status: 400, code: 'invalid_request' };
  const openingQuery = normalizeReplyText(selection.query ?? '').toLowerCase();
  // Board sources are supplied newest first. A presence queue includes the pin in that order.
  const separatePin = pin && (!selection.replyStatus || selection.replyStatus === 'answered');
  const ordered = answersEnabled !== undefined && selection.sort === 'oldest' ? discussions.toReversed() : discussions;
  const source = pin && separatePin ? [pin, ...ordered.filter((item) => item.id !== pin.id)] : ordered;
  const candidates = source.flatMap((thread) => {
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
    if (!post.revisionId || (opening && !input.includeOpenings)) return [];
    const excerpt = (opening && visibleTextExcerpt(thread.title ?? '', phrase)) || match(post, phrase);
    if (!excerpt) return [];
    return [
      {
        threadId: thread.id,
        title: thread.title,
        kind: opening ? 'opening' : 'reply',
        postId: post.id,
        revisionId: post.revisionId,
        excerpt,
      },
    ];
  });
  return { status: 200, matches, coverage: 'current', nextCursor: end < candidates.length ? String(end) : null };
}
