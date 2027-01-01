import { parseFilter, readGameGenreFilter } from '@rezics/filter';
import { diagnoseText, readTextDiagnostic, type TextDiagnostic } from '../../../../packages/search-text/src/index.ts';
import type { SearchPageRequest } from './search-request';
import { isPlatformClosedError } from '../kernel/platform-closed';
import {
  parseDiscoveryPage,
  parseCatalogueSearchPage,
  type DiscoveryState,
  type CatalogueSearchPage,
} from './discovery';
import { facetProblem, type FacetState } from './refinement/request';
import type { SearchPageData } from './search-query-contract';
import type { SearchLoaderDeps } from './search-params';
import { parseRetryAfterDeadline } from '../kernel/retry-after';

export type SearchWireResponse = {
  status: number;
  data?: unknown;
  error?: unknown;
  response?: { headers: Headers };
};
export type SearchRecoveryState =
  | { status: 'ready' }
  | { status: 'collection-preparing'; mode: 'owner' | 'visitor'; retryAt: number; delay: number; receipt?: number }
  | { status: 'collection-order-unsupported'; collectionId: string }
  | { status: 'sparse' | 'exhausted'; asOf?: string; next?: string }
  | {
      status:
        | 'loading'
        | 'invalid'
        | 'invalid-cursor'
        | 'session'
        | 'closed'
        | 'denied'
        | 'restart'
        | 'index-not-ready'
        | 'source-not-ready'
        | 'unavailable';
      problem?: NonNullable<ReturnType<typeof facetProblem>>;
      retryAt?: number;
      delay?: number;
      receipt?: number;
      textError?: { query: string; diagnostic: TextDiagnostic };
    };
export type SearchOutcome = {
  recovery: SearchRecoveryState;
  discovery?: DiscoveryState;
  result?: CatalogueSearchPage;
  bookDisclosureChecked?: true;
  facetPreview?: unknown;
};

export type SuggestionRecoveryFailure =
  | 'error'
  | 'unavailable'
  | 'preparing'
  | 'closed'
  | 'restart'
  | 'invalid'
  | 'credentials';

/** Typeahead consumes the same native families as Search; unexpected 2xx bodies stay local errors. */
export function suggestionFailureFromSearchRecovery(
  recovery: SearchRecoveryState,
  status: number,
): SuggestionRecoveryFailure {
  switch (recovery.status) {
    case 'session':
      return 'credentials';
    case 'closed':
      return 'closed';
    case 'restart':
      return 'restart';
    case 'invalid':
    case 'invalid-cursor':
      return 'invalid';
    case 'collection-preparing':
    case 'index-not-ready':
    case 'source-not-ready':
      return 'preparing';
    case 'denied':
      return 'unavailable';
    default:
      return status >= 500 || status === 403 || status === 404 ? 'unavailable' : 'error';
  }
}

/** Ready binds to a parsed current-generation page, never a reconstructed empty success. */
export function nativeSearchObservation(outcome: SearchOutcome): object | undefined {
  if (outcome.discovery?.status === 'ready') return outcome.discovery.page;
  return outcome.result;
}

export function nativeSearchCheckpoint(outcome: SearchOutcome): string | undefined {
  if (outcome.discovery?.status === 'ready') return outcome.discovery.page.as_of;
  return outcome.result?.as_of;
}

/** Keep HTTP admission, credentials, current authority and dependency failures distinct. */
export function searchRecoveryFromResponse(
  response: SearchWireResponse,
  now = Date.now(),
  cursor?: string,
): SearchRecoveryState {
  const problem = facetProblem(response.error ?? response.data);
  const code = problem?.code;
  const status: Exclude<SearchRecoveryState['status'], 'ready'> =
    response.status === 401
      ? 'session'
      : response.status === 403 || response.status === 404
        ? code === 'platform_closed'
          ? 'closed'
          : 'denied'
        : response.status === 409
          ? 'restart'
          : response.status === 422
            ? 'invalid'
            : response.status === 400
              ? problem?.errors?.some(
                  ({ pointer }) =>
                    pointer === '/cursor' ||
                    pointer.startsWith('/cursor/') ||
                    pointer === '/kindPage/cursor' ||
                    pointer.startsWith('/kindPage/cursor/'),
                ) ||
                (cursor !== undefined && !problem?.errors?.length)
                ? 'invalid-cursor'
                : 'invalid'
              : response.status === 503 && code === 'index_not_ready'
                ? 'index-not-ready'
                : response.status === 503 && code === 'semantic_not_ready'
                  ? 'source-not-ready'
                  : 'unavailable';
  const retryAt = parseRetryAfterDeadline(response.response?.headers.get('retry-after') ?? null, now);
  return { status, ...(problem ? { problem } : {}), ...(retryAt !== undefined ? { retryAt } : {}) };
}

