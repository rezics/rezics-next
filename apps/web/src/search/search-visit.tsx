import { lazy, Suspense, useState, type ComponentProps, type ReactNode } from 'react';
import { CalendarDays, FileText, Music } from 'lucide-react';
import { useLocation, useRouter, type AnyRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { parseSearch, stringifySearch } from '../router-search';
import { useAdvancedSearchAccess } from './advanced-admission';
import { Exposure } from '../kernel/exposure';
import { ShellPathLink } from '../shell/path-link';
import { useSession } from '../session/query';
import { searchSessionOwner } from './search-session-owner';
import { searchNeedsAdvanced, searchUsesSession, searchReadingScope } from './scoped-search-lifetime';
import { searchUnavailablePage } from './search-recovery';
import { useSearchQuery } from './use-search-query';
import { isRealmDiscoverySearch, realmDiscoveryQueryOptions } from './realm-discovery-loader';
import { SearchInputRecovery } from './search-input-recovery';
import {
  correctSearchInput,
  discoverySearchHref,
  removeSearchInput,
  searchUrlIntake,
  type SearchLoaderDeps,
} from './search-params';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from './search-input/intake';
import { isGeneralSearchPath, searchPageHref } from './search-address';
import { useSearchComposer } from './header-search/filter-region';
import { loadSearchResultsView } from './search-results-code';

const SearchPage = lazy(loadSearchResultsView);

export function SearchVisit() {
  const location = useLocation();
  const router = useRouter();
  const composer = useSearchComposer();
  // The outgoing visit can see the next route's address before it unmounts.
  if (!isGeneralSearchPath(location.pathname)) return null;
  const locale = getLocale();
  const search =
    location.publicHref.length <= SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT ? parseSearch(location.searchStr) : {};
  const intake = searchUrlIntake(search, location.searchStr, location.publicHref);
  const visit = router.state.location;
  const current = () => router.state.location === visit;
  const editQuery = (range?: { start: number; end: number }) => {
    if (current()) composer?.current?.editQuery(range);
  };
  const hrefFor = (state: SearchLoaderDeps) => discoverySearchHref(locale, state);
  const correct = (next: Record<string, unknown>) => {
    if (!current()) return;
    const source = document.activeElement;
    const href = searchPageHref(locale, stringifySearch(next));
    void router.navigate({ href, resetScroll: false, hashScrollIntoView: false }).then(() => {
      if (router.state.location.publicHref !== href || (document.activeElement !== source && source?.isConnected))
        return;
      requestAnimationFrame(() => {
        if (router.state.location.publicHref === href)
          document
            .querySelector<HTMLElement>('[data-search-input-first] button, [data-search-results]')
            ?.focus({ preventScroll: true });
      });
    });
  };

  if (intake.kind === 'over-budget')
    return <SearchInputRecovery locale={locale} overBudget onRestart={() => correct({})} />;
  if (intake.kind === 'invalid')
    return (
      <SearchInputRecovery
        key={intake.fingerprint}
        locale={locale}
        issues={intake.issues}
        {...(search.syntax === 'advanced' ? { syntax: 'advanced' as const } : {})}
        onApply={(issue, value) => correct(correctSearchInput(search, issue.key, value, issue.occurrence))}
        onRemove={(issue) => correct(removeSearchInput(search, issue.key, issue.occurrence))}
      />
    );

  return (
    <VisitResults
      request={intake.request}
      locale={locale}
      pathname={location.pathname}
      searchHref={location.publicHref}
      hrefForState={hrefFor}
      isCurrent={current}
      onEditQuery={editQuery}
    />
  );
}

type CatalogueProps = {
  request: SearchLoaderDeps;
  readLocation(search: Record<string, unknown>): SearchLoaderDeps | undefined;
  hrefForState(state: SearchLoaderDeps): string;
  heading?: ReactNode;
};

/** A public type directory keeps its own address until the reader submits a keyword. */
export function CatalogueResults(props: CatalogueProps) {
  const location = useLocation();
  const router = useRouter();
  const composer = useSearchComposer();
  const visit = router.state.location;
  return (
    <VisitResults
      {...props}
      locale={getLocale()}
      pathname={location.pathname}
      searchHref={location.publicHref}
      isCurrent={() => router.state.location === visit}
      onEditQuery={(range) => composer?.current?.editQuery(range)}
    />
  );
}

type ResultsProps = Partial<Pick<CatalogueProps, 'heading' | 'readLocation'>> & {
  request: SearchLoaderDeps;
  locale: string;
  pathname: string;
  searchHref: string;
  hrefForState: (state: SearchLoaderDeps) => string;
  isCurrent: () => boolean;
  onEditQuery: (range?: { start: number; end: number }) => void;
};

function SearchResultsView(props: ComponentProps<typeof SearchPage>) {
  // The result view can suspend while the visit's query observer stays mounted.
  return (
    <Suspense fallback={<SearchLoading />}>
      <SearchPage {...props} />
    </Suspense>
  );
}

function SearchLoading() {
  useLoadingFeedback(true, 'cover');
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {m.header_search_loading()}
    </p>
  );
}

