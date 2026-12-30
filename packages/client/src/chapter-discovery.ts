import type {
  ChapterQuery,
  ChapterFacetQuery,
  ChapterFacetPage,
  ChapterSearchPage,
  ChapterPreparing,
} from '@rezics/composition/chapter-discovery';
import type { KernelClient } from './index.ts';
export type {
  ChapterQuery,
  ExactChapterReading,
  ChapterFacetQuery,
  ChapterFacetPage,
  ChapterSearchPage,
  ChapterPreparing,
} from '@rezics/composition/chapter-discovery';

/** Retain the HTTP outcome for callers that can resume after a transient failure. */
export function requestChapterSearch(client: KernelClient, id: string, query: ChapterQuery, signal: AbortSignal) {
  return client
    .subjects({ id })
    .chapters.$search.post(query, { fetch: { signal, cache: 'no-store', redirect: 'manual' } });
}

export async function searchChapters(
  client: KernelClient,
  id: string,
  query: ChapterQuery,
  signal: AbortSignal,
): Promise<ChapterSearchPage | ChapterPreparing | null> {
  const result = await requestChapterSearch(client, id, query, signal);
  return result.data;
}

export async function chapterFacets(
  client: KernelClient,
  id: string,
  query: ChapterFacetQuery,
  signal: AbortSignal,
): Promise<ChapterFacetPage | ChapterPreparing | null> {
  const result = await client
    .subjects({ id })
    .chapters.$facets.post(query, { fetch: { signal, cache: 'no-store', redirect: 'manual' } });
  return result.data;
}