// Separate two fresh replies in the same clock tick, including through query structural sharing.
let progressReceipt = 0;

export function receiveSearchRecovery(state: SearchRecoveryState, allowIndexChecks: boolean): SearchRecoveryState {
  // Start minimum delays at receipt. The server's absolute clock can differ from this browser's.
  if (state.status === 'collection-preparing')
    return { ...state, receipt: ++progressReceipt, retryAt: Date.now() + state.delay };
  if (
    allowIndexChecks &&
    (state.status === 'index-not-ready' || state.status === 'source-not-ready') &&
    state.retryAt !== undefined
  )
    return {
      ...state,
      receipt: ++progressReceipt,
      retryAt: state.delay === undefined ? state.retryAt : Date.now() + state.delay,
    };
  return state;
}

export function searchPreparing(state: SearchRecoveryState | undefined) {
  return (
    state?.status === 'collection-preparing' ||
    ((state?.status === 'index-not-ready' || state?.status === 'source-not-ready') && state.receipt !== undefined)
  );
}

/** Keep the later deadline when Search narrows a read within the same owner. */
export function narrowSearchRetryAt(existing: number | undefined, incoming: number | undefined): number | undefined {
  if (existing === undefined) return incoming;
  if (incoming === undefined) return existing;
  return Math.max(existing, incoming);
}

/** A later native Retry-After replaces only a shorter wait on the same recovery owner. */
export function retainSearchRetryAt<T extends { retryAt?: number }>(current: T | undefined, next: T): T {
  const retryAt = narrowSearchRetryAt(current?.retryAt, next.retryAt);
  if (retryAt === undefined) {
    const { retryAt: _retryAt, ...rest } = next;
    return rest as T;
  }
  return { ...next, retryAt };
}

/** Exactly one existing SDK request per read. A restart always needs an explicit reader action. */
export async function readSearchOutcome(
  request: SearchPageRequest,
  send: (request: SearchPageRequest) => Promise<SearchWireResponse>,
  signal?: AbortSignal,
  preparation?: { owner: boolean; visitor: boolean },
): Promise<SearchOutcome> {
  const submittedText = request.text;
  try {
    signal?.throwIfAborted();
    const response = await send(request);
    signal?.throwIfAborted();
    if (response.error || response.status !== 200) {
      const now = Date.now();
      const recovery = searchRecoveryFromResponse(response, now, request.cursor);
      if (
        (recovery.status === 'index-not-ready' || recovery.status === 'source-not-ready') &&
        recovery.retryAt !== undefined
      )
        recovery.delay = Math.max(0, recovery.retryAt - now);
      const headers = response.response?.headers;
      if (
        preparation &&
        recovery.status === 'index-not-ready' &&
        recovery.retryAt !== undefined &&
        headers &&
        /^\d+$/.test(headers.get('retry-after') ?? '')
      ) {
        const marker = headers.get('search-preparation');
        if (preparation.owner && marker === 'collection') {
          const delay = Math.max(1000, recovery.retryAt - now);
          return { recovery: { status: 'collection-preparing', mode: 'owner', retryAt: now + delay, delay } };
        }
        if (preparation.visitor && marker === 'visitor') {
          const cache = headers
            .get('cache-control')
            ?.toLowerCase()
            .split(/\s*,\s*/);
          if (cache?.includes('private') && cache.includes('no-store') && !cache.includes('public')) {
            const delay = recovery.retryAt - now;
            return { recovery: { status: 'collection-preparing', mode: 'visitor', retryAt: now + delay, delay } };
          }
        }
      }
      const raw = response.error ?? response.data;
      const body = raw && typeof raw === 'object' && 'value' in raw ? raw.value : raw;
      const diagnostic = readTextDiagnostic(
        body && typeof body === 'object' && 'textDiagnostic' in body ? body.textDiagnostic : undefined,
      );
      if (
        response.status === 422 &&
        recovery.status === 'invalid' &&
        recovery.problem?.code === 'unsupported_query' &&
        recovery.problem.errors?.some(({ pointer }) => pointer === '/text') &&
        typeof submittedText === 'string' &&
        diagnostic &&
        JSON.stringify(diagnoseText(submittedText, 'literal')) === JSON.stringify(diagnostic)
      ) {
        recovery.textError = { query: submittedText, diagnostic };
      }
      return { recovery };
    }
    const rawPage = response.data;
    const wrapped = rawPage && typeof rawPage === 'object' && 'facetPreview' in rawPage ? rawPage : undefined;
    const { facetPreview, ...unwrapped } = wrapped ?? {};
    const pageBody = wrapped ? unwrapped : rawPage;
    const preview = wrapped ? { facetPreview } : {};
    if (request.representation === 'discovery-v1') {
      const page = parseDiscoveryPage(pageBody);
      if (page && request.cursor && page.hits.length === 0 && page.next === null)
        return { recovery: { status: 'exhausted', asOf: page.as_of } };
      if (page && page.hits.length === 0 && page.next !== null)
        return {
          recovery: {
            status: 'sparse',
            asOf: page.as_of,
            ...(usableContinuation(page.next, request.cursor) && { next: page.next }),
          },
        };
      if (page && usefulPage(page.hits.length, page.next, request.cursor)) {
        const checked =
          pageBody &&
          typeof pageBody === 'object' &&
          'bookDisclosureChecked' in pageBody &&
          pageBody.bookDisclosureChecked === true;
        return {
          recovery: { status: 'ready' },
          discovery: { status: 'ready', page },
          ...(checked ? { bookDisclosureChecked: true as const } : {}),
          ...preview,
        };
      }
    } else {
      const result = parseCatalogueSearchPage(pageBody);
      if (result && request.cursor && result.subjects.length === 0 && result.next === null)
        return { recovery: { status: 'exhausted', asOf: result.as_of } };
      if (result && result.subjects.length === 0 && result.next !== null) {
        // Game release membership is checked after the bounded native window, so an empty page can advance.
        if (
          request.filter &&
          typeof request.filter === 'object' &&
          'saved' in request.filter &&
          usableContinuation(result.next, request.cursor)
        ) {
          const parsed = parseFilter(request.filter);
          const genre = 'saved' in parsed && readGameGenreFilter(parsed);
          if (genre === 'releases' || genre === 'before-2000') return { recovery: { status: 'ready' }, result };
        }
        return {
          recovery: {
            status: 'sparse',
            asOf: result.as_of,
            ...(usableContinuation(result.next, request.cursor) && { next: result.next }),
          },
        };
      }
      if (result && usefulPage(result.subjects.length, result.next, request.cursor))
        return { recovery: { status: 'ready' }, result, ...preview };
    }
    return { recovery: { status: 'unavailable' } };
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof Error && error.name === 'AbortError') throw error;
    return {
      recovery: isPlatformClosedError(error)
        ? searchRecoveryFromResponse({ status: error.status, error: error.problem })
        : { status: 'unavailable' },
    };
  }
}

