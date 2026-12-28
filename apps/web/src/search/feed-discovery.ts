import { discoveryKey } from './discovery';
import { useDiscoveryPersonalResults } from './discovery-personal-host';
import { discoveryRequest } from './search-request';
import type { SearchLoaderDeps } from './search-params';
import type { SearchPageData } from './search-query-contract';

export function searchFeedRowIds(page: SearchPageData) {
  return page.discovery?.status === 'ready'
    ? page.discovery.page.hits.map(discoveryKey)
    : (page.result?.subjects.map((subject) => subject.id) ?? []);
}

/** A saved search can attach private actions only to its current, admitted Discovery page. */
export function useSearchFeedDiscovery({
  source,
  params,
  locale,
  returnTo,
  current,
  requestLanguages,
}: {
  source: SearchPageData;
  params: SearchLoaderDeps;
  locale: string;
  returnTo: string;
  current: boolean;
  requestLanguages(locale: string): string[];
}) {
  return useDiscoveryPersonalResults({
    source: source.discovery,
    request: source.discovery && discoveryRequest(params, requestLanguages(locale)),
    locale,
    returnTo,
    enabled:
      current && !params.geo && !params.ratingPopulation && !!source.discovery && source.recovery?.status === 'ready',
  });
}
