import { ClientOnly } from '@tanstack/react-router';
import { hasPublicationRange } from '../release-search-date';
import { removeSearchResourceScope } from '../advanced-scope';
import { appliedFilterExpression } from '../search-context/predicate';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ResourceDetailsDialog } from '../../resource-details';
import { useRef, useState, type ReactNode, type MouseEventHandler } from 'react';
import { ListToolbar } from '@rezics/ui/toolbar';
import { searchRequiresCurrentReader } from '../scoped-search-lifetime';
import type { Labels } from '../../subject/public-labels';
import { SearchCoverage, searchSortLabel } from '../search-context/coverage';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { locales } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { localizedLabel, ResultList } from '../results.tsx';
import { ResultEmptyState } from '../result-empty-state';
import { RatingReadinessMessage } from '../rating-population-control';
import { SearchSort } from '../sort.tsx';
import { type CatalogueSearchPage } from '../discovery';
import { SearchRecovery } from '../search-recovery-view';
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
import { SearchWindowControls } from '../search-window';
import type { SearchWindowNavigation } from '../search-window';

import { ArrowDownUp, ChevronDown } from 'lucide-react';
import type { SearchPageData } from '../search-query-contract';
import type { useSearchRetryFocus } from '../search-retry-focus';
import type { useDiscoveryPersonalResults } from '../discovery-personal-host';
type ResultData = Pick<
  SearchPageData,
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
        filters?: ReactNode;
        feed: ReactNode;
        bookTagNames?: Labels | undefined;
      }
    | undefined;
  share?: ReactNode;
  save?: ReactNode;
  fixedSearch?: { href: string; restart(): void; toolbar(coverage: ReactNode, sort: string): ReactNode };
  saveAccess?: 'pending' | 'signed-out' | 'host';
  onEditQuery?: (() => void) | undefined;
  personal?: Pick<ReturnType<typeof useDiscoveryPersonalResults>, 'regionRef' | 'renderPersonal' | 'recoveryView'>;
};
function SearchOrder({
  label,
  sort,
  order,
  locale,
  className,
  children,
}: {
  label: string;
  sort: string;
  order: string;
  locale: string;
  className: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <ClientOnly
      fallback={
        <details className={cn('relative', className)}>
          <NativeDisclosureSummary>
            {label} · {order}
          </NativeDisclosureSummary>
          <div className="absolute end-0 z-20 max-h-[60dvh] w-xl max-w-[80vw] overflow-auto rounded-xl bg-popover p-3 shadow-lg">
            {children(() => {})}
          </div>
        </details>
      }
    >
      <Button
        data-search-order={sort}
        ref={trigger}
        type="button"
        variant="ghost"
        size="sm"
        className={cn('ui-touch-target h-auto min-h-9 max-w-full gap-1.5 px-1 whitespace-normal', className)}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <ArrowDownUp aria-hidden className="size-4 shrink-0" />
        <span className="sr-only">{label} </span>
        {order}
        <ChevronDown aria-hidden />
      </Button>
      <ResourceDetailsDialog label={label} locale={locale} triggerRef={trigger} open={open} onOpenChange={setOpen}>
        {children(() => setOpen(false))}
      </ResourceDetailsDialog>
    </ClientOnly>
  );
}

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
  if (!result && !data?.discovery && !data?.recovery) return null;
  const options = messageOptions(locale);
  const hrefFor = (state: SearchLoaderDeps) => hrefForState?.(state) ?? discoverySearchHref(locale, state);
  const executedState = retryState ?? data?.queryState;
  const discoveryPage = data?.discovery?.status === 'ready' ? data.discovery.page : undefined;
  const observation = discoveryPage ?? result;
  let scopeType: string | undefined;
  if (standalone && !invalid && executedState && data) {
    const selected = executedState.facets.type;
    const single = selected?.length === 1 ? selected[0] : undefined;
    if (type && type === executedState.type && localizedLabel(data.typeLabels ?? {}, locale).text) scopeType = type;
    else if (single && data.selectedFacetLabels.type?.[single]?.text) scopeType = single;
  }
  const coverage =
    data?.queryState && observation && (!data.recovery || data.recovery.status === 'ready')
      ? { state: retryState ?? data.queryState, data, observation }
      : undefined;
  const terminalMiss = data?.discovery
    ? discoveryPage?.hits.length === 0 && discoveryPage.next === null
    : result?.subjects.length === 0 && result.next === null;
  const missed = !invalid && terminalMiss && data?.recovery?.status === 'ready';
  const originalTitle =
    standalone && !fixedSearch && !invalid && !pendingWindow && executedState
      ? originalOpeningTitle(executedState)
      : undefined;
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
  const next =
    continuationAllowed && (!data?.recovery || data.recovery.status === 'ready')
      ? data?.discovery?.status === 'ready'
        ? data.discovery.page.next
        : result?.next
      : undefined;
  const recovery = data?.recovery && data.recovery.status !== 'ready' ? data.recovery : undefined;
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
  const sortLabel = searchSortLabel(sort, options, retryState);
  return (
    <>
      {fixedSearch ? (
        fixedSearch.toolbar(coverage && <SearchCoverage savedSearch {...coverage} locale={locale} />, sortLabel)
      ) : (
        <ListToolbar
          label={m.search_results({}, options)}
          className="gap-x-2 gap-y-1 border-b pb-2 sm:gap-x-4 [&:has(+[data-search-windows])]:border-0 [&:has(+[data-search-windows])]:pb-0"
          filters={
            <>
              {criteriaToolbar?.filters}
              {originalTitle ? (
                <OriginalOpeningDialog
                  key={JSON.stringify([locale, originalTitle])}
                  title={originalTitle}
                  locale={options.locale}
                />
              ) : null}
              {!coverage && criteriaToolbar?.edit()}
              {/* A restricted family uses the exact type picker in Filters. “All” would suggest an unrestricted search. */}
              {data?.queryState && !result && !(subjectRestricted && discoveryPage) && (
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
          sort={
            <SearchOrder
              label={m.search_sort_label({}, options)}
              sort={sort}
              order={sortLabel}
              locale={locale}
              className={subjectRestricted ? 'me-auto' : 'sm:ms-auto'}
            >
              {(close) => (
                <SearchSort
                  key={JSON.stringify([ratingViewer, data?.recovery?.status])}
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
                  onApply={close}
                  disabled={invalid}
                  formAction={formAction}
                  {...(standalone ? { hrefForState: hrefFor, onNavigate } : {})}
                />
              )}
            </SearchOrder>
          }
          actions={
            <>
              {coverage && standalone && !criteriaToolbar && share}
              {coverage ? (
                <SearchCoverage
                  bookTagNames={criteriaToolbar?.bookTagNames}
                  actions={(dismiss) => (
                    <>
                      {criteriaToolbar?.edit(dismiss)}
                      {(!standalone || criteriaToolbar) && share}
                      {save}
                      {criteriaToolbar?.feed}
                    </>
                  )}
                  analysis={
                    analysis &&
                    analyzeInOptions && (
                      <div onClick={onResultLink} className="empty:hidden">
                        <ResultAnalysis
                          {...(discoveryPage
                            ? discoverySubjects(discoveryPage)
                            : { hits: result?.subjects ?? [], hitTypes: data?.hitTypes ?? {} })}
                          locale={locale}
                          yearProperties={data?.yearProperties ?? []}
                          factDefinitions={data?.conditionMetadata?.properties}
                          subjectHrefFor={subjectHrefFor}
                        />
                      </div>
                    )
                  }
                  {...coverage}
                  locale={locale}
                  refreshHref={hrefFor({ ...coverage.state, cursor: undefined })}
                  onRefresh={retryWithoutWaiting}
                  onFocus={retryFocus?.captureRetryFocus}
                />
              ) : null}
            </>
          }
        />
      )}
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
      {data?.queryState && windowNavigation && recovery?.status !== 'collection-order-unsupported' && (
        <SearchWindowControls
          window={windowNavigation}
          compact={standalone}
          cursor={data.queryState.cursor}
          query={data.queryState.query}
          locale={locale}
          next={next}
          enabled={continuationAllowed && !invalid && data.recovery?.status !== 'loading'}
        />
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
        aria-busy={data?.recovery?.status === 'loading' || undefined}
        data-search-results
        className={
          standalone
            ? cn(
                'scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] rounded-md focus-visible:outline-offset-6 [[data-search-windows]+&]:scroll-mt-[min(45dvh,22rem)] [&_.list-row-overlay:focus]:before:opacity-100',
                // Allow for the sticky page controls above and the first identifying line below the title.
                '[&_a]:scroll-mt-[calc(var(--shell-header-height,4rem)+4rem)] [&_a]:scroll-mb-[calc(var(--bottom-nav-height,0px)+3rem)]',
              )
            : undefined
        }
        onClick={onResultLink}
      >
        {personal?.recoveryView}
        {pendingWindow ? (
          <div inert>
            {pendingWindow.discovery ? (
              <DiscoveryResults
                headingLevel={standalone ? 2 : 3}
                state={pendingWindow.discovery}
                locale={locale}
                publicationRange={publicationRange}
                yearProperties={pendingWindow.yearProperties}
                factDefinitions={pendingWindow.conditionMetadata?.properties}
              />
            ) : (
              <ResultList
                hits={pendingWindow.result?.subjects ?? []}
                locale={locale}
                publicationRange={publicationRange}
                hitTypes={pendingWindow.hitTypes}
                yearProperties={pendingWindow.yearProperties}
                factDefinitions={pendingWindow.conditionMetadata?.properties}
              />
            )}
          </div>
        ) : (
          <>
            {unavailableOrder && retryState ? (
              <RatingReadinessMessage
                readiness={unavailableOrder}
                restartHref={hrefFor({ ...retryState, cursor: undefined })}
                locale={locale}
              />
            ) : (
              recovery &&
              data?.queryState && (
                <SearchRecovery
                  key={recovery.status === 'collection-preparing' ? recoveryOwnerKey : undefined}
                  headingLevel={standalone ? 2 : 3}
                  state={recovery}
                  closedAction={bookRecoveryAction}
                  retryHref={fixedSearch?.href ?? hrefFor(retryState ?? data.queryState)}
                  {...(fixedSearch && { onRestart: fixedSearch.restart })}
                  restartHref={hrefFor({ ...data.queryState, cursor: undefined })}
                  onRetry={retryWithoutWaiting}
                  locale={locale}
                  {...(retryFocus ? { retryRef: retryFocus.retryRef, onRetryFocus: retryFocus.captureRetryFocus } : {})}
                />
              )
            )}
            {(!recovery || retainedRows) &&
              (data?.discovery ? (
                <DiscoveryResults
                  headingLevel={standalone ? 2 : 3}
                  analysis={analysis && !analyzeInOptions}
                  state={data.discovery}
                  triangleRange={data.queryState?.ranges?.['rezics:triangleCount']}
                  assetRelease={
                    analysis &&
                    !fixedSearch &&
                    data.recovery?.status === 'ready' &&
                    data.queryState &&
                    !searchRequiresCurrentReader(data.queryState)
                      ? data.conditionMetadata?.digest
                      : undefined
                  }
                  renderPersonal={personal?.renderPersonal}
                  locale={locale}
                  yearProperties={data.yearProperties}
                  factDefinitions={data.conditionMetadata?.properties}
                  librarySignedIn={librarySignedIn}
                  publicationRange={publicationRange}
                  scopeType={scopeType}
                  subjectHrefFor={subjectHrefFor}
                  restartHref={data.queryState ? hrefFor({ ...data.queryState, cursor: undefined }) : undefined}
                  emptyAction={bookRecoveryAction}
                />
              ) : result?.subjects.length === 0 && next ? (
                <p role="status" className="text-sm text-muted-foreground">
                  {m.search_recovery_sparse({}, options)}
                </p>
              ) : result?.subjects.length === 0 ? (
                <ResultEmptyState headingLevel={standalone ? 2 : 3} locale={locale} actions={bookRecoveryAction} />
              ) : (
                <ResultList
                  analysis={analysis && !analyzeInOptions}
                  hits={result?.subjects ?? []}
                  locale={locale}
                  hitTypes={data?.hitTypes ?? {}}
                  yearProperties={data?.yearProperties ?? []}
                  factDefinitions={data?.conditionMetadata?.properties}
                  librarySignedIn={librarySignedIn}
                  publicationRange={publicationRange}
                  scopeType={scopeType}
                  subjectHrefFor={subjectHrefFor}
                />
              ))}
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
          </>
        )}
      </section>
    </>
  );
}