/** A failed BFF transport retains the URL draft even when no metadata response reached the browser. */
export function searchUnavailablePage(
  state: SearchLoaderDeps,
  metadata?: SearchPageData['conditionMetadata'],
): SearchPageData {
  return {
    queryState: state,
    ...(metadata ? { conditionMetadata: metadata } : {}),
    ...(state.condition ? { condition: state.condition } : {}),
    ...(state.ranges ? { ranges: state.ranges } : {}),
    ...(state.type ? { type: state.type } : {}),
    recovery: { status: 'unavailable' },
    hitTypes: {},
    yearProperties: [],
    typeChoices: [],
    groups: [],
    selectedFacets: state.facets,
    selectedFacetLabels: {},
    facetsAvailable: false,
    facetRetry: false,
    facetIndexNotReady: false,
    staleCursorRestarted: false,
    sort: state.sort ?? 'relevance',
  };
}

function usableContinuation(next: string, cursor: string | undefined) {
  return next.length > 0 && next.length <= 4864 && next !== cursor;
}

function usefulPage(length: number, next: string | null, cursor: string | undefined): boolean {
  return next === null || (length > 0 && usableContinuation(next, cursor));
}

/** Checked Book results own their ranked cursor. Other public results can have a separate advanced gate. */
export function facetSearchInvalidation(
  state: FacetState | undefined,
  mode: 'public-anonymous' | 'personal' | 'checked-book' = 'personal',
): SearchRecoveryState | undefined {
  if (!state || state.status === 'ready' || ![401, 403, 409].includes(state.httpStatus ?? 0)) return;
  if (mode === 'checked-book' && state.httpStatus === 409) return;
  const recovery = searchRecoveryFromResponse({
    status: state.httpStatus!,
    error: state.problem ?? { code: state.code },
  });
  if (mode === 'public-anonymous' && recovery.status === 'closed') return;
  return recovery;
}

/** Never keep protected rows, kind labels or facet pages behind a recovery message or a pending read. */
export function searchPageForRecovery(data: SearchPageData, recovery = data.recovery): SearchPageData {
  if (!recovery || recovery.status === 'ready') return data;
  const {
    result: _result,
    discovery: _discovery,
    refinement: _refinement,
    resourceLanguage: _resourceLanguage,
    problem: _problem,
    ...retained
  } = data;
  return {
    ...retained,
    recovery,
    ...('problem' in recovery && recovery.problem ? { problem: recovery.problem } : {}),
    hitTypes: {},
    typeChoices: [],
    groups: [],
    selectedFacetLabels: {},
    facetRetry: false,
  };
}
