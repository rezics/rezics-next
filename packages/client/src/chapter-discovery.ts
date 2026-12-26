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
  ChapterFacetQuery,
  ChapterFacetPage,
  ChapterSearchPage,
  ChapterPreparing,
} from '@rezics/composition/chapter-discovery';

export async function searchChapters(
  client: KernelClient,
  id: string,
  query: ChapterQuery,
  signal: AbortSignal,
): Promise<ChapterSearchPage | ChapterPreparing | null> {
  const result = await client
    .subjects({ id })
    .chapters.$search.post(query, { fetch: { signal, cache: 'no-store', redirect: 'manual' } });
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

type ChapterRead<Input, Page> = {
  post: {
    body: Input;
    params: { id: string };
    query: unknown;
    headers: unknown;
    response: {
      200: Page;
      202: ChapterPreparing;
      400: unknown;
      401: unknown;
      403: unknown;
      404: unknown;
      422: unknown;
      503: unknown;
    };
    error: never;
  };
};
export type ChapterDiscoveryRoutes = {
  ':id': {
    chapters: {
      $search: ChapterRead<ChapterQuery, ChapterSearchPage>;
      $facets: ChapterRead<ChapterFacetQuery, ChapterFacetPage>;
    };
  };
};
