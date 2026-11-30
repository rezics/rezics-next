import type { TextDiagnostic } from '../../../../packages/search-text/src/index.ts';
import { facetProblem } from './refinement/request';
import { searchRetryAt } from './search-recovery-retry';

export type SearchWireResponse = {
  status: number;
  data?: unknown;
  error?: unknown;
  response?: { headers: Headers };
};
export type SearchRecoveryState =
  | { status: 'ready' }
  | { status: 'sparse' | 'exhausted'; asOf?: string }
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
      textError?: { query: string; diagnostic: TextDiagnostic };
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
    case 'index-not-ready':
    case 'source-not-ready':
      return 'preparing';
    case 'denied':
      return 'unavailable';
    default:
      return status >= 500 || status === 403 || status === 404 ? 'unavailable' : 'error';
  }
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
  const retryAt = searchRetryAt(response.response?.headers.get('retry-after') ?? null, now);
  return { status, ...(problem ? { problem } : {}), ...(retryAt !== undefined ? { retryAt } : {}) };
}

/** A later native Retry-After replaces only a shorter wait on the same recovery owner. */
