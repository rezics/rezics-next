import type { SelectionSearchPage } from '@rezics/client';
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

function subjectWindow<T>({ entries, prefix }: { entries: { thread: T }[]; prefix: string }, sort: string) {
  // The search transport only accepts URL-safe cursor characters, unlike the feed.
  return { threads: entries.map(({ thread }) => thread), prefix: 'search_' + sort + '_' + prefix.replaceAll(':', '_') };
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
  discussions: readonly T[] | ((params: URLSearchParams, kind: string) => { entries: { thread: T }[]; prefix: string }),
  replies: (thread: T, selection: Visit['selection']) => readonly Post[] | undefined,
  answersEnabled?: boolean,
  pin?: T,
) {
  const input = (await request.json()) as Visit;
  const phrase = normalizeReplyText(input.phrase).toLowerCase();
  const { selection } = input;
  if (answersEnabled === false && selection.replyStatus === 'answered') return { status: 400, code: 'invalid_request' };
  const openingQuery = normalizeReplyText(selection.query ?? '').toLowerCase();
  // Keep the selected order in the cursor while walking stable publication keys.
  const sort = selection.sort ?? 'newest';
  const params = new URLSearchParams({ sort: sort === 'oldest' ? 'oldest' : 'newest' });
  if (selection.replyStatus) params.set('replyStatus', selection.replyStatus);
  // Board fixtures supply newest first. A Subject window already has its publication order.
  const { threads, prefix } =
    typeof discussions === 'function'
      ? subjectWindow(discussions(params, selection.kind ?? 'all'), sort)
      : {
          threads: answersEnabled !== undefined && sort === 'oldest' ? discussions.toReversed() : discussions,
          prefix: '',
        };
  const source =
    pin && (!selection.replyStatus || selection.replyStatus === 'answered')
      ? [pin, ...threads.filter((item) => item.id !== pin.id)]
      : threads;
  const candidates = source.flatMap((thread) => {
    if (openingQuery && !visibleTextExcerpt(thread.title ?? '', openingQuery) && !match(thread.firstPost, openingQuery))
      return [];
    const selected = replies(thread, selection);
    if (!selected) return [];
    return [thread.firstPost, ...selected].map((post) => ({ thread, post }));
  });
  const start = input.cursor ? (input.cursor.startsWith(prefix) ? Number(input.cursor.slice(prefix.length)) : NaN) : 0;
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
  return { status: 200, matches, coverage: 'current', nextCursor: end < candidates.length ? prefix + end : null };
}
