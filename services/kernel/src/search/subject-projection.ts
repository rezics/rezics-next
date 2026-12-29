import type { Pool } from 'pg';
import { relayConcurrencyForPool, startRelays } from '../events/relays.ts';
import { subjectConsumer } from './consumer-name.ts';
import { createSubjectIndexer } from './indexer.ts';
import { subjectIndexName } from './indices.ts';
import type { OpenSearch, SearchQuery, SearchRequestOptions } from './opensearch.ts';
import { outsideSearchTurn, searchForTurn } from './search-turn.ts';
import type { SubjectListingSource, SubjectSource } from './source.ts';
import { RELATION_SUBJECT_BUDGET } from './subject-placement.ts';
import { createSearchWriterGuard } from './writer-guard.ts';

/** Bind native requests to the lifetime that owns the runner and its relays. */
export function runnerSearch(search: OpenSearch, signal: AbortSignal): OpenSearch {
  const combined = (requestSignal?: AbortSignal) => (requestSignal ? AbortSignal.any([signal, requestSignal]) : signal);
  return {
    ...(search.bookRankTerms && { bookRankTerms: true }),
    request<T>(
      method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD',
      path: string,
      body?: unknown,
      options?: SearchRequestOptions,
    ) {
      return searchForTurn(search).request<T>(method, path, body, { ...options, signal: combined(options?.signal) });
    },
    bulk<T>(lines: readonly unknown[], options?: { query?: SearchQuery; timeoutMs?: number; signal?: AbortSignal }) {
      return searchForTurn(search).bulk<T>(lines, { ...options, signal: combined(options?.signal) });
    },
    ...(search.bulkRaw
      ? {
          bulkRaw<T>(body: string, options?: { query?: SearchQuery; timeoutMs?: number; signal?: AbortSignal }) {
            return searchForTurn(search).bulkRaw!<T>(body, { ...options, signal: combined(options?.signal) });
          },
        }
      : {}),
    ...(search.verifyRefreshedSource
      ? {
          verifyRefreshedSource: (
            ...[expected, options]: Parameters<NonNullable<OpenSearch['verifyRefreshedSource']>>
          ) =>
            searchForTurn(search).verifyRefreshedSource!(expected, { ...options, signal: combined(options?.signal) }),
        }
      : {}),
  };
}

// Each home releases PostgreSQL before waiting for its refresh-visible bulk receipt.
export const REFRESH_VISIBLE_RELAY_HOMES = 16;

// A single factory supplies both placements. Each relay and its guard retain
// the same pool, source, generation, recovery enrollment and writer lifetime.
export function nativeSubjectProjection(
  options: { pool: Pool; source: SubjectSource; listing: SubjectListingSource; prefix: string },
  search: OpenSearch,
  generation: number,
  wakeCatalogue: ((index: string) => void | Promise<void>) | undefined,
  durableReady: boolean,
) {
  const { pool, source, listing, prefix } = options;
  const owner = {
    pool,
    source,
    listing,
    search,
    index: subjectIndexName(prefix, generation),
    consumer: subjectConsumer(prefix, generation),
  };
  return createSubjectIndexer({
    ...owner,
    ...(wakeCatalogue && { wakeCatalogue }),
    writer: createSearchWriterGuard({
      ...owner,
      recoverRelayEnrollment: true,
      ...(durableReady && { retainRelayReady: true }),
    }),
  });
}

export function startPlacedSubjectRelays(
  pool: Pool,
  relays: ReturnType<typeof nativeSubjectProjection>[],
  paused: boolean,
) {
  return outsideSearchTurn(() =>
    startRelays(pool, relays, {
      paused,
      concurrency: relayConcurrencyForPool(pool, REFRESH_VISIBLE_RELAY_HOMES),
      ...RELATION_SUBJECT_BUDGET.subject,
    }),
  );
}
