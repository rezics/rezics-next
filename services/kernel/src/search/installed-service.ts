import { claimCataloguePage } from './http/catalogue-search.ts';
import { createSearchService, type SearchServiceOptions } from './service.ts';
import { createRealmRatingNativeSource, withNativeRealmPage } from './realm-rating-native.ts';
import { installRealmPages } from './realm-rating-page.ts';

/** Bind only the native HTTP service, with the same fenced source for both
 * the ordered windows and Search's final disclosure. */
export function createInstalledSearchService(options: Omit<SearchServiceOptions, 'realmRatings'>) {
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
