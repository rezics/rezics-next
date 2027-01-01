import { GameSessionSearch, GameSessionCheck } from '../game-session-search';
import { readGamePlan } from '../game-session';
import { useAssetInspection } from '../asset-result';
import { hasPublicationRange } from '../release-search-date';
import { removeSearchResourceScope } from '../advanced-scope';
import { appliedFilterExpression } from '../search-context/predicate';
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type MouseEventHandler } from 'react';
import { directBookTagIds } from '@rezics/filter';
import { requestLanguages } from '../../kernel/languages';
import { discoveryRequest } from '../search-request';
import { ListToolbar } from '@rezics/ui/toolbar';
import { searchRequiresCurrentReader } from '../scoped-search-lifetime';
import type { Labels } from '../../subject/public-labels';
import { SearchCoverage } from '../search-context/coverage';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { locales } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { localizedLabel, ResultList } from '../results.tsx';
import { ResultEmptyState } from '../result-empty-state';
import { RatingReadinessMessage } from '../rating-population-control';
import { SearchSort, searchSortLabel } from '../sort.tsx';
import { discoveryKey, type CatalogueSearchPage } from '../discovery';
import { searchPreparing } from '../search-recovery';
import { SearchRecovery, searchRecoveryRestarts } from '../search-recovery-view';
import { EmptySearchRecovery, SearchSpellingAlternatives } from '../empty-recovery';
import { OriginalOpeningDialog } from '../original-opening-dialog';
import {
  BookRecoveryAction,
  bookWithoutCharactersHref,
  originalOpeningTitle,
  bookClosedSearchHref,
  bookIsbnLookupHref,
  bookZeroResultsHref,
} from '../book-zero-results';
import { discoverySearchHref, type SearchLoaderDeps } from '../search-params';
import { ResultKindNavigation } from '../result-kind-navigation';
import { DiscoveryResults, discoverySubjects } from '../discovery-results';
import { ResultAnalysis } from '../result-analysis';
import { realmCatalogueSubjectHref } from '../realm-catalogue-handoff';
import { useContinuousSearch, type WindowReport, type SearchBatch } from '../search-window/continuous';
import { SearchReadingEdge } from '../search-window/navigation';
import type { SearchWindowNavigation } from '../search-window';

import type { SearchPageData } from '../search-query-contract';
import type { useSearchRetryFocus } from '../search-retry-focus';
import { useDiscoveryPersonalResults } from '../discovery-personal-host';
type ResultData = Pick<
  SearchPageData,
  | 'result'
  | 'queryState'
  | 'sort'
  | 'ratingPopulations'
  | 'ratingReadiness'
  | 'discovery'
  | 'recovery'
  | 'staleCursorRestarted'
  | 'facetRetry'
  | 'facetIndexNotReady'
  | 'typeLabels'
  | 'typeChoices'
  | 'selectedFacetLabels'
  | 'groups'
  | 'yearProperties'
  | 'conditionMetadata'
  | 'hitTypes'
  | 'ranges'
  | 'condition'