// A new address can remount the entire route. Keep only the layout choice on this router.
const collapsedRails = new WeakSet<AnyRouter>();

function VisitResults(props: ResultsProps) {
  const { request, locale, hrefForState, searchHref, isCurrent, onEditQuery } = props;
  const session = useSession();
  const reader = searchSessionOwner(session);
  const requiresReader = searchUsesSession(request);
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(() => collapsedRails.has(router));
  const railPreference = [
    collapsed,
    (value: boolean) => {
      if (value) collapsedRails.add(router);
      else collapsedRails.delete(router);
      setCollapsed(value);
    },
  ] as const;
  const links = !props.readLocation && (
    <>
      <Exposure operation="subject.facets">
        <ShellPathLink
          className="ui-touch-target flex items-center gap-2 rounded-md px-2 py-1 text-sm font-medium hover:bg-muted"
          path="/search/events"
          href={'/' + locale + '/search/events'}
        >
          <CalendarDays aria-hidden className="size-4 shrink-0" />
          {m.event_title()}
        </ShellPathLink>
      </Exposure>
      <Exposure operation="subject.search_about">
        <ShellPathLink
          className="ui-touch-target flex items-center gap-2 rounded-md px-2 py-1 text-sm font-medium hover:bg-muted"
          path="/search/about"
          href={'/' + locale + '/search/about'}
        >
          <FileText aria-hidden className="size-4 shrink-0" />
          {m.search_about_title()}
        </ShellPathLink>
      </Exposure>
      <Exposure operation="music.view">
        <ShellPathLink
          className="ui-touch-target flex items-center gap-2 rounded-md px-2 py-1 text-sm font-medium hover:bg-muted"
          path="/music"
          href={'/' + locale + '/music'}
        >
          <Music aria-hidden className="size-4 shrink-0" />
          {m.open_music_title()}
        </ShellPathLink>
      </Exposure>
    </>
  );

  return (
    <div data-search-page className={!props.readLocation ? '-mt-1.5' : undefined}>
      {requiresReader && session.state === 'unknown' ? (
        <SearchLoading />
      ) : requiresReader && reader === null ? (
        <SearchResultsView
          railPreference={railPreference}
          searchLinks={links}
          query={request.query}
          data={{ ...searchUnavailablePage(request), recovery: { status: 'session' } }}
          locale={locale}
          session={null}
          catalogueHost={!!props.readLocation}
          heading={props.heading}
          searchHref={searchHref}
          hrefForState={hrefForState}
          isCurrent={isCurrent}
          onEditQuery={onEditQuery}
          standalone
        />
      ) : (
        <LoadedVisitResults
          railPreference={railPreference}
          searchLinks={links}
          {...props}
          session={reader}
          signedOut={session.state === 'signed-out'}
          key={searchReadingScope(locale, request)}
        />
      )}
    </div>
  );
}

function LoadedVisitResults({
  request,
  pathname,
  locale,
  session,
  readLocation,
  ...presentation
}: ResultsProps & {
  railPreference: readonly [boolean, (value: boolean) => void];
  searchLinks: ReactNode;
  session: string | null;
  signedOut: boolean;
}) {
  const access = useAdvancedSearchAccess();
  const denied = access.search === 'denied' || (access.advanced === 'denied' && searchNeedsAdvanced(request));
  const { data, readerOwner, retry, checkSpelling, readWindow } = useSearchQuery(
    locale,
    request,
    session ?? undefined,
    {
      pathname,
      standalone: true,
      denied,
      readLocation,
    },
  );
  const realms = useQuery({ ...realmDiscoveryQueryOptions(locale), enabled: isRealmDiscoverySearch(request) });
  return (
    <SearchResultsView
      {...presentation}
      catalogueHost={!!readLocation}
      query={request.query}
      data={data}
      locale={locale}
      session={session}
      advancedSearch={access.reader !== null}
      readerOwner={readerOwner}
      readWindow={readWindow}
      onRetry={retry}
      onCheckSpelling={checkSpelling}
      {...(realms.data ? { realmDiscovery: realms.data } : {})}
      standalone
    />
  );
}
