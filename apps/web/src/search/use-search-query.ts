import { useEffect, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useReaderAddress, useWorkspaceAdmission } from '../session/reader';
import { parseSearch } from '../router-search';
import { searchApplication, searchQueryOptions } from './search-query-options';
import { isBookCatalogueSearch, isFilteredBookSearch } from './search-request';
import { bookZeroResultsHref } from './book-zero-results';
import {
  discoverySearchHref,
  realmCatalogueSearchLoaderDeps,
  searchLoaderDeps,
  searchUrlIntake,
  type SearchLoaderDeps,
} from './search-params';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from './search-input/intake';
import { useCollectionVisit } from './use-collection-visit';
import { isGeneralSearchPath } from './search-address';

const operations = [] as const;

type SearchQueryRouteOwner = Readonly<{
  pathname: string;
  cursorParam?: string;
  realmId?: string;
  standalone?: boolean;
  /** Reconstruct an embedded catalogue's exact request, including fixed predicates and defaults. */
  readLocation?: ((search: Record<string, unknown>) => SearchLoaderDeps | undefined) | undefined;
}>;
type SearchLocation = Readonly<{ pathname: string; publicHref: string; search: Record<string, unknown> }>;

function locationSearchDeps(search: Record<string, unknown>, routeOwner?: SearchQueryRouteOwner): SearchLoaderDeps {
  if (routeOwner?.realmId) return realmCatalogueSearchLoaderDeps(search, routeOwner.realmId);
  return searchLoaderDeps(routeOwner?.cursorParam ? { ...search, cursor: search[routeOwner.cursorParam] } : search);
}

function ownedSearchLocation(location: SearchLocation, routeOwner?: SearchQueryRouteOwner) {
  const pathname = location.pathname.replace(/\/$/, '');
  if (!routeOwner) return pathname.endsWith('/search') ? searchLoaderDeps(location.search) : undefined;
  if (pathname !== routeOwner.pathname.replace(/\/$/, '')) return undefined;
  if (routeOwner.readLocation) return routeOwner.readLocation(location.search);
  if (!routeOwner.standalone) return locationSearchDeps(location.search, routeOwner);
  const address = new URL(location.publicHref, 'https://rezics.invalid');
  if (!isGeneralSearchPath(address.pathname) || location.publicHref.length > SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT)
    return undefined;
  const intake = searchUrlIntake(parseSearch(address.search), address.search, location.publicHref);
  return intake.kind === 'ready' ? intake.request : undefined;
}

function hasBookFamilyRecovery(state: SearchLoaderDeps, owner?: SearchQueryRouteOwner, locale = 'en') {
  return Boolean(
    owner?.standalone &&
    isFilteredBookSearch(state) &&
    bookZeroResultsHref(state, (next) => discoverySearchHref(locale, next)),
  );
}

function observerKey(
  locale: string,
  params: SearchLoaderDeps,
  reader: string | undefined,
  routeOwner: SearchQueryRouteOwner | undefined,
  bookFamilyRecovery: boolean,
) {
  const requestKey = searchApplication.queryKey(locale, params, reader);
  // An embedded catalogue and a Search page can execute the same predicate. Each observer retires its own request.
  return routeOwner?.standalone
    ? ([...requestKey, 'page', routeOwner.pathname, bookFamilyRecovery] as const)
    : requestKey;
}

