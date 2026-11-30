import { SearchCoverage } from '../search-context/coverage';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Empty, EmptyHeader, EmptyTitle } from '@rezics/ui/shadcn/empty';
import { cn } from '@rezics/ui/utils';
import { locales } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { ResultList } from '../results.tsx';
import { SearchSort } from '../sort.tsx';
import { type LegacySearchPage } from '../discovery';
import { SearchRecovery } from '../search-recovery-view';
import { EmptySearchRecovery } from '../empty-recovery';
import { discoverySearchHref, type SearchLoaderDeps } from '../search-params';
import { ResultKindNavigation } from '../result-kind-navigation';
import { DiscoveryResults } from '../discovery-results';
import { realmCatalogueSubjectHref } from '../realm-catalogue-handoff';
import { SearchWindowControls } from '../search-window';
import type { SearchWindowNavigation } from '../search-window';
import { useSearchLibraryActionHost } from '../library-action-port';
import { isBookCatalogueType } from '../search-request';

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
  signedIn?: boolean | undefined;
  selectedFacets: Record<string, string[]>;
  data?: ResultData | undefined;
  continuationAllowed?: boolean;
  invalid?: boolean;
  onRetry?: (() => PromiseLike<unknown> | void) | undefined;
  retryState?: SearchLoaderDeps | undefined;
  recoveryOwnerKey?: string | undefined;
  onNavigate?: ((href: string) => void) | undefined;
  retryFocus?: Pick<ReturnType<typeof useSearchRetryFocus>, 'regionRef' | 'retryRef' | 'captureRetryFocus'>;
  currentSearchHref?: string | undefined;
  windowNavigation?: SearchWindowNavigation | undefined;
  hrefForState?: ((state: SearchLoaderDeps) => string) | undefined;
  formAction?: string | undefined;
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
  signedIn,
  selectedFacets,
  data,
  continuationAllowed = true,
  invalid = false,
  onRetry,
  retryState = data?.queryState,
  recoveryOwnerKey,
  onNavigate,
  retryFocus,
  currentSearchHref,
  personal,
  windowNavigation,
  hrefForState,
  formAction,
}: SearchResultsRegionProps) {
  const { SaveQuery, selectionFromExecuted } = useSearchLibraryActionHost();
  if (!result && !data?.discovery && !data?.recovery) return null;
  const options = messageOptions(locale);
  const hrefFor = (state: SearchLoaderDeps) => hrefForState?.(state) ?? discoverySearchHref(locale, state);
  const executedState = retryState ?? data?.queryState;
  const bookCards = !executedState?.resourceScope && isBookCatalogueType(type ?? executedState?.type);
  const savedQuery = selectionFromExecuted(executedState);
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
  const windows = data?.queryState && windowNavigation && (
    <SearchWindowControls
      window={windowNavigation}
      cursor={data.queryState.cursor}
      query={data.queryState.query}
      locale={locale}
      next={next}
      enabled={continuationAllowed && !invalid && data.recovery?.status !== 'loading'}
    />
  );
  const hasBooks =
    bookCards &&
    Boolean(result?.subjects.length || (data?.discovery?.status === 'ready' && data.discovery.page.hits.length));
  const coverage = data?.queryState &&
    (data.discovery?.status === 'ready' || result) &&
    (!data.recovery || data.recovery.status === 'ready') && (
      <SearchCoverage
        state={retryState ?? data.queryState}
        data={data}
        observation={data.discovery?.status === 'ready' ? data.discovery.page : result!}
        locale={locale}
        refreshHref={hrefFor({ ...(retryState ?? data.queryState), cursor: undefined })}
        onRefresh={retryWithoutWaiting}
        onFocus={retryFocus?.captureRetryFocus}
      />
    );
  const sortControl = (
    <SearchSort
      sort={data?.sort ?? 'relevance'}
      locale={locale}
      query={query}
      type={type}
      facets={selectedFacets}
      state={executedState}
      ratingPopulations={data?.ratingPopulations}
      ratingPopulation={executedState?.ratingPopulation}
      ratingReadiness={data?.ratingReadiness}
      disabled={invalid}
      formAction={formAction}
    />
  );
  return (
    <>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{m.search_results({}, options)}</p>
          <div className="flex flex-wrap items-center gap-3">
            {savedQuery.state === 'admitted' ? <SaveQuery id="catalogue-search" selection={savedQuery} /> : null}
            {bookCards ? (
              <details className="min-w-0">
                <summary className="w-fit cursor-pointer select-none rounded-sm text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
                  {m.search_sort_label({}, options)}
                </summary>
                {sortControl}
              </details>
            ) : (
              sortControl
            )}
          </div>
        </div>
        {data?.queryState && !result && (
          <ResultKindNavigation
            kinds={data.discovery?.status === 'ready' ? data.discovery.page.kinds : undefined}
            state={data.queryState}
            locale={locale}
            disabled={invalid}
          />
        )}
      </div>
      {!hasBooks && coverage}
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
              sort: data.sort === 'rating' ? 'rating' : undefined,
            })}
          >
            {m.search_facet_retry({}, options)}
          </a>
        </p>
      )}
      {!hasBooks && windows}
      <section
        id="search-results"
        ref={(element) => {
          if (retryFocus) retryFocus.regionRef.current = element;
          if (personal) personal.regionRef.current = element;
          if (windowNavigation) windowNavigation.regionRef.current = element;
        }}
        tabIndex={-1}
        aria-label={m.search_results({}, options)}
        data-search-results
      >
        {personal?.recoveryView}
        {data?.recovery &&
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
              bookCards={bookCards}
              signedIn={signedIn}
              restartHref={data.queryState ? hrefFor({ ...data.queryState, cursor: undefined }) : undefined}
            />
            {data.recovery?.status === 'ready' &&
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
                onRetry={onRetry}
                {...(retryFocus ? { retryRef: retryFocus.retryRef, onRetryFocus: retryFocus.captureRetryFocus } : {})}
              />
            ) : null}
          </>
        ) : result?.subjects.length === 0 ? (
          <>
            <Empty className="border">
              <EmptyHeader>
                <EmptyTitle className="text-base font-normal">{m.search_no_results({}, options)}</EmptyTitle>
              </EmptyHeader>
            </Empty>
            {data &&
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
              bookCard={bookCards}
              signedIn={signedIn}
            />
          </>
        )}
      </section>
      {hasBooks && windows}
      {hasBooks && coverage}
    </>
  );
}
