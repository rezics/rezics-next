import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { createServerFn, type CustomFetch } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { workspaceAdmission } from '../session/reader';
import { personalRead, publicRead } from '../kernel/query';
import { kernelClient } from '../kernel/client';
import { requestLanguages } from '../kernel/languages';
import { readWithin } from '../kernel/read-deadline';
import { parseRetryAfterDeadline } from '../kernel/retry-after';
import { readRelease } from '../subject/definitions';
import { readScopedSearchReader } from './search-reader';
import { searchRequiresCurrentReader } from './scoped-search-lifetime';
import type { SearchLoaderDeps } from './search-params';
import { createSearchApplication, requestParams } from './search-application';
import type { SearchPageData, SearchRequestParams } from './search-query-contract';
import { validateSearchInput } from './search-query-input';
import { searchReadTimeout } from './search-read-timeout';
import { isBookCatalogueSearch } from './search-request';

/** Search composition captures the existing locale-scoped client provider once for every request path. */
export const searchApplication = createSearchApplication({
  createClient: kernelClient,
  readRelease,
  requestLanguages,
});

async function readPage(data: SearchRequestParams, request: Request, collectionVisit?: string): Promise<SearchPageData> {
  const requiresReader = searchRequiresCurrentReader(data);
  const reader = requiresReader ? await readScopedSearchReader(request) : undefined;
  if (requiresReader && (!reader || data.reader !== reader.owner))
    return { ...searchApplication.unavailablePage(requestParams(data)), recovery: { status: 'session' } };
  return searchApplication.read(data, {
    signal: request.signal,
    ...(reader ? { reader } : {}),
    ...(collectionVisit ? { collectionVisit } : {}),
  });
}

const readSearchWithLocale = createServerFn({ method: 'GET' })
  .validator(validateSearchInput)
  .handler(async ({ data }) => readPage(data, getRequest()));

// Keep the visit header and repeated full request out of the server function URL.
const readCollectionVisit = createServerFn({ method: 'POST' })
  .validator(validateSearchInput)
  .handler(async ({ data }): Promise<SearchPageData> => {
    const request = getRequest();
    const visit = request.headers.get('Search-Visit');
    if (
      data.panel ||
      data.kindCursor !== undefined ||
      data.resourceScope?.kind !== 'collection' ||
      !visit ||
      !/^[0-9a-f]{64}$/.test(visit)
    )
      return searchApplication.unavailablePage(requestParams(data));
    return readPage(data, request, visit);
  });

function readSearch({
  data,
  locale,
  signal,
  visitHeaders,
  fetchPage,
}: {
  visitHeaders: Record<string, string> | undefined;
  fetchPage: CustomFetch;
  data: Omit<SearchRequestParams, 'locale'>;
  locale: string;
  signal?: AbortSignal;
}): Promise<SearchPageData> {
  return readWithin(
    (requestSignal) => {
      const input = { data: { ...data, locale }, signal: requestSignal };
      if (visitHeaders) return readCollectionVisit({ ...input, headers: visitHeaders });
      return typeof window === 'undefined'
        ? readSearchWithLocale(input)
        : readSearchWithLocale({ ...input, fetch: fetchPage });
    },
    signal,
    searchReadTimeout,
  );
}

type SearchQueryKey = ReturnType<typeof searchApplication.queryKey>;

type SearchPresentation = Pick<SearchRequestParams, 'standalone' | 'deferBookFacets' | 'bookFamilyRecovery' | 'panel'>;

export function searchQueryOptions(
  locale: string,
  params: SearchLoaderDeps,
  reader?: string,
  queryKey:
    | SearchQueryKey
    | readonly [...SearchQueryKey, 'page', string, boolean]
    | readonly [...SearchQueryKey, 'editor' | 'preview'] = searchApplication.queryKey(locale, params, reader),
  presentation: SearchPresentation = {},
  visit?: () => string,
) {
  const scoped = searchRequiresCurrentReader(params);
  return queryOptions({
    ...(scoped ? personalRead : publicRead),
    staleTime: 0,
    gcTime: scoped ? 0 : 60_000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryKey,
    queryFn: ({ signal, client }) => readSearchResults(locale, params, reader, client, signal, presentation, visit),
  });
}