/** Each window owns its query. A current window can keep its data during a refetch. */
export function useSearchQuery(
  locale: string,
  params: SearchLoaderDeps,
  reader?: string,
  routeOwner?: SearchQueryRouteOwner,
  enabled = true,
) {
  const client = useQueryClient();
  const router = useRouter({ warn: false });
  const admission = useWorkspaceAdmission(operations);
  const address = useReaderAddress(null, undefined, locale);
  const actual = router?.state.location;
  // The filtered Book fast path skips suggestions. A correction request reuses exactly the same predicate.
  const [spellingFor, setSpellingFor] = useState<string>();
  const addressKey = actual?.publicHref ?? discoverySearchHref(locale, params, routeOwner);
  const bookFamilyRecovery = spellingFor !== addressKey && hasBookFamilyRecovery(params, routeOwner, locale);
  const queryKey = observerKey(locale, params, reader, routeOwner, bookFamilyRecovery);
  const visit = useCollectionVisit(
    router,
    routeOwner?.standalone && params.resourceScope?.kind === 'collection'
      ? (admission.value.observation?.id.toString() ?? reader)
      : undefined,
  );
  const options = searchQueryOptions(
    locale,
    params,
    reader,
    queryKey,
    {
      ...(routeOwner?.standalone && { standalone: true, deferBookFacets: true }),
      ...(bookFamilyRecovery && { bookFamilyRecovery: true }),
    },
    visit,
  );
  // Open the result page with a fresh read, including when Back restores its earlier address.
  const query = useQuery({
    ...options,
    staleTime: routeOwner?.standalone ? 0 : Infinity,
    refetchOnMount: routeOwner?.standalone ? 'always' : false,
    enabled,
  });
  const owner = JSON.stringify([
    locale,
    reader,
    admission.value.subject,
    admission.value.viewer,
    admission.value.observation?.id,
  ]);
  const actualQuery = actual && ownedSearchLocation(actual, routeOwner);
  const matches =
    !actual ||
    Boolean(
      actualQuery &&
      discoverySearchHref(locale, actualQuery, routeOwner) === discoverySearchHref(locale, params, routeOwner),
    );
  const key = JSON.stringify(queryKey);
  const readCount = () => client.getQueryState(queryKey)?.dataUpdateCount ?? 0;
  const lifetime = useRef({ owner, key, minimum: 0, refresh: false });
  if (lifetime.current.key !== key) lifetime.current = { owner, key, minimum: 0, refresh: false };
  // The exact public catalogue window has no viewer-dependent rows to retire during session enrollment.
  else if (!isBookCatalogueSearch(params) && lifetime.current.owner !== owner)
    lifetime.current = { owner, key, minimum: readCount() + 1, refresh: true };
  const current = lifetime.current;
  useEffect(() => {
    if (!enabled || !current.refresh || !matches) return;
    current.refresh = false;
    // Refetch joins an in-flight first read when there is no cached data. Retire that
    // exact request first so the replacement reader never joins an aborted search.
    void client.cancelQueries({ queryKey, exact: true });
    void query.refetch();
  }, [client, owner, key, matches, enabled]);
  useEffect(() => {
    if (!router) return;
    return router.subscribe('onBeforeNavigate', ({ toLocation }) => {
      const next = ownedSearchLocation(toLocation, routeOwner);
      const target =
        next && !next.invalidInput
          ? JSON.stringify(
              observerKey(
                locale,
                next,
                reader,
                routeOwner,
                spellingFor !== toLocation.publicHref && hasBookFamilyRecovery(next, routeOwner, locale),
              ),
            )
          : null;
      if (target !== key) void client.cancelQueries({ queryKey, exact: true });
    });
  }, [
    router,
    client,
    locale,
    reader,
    routeOwner?.pathname,
    routeOwner?.cursorParam,
    routeOwner?.realmId,
    routeOwner?.standalone,
    routeOwner?.readLocation,
    spellingFor,
    key,
  ]);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (
        enabled &&
        event.persisted &&
        client.getQueryData<typeof query.data>(queryKey)?.recovery?.status !== 'collection-preparing'
      )
        void query.refetch({ cancelRefetch: true });
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, [locale, JSON.stringify(params), owner, enabled]);
  const currentWindow = matches && readCount() >= current.minimum && address.isCurrent();
  const [revealed, setRevealed] = useState<typeof current>();
  if (!query.isFetching && currentWindow) {
    const next = query.isSuccess && query.data.recovery?.status === 'ready' ? current : undefined;
    if (revealed !== next) setRevealed(next);
  }
  // Keep the current preparation control mounted through a check, never a previous result.
  const preparing = query.data?.recovery?.status === 'collection-preparing';
  const waiting = !currentWindow || (query.isFetching && revealed !== current && !preparing);
  const [retrying, setRetrying] = useState<{ window: typeof current }>();
  useLoadingFeedback(enabled && matches && query.isFetching && (waiting || retrying?.window === current));
  const data = waiting
    ? searchApplication.loadingPage(params)
    : query.isError
      ? searchApplication.unavailablePage(params)
      : query.data
        ? query.data
        : query.isPending
          ? searchApplication.loadingPage(params)
          : searchApplication.unavailablePage(params);
  return {
    data,
    readerOwner: owner,
    checkSpelling: bookFamilyRecovery && matches ? () => setSpellingFor(addressKey) : undefined,
    retry: () => {
      if (!enabled || !matches) return;
      if (preparing) {
        if (lifetime.current === current && address.isCurrent() && currentWindow)
          void query.refetch({ cancelRefetch: false });
        return;
      }
      const retry = { window: current };
      setRetrying(retry);
      void query.refetch().finally(() => setRetrying((active) => (active === retry ? undefined : active)));
    },
  };
}