>;
export type SearchResultsRegionProps = {
  query: string;
  result?: CatalogueSearchPage | undefined;
  locale: string;
  type?: string | undefined;
  selectedFacets: Record<string, string[]>;
  data?: ResultData | undefined;
  pendingWindow?: SearchPageData | undefined;
  continuationAllowed?: boolean;
  invalid?: boolean;
  onRetry?: (() => PromiseLike<unknown> | void) | undefined;
  optionProgress?: ReactNode;
  onCheckSpelling?: (() => void) | undefined;
  retryState?: SearchLoaderDeps | undefined;
  recoveryOwnerKey?: string | undefined;
  onNavigate?: ((href: string) => void) | undefined;
  onResultLink?: MouseEventHandler<HTMLElement> | undefined;
  retryFocus?: Pick<ReturnType<typeof useSearchRetryFocus>, 'regionRef' | 'retryRef' | 'captureRetryFocus'>;
  currentSearchHref?: string | undefined;
  windowNavigation?: SearchWindowNavigation | undefined;
  hrefForState?: ((state: SearchLoaderDeps) => string) | undefined;
  formAction?: string | undefined;
  ratingViewer?: string | null | undefined;
  subjectRestricted?: boolean;
  standalone?: boolean;
  criteriaToolbar?:
    | {
        edit: (dismiss?: (then: () => void) => void) => ReactNode;
        scope?: ReactNode;
        filters?: ReactNode;
        refinements?: ReactNode;
        technicalDetails?: ReactNode;
        feed: ReactNode;
        bookTagNames?: Labels | undefined;
      }
    | undefined;
  share?: ReactNode;
  save?: ReactNode;
  fixedSearch?: {
    href: string;
    progress?: ReactNode;
    restart(): void;
    toolbar(coverage: ReactNode, sort: string): ReactNode;
  };
  saveAccess?: 'pending' | 'signed-out' | 'host';
  onEditQuery?: (() => void) | undefined;
  personal?: Pick<ReturnType<typeof useDiscoveryPersonalResults>, 'regionRef' | 'renderPersonal' | 'recoveryView'>;
};
const linkClass = cn(
  buttonVariants({ variant: 'link', size: 'sm' }),
  'ui-touch-target h-auto min-h-8 justify-start p-0',
);
function messageOptions(locale: string) {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
}

function comparesPublication(state: SearchLoaderDeps | undefined) {
  if (state?.ranges?.['schema:datePublished'] || hasPublicationRange(state?.condition)) return true;
  const filter = state?.resourceScope ? removeSearchResourceScope(state.filter) : state?.filter;
  return !!filter && hasPublicationRange(appliedFilterExpression(filter));
}

function resultWindow(page: ResultData): WindowReport {
  const status = page.recovery?.status;
  if (page.recovery?.status === 'sparse' || page.recovery?.status === 'exhausted')
    return { kind: 'ready', ids: [], next: page.recovery.next ?? null };
  if (status && status !== 'ready')
    return {
      kind: ['index-not-ready', 'source-not-ready', 'unavailable', 'collection-preparing'].includes(status)
        ? 'retry'
        : 'blocked',
      ids: [],
    };
  if (page.discovery?.status === 'ready')
    return { kind: 'ready', ids: page.discovery.page.hits.map(discoveryKey), next: page.discovery.page.next };
  return { kind: 'ready', ids: page.result?.subjects.map((hit) => hit.id) ?? [], next: page.result?.next };
}

/** Each retained batch keeps its original authorized personal read and command receipts. */
function DiscoveryBatch({
  state,
  locale,
  request,
  href,
  pending,
  ...props
}: ComponentProps<typeof DiscoveryResults> & { request: SearchLoaderDeps; href: string; pending: boolean }) {
  const personal = useDiscoveryPersonalResults({
    source: state,
    request: discoveryRequest(request, requestLanguages(locale)),
    locale,
    returnTo: href,
    enabled: !pending && !request.geo && !(state.status === 'restart' && searchRequiresCurrentReader(request)),
  });
  return (
    <div
      ref={(element) => {
        personal.regionRef.current = element;
      }}
    >
      {!pending && personal.recoveryView}
      <DiscoveryResults
        {...props}
        locale={locale}
        state={personal.state ?? state}
        renderPersonal={pending ? undefined : personal.renderPersonal}
      />
    </div>
  );
}

