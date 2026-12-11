import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { checkDocument } from '@rezics/document';
import { receiveBoardQuestions, type BoardQuestion } from './board-question-status';
import { documentExcerpt } from '../features/pages/document-excerpt';
import { isRecord } from '../features/pages/shared';
import { readPageAuthors, type PageAuthors } from '../identity/read';
import { isPlatformClosedError, isPlatformClosedProblem } from '../kernel/platform-closed';

const limit = 20;
const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type DiscussionSearch = { sort?: 'hot' | 'new'; cursor?: string };
type DiscussionRow = {
  id: string;
  title: string | null;
  authorId: string;
  createdAt: string;
  excerpt: string;
  revisionId?: string;
};
export type DiscussionPage =
  | {
      state: 'ready';
      pinnedThreads: DiscussionRow[];
      threads: DiscussionRow[];
      next: string | null;
      authors: PageAuthors;
      now: string;
      questions: BoardQuestion[];
      rankRefreshedAt: string | null;
    }
  | { state: 'closed' | 'expired' | 'unavailable' };

export function discussionWindowHref(locale: string, search: DiscussionSearch): string {
  const params = new URLSearchParams();
  if (search.sort) params.set('sort', search.sort);
  if (search.cursor) params.set('cursor', search.cursor);
  return `/${locale}/discussions${params.size ? `?${params}` : ''}`;
}

export function discussionSearch(search: Record<string, unknown>): DiscussionSearch {
  return {
    ...(search.sort === 'new' || search.sort === 'hot' ? { sort: search.sort } : {}),
    ...(typeof search.cursor === 'string' && search.cursor.length > 0 && search.cursor.length <= 4096
      ? { cursor: search.cursor }
      : {}),
  };
}

function projectDiscussion(value: unknown): DiscussionRow {
  if (
    !isRecord(value) ||
    value.placeId !== PAGE_GLOBAL_CONTEXT ||
    value.kind !== 'discussion' ||
    typeof value.id !== 'string' ||
    !id.test(value.id) ||
    typeof value.authorId !== 'string' ||
    !id.test(value.authorId) ||
    typeof value.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    (value.title !== null && (typeof value.title !== 'string' || value.title.length > 1024)) ||
    !isRecord(value.firstPost)
  )
    throw new TypeError('Invalid Global discussion');
  const available = value.firstPost.availability === 'available';
  const body = available ? value.firstPost.body : undefined;
  const revisionId = value.firstPost.revisionId;
  return {
    id: value.id,
    title: value.title,
    authorId: value.authorId,
    createdAt: value.createdAt,
    ...(available && typeof revisionId === 'string' && id.test(revisionId) ? { revisionId } : {}),
    excerpt: checkDocument(body) ? documentExcerpt(body, 280).text : '',
  };
}

export async function readGlobalDiscussions(
  client: KernelClient,
  search: DiscussionSearch,
  signal?: AbortSignal,
): Promise<DiscussionPage> {
  try {
    const result = await client['publication-places']({ placeId: PAGE_GLOBAL_CONTEXT }).threads.get({
      query: { ...search, sort: search.sort === 'hot' ? 'hot' : 'newest', kind: 'discussion', limit },
      ...(signal ? { fetch: { signal } } : {}),
    });
    signal?.throwIfAborted();
    if (result.error) {
      if (isPlatformClosedProblem(result.status, result.error.value)) return { state: 'closed' };
      if (result.status === 400 && isRecord(result.error.value) && result.error.value.code === 'invalid_cursor')
        return { state: 'expired' };
      return { state: 'unavailable' };
    }
    const data = result.data;
    if (
      result.status !== 200 ||
      !isRecord(data) ||
      data.placeId !== PAGE_GLOBAL_CONTEXT ||
      !Array.isArray(data.pinnedThreads) ||
      data.pinnedThreads.length > 5 ||
      !Array.isArray(data.threads) ||
      data.threads.length > limit ||
      (data.next !== null && (typeof data.next !== 'string' || data.next.length === 0 || data.next.length > 4096))
    )
      return { state: 'unavailable' };

    const seen = new Set<string>();
    const unique = (row: DiscussionRow) => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    };
    const pinnedThreads = data.pinnedThreads.map(projectDiscussion).filter(unique);
    const threads = data.threads.map(projectDiscussion).filter(unique);
    const authors = await readPageAuthors(
      client,
      [...pinnedThreads, ...threads].map((row) => row.authorId),
      signal,
    );
    const questions = receiveBoardQuestions(data.questions, seen) ?? [];
    const rankRefreshedAt =
      search.sort === 'hot' &&
      typeof data.rankRefreshedAt === 'string' &&
      Number.isFinite(Date.parse(data.rankRefreshedAt))
        ? data.rankRefreshedAt
        : null;
    return {
      state: 'ready',
      pinnedThreads,
      threads,
      questions,
      rankRefreshedAt,
      next: data.next,
      authors,
      now: new Date().toISOString(),
    };
  } catch (error) {
    signal?.throwIfAborted();
    return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}
