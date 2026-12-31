import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useReaderAddress, useWorkspaceAdmission } from '../session/reader';
import { parseSearch } from '../router-search';
import { readSearchResults, searchApplication, searchQueryOptions } from './search-query-options';
import { isFilteredBookSearch } from './search-request';
import { searchUsesSession } from './scoped-search-lifetime';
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
import { searchResultResume } from './search-window/result-return';
import type { SearchPageData } from './search-query-contract';

const operations = [] as const;

type SearchQueryRouteOwner = Readonly<{
  pathname: string;
  cursorParam?: string;
  realmId?: string;
  standalone?: boolean;
  /** A changed gate observation retires results. The next server read decides the outcome. */
  denied?: boolean;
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
  viewer?: string,
  routeOwner?: SearchQueryRouteOwner,
  enabled = true,
) {
  const client = useQueryClient();
  const router = useRouter({ warn: false });
  const admission = useWorkspaceAdmission(operations);
  const address = useReaderAddress(null, undefined, locale);
  const actual = router?.state.location;
  // A public catalogue read omits the reader. Its mounted controls still belong to the viewer
  // who can switch to a grant-checked refinement or order without leaving this list.
  const scoped = searchUsesSession(params);
  const reader = scoped ? viewer : undefined;
  // The browser entry stays at the submitted criteria while scrolling. Back reads the clicked
  // result's own address directly, even if its batch had a different cursor from the URL.
  const resume = useMemo(
    () =>
      router && routeOwner?.standalone
        ? searchResultResume(router, locale, admission.value.subject, admission.value.observation?.id)
        : undefined,
    [
      router,
      actual?.state.__TSR_key,
      actual?.publicHref,
      locale,
      routeOwner?.standalone,
      admission.value.subject,
      admission.value.observation?.id,
    ],
  );
  const [restart, setRestart] = useState<{ resume: typeof resume }>();
  const initial = resume && resume !== restart?.resume ? { ...params, cursor: resume.cursor ?? undefined } : params;
  // The filtered Book fast path skips suggestions. A correction request reuses exactly the same predicate.
  const [spellingFor, setSpellingFor] = useState<string>();
  const addressKey = actual?.publicHref ?? discoverySearchHref(locale, params, routeOwner);
  if (spellingFor !== undefined && spellingFor !== addressKey) setSpellingFor(undefined);
  const bookFamilyRecovery = spellingFor !== addressKey && hasBookFamilyRecovery(initial, routeOwner, locale);
  const queryKey = observerKey(locale, initial, reader, routeOwner, bookFamilyRecovery);
  const visit = useCollectionVisit(
    router,
    routeOwner?.standalone && params.resourceScope?.kind === 'collection'
      ? (admission.value.observation?.id.toString() ?? reader)
      : undefined,
    params.resourceScope?.kind === 'collection'
      ? discoverySearchHref(locale, { ...params, cursor: undefined })
      : undefined,
  );
  const presentation = {
    ...(routeOwner?.standalone && { standalone: true as const, deferBookFacets: true as const }),
    ...(bookFamilyRecovery && { bookFamilyRecovery: true as const }),
  };
  const options = searchQueryOptions(locale, initial, reader, queryKey, presentation, visit);
  // Re-selecting a filter is a new read, including within the same mounted Work.
  const query = useQuery({
    ...options,
    staleTime: 0,
    refetchOnMount: 'always',
    enabled,
  });
  const [documentVisit, setDocumentVisit] = useState({ suspended: false, revision: 0 });
  const owner = JSON.stringify([
    locale,
    viewer,
    documentVisit.revision,
    routeOwner?.denied,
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
  const revision = documentVisit.revision;
  const identity = { owner, key, revision, denied: routeOwner?.denied, restart };
  const lifetime = useRef({ ...identity, minimum: 0, refresh: false });
  if (lifetime.current.key !== key) lifetime.current = { ...identity, minimum: 0, refresh: false };
  // The exact public catalogue window has no viewer-dependent rows to retire during session enrollment.
  else if (
    lifetime.current.restart !== restart ||
    lifetime.current.revision !== revision ||
    lifetime.current.denied !== identity.denied ||
    (scoped && lifetime.current.owner !== owner)
  )
    lifetime.current = { ...identity, minimum: readCount() + 1, refresh: true };
  const current = lifetime.current;
  useEffect(() => {
    if (!enabled || documentVisit.suspended || !current.refresh || !matches) return;
    current.refresh = false;
    // Refetch joins an in-flight first read when there is no cached data. Retire that
    // exact request first so the replacement reader never joins an aborted search.
    void client.cancelQueries({ queryKey, exact: true });
    void query.refetch();
  }, [client, current, matches, enabled, documentVisit.suspended]);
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
    const transition = (event: PageTransitionEvent) => {
      if (
        !event.persisted ||
        !enabled ||
        client.getQueryData<typeof query.data>(queryKey)?.recovery?.status === 'collection-preparing'
      )
        return;
      const suspended = event.type === 'pagehide';
      // Remove both the old rows and their cursor before freezing the document. A restored
      // observer must wait for a new server read even if the same account is still active.
      if (suspended) void client.cancelQueries({ queryKey, exact: true });
      flushSync(() => setDocumentVisit(({ revision }) => ({ suspended, revision: revision + 1 })));
    };
    window.addEventListener('pagehide', transition);
    window.addEventListener('pageshow', transition);
    return () => {
      window.removeEventListener('pagehide', transition);
      window.removeEventListener('pageshow', transition);
    };
  }, [client, key, enabled]);
  const currentWindow =
    !documentVisit.suspended &&
    matches &&
    query.isFetchedAfterMount &&
    readCount() >= current.minimum &&
    address.isCurrent();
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
    ? searchApplication.loadingPage(initial)
    : query.isError
      ? searchApplication.unavailablePage(initial)
      : query.data
        ? query.data
        : query.isPending
          ? searchApplication.loadingPage(initial)
          : searchApplication.unavailablePage(initial);
  // A continuation owns its presentation and filters, but never replaces cached data for the initial address.
  const root = useMemo(() => ({}), [current, owner, query.data, query.dataUpdatedAt, query.isError]);
  const [accepted, setAccepted] = useState<{ root: object; page: SearchPageData }>();
  const selected = !waiting && accepted?.root === root ? accepted.page : data;
  return {
    data: selected,
    readerOwner: owner,
    readWindow: {
      root,
      // Scrolling keeps the original browser address. Restarting there still requires a fresh
      // first read, even after Back restored a result from a later batch.
      ...(params.cursor === undefined && {
        restart() {
          if (enabled && matches && !documentVisit.suspended && lifetime.current === current && address.isCurrent())
            setRestart({ resume });
        },
      }),
      async read(cursor: string | undefined, signal: AbortSignal) {
        signal.throwIfAborted();
        if (!enabled || !matches || documentVisit.suspended || lifetime.current !== current || !address.isCurrent())
          throw new DOMException('Search retired', 'AbortError');
        return readSearchResults(
          locale,
          { ...params, cursor },
          reader,
          client,
          signal,
          routeOwner?.standalone ? { standalone: true, deferBookFacets: true } : {},
          visit,
        );
      },
      accept(page: SearchPageData) {
        if (lifetime.current === current && address.isCurrent()) setAccepted({ root, page });
      },
    },
    checkSpelling: bookFamilyRecovery && matches ? () => setSpellingFor(addressKey) : undefined,
    retry: () => {
      if (!enabled || !matches || lifetime.current !== current || !address.isCurrent()) return;
      if (preparing) {
        if (currentWindow) void query.refetch({ cancelRefetch: false });
        return;
      }
      const retry = { window: current };
      setRetrying(retry);
      void query.refetch().finally(() => setRetrying((active) => (active === retry ? undefined : active)));
    },
  };
}
