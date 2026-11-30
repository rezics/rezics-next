import { diagnoseText, readTextDiagnostic } from '../../../../packages/search-text/src/index.ts';
import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { parseDiscoveryPage, parseLegacySearchPage, type DiscoveryState, type LegacySearchPage } from './discovery';
import type { FacetState } from './refinement/request';
import type { SearchPageData } from './search-query-contract';
import type { SearchLoaderDeps } from './search-params';
import { narrowSearchRetryAt } from './search-recovery-retry';
import {
  searchRecoveryFromResponse,
  type SearchRecoveryState,
  type SearchWireResponse,
} from './search-response-status';

export {
  searchRecoveryFromResponse,
  suggestionFailureFromSearchRecovery,
  type SearchRecoveryState,
  type SearchWireResponse,
  type SuggestionRecoveryFailure,
} from './search-response-status';

export { narrowSearchRetryAt, searchRetryAt } from './search-recovery-retry';

type Request = NonNullable<Parameters<KernelClient['subjects']['$search']['post']>[0]>;
export type SearchOutcome = {
  recovery: SearchRecoveryState;
  discovery?: DiscoveryState;
  result?: LegacySearchPage;
};

/** Ready binds to a parsed current-generation page, never a reconstructed empty success. */
export function nativeSearchObservation(outcome: SearchOutcome): object | undefined {
  if (outcome.discovery?.status === 'ready') return outcome.discovery.page;
  return outcome.result;
}

export function nativeSearchCheckpoint(outcome: SearchOutcome): string | undefined {
  if (outcome.discovery?.status === 'ready') return outcome.discovery.page.as_of;
  return outcome.result?.as_of;
}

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
  request: Request,
  send: (request: Request) => Promise<SearchWireResponse>,
  signal?: AbortSignal,
  responseFormat: 'request' | 'subjects' = 'request',
): Promise<SearchOutcome> {
  const submittedText = request.text;
  try {
    signal?.throwIfAborted();
    const response = await send(request);
    signal?.throwIfAborted();
    if (response.error || response.status !== 200) {
      const recovery = searchRecoveryFromResponse(response, Date.now(), request.cursor);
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
    if (responseFormat === 'request' && request.representation === 'discovery-v1') {
      const page = parseDiscoveryPage(response.data);
      if (page && request.cursor && page.hits.length === 0 && page.next === null)
        return { recovery: { status: 'exhausted', asOf: page.as_of } };
      if (page && page.hits.length === 0 && page.next !== null)
        return { recovery: { status: 'sparse', asOf: page.as_of } };
      if (page && usefulPage(page.hits.length, page.next, request.cursor))
        return { recovery: { status: 'ready' }, discovery: { status: 'ready', page } };
    } else {
      const result = parseLegacySearchPage(response.data);
      if (result && request.cursor && result.subjects.length === 0 && result.next === null)
        return { recovery: { status: 'exhausted', asOf: result.as_of } };
      if (result && result.subjects.length === 0 && result.next !== null)
        return { recovery: { status: 'sparse', asOf: result.as_of } };
      if (result && usefulPage(result.subjects.length, result.next, request.cursor))
        return { recovery: { status: 'ready' }, result };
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

function usefulPage(length: number, next: string | null, cursor: string | undefined): boolean {
  return next === null || (length > 0 && next.length > 0 && next.length <= 4864 && next !== cursor);
}

/** Anonymous Search and its advanced facets have separate platform gates. */
export function facetSearchInvalidation(
  state: FacetState | undefined,
  mode: 'public-anonymous' | 'personal' = 'personal',
): SearchRecoveryState | undefined {
  if (!state || state.status === 'ready' || ![401, 403, 409].includes(state.httpStatus ?? 0)) return;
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
