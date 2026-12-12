import { SearchCoverage } from '../search-context/coverage';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { locales } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { ResultList } from '../results.tsx';
import { ResultEmptyState } from '../result-empty-state';
import { RatingOrderHelp, SearchSort } from '../sort.tsx';
import { type LegacySearchPage } from '../discovery';
import { SearchRecovery } from '../search-recovery-view';
import { EmptySearchRecovery } from '../empty-recovery';
import { BookZeroResults, bookZeroResultsHref } from '../book-zero-results';
import { discoverySearchHref, type SearchLoaderDeps } from '../search-params';
import { ResultKindNavigation } from '../result-kind-navigation';
import { DiscoveryResults } from '../discovery-results';
import { realmCatalogueSubjectHref } from '../realm-catalogue-handoff';
import { SearchWindowControls } from '../search-window';
import type { SearchWindowNavigation } from '../search-window';
import { useSearchLibraryActionHost } from '../library-action-port';

import { useId, type MouseEventHandler } from 'react';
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
  result?: LegacySearchPage | undefined;
  locale: string;
  type?: string | undefined;
  selectedFacets: Record<string, string[]>;
  data?: ResultData | undefined;
  pendingWindow?: SearchPageData | undefined;
  continuationAllowed?: boolean;
  invalid?: boolean;
  onRetry?: (() => PromiseLike<unknown> | void) | undefined;
  retryState?: SearchLoaderDeps | undefined;
  recoveryOwnerKey?: string | undefined;
  onNavigate?: ((href: string) => void) | undefined;
  onResultLink?: MouseEventHandler<HTMLElement> | undefined;
  retryFocus?: Pick<ReturnType<typeof useSearchRetryFocus>, 'regionRef' | 'retryRef' | 'captureRetryFocus'>;
  currentSearchHref?: string | undefined;
  windowNavigation?: SearchWindowNavigation | undefined;
  hrefForState?: ((state: SearchLoaderDeps) => string) | undefined;
  formAction?: string | undefined;
  overlay?: boolean;
  onEditQuery?: (() => void) | undefined;
  personal?: Pick<ReturnType<typeof useDiscoveryPersonalResults>, 'regionRef' | 'renderPersonal' | 'recoveryView'>;
};
const linkClass = cn(buttonVariants({ variant: 'link' }), 'h-auto min-h-7 justify-start p-0');
function messageOptions(locale: string) {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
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
  overlay = false,
  onEditQuery,
}: SearchResultsRegionProps) {
  const { SaveQuery, selectionFromExecuted } = useSearchLibraryActionHost();
  const helpId = useId();
  if (!result && !data?.discovery && !data?.recovery) return null;
  const options = messageOptions(locale);
  const hrefFor = (state: SearchLoaderDeps) => hrefForState?.(state) ?? discoverySearchHref(locale, state);
  const executedState = retryState ?? data?.queryState;
  const savedQuery = selectionFromExecuted(executedState);
  const discoveryPage = data?.discovery?.status === 'ready' ? data.discovery.page : undefined;
  const observation = discoveryPage ?? result;
  const coverage =
    data?.queryState && observation && (!data.recovery || data.recovery.status === 'ready')
      ? { state: retryState ?? data.queryState, data, observation }
      : undefined;
  const coverageHelpId = overlay && coverage && !coverage.state.geo ? helpId : undefined;
  const terminalMiss = data?.discovery
    ? discoveryPage?.hits.length === 0 && discoveryPage.next === null
    : result?.subjects.length === 0 && result.next === null;
  const bookRecoveryHref =
    !invalid && terminalMiss && data?.recovery?.status === 'ready' && executedState
      ? bookZeroResultsHref(executedState, hrefFor)
      : undefined;
  const bookRecoveryAction = bookRecoveryHref ? (
    <BookZeroResults href={bookRecoveryHref} locale={locale} onNavigate={onNavigate} />
  ) : undefined;
  const retryWithoutWaiting = onRetry
    ? () => {
        void onRetry();
      }
    : undefined;
  const subjectHrefFor = currentSearchHref
    ? (subject: { id: string; label: string }) => realmCatalogueSubjectHref(subject, locale, currentSearchHref)
    : undefined;
  const next =
    continuationAllowed && (!data?.recovery || data.recovery.status === 'ready')
      ? data?.discovery?.status === 'ready'
        ? data.discovery.page.next
        : result?.next
      : undefined;
  return (
    <>
      <div className="space-y-2">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{m.search_results({}, options)}</p>
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {savedQuery.state === 'admitted' ? <SaveQuery id="catalogue-search" selection={savedQuery} /> : null}
            <SearchSort
              sort={data?.sort ?? 'relevance'}
              locale={locale}
              query={query}
              type={type}
              facets={selectedFacets}
              state={retryState}
              ratingPopulations={data?.ratingPopulations}
              ratingPopulation={retryState?.ratingPopulation}
              ratingReadiness={data?.ratingReadiness}
              coverageHelpId={coverageHelpId}
              disabled={invalid}
              formAction={formAction}
              {...(overlay ? { hrefForState: hrefFor, onNavigate } : {})}
            />
          </div>
        </div>
        {coverage && (
          <SearchCoverage
            {...coverage}
            locale={locale}
            refreshHref={hrefFor({ ...coverage.state, cursor: undefined })}
            onRefresh={retryWithoutWaiting}
            onFocus={retryFocus?.captureRetryFocus}
            ratingHelp={
              coverageHelpId && (
                <RatingOrderHelp id={coverageHelpId} locale={locale} ratingPopulation={coverage.state.ratingPopulation} />
              )
            }
          />
        )}
        {data?.queryState && !result && (
          <ResultKindNavigation
            kinds={discoveryPage?.kinds}
            state={data.queryState}
            locale={locale}
            disabled={invalid}
            {...(overlay ? { hrefForState: hrefFor, onNavigate } : {})}
          />
        )}
      </div>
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
      {data?.queryState && windowNavigation && (!overlay || data.queryState.cursor || next) && (
        <SearchWindowControls
          window={windowNavigation}
          cursor={data.queryState.cursor}
          query={data.queryState.query}
          locale={locale}
          next={next}
          enabled={continuationAllowed && !invalid && data.recovery?.status !== 'loading'}
        />
      )}
      <section
        id={overlay ? 'header-search-results' : 'search-results'}
        ref={(element) => {
          if (retryFocus) retryFocus.regionRef.current = element;
          if (personal) personal.regionRef.current = element;
          if (windowNavigation) windowNavigation.regionRef.current = element;
        }}
        tabIndex={-1}
        aria-label={m.search_results({}, options)}
        aria-busy={data?.recovery?.status === 'loading' || undefined}
        data-search-results
        className={overlay ? '[&_[data-slot=list-row]:has([data-slot=list-row-link]:focus)]:before:opacity-100' : undefined}
        onClick={onResultLink}
      >
        {personal?.recoveryView}
        {pendingWindow ? (
          <div inert>
            {pendingWindow.discovery ? (
              <DiscoveryResults
                state={pendingWindow.discovery}
                locale={locale}
                yearProperties={pendingWindow.yearProperties}
                factDefinitions={pendingWindow.conditionMetadata?.properties}
              />
            ) : (
              <ResultList
                hits={pendingWindow.result?.subjects ?? []}
                locale={locale}
                hitTypes={pendingWindow.hitTypes}
                yearProperties={pendingWindow.yearProperties}
                factDefinitions={pendingWindow.conditionMetadata?.properties}
              />
            )}
          </div>
        ) : data?.recovery &&
          data.recovery.status !== 'ready' &&
          data.queryState &&
          !(
            ['loading', 'sparse', 'exhausted', 'index-not-ready', 'source-not-ready', 'unavailable'].includes(
              data.recovery.status,
            ) &&
            (data.discovery || result)
          ) ? (
          <SearchRecovery
            state={data.recovery}
            retryHref={hrefFor(retryState ?? data.queryState)}
            restartHref={hrefFor({ ...data.queryState, cursor: undefined })}
            onRetry={retryWithoutWaiting}
            locale={locale}
            {...(retryFocus ? { retryRef: retryFocus.retryRef, onRetryFocus: retryFocus.captureRetryFocus } : {})}
          />
        ) : data?.discovery ? (
          <>
            {data.recovery && data.recovery.status !== 'ready' ? (
              <SearchRecovery
                state={data.recovery}
                retryHref={hrefFor(retryState ?? data.queryState!)}
                restartHref={hrefFor({ ...data.queryState!, cursor: undefined })}
                onRetry={retryWithoutWaiting}
                locale={locale}
                {...(retryFocus ? { retryRef: retryFocus.retryRef, onRetryFocus: retryFocus.captureRetryFocus } : {})}
              />
            ) : null}
            <DiscoveryResults
              state={data.discovery}
              renderPersonal={personal?.renderPersonal}
              locale={locale}
              yearProperties={data.yearProperties}
              factDefinitions={data.conditionMetadata?.properties}
              subjectHrefFor={subjectHrefFor}
              restartHref={data.queryState ? hrefFor({ ...data.queryState, cursor: undefined }) : undefined}
              emptyAction={bookRecoveryAction}
            />
            {!bookRecoveryAction &&
            data.recovery?.status === 'ready' &&
            executedState &&
            data.discovery.status === 'ready' &&
            data.discovery.page.hits.length === 0 &&
            data.discovery.page.next === null &&
            executedState.cursor === undefined &&
            data.discovery.page.emptyRecovery ? (
              <EmptySearchRecovery
                recovery={data.discovery.page.emptyRecovery}
                state={executedState}
                locale={locale}
                ownerKey={recoveryOwnerKey}
                observation={data.discovery.page.emptyRecovery}
                labels={{
                  typeLabels: data.typeLabels ?? {},
                  typeChoices: data.typeChoices,
                  selectedFacetLabels: data.selectedFacetLabels,
                  groups: data.groups,
                }}
                onNavigate={onNavigate}
                {...(overlay ? { hrefForState: hrefFor, onEditQuery } : {})}
                onRetry={onRetry}
                {...(retryFocus ? { retryRef: retryFocus.retryRef, onRetryFocus: retryFocus.captureRetryFocus } : {})}
              />
            ) : null}
          </>
        ) : result?.subjects.length === 0 ? (
          <>
            <ResultEmptyState locale={locale} actions={bookRecoveryAction} />
            {!bookRecoveryAction &&
            data &&
            executedState &&
            executedState.cursor === undefined &&
            result.next === null &&
            (!data?.recovery || data.recovery.status === 'ready') &&
            result.emptyRecovery ? (
              <EmptySearchRecovery
                recovery={result.emptyRecovery}
                state={executedState}
                locale={locale}
                ownerKey={recoveryOwnerKey}
                observation={result.emptyRecovery}
                labels={{
                  typeLabels: data?.typeLabels ?? {},
                  typeChoices: data?.typeChoices ?? [],
                  selectedFacetLabels: data?.selectedFacetLabels ?? {},
                  groups: data?.groups ?? [],
                }}
                onNavigate={onNavigate}
                {...(overlay ? { hrefForState: hrefFor, onEditQuery } : {})}
                onRetry={onRetry}
                {...(retryFocus ? { retryRef: retryFocus.retryRef, onRetryFocus: retryFocus.captureRetryFocus } : {})}
              />
            ) : null}
          </>
        ) : (
          <>
            <ResultList
              hits={result?.subjects ?? []}
              locale={locale}
              hitTypes={data?.hitTypes ?? {}}
              yearProperties={data?.yearProperties ?? []}
              factDefinitions={data?.conditionMetadata?.properties}
              subjectHrefFor={subjectHrefFor}
            />
          </>
        )}
      </section>
    </>
  );
}
