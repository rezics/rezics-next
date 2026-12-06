import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { DocumentSnapshot } from '@rezics/document';
import { documentExcerpt } from '../features/pages/document-excerpt';
import { isRecord } from '../features/pages/shared';
import { readPageAuthors, type PageAuthors } from '../identity/read';
import { isPlatformClosedError, isPlatformClosedProblem } from '../kernel/platform-closed';

const limit = 20;
const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type DiscussionSearch = { sort?: 'hot' | 'new'; cursor?: string };
type DiscussionRow = { id: string; title: string | null; authorId: string; createdAt: string; excerpt: string };
export type DiscussionPage =
  | {
      state: 'ready';
      pinnedThreads: DiscussionRow[];
      threads: DiscussionRow[];
      next: string | null;
      authors: PageAuthors;
      now: string;
    }
  | { state: 'closed' | 'expired' | 'unavailable' };

// Remove this narrow boundary once the generated client includes the publication-place endpoint.
type PublicationPlaceEndpoint = {
  'publication-places'(params: { placeId: string }): {
    threads: {
      get(options: {
        query: { kind: 'discussion'; sort: 'hot' | 'new'; limit: number; cursor?: string };
        fetch?: { signal: AbortSignal };
      }): Promise<{ status: number; data: unknown; error?: { value: unknown } }>;
    };
  };
};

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
  const body = value.firstPost.availability === 'available' ? value.firstPost.body : undefined;
  return {
    id: value.id,
    title: value.title,
    authorId: value.authorId,
    createdAt: value.createdAt,
    excerpt: isRecord(body) && isRecord(body.doc) ? documentExcerpt(body as unknown as DocumentSnapshot, 280).text : '',
  };
}

export async function readGlobalDiscussions(
  client: KernelClient,
  search: DiscussionSearch,
  signal?: AbortSignal,
): Promise<DiscussionPage> {
  try {
    const result = await (client as unknown as PublicationPlaceEndpoint)
      ['publication-places']({ placeId: PAGE_GLOBAL_CONTEXT })
      .threads.get({
        query: { ...search, sort: search.sort ?? 'new', kind: 'discussion', limit },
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
      data.pinnedThreads.length > limit ||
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
    return { state: 'ready', pinnedThreads, threads, next: data.next, authors, now: new Date().toISOString() };
  } catch (error) {
    signal?.throwIfAborted();
    return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}