// Zero-delay replies may arrive in one browser clock tick. Each can authorize exactly one further check.
let progressReceipt = 0;

/** Background feed comparisons use the exact page request, without publishing it into an active window. */
export async function readSearchResults(
  locale: string,
  params: SearchLoaderDeps,
  reader: string | undefined,
  client: QueryClient,
  querySignal: AbortSignal,
  presentation: SearchPresentation = {},
  visit?: () => string,
) {
  const scoped = searchRequiresCurrentReader(params);
  const retired = new AbortController();
  const admission =
    typeof window !== 'undefined' && !isBookCatalogueSearch(params) ? workspaceAdmission(client, []) : undefined;
  const origin = admission?.read();
  const stop = admission?.subscribe(() => {
    if (admission.read() !== origin) retired.abort();
  });
  const signal = AbortSignal.any([querySignal, retired.signal]);
  let retryAt: number | undefined;
  try {
    const nonce = params.resourceScope?.kind === 'collection' && !presentation.panel ? visit?.() : undefined;
    // Resolve CSRF for this browser POST at dispatch. Web obtains the Kernel credential separately.
    const page = await readSearch({
      visitHeaders: nonce ? { ...admission?.headers(origin?.subject ?? null), 'Search-Visit': nonce } : undefined,
      // Web can refuse the GET before dispatch. Start's transport error drops the response headers.
      async fetchPage(input, init) {
        const response = await fetch(input, init);
        if (response.status === 429) retryAt = parseRetryAfterDeadline(response.headers.get('retry-after'), Date.now());
        return response;
      },
      locale,
      signal,
      data: {
        query: params.query,
        ...presentation,
        ...(params.syntax ? { syntax: params.syntax } : {}),
        kinds: params.kinds,
        languages: params.languages,
        filter: params.filter,
        ...(params.resourceScope ? { resourceScope: params.resourceScope } : {}),
        ...(params.ratingPopulation ? { ratingPopulation: params.ratingPopulation } : {}),
        ...(params.geo ? { geo: params.geo } : {}),
        ...(scoped && reader ? { reader } : {}),
        ...(params.ranges ? { ranges: params.ranges } : {}),
        ...(params.condition ? { condition: params.condition } : {}),
        ...(params.type ? { type: params.type } : {}),
        facetValues: params.facets,
        ...(params.cursor ? { cursor: params.cursor } : {}),
        ...(params.sort ? { sort: params.sort } : {}),
      },
    });
    signal.throwIfAborted();
    // Start the minimum delay here. The server's absolute clock can differ from this browser's.
    if (page.recovery?.status === 'collection-preparing')
      return {
        ...page,
        recovery: { ...page.recovery, receipt: ++progressReceipt, retryAt: Date.now() + page.recovery.delay },
      };
    return page;
  } catch (error) {
    if (querySignal.aborted) throw error;
    if (retired.signal.aborted) return searchApplication.unavailablePage(params);
    if (error instanceof Error && error.name === 'AbortError') throw error;
    const page = searchApplication.unavailablePage(params);
    if (retryAt !== undefined) page.recovery = { status: 'unavailable', retryAt };
    return page;
  } finally {
    stop?.();
  }
}

/** One native window of up to three results. Previews never continue or fill gaps. */
export function searchPreviewOptions(locale: string, request: SearchLoaderDeps, reader?: string) {
  return {
    ...searchQueryOptions(
      locale,
      request,
      reader,
      [...searchApplication.queryKey(locale, request, reader), 'preview'],
      { panel: 'preview' },
    ),
    gcTime: 0,
  };
}
