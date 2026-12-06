import { lazy, Suspense, type ComponentProps } from 'react';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { parseSearch, stringifySearch } from '../router-search';
import { useSession } from '../session/query';
import { searchSessionOwner } from './search-session-owner';
import { searchRequiresCurrentReader, searchSessionLifetime } from './scoped-search-lifetime';
import { searchUnavailablePage } from './search-recovery';
import { useSearchQuery } from './use-search-query';
import { isRealmDiscoverySearch, realmDiscoveryQueryOptions } from './realm-discovery-loader';
import { SearchInputRecovery } from './search-input-recovery';
import {
  correctSearchInput,
  discoverySearchParams,
  removeSearchInput,
  searchUrlIntake,
  type SearchLoaderDeps,
} from './search-params';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from './search-input/intake';
import { searchOverlayHref, type SearchOverlayAddress } from './search-overlay-address';

const SearchPage = lazy(() => import('./search').then(({ SearchPage }) => ({ default: SearchPage })));

/** Own the current search visit beside the header form. */
export function SearchOverlay({ address }: { address: SearchOverlayAddress }) {
  const location = useLocation();
  const router = useRouter();
  const locale = getLocale();
  const search = location.publicHref.length <= SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT ? parseSearch(address.search) : {};
  const intake = searchUrlIntake(search, address.search, location.publicHref);
  const visit = router.state.location;
  const current = () => router.state.location === visit;
  const editQuery = (range?: { start: number; end: number }) => {
    if (!current()) return;
    const field = document.querySelector<HTMLInputElement>('[data-search-overlay-panel] [data-search-composer] input');
    field?.focus({ preventScroll: true });
    if (range) field?.setSelectionRange(range.start, range.end);
  };
  const hrefFor = (state: SearchLoaderDeps) => searchOverlayHref(location.publicHref, discoverySearchParams(state));
  const correct = (next: Record<string, unknown>) => {
    if (!current()) return;
    const source = document.activeElement;
    const href = searchOverlayHref(location.publicHref, stringifySearch(next), address.filters);
    void router.navigate({ href, resetScroll: false, hashScrollIntoView: false }).then(() => {
      if (router.state.location.publicHref !== href || (document.activeElement !== source && source?.isConnected))
        return;
      requestAnimationFrame(() => {
        if (router.state.location.publicHref === href)
          document
            .querySelector<HTMLElement>(
              '[data-search-overlay-results] [data-search-input-first] button, [data-search-overlay-results] [data-search-results]',
            )
            ?.focus({ preventScroll: true });
      });
    });
  };

  if (intake.kind === 'over-budget')
    return <SearchInputRecovery locale={locale} overBudget onRestart={() => correct({})} overlay />;
  if (intake.kind === 'invalid')
    return (
      <SearchInputRecovery
        key={intake.fingerprint}
        locale={locale}
        issues={intake.issues}
        onEditQuery={editQuery}
        onApply={(issue, value) => correct(correctSearchInput(search, issue.key, value, issue.occurrence))}
        onRemove={(issue) => correct(removeSearchInput(search, issue.key, issue.occurrence))}
        overlay
      />
    );

  return (
    <OverlayResults
      request={intake.request}
      locale={locale}
      pathname={location.pathname}
      searchHref={location.publicHref}
      initiallyOpen={address.filters}
      hrefForState={hrefFor}
      isCurrent={current}
      onEditQuery={editQuery}
    />
  );
}

type ResultsProps = {
  request: SearchLoaderDeps;
  locale: string;
  pathname: string;
  searchHref: string;
  initiallyOpen: boolean;
  hrefForState: (state: SearchLoaderDeps) => string;
  isCurrent: () => boolean;
  onEditQuery: (range?: { start: number; end: number }) => void;
};

const resultHeading = (locale: string) => (
  <h2 className="text-xl font-semibold">{m.search_heading({}, { locale: locale as never })}</h2>
);

function SearchOverlayResultsView(props: ComponentProps<typeof SearchPage>) {
  // The result view can suspend while the visit's query observer stays mounted.
  return (
    <Suspense fallback={<SearchOverlayLoading />}>
      <SearchPage {...props} />
    </Suspense>
  );
}

function SearchOverlayLoading() {
  useLoadingFeedback(true, 'cover');
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {m.header_search_loading()}
    </p>
  );
}

function OverlayResults(props: ResultsProps) {
  const { request, locale, hrefForState, initiallyOpen, searchHref, isCurrent, onEditQuery } = props;
  const reader = searchSessionOwner(useSession());
  const requiresReader = searchRequiresCurrentReader(request);
  return (
    <div data-search-reader={reader ?? ''}>
      {requiresReader && reader === null ? (
        <SearchOverlayResultsView
          query={request.query}
          data={{ ...searchUnavailablePage(request), recovery: { status: 'session' } }}
          locale={locale}
          session={null}
          heading={resultHeading(locale)}
          searchHref={searchHref}
          hrefForState={hrefForState}
          initiallyOpen={initiallyOpen}
          isCurrent={isCurrent}
          onEditQuery={onEditQuery}
          overlay
        />
      ) : (
        <LoadedOverlayResults
          {...props}
          reader={requiresReader ? (reader ?? undefined) : undefined}
          session={reader}
          key={searchSessionLifetime(locale, { ...request, cursor: undefined }, reader ?? undefined)}
        />
      )}
    </div>
  );
}

function LoadedOverlayResults({
  request,
  pathname,
  locale,
  reader,
  session,
  ...presentation
}: ResultsProps & {
  reader: string | undefined;
  session: string | null;
}) {
  const { data, readerOwner, retry } = useSearchQuery(locale, request, reader, { pathname, overlay: true });
  const realms = useQuery({ ...realmDiscoveryQueryOptions(locale), enabled: isRealmDiscoverySearch(request) });
  return (
    <SearchOverlayResultsView
      {...presentation}
      query={request.query}
      data={data}
      locale={locale}
      session={session}
      readerOwner={readerOwner}
      onRetry={retry}
      heading={resultHeading(locale)}
      {...(realms.data ? { realmDiscovery: realms.data } : {})}
      overlay
    />
  );
}