/** Presentation consumes the host's executed page and retired reader-owned actions. */
export function SearchResultsRegion({
  query,
  result,
  locale,
  type,
  selectedFacets,
  data,
  pendingWindow,
  continuationAllowed = true,
  invalid = false,
  onRetry,
  optionProgress,
  onCheckSpelling,
  retryState = data?.queryState,
  recoveryOwnerKey,
  onNavigate,
  onResultLink,
  retryFocus,
  currentSearchHref,
  personal,
  windowNavigation,
  hrefForState,
  formAction,
  ratingViewer,
  subjectRestricted = false,
  standalone = false,
  criteriaToolbar,
  share,
  save,
  saveAccess,
  fixedSearch,
  onEditQuery,
}: SearchResultsRegionProps) {
  const ready = !data?.recovery || data.recovery.status === 'ready' || data.recovery.status === 'sparse';
  const allowed = continuationAllowed && !invalid && ready && !pendingWindow && !!data?.queryState;
  const reading = useContinuousSearch<ResultData>({
    visit: windowNavigation,
    source: data && result && data.result !== result ? { ...data, result } : data,
    enabled: allowed,
    describe: resultWindow,
    fill: !!data?.queryState && !searchRequiresCurrentReader(data.queryState),
  });
  const inspection = useAssetInspection(
    standalone && !fixedSearch && data?.queryState && !searchRequiresCurrentReader(data.queryState)
      ? data.conditionMetadata?.digest
      : undefined,
    windowNavigation?.request ?? currentSearchHref,
    data?.queryState?.cursor,
    locale,
    data?.queryState?.ranges?.['rezics:triangleCount'],
  );
  const [hiddenFor, hidePlayed] = useState<string>();
  const previousPages = useRef<SearchBatch<ResultData>[]>([]);
  useLayoutEffect(() => {
    if (!pendingWindow) previousPages.current = ready ? reading.pages : [];
  }, [pendingWindow, ready, reading.pages]);
  if (!result && !data?.discovery && !data?.recovery) return null;
  const options = messageOptions(locale);
  const hrefFor = (state: SearchLoaderDeps) => hrefForState?.(state) ?? discoverySearchHref(locale, state);
  const executedState = retryState ?? data?.queryState;
  const discoveryPage = data?.discovery?.status === 'ready' ? data.discovery.page : undefined;
  const observation = discoveryPage ?? result;
  const visible = pendingWindow ?? data;
  const visibleState = pendingWindow?.queryState ?? executedState;
  const visibleType = pendingWindow?.type ?? type;
  let scopeType: string | undefined;
  if (standalone && !invalid && visibleState && visible) {
    const selected = visibleState.facets.type;
    const single = selected?.length === 1 ? selected[0] : undefined;
    if (visibleType && visibleType === visibleState.type && localizedLabel(visible.typeLabels ?? {}, locale).text)
      scopeType = visibleType;
    else if (single && visible.selectedFacetLabels.type?.[single]?.text) scopeType = single;
  }
  const coverage =
    data?.queryState && observation && (!data.recovery || data.recovery.status === 'ready')
      ? { state: retryState ?? data.queryState, data, observation }
      : undefined;
  // Keep an open menu and its dialogs mounted when a pending request settles.
  const searchOptions =
    coverage ??
    (criteriaToolbar && data && executedState ? { state: executedState, data, observation: undefined } : undefined);
  const terminalMiss = data?.discovery
    ? discoveryPage?.hits.length === 0 && discoveryPage.next === null
    : result?.subjects.length === 0 && result.next === null;
  const missed = !invalid && terminalMiss && data?.recovery?.status === 'ready';
  const originalTitle =
    standalone && !fixedSearch && !invalid && !pendingWindow && executedState
      ? originalOpeningTitle(executedState)
      : undefined;
  const openings = originalTitle && (
    <OriginalOpeningDialog
      key={JSON.stringify([locale, originalTitle])}
      title={originalTitle}
      locale={options.locale}
    />
  );
  const isbnHref =
    standalone && !invalid && executedState && (missed || data?.recovery?.status === 'closed')
      ? bookIsbnLookupHref(executedState, locale)
      : undefined;
  const isbnAction = isbnHref && (
    <a className={buttonVariants({ variant: 'outline', className: 'ui-control' })} href={isbnHref}>
      {m.books_catalogue_isbn({}, options)}
    </a>
  );
  const withoutCharacters =
    standalone && !fixedSearch && missed && executedState && !pendingWindow
      ? bookWithoutCharactersHref(executedState, hrefFor)
      : undefined;
  const bookRecoveryHref =
    missed && executedState
      ? (withoutCharacters ?? bookZeroResultsHref(executedState, hrefFor))
      : standalone && !subjectRestricted && !invalid && executedState && data?.recovery?.status === 'closed'
        ? bookClosedSearchHref(executedState, hrefFor)
        : undefined;
  const nearby = observation?.emptyRecovery;
  const bookRecoveryAction =
    isbnAction ??
    (bookRecoveryHref ? (
      <div className="grid min-w-0 justify-items-center gap-2">
        {missed && executedState && nearby?.status === 'ready' && nearby.alternatives.length > 0 && (
          <SearchSpellingAlternatives
            alternatives={nearby.alternatives}
            state={executedState}
            locale={locale}
            hrefForState={hrefFor}
            onNavigate={onNavigate}
          />
        )}
        {missed && nearby && !nearby.alternatives.length && (
          <p className="text-sm text-muted-foreground">
            {nearby.status === 'ready'
              ? m.search_empty_no_alternatives({}, options)
              : nearby.status === 'preparing'
                ? m.search_empty_alternatives_preparing({}, options)
                : m.search_empty_alternatives_unavailable({}, options)}
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          {missed && !nearby && onCheckSpelling && (
            <Button type="button" variant="outline" className="ui-control" onClick={onCheckSpelling}>
              {m.search_recover_spelling({}, options)}
            </Button>
          )}
          <BookRecoveryAction
            href={bookRecoveryHref}
            locale={locale}
            onNavigate={onNavigate}
            removeCharacters={!!withoutCharacters}
          />
        </div>
      </div>
    ) : undefined);
  const retryWithoutWaiting = onRetry
    ? () => {
        void onRetry();
      }
    : undefined;
  const librarySignedIn = standalone && saveAccess && saveAccess !== 'pending' ? saveAccess === 'host' : undefined;
  const subjectHrefFor = currentSearchHref
    ? (subject: { id: string; label: string }) => realmCatalogueSubjectHref(subject, locale, currentSearchHref)
    : undefined;
  const recovery =
    data?.recovery &&
    data.recovery.status !== 'ready' &&
    !(data.recovery.status === 'sparse' && allowed && windowNavigation?.readWindow)
      ? data.recovery
      : undefined;
  const unavailableOrder =
    recovery?.status === 'unavailable' &&
    recovery.retryAt === undefined &&
    retryState?.ratingPopulation &&
    retryState.sort === 'rating' &&
    data?.ratingReadiness?.status === 'unavailable'
      ? data.ratingReadiness
      : undefined;
  const retainedRows =
    recovery &&
    ['loading', 'sparse', 'exhausted', 'index-not-ready', 'source-not-ready', 'unavailable'].includes(
      recovery.status,
    ) &&
    (discoveryPage ? discoveryPage.hits.length > 0 : !!result?.subjects.length);
  const pages = pendingWindow
    ? previousPages.current.length
      ? previousPages.current
      : [{ page: pendingWindow, cursor: pendingWindow.queryState?.cursor }]
    : retainedRows && data
      ? [{ page: { ...data, ...(result && { result }) }, cursor: data.queryState?.cursor }]
      : reading.pages;
  const rows = pages.filter(({ page }) =>
    page.discovery?.status === 'ready' ? page.discovery.page.hits.length : page.result?.subjects.length,
  );
  const batches = rows.map(({ page, cursor }) => ({
    cursor,
    ...(page.discovery?.status === 'ready'
      ? discoverySubjects(page.discovery.page)
      : { hits: page.result?.subjects ?? [], hitTypes: page.hitTypes }),
  }));
  const hits = batches.flatMap(({ hits }) => hits);
  const peerHits = batches.length > 1 ? hits : undefined;
  const matchedBookTagIds = [
    ...directBookTagIds(visibleState?.condition),
    ...directBookTagIds(visibleState?.filter ? appliedFilterExpression(visibleState.filter) : undefined),
    ...(visibleState?.facets['schema:keywords'] ?? []),
  ];
  const emptyRecovery =
    !bookRecoveryAction &&
    terminalMiss &&
    (!data?.discovery ? !recovery : data.recovery?.status === 'ready') &&
    executedState?.cursor === undefined
      ? observation?.emptyRecovery
      : undefined;
  const sort = data?.sort ?? 'relevance';
  const publicationRange = comparesPublication((pendingWindow ?? data)?.queryState);
  const analysis = standalone && !invalid && !recovery && !unavailableOrder && !pendingWindow;
  const analyzeInOptions = Boolean(criteriaToolbar && coverage);
  const summary = analysis && hits.length > 0 && (
    <ResultAnalysis
      hits={hits}
      hitTypes={Object.fromEntries(batches.flatMap(({ hitTypes }) => Object.entries(hitTypes)))}
      locale={locale}
      yearProperties={data?.yearProperties ?? []}
      factDefinitions={data?.conditionMetadata?.properties}
      subjectHrefFor={
        windowNavigation
          ? (subject) => {
              const batch = batches.find(({ hits }) => hits.some(({ id }) => id === subject.id));
              return realmCatalogueSubjectHref(subject, locale, windowNavigation.href(batch?.cursor));
            }
          : subjectHrefFor
      }
    />
  );
  const plan = standalone && !fixedSearch && !invalid && visibleState ? readGamePlan(visibleState) : undefined;
  const gameOwner = windowNavigation?.request ?? currentSearchHref ?? '';
  const hide = Boolean(plan && librarySignedIn && hiddenFor === gameOwner);
  // Played results can leave a page with no visible rows, even when the native batch is full.
  const navigationReading = hide ? { ...reading, reveal: true } : reading;
  const sortLabel = searchSortLabel(sort, options, retryState);
  return (
    <>
      {fixedSearch ? (
        fixedSearch.toolbar(coverage && <SearchCoverage savedSearch {...coverage} locale={locale} />, sortLabel)
      ) : (
        <ListToolbar
          label={m.search_results({}, options)}
          className={cn('min-h-12 gap-x-0 gap-y-1 sm:gap-x-1', !criteriaToolbar && 'border-b')}
          scope={
            <>
              {criteriaToolbar?.scope}
              {!criteriaToolbar && openings}
              {/* A restricted family uses the exact type picker in Filters. “All” would suggest an unrestricted search. */}
              {!pendingWindow && data?.queryState && !result && !(subjectRestricted && discoveryPage) && (
                <ResultKindNavigation
                  kinds={discoveryPage?.kinds}
                  state={data.queryState}
                  locale={locale}
                  disabled={invalid}
                  {...(standalone ? { hrefForState: hrefFor, onNavigate } : {})}
                />
              )}
            </>
          }
          filters={criteriaToolbar?.filters}
          sort={
            <SearchSort
              key={ratingViewer}
              sort={sort}
              locale={locale}
              query={query}
              type={type}
              facets={selectedFacets}
              state={retryState}
              viewer={ratingViewer}
              confirmed={data?.recovery?.status === 'ready'}
              ratingPopulations={data?.ratingPopulations}
              ratingPopulation={retryState?.ratingPopulation}
              ratingReadiness={data?.ratingReadiness}
              className={criteriaToolbar ? undefined : 'ms-auto'}
              disabled={invalid}
              formAction={formAction}
              {...(standalone ? { hrefForState: hrefFor, onNavigate } : {})}
            />
          }
          actions={
            <>
              {coverage && standalone && !criteriaToolbar && share}
              {searchOptions && (
                <SearchCoverage
                  bookTagNames={criteriaToolbar?.bookTagNames}
                  technicalDetails={criteriaToolbar?.technicalDetails}
                  actions={(dismiss) => (
                    <>
                      {criteriaToolbar?.edit(dismiss)}
                      {criteriaToolbar && openings}
                      {coverage && (!standalone || criteriaToolbar) && share}
                      {coverage && save}
                      {coverage && criteriaToolbar?.feed}
                    </>
                  )}
                  analysis={
                    analysis &&
                    analyzeInOptions && (
                      <div onClick={onResultLink} className="empty:hidden">
                        {summary}
                      </div>
                    )
                  }
                  {...searchOptions}
                  locale={locale}
                  {...(coverage && {
                    refreshHref: hrefFor({ ...coverage.state, cursor: undefined }),
                    onRefresh:
                      retryWithoutWaiting &&
                      (() => {
                        // The region survives refresh, including responses that settle before a loading frame.
                        retryFocus?.regionRef.current?.focus({ preventScroll: true });
                        retryWithoutWaiting();
                      }),
                  })}
                />
              )}
            </>
          }
        />
      )}
      {plan && visibleState && (
        <GameSessionSearch
          key={gameOwner}
          state={visibleState}
          plan={plan}
          locale={locale}
          hrefFor={hrefFor}
          groups={visible?.groups ?? []}
          hide={hide}
          onHide={librarySignedIn ? (value) => hidePlayed(value ? gameOwner : undefined) : undefined}
        />
      )}
      {criteriaToolbar?.refinements}
      {!fixedSearch && !unavailableOrder && retryState?.ratingPopulation && data?.ratingReadiness && (
        <RatingReadinessMessage
          readiness={data.ratingReadiness}
          restartHref={hrefFor({ ...retryState, cursor: undefined })}
          locale={locale}
        />
      )}
      {data?.staleCursorRestarted && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.search_stale_cursor_restarted({}, options)}
        </p>
      )}
      {optionProgress}
      {data?.facetRetry && (
        <p role="status" className="text-sm text-muted-foreground">
          {data.facetIndexNotReady
            ? m.search_reader_facets_not_ready({}, options)
            : m.search_reader_facets_unavailable({}, options)}{' '}
          <a
            className={linkClass}
            href={hrefFor({
              ...data.queryState,
              query,
              type,
              facets: selectedFacets,
              cursor: undefined,
              sort: data.queryState?.sort ?? (data.sort === 'relevance' ? undefined : data.sort),
            })}
          >
            {m.search_facet_retry({}, options)}
          </a>
        </p>
      )}
      <section
        id="search-results"
        ref={(element) => {
          if (retryFocus) retryFocus.regionRef.current = element;
          if (personal) personal.regionRef.current = element;
          if (windowNavigation) windowNavigation.regionRef.current = element;
        }}
        tabIndex={-1}
        aria-label={m.search_results({}, options)}
        aria-busy={data?.recovery?.status === 'loading' || reading.busy || undefined}
        data-search-results
        className={
          standalone
            ? cn(
                'scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] rounded-md focus-visible:outline-offset-6 [&_.list-row-overlay:focus]:before:opacity-100',
                '[&_a]:scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] [&_a]:scroll-mb-[calc(var(--bottom-nav-height,0px)+3rem)]',
              )
            : undefined
        }
        onClick={onResultLink}
      >
        {!pendingWindow && personal?.recoveryView}
        {pendingWindow && (
          <p role="status" className="sr-only">
            {m.discovery_loading({}, options)}
          </p>
        )}
        {!pendingWindow && unavailableOrder && retryState ? (
          <RatingReadinessMessage
            readiness={unavailableOrder}
            restartHref={hrefFor({ ...retryState, cursor: undefined })}
            locale={locale}
          />
        ) : (
          (fixedSearch?.progress ??
          (!pendingWindow && recovery && data?.queryState && (
            <SearchRecovery
              key={searchPreparing(recovery) ? recoveryOwnerKey : undefined}
              headingLevel={standalone ? 2 : 3}
              state={recovery}
              windowNavigation={windowNavigation}
              closedAction={bookRecoveryAction}
              retryHref={fixedSearch?.href ?? hrefFor(retryState ?? data.queryState)}
              {...(fixedSearch && { onRestart: fixedSearch.restart })}
              restartHref={hrefFor({ ...data.queryState, cursor: undefined })}
              onRetry={retryWithoutWaiting}
              locale={locale}
              {...(retryFocus ? { retryRef: retryFocus.retryRef, onRetryFocus: retryFocus.captureRetryFocus } : {})}
            />
          )))
        )}
        {allowed && windowNavigation && (
          <SearchReadingEdge
            visit={windowNavigation}
            reading={navigationReading}
            locale={locale}
            before
            restartInResults={searchRecoveryRestarts(recovery)}
          />
        )}
        {!analyzeInOptions && summary}
        <div inert={pendingWindow ? true : undefined} data-shelf-pending={saveAccess === 'pending' ? true : undefined}>
          {analysis && inspection?.notice}
          {rows.map(({ page, cursor }) => {
            const state = page.queryState;
            const key = cursor ?? '';
            const href = state && windowNavigation ? windowNavigation.href(cursor) : currentSearchHref;
            const presentation = {
              locale,
              publicationRange,
              ratingOrder: page.sort === 'rating',
              scopeType,
              matchedBookTagIds,
              peerHits,
              yearProperties: page.yearProperties,
              factDefinitions: page.conditionMetadata?.properties,
              librarySignedIn,
              subjectHrefFor: href
                ? (subject: { id: string; label: string }) => realmCatalogueSubjectHref(subject, locale, href)
                : undefined,
            };
            const discovery = {
              ...presentation,
              hidePlayed: hide,
              playCheck:
                plan && visibleState?.condition && !pendingWindow
                  ? (id: string) => (
                      <GameSessionCheck
                        key={JSON.stringify([gameOwner, plan.platform, id])}
                        id={id}
                        plan={plan}
                        locale={locale}
                        signedIn={!!librarySignedIn}
                      />
                    )
                  : undefined,
              headingLevel: standalone ? (2 as const) : (3 as const),
              inspect:
                analysis &&
                page.recovery?.status === 'ready' &&
                page.conditionMetadata?.digest === data?.conditionMetadata?.digest
                  ? inspection?.inspect
                  : undefined,
              restartHref: state ? hrefFor({ ...state, cursor: undefined }) : undefined,
              emptyAction: bookRecoveryAction,
            };
            return (
              <div key={key} data-search-batch={key} className="min-w-0 [&+[data-search-batch]]:border-t">
                {page.discovery ? (
                  windowNavigation?.readWindow && state && href ? (
                    <DiscoveryBatch
                      {...discovery}
                      state={page.discovery}
                      request={state}
                      href={href}
                      pending={!!pendingWindow}
                    />
                  ) : (
                    <DiscoveryResults
                      {...discovery}
                      state={page.discovery}
                      renderPersonal={pendingWindow ? undefined : personal?.renderPersonal}
                    />
                  )
                ) : (
                  <ResultList {...presentation} hits={page.result?.subjects ?? []} hitTypes={page.hitTypes} />
                )}
              </div>
            );
          })}
        </div>
        {!pendingWindow &&
          !recovery &&
          !rows.length &&
          !reading.sparse &&
          (data?.discovery ? (
            <DiscoveryResults
              state={data.discovery}
              headingLevel={standalone ? 2 : 3}
              locale={locale}
              emptyAction={bookRecoveryAction}
            />
          ) : (
            <ResultEmptyState headingLevel={standalone ? 2 : 3} locale={locale} actions={bookRecoveryAction} />
          ))}
        {!pendingWindow && reading.sparse && !reading.scan && !reading.failure && !recovery && (
          <p role="status" className="text-sm text-muted-foreground">
            {m.search_recovery_sparse({}, options)}
          </p>
        )}
        {allowed && windowNavigation && reading.failure && !reading.repeated && !reading.failure.blocked && (
          <SearchRecovery
            headingLevel={standalone ? 2 : 3}
            key={JSON.stringify([recoveryOwnerKey, reading.failure.target, reading.failure.direction])}
            state={reading.failure.page?.recovery ?? { status: 'unavailable' }}
            retryHref={windowNavigation.href(reading.failure.target)}
            restartHref={windowNavigation.firstHref}
            onRetry={reading.retry}
            locale={locale}
          />
        )}
        {allowed && windowNavigation && (
          <SearchReadingEdge
            visit={windowNavigation}
            reading={navigationReading}
            locale={locale}
            restartInResults={searchRecoveryRestarts(recovery)}
          />
        )}
        {emptyRecovery && data && executedState && (
          <EmptySearchRecovery
            recovery={emptyRecovery}
            state={executedState}
            locale={locale}
            ownerKey={recoveryOwnerKey}
            observation={emptyRecovery}
            labels={{
              typeLabels: data.typeLabels ?? {},
              typeChoices: data.typeChoices,
              selectedFacetLabels: data.selectedFacetLabels,
              groups: data.groups,
            }}
            onNavigate={onNavigate}
            {...(standalone ? { hrefForState: hrefFor, onEditQuery } : {})}
            onRetry={onRetry}
            {...(retryFocus ? { retryRef: retryFocus.retryRef, onRetryFocus: retryFocus.captureRetryFocus } : {})}
          />
        )}
      </section>
    </>
  );
}
