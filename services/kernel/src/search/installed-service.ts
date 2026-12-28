import type { Pool } from 'pg';
import type { OpenSearch } from './opensearch.ts';
import { claimCataloguePage } from './http/catalogue-search.ts';
import { createSearchService, type SearchServiceOptions } from './service.ts';
import { createRealmRatingNativeSource, withNativeRealmPage } from './realm-rating-native.ts';
import { installRealmPages } from './realm-rating-page.ts';
import { createBookRankReceiver, type BookRankReceiverKeys } from './book-rank-receiver.ts';
import { createBookRankWindowReader } from './book-rank-window-reader.ts';

export type InstalledBookRankConfig = { keys: BookRankReceiverKeys; lifetime: string };

/** The listener always needs a window reader, even without a signed rank receiver. */
export function createInstalledBookRank(
  pool: Pool,
  config: { routeKey: Uint8Array; bookRank?: InstalledBookRankConfig },
  search: OpenSearch,
) {
  const receiver = config.bookRank && createBookRankReceiver(search, config.bookRank.keys);
  const readBookRankWindow = createBookRankWindowReader(
    pool,
    config.routeKey,
    receiver,
    search,
    config.bookRank?.lifetime,
  );
  return { readBookRankWindow, subjectLiteralStep: receiver?.subjectLiteralStep };
}

// An installed reader needs its repair path even when an isolated preview can omit it.
type InstalledSearchOptions = Omit<SearchServiceOptions, 'realmRatings'> &
  Required<Pick<SearchServiceOptions, 'publicFilters' | 'preparePublic'>>;

/** Bind only the native HTTP service, with the same fenced source for both
 * the ordered windows and Search's final disclosure. */
export function createInstalledSearchService(options: InstalledSearchOptions) {
  const deps = {
    pool: options.pool,
    search: options.client,
    prefix: options.prefix,
    tokens: options.cursors,
    source: options.source,
    clock: options.clock,
  };
  const realmRatings = createRealmRatingNativeSource(deps);
  const service = createSearchService({ ...options, realmRatings });
  installRealmPages(service, (context, query, work) =>
    claimCataloguePage(service, deps.pool, context) ? withNativeRealmPage(deps, query, work) : work(realmRatings),
  );
  return service;
}
