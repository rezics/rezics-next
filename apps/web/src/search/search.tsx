import { bookCharacters, isBookCount } from '../subject/book-count-properties';
import {
  CatalogueFilters,
  catalogueGroups,
  cataloguePanels,
  catalogueTagName,
  type CatalogueChange,
} from './catalogue-filters';
import { bookCharacterBandLabel } from '../subject/book-character-choices';
import { useSubjectLabelPage } from '../subject/public-labels';
import { referenceId } from '../subject/pasted-reference';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import {
  FilterChip,
  FilterLayout,
  FilterRail,
  FilterSummary,
  FilterTrigger,
  useFilterRail,
} from '@rezics/ui/filter-panel';
import { CatalogueScope } from './catalogue-scope';
import { useSearchLibraryActionHost } from './library-action-port';
import { SearchCriteria } from './search-context/coverage';
import { SaveSearchFeed } from '../feeds/search-editor';
import { websiteSignInHref } from '../session/return-target';
import { ResourceIdentifier } from '../resource-identifier';
import { AccountActionDialog } from '../session/account-action-dialog';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ResourceDetails } from '../resource-details';
import { languageDisplayName } from './language-display-name';
import { refineSearch } from './query-refinement';
import { SearchTextMeaning } from './search-text-meaning';
import { usesQueryTextOperators } from './query-text-operators';
import { QueryTextRecovery, queryTextDiagnosis } from './query-text-recovery';
import { RealmAuthorSearchEntry } from './realm-author-search';

export {
  correctSearchInput,
  discoverySearchHref,
  facetValuesFromSearch,
  rangeValuesFromSearch,
  removeSearchInput,
  searchFormFields,
  searchInputDependency,
  searchInputFingerprint,
  searchLoaderDeps,
  searchParams,
  searchUrlIntake,
} from './search-params';
export type {
  SearchInputIssue,
  SearchInputIssueReason,
  SearchLoaderDeps,
  SearchParams,
  SearchUrlIntake,
} from './search-params';
import { useSearchWindow, type SearchWindowReader } from './search-window';
import { realmCatalogueWindow } from './realm-catalogue-window';
import { SearchResultsRegion } from './search-regions/results';
import { QuerySharePreview } from './query-share-preview';
import { SearchMapHandoff } from './search-map-handoff';
import { parseQueryShare, queryShareRestriction, shareUnavailable } from './query-share';

import { pickText } from '@rezics/composition';
import { useLocation, useRouter } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { BottomSheet } from '@rezics/ui/bottom-sheet';

import { Bookmark, PencilIcon, SlidersHorizontalIcon, XIcon } from 'lucide-react';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { cn } from '@rezics/ui/utils';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { getLocale, locales } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { kernelClient } from '../kernel/client.ts';
import { requestLanguages } from '../kernel/languages.ts';
import { readWithin } from '../kernel/read-deadline';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { bundledTypeDescriptions } from '@rezics/definitions/bundled-display';
import { PageHeading } from '../shell/page-heading';
import { localizedLabel } from './results.tsx';
import { BookCatalogueNavigation } from './book-catalogue-navigation';

import {
  bookCatalogueSelection,
  catalogueCharacterBands,
  discoveryRequest,
  isBookCatalogueSearch,
  realmSearchRequest,
} from './search-request.ts';
import { applicableRefinementProperties, conditionFacets } from './refinement/model';
import { Refinement } from './refinement/refinement';
import { readRefinement } from './refinement/server';
import { preparationDelay, SearchProgress } from './search-window/progress';
import { facetPreparing, type FacetState, type RequestedFacet } from './refinement/request';
import { createRangeDraftState, rangeFromDraft, updateRangeDraft, type RangeDraft } from './refinement/range-draft';
import { readDiscoveryKinds, type DiscoveryKindsState } from './discovery';
import {
  facetSearchInvalidation,
  readSearchOutcome,
  searchPageForRecovery,
  searchPreparing,
  searchRecoveryFromResponse,
  searchUnavailablePage,
  type SearchRecoveryState,
} from './search-recovery';

import { useSearchRetryFocus } from './search-retry-focus';
import { discoverySearchHref, realmCatalogueSearchLoaderDeps, type SearchLoaderDeps } from './search-params';
import {
  parseSearchResourceScope,
  removeSearchResourceScope,
  searchFilterWithScope,
  type SearchResourceScope,
} from './advanced-scope';
import { applySearchFacetState, requestParams, searchFacetRetry, type SearchFacetRetry } from './search-application';
import { validateSearchInput } from './search-query-input';
import type { BookSearchPresentation, SearchPageData } from './search-query-contract';
import { searchReadTimeout } from './search-read-timeout';
export type { SearchFacetValueLabel, SearchPageData } from './search-query-contract';
import {
  collectionBlocksApply,
  projectCollectionScope,
  collectionOrRealmRating,
  searchStateWithoutScope,
} from './search-scope-restart';
import { namedKinds } from './kind-choice';
import { DiscoveryKinds, KindSelectionSummary } from './discovery-kinds';

import { useDiscoveryPersonalResults } from './discovery-personal-host';

import { createPortal } from 'react-dom';
import {
  useRegisterHeaderSearchFilters,
  useSearchComposer,
  useVisibleSearchQuery,
  type SearchEditor,
} from './header-search/filter-region';
import { SearchPreview } from './search-preview';
import { hasResultSearchIntent } from './search-intent';
import { isGeneralSearchPath } from './search-address';
import { ConditionEditor, conditionEditorHasRawEdits, type ConditionEditorDraftState } from './condition-editor';
import { searchQuantityUnitText } from './condition-quantity';
import type { ConditionEntityContext } from './condition-entity';
import { SearchRealmDiscovery } from './realm-discovery';
import { isRealmDiscoverySearch, type RealmDiscoveryReader } from './realm-discovery-loader';
import { readScopedSearchReader } from './search-reader';
import { RATING_POPULATION_FIELD } from './rating-population';
import {
  RESOURCE_LANGUAGE_PROPERTY,
  RESOURCE_LANGUAGE_SELECTION_LIMIT,
  withoutResourceLanguageSelection,
} from './language-refinement';
import {
  searchNeedsAdvanced,
  searchRequiresCurrentReader,
  searchSessionLifetime,
  searchUsesSession,
} from './scoped-search-lifetime';
import { sessionCsrfToken, useSession } from '../session/query';
import { searchSessionOwner, searchSessionSubject } from './search-session-owner';
import { useSearchQuery } from './use-search-query';
import type { RealmDiscoveryState } from '../community/realm-discovery';
import { conditionAdmission, conditionSearchState } from './condition-editor-model';
import { presetText, releasedPresetName } from './condition-preset-model';
import { appliedFilterExpression } from './search-context/predicate';
import {
  FILTER_LIMITS,
  bookCharacterFilter,
  readBookCharacterBands,
  type BookCharacterBand,
  type DiscoveryFilterDocument,
  type FilterRange,
} from '@rezics/filter';
import { conditionConceptProperty, conditionConceptSuggestionFilter } from './condition-targets';
import { createFilterDraft, resetFilterDraft } from './filter-draft-reset';
import { filterApplicationCopy } from './filter-application-copy';
import { useFilterSurfaceFocus, type FilterSurface } from './filter-surface-focus';
import { assetCodeLabel, assetCodeOptions, assetValueLabel, browseAssetKinds } from '../features/catalogue/asset-codes';
import { sheetUnits } from '../features/catalogue/asset-grid';
import {
  assetCriteria,
  assetFormat,
  assetLicence,
  gridRanges,
  SheetGrid,
  TriangleLimit,
  triangles,
} from './asset-criteria';
import { assetScope } from './asset-scope';
import { PendingBookTag, useBookTagDraft } from './book-tag-draft';
import { BookCriteria, countRangeLabel, tagLabels, useBookTagLabels } from './book-criteria';
import {
  bookConditions,
  bookCriteriaType,
  bookFields,
  bookKeywords,
  collectionResultTags,
  excludedCollectionTag,
  isBookCountRange,
  plainBookSearch,
  readingChoices,
  readingPageChoices,
} from './book-criteria-model';
import { conditionTreeCanSubmit } from './condition-tree-edit';
import { useConditionComposition } from './condition-composition';
function conditionEntityLookupContext(
  data: SearchPageData | undefined,
  locale: string,
  reader: string | null,
): ConditionEntityContext | undefined {
  if (!data?.conditionMetadata) return undefined;
  const base = {
    locale,
    ...(reader ? { reader } : {}),
    ...(data.conditionMetadata.digest ? { release: data.conditionMetadata.digest } : {}),
  };
  if (!data.queryState) return { ...base, available: false };
  const state = data.queryState;
  const parsedScope = parseSearchResourceScope(state.filter);
  const scope = state.resourceScope ?? parsedScope.scope;
  const scopeMismatch =
    parsedScope.scope !== undefined &&
    scope !== undefined &&
    (parsedScope.scope.kind !== scope.kind || parsedScope.scope.id !== scope.id.toLowerCase());
  const missingScope = parsedScope.scope !== undefined && scope === undefined;
  const otherReaderBound = searchRequiresCurrentReader({
    ...state,
    resourceScope: undefined,
    ratingPopulation: undefined,
  });
  return {
    ...base,
    ...(scope ? { resourceScope: scope } : {}),
    available:
      typeof data.conditionMetadata.digest === 'string' &&
      data.conditionMetadata.digest.length > 0 &&
      !parsedScope.invalidInput &&
      !scopeMismatch &&
      !missingScope &&
      state.ratingPopulation === undefined &&
      !otherReaderBound &&
      (scope === undefined || reader !== null),
  };
}
const readKindsWithLocale = createServerFn({ method: 'GET' })
  .validator(validateSearchInput)
  .handler(async ({ data }) => {
    if (!data.kindCursor) throw new Error('Missing kind cursor');
    const requestContext = getRequest();
    const reader = await readScopedSearchReader(requestContext);
    if (!reader || data.reader !== reader.owner)
      return { status: 'unavailable' as const, recovery: { status: 'session' as const } };
    if (collectionOrRealmRating(data)) return { status: 'unavailable' as const };
    if (data.resourceScope?.kind === 'realm') {
      const request = {
        ...realmSearchRequest({ ...requestParams(data), cursor: undefined }, requestLanguages(data.locale)),
        kindCursor: data.kindCursor,
        limit: 1,
      };
      const outcome = await readSearchOutcome(
        request,
        (body) =>
          kernelClient(data.locale).subjects.$search.post(body, {
            ...(reader?.authorization ? { headers: { authorization: reader.authorization } } : {}),
            fetch: { signal: requestContext.signal, cache: 'no-store' },
          }),
        requestContext.signal,
      );
      if (outcome.result?.kinds) {
        const { values, omitted, next } = outcome.result.kinds;
        return {
          status: 'ready' as const,
          kinds: {
            values: values.map(({ count: _count, ...kind }) => kind),
            ...(omitted ? { omitted } : {}),
            next,
          },
          asOf: outcome.result.as_of,
        };
      }
      const recovery = outcome.recovery;
      const status: Exclude<DiscoveryKindsState['status'], 'ready'> =
        recovery.status === 'closed'
          ? 'closed'
          : recovery.status === 'denied' || recovery.status === 'session'
            ? 'denied'
            : recovery.status === 'restart'
              ? 'restart'
              : recovery.status === 'invalid' || recovery.status === 'invalid-cursor'
                ? 'invalid'
                : recovery.status === 'index-not-ready' || recovery.status === 'source-not-ready'
                  ? 'preparing'
                  : 'unavailable';
      return { status, ...(status === 'unavailable' ? { retryable: true } : {}), recovery };
    }
    let recovery: SearchRecoveryState | undefined;
    const state = await readDiscoveryKinds(
      discoveryRequest(requestParams(data), requestLanguages(data.locale)),
      data.kindCursor,
      async (body) => {
        const response = await kernelClient(data.locale).subjects.$search.post(body, {
          ...(reader?.authorization ? { headers: { authorization: reader.authorization } } : {}),
          fetch: { signal: getRequest().signal, cache: 'no-store' },
        });
        if (response.error || response.status !== 200)
          recovery = searchRecoveryFromResponse(response, Date.now(), data.kindCursor);
        return response;
      },
    );
    if (state.status === 'closed') recovery = { status: 'closed' };
    return { ...state, ...(recovery ? { recovery } : {}) };
  });

const prepareShareWithLocale = createServerFn({ method: 'GET' })
  .validator(validateSearchInput)
  .handler(async ({ data }) => {
    const reader = await readScopedSearchReader(getRequest());
    if (!reader || data.reader !== reader.owner) return shareUnavailable();
    const state = requestParams(data);
    const restriction = queryShareRestriction(state);
    if (restriction) return restriction;
    const body = discoveryRequest({ ...state, cursor: undefined }, requestLanguages(data.locale));
    const response = await kernelClient(data.locale).subjects.$search.post(
      { ...body, prepareShare: true },
      {
        ...(reader?.authorization ? { headers: { authorization: reader.authorization } } : {}),
        fetch: { signal: getRequest().signal, cache: 'no-store' },
      },
    );
    return response.status === 200 ? parseQueryShare(response.data) : shareUnavailable();
  });

const linkClass = cn(
  buttonVariants({ variant: 'link', size: 'sm' }),
  'ui-touch-target h-auto min-h-8 justify-start p-0',
);
type MessageOptions = { locale: (typeof locales)[number] };

function messageOptions(locale: string): MessageOptions {
  return { locale: locales.find((value) => value === locale) ?? 'en' };
}

/** The short loading region and the public filter names can finish on different paints. */
function revealAfterRemoval(region: HTMLElement) {
  const page = region.closest('[data-search-page]');
  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => controller.abort();
  function reveal() {
    if (signal.aborted || document.activeElement !== region || !region.isConnected) return stop();
    const style = getComputedStyle(region);
    const header = Number.parseFloat(style.getPropertyValue('--shell-header-height')) || 0;
    const footer = Number.parseFloat(style.getPropertyValue('--bottom-nav-height')) || 0;
    const available = window.innerHeight - header - footer;
    const bounds = region.getBoundingClientRect();
    // A long list only needs its beginning in view.
    const lineHeight = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize);
    const height = bounds.height <= available ? bounds.height : lineHeight;
    if (bounds.top < header || bounds.top + height > window.innerHeight - footer)
      region.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }
  reveal();
  if (!page || signal.aborted || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(reveal);
  observer.observe(page);
  observer.observe(region);
  signal.addEventListener('abort', () => observer.disconnect());
  region.addEventListener('blur', stop, { signal });
  for (const event of ['keydown', 'pointerdown', 'wheel', 'touchstart', 'popstate', 'pagehide'])
    window.addEventListener(event, stop, { capture: true, passive: true, signal });
}

function readPageRefinement(
  state: SearchLoaderDeps,
  facets: RequestedFacet[],
  locale: string,
  signal: AbortSignal,
  reader: string | null,
) {
  if (!reader) return Promise.resolve<FacetState>({ status: 'restart', httpStatus: 401, code: 'reader_changed' });
  return readRefinement({
    data: {
      query: state.query,
      ...(state.syntax ? { syntax: state.syntax } : {}),
      locale,
      reader,
      conditions: {
        ...(state.type ? { type: state.type } : {}),
        facetValues: withoutResourceLanguageSelection(state).facets,
        ...(state.kinds ? { kinds: state.kinds } : {}),
        ...(state.languages ? { languages: state.languages } : {}),
        ...(state.filter ? { filter: state.filter } : {}),
        ...(state.resourceScope ? { resourceScope: state.resourceScope } : {}),
        ...(state.ratingPopulation ? { ratingPopulation: state.ratingPopulation } : {}),
        ...(state.ranges ? { ranges: state.ranges } : {}),
        ...(state.condition ? { condition: state.condition } : {}),
      },
      facets,
    },
    signal,
    headers: { 'X-CSRF-Token': sessionCsrfToken() ?? '' },
  });
}

/** Portable links encode a Type list as a document. Give that one predicate the same
 * editable choices as a broadened visit, without changing the incoming address or reader. */
function catalogueControls(page: SearchPageData | undefined): SearchPageData | undefined {
  const state = page?.queryState;
  if (!page || !state || (!state.condition && !state.filter)) return page;
  // A shared Subject search carries its type and lengths together. Restore editable choices
  // only when the whole predicate is represented. Leave partial matches in the full editor.
  const bands = catalogueCharacterBands(state);
  if (bands && (!bookCriteriaType(state) || state.filter)) {
    const type = 'schema:Book';
    const condition = state.ranges?.[bookCharacters] ? undefined : bookCharacterFilter(bands);
    return {
      ...page,
      type,
      condition,
      typeLabels:
        page.conditionMetadata?.types[type]?.labels ??
        page.typeChoices.find((choice) => choice.id === type)?.labels ??
        {},
      queryState: { ...state, type, filter: undefined, condition, facets: {} },
      selectedFacets: {},
    };
  }
  const types = bookCatalogueSelection(state);
  if (!types) return page;
  const { condition: _condition, ...rest } = page;
  const facets = { type: [...types] };
  return {
    ...rest,
    queryState: { ...state, filter: undefined, condition: undefined, facets },
    selectedFacets: facets,
  };
}

export function SearchPage({
  query,
  cursor,
  data,
  filtersOnly = false,
  initiallyOpen = false,
  realmDiscovery,
  realmDiscoveryRead,
  onRetry,
  onCheckSpelling,
  locale: localeProp,
  session = null,
  readerOwner,
  readWindow,
  searchHref,
  fixedResourceScope,
  hrefForState,
  formAction,
  heading,
  railPreference,
  searchLinks,
  embedded = false,
  standalone = false,
  catalogueHost = false,
  advancedSearch = false,
  signedOut,
  editor: localEditor,
  onEditQuery,
  isCurrent = () => true,
}: {
  query: string;
  cursor?: string;
  data?: SearchPageData;
  filtersOnly?: boolean;
  initiallyOpen?: boolean;
  realmDiscovery?: RealmDiscoveryState;
  realmDiscoveryRead?: RealmDiscoveryReader;
  onRetry?: (() => PromiseLike<unknown> | void) | undefined;
  onCheckSpelling?: (() => void) | undefined;
  locale?: string;
  session?: string | null;
  readerOwner?: string | undefined;
  readWindow?: SearchWindowReader<SearchPageData> | undefined;
  searchHref?: string | undefined;
  /** Embedded scope owners keep the native resource fixed while sharing Search controls. */
  fixedResourceScope?: SearchResourceScope | undefined;
  hrefForState?: ((state: SearchLoaderDeps) => string) | undefined;
  formAction?: string | undefined;
  heading?: ReactNode;
  railPreference?: readonly [boolean, (value: boolean) => void];
  searchLinks?: ReactNode;
  embedded?: boolean;
  standalone?: boolean;
  catalogueHost?: boolean;
  advancedSearch?: boolean;
  signedOut?: boolean;
  editor?: SearchEditor;
  onEditQuery?: ((range?: { start: number; end: number }) => void) | undefined;
  isCurrent?: (() => boolean) | undefined;
}) {
  const incoming = data;
  const sourceData = useMemo(
    () => (standalone && !localEditor ? catalogueControls(incoming) : incoming),
    [incoming, standalone, localEditor],
  );
  const currentData = useRef(sourceData);
  currentData.current = sourceData;
  const currentView = useRef(isCurrent);
  currentView.current = isCurrent;
  const locale = localeProp ?? getLocale();
  const [presentation, setPresentation] = useState<{ owner: SearchPageData; value?: BookSearchPresentation }>();
  useEffect(() => {
    const pending = sourceData?.bookPresentation;
    if (!standalone || !sourceData || !pending || !currentView.current()) return;
    const controller = new AbortController();
    const receive = (value?: BookSearchPresentation) => {
      if (controller.signal.aborted || currentData.current !== sourceData || !currentView.current()) return;
      setPresentation({ owner: sourceData, ...(value ? { value } : {}) });
    };
    // The first frame can arrive even if a later frame never reaches the client.
    void readWithin(() => pending, controller.signal, searchReadTimeout).then(receive, () => receive());
    return () => controller.abort();
  }, [sourceData, standalone]);
  const currentPresentation = presentation?.owner === sourceData ? presentation : undefined;
  const presentationPending = Boolean(sourceData?.bookPresentation && !currentPresentation);
  const presentedData = useMemo(
    () => (sourceData && currentPresentation?.value ? { ...sourceData, ...currentPresentation.value } : sourceData),
    [sourceData, currentPresentation],
  );
  // A native Books result survives session enrollment. Its separate option request does not.
  const facetOwner = useMemo(() => ({}), [sourceData, locale, session, readerOwner, advancedSearch]);
  const [initialOptions, setInitialOptions] = useState<{
    owner: typeof facetOwner;
    state: FacetState;
    request: RequestedFacet[];
  }>();
  // Desktop and mobile filters can present the same initial read. Keep just one check on its page.
  const [optionCheck, setOptionCheck] = useState<{ owner: typeof facetOwner; request: RequestedFacet[] }>();
  const [optionHost, setOptionHost] = useState<HTMLDivElement | null>(null);
  const checkingRequest = optionCheck?.owner === facetOwner ? optionCheck.request : undefined;
  const [invalidation, setInvalidation] = useState<{ owner: SearchPageData; state: SearchRecoveryState }>();
  useEffect(() => {
    if (!standalone || !sourceData?.queryState || !currentView.current() || !session) return;
    const refinement = presentedData?.refinement;
    if (!refinement) return;
    let requested = checkingRequest ?? refinement.deferred;
    // The native Books read returns cards only. The visible panel needs a bounded selection
    // across the catalogue, including subjects outside the current result window.
    if (
      !requested &&
      !refinement.initial &&
      advancedSearch &&
      !filtersOnly &&
      presentedData?.result &&
      presentedData.recovery?.status === 'ready' &&
      isBookCatalogueSearch(sourceData.queryState) &&
      !searchRequiresCurrentReader(sourceData.queryState)
    ) {
      const keys = ['schema:genre', bookKeywords, RESOURCE_LANGUAGE_PROPERTY, 'schema:publisher', 'schema:translator'];
      requested = keys
        .filter((property) =>
          refinement.properties.some((field) => field.mode === 'values' && field.property === property),
        )
        .map((property) => ({ property, size: 10 }));
    }
    if (!requested?.length) return;
    const request = requested;
    const queryState = sourceData.queryState;
    const controller = new AbortController();
    const receive = (state: FacetState) => {
      if (controller.signal.aborted || currentData.current !== sourceData || !currentView.current()) return;
      const refusal = refinement.deferred
        ? facetSearchInvalidation(state, 'checked-book')
        : checkingRequest &&
          searchUsesSession(queryState) &&
          facetSearchInvalidation(state, searchNeedsAdvanced(queryState) ? 'personal' : 'public-anonymous');
      if (refusal) setInvalidation({ owner: sourceData, state: refusal });
      else setInitialOptions({ owner: facetOwner, state, request });
    };
    void readPageRefinement(sourceData.queryState, requested, locale, controller.signal, session).then(
      receive,
      (error: unknown) =>
        receive({ status: 'unavailable', code: error instanceof Error ? error.name : 'transport_error' }),
    );
    return () => controller.abort();
  }, [sourceData, presentedData, standalone, locale, advancedSearch, filtersOnly, session, facetOwner, optionCheck]);
  const initialPage = useMemo(
    () =>
      presentedData && initialOptions && initialOptions.owner === facetOwner
        ? applySearchFacetState(presentedData, initialOptions.state, locale)
        : presentedData,
    [presentedData, facetOwner, initialOptions, locale],
  );
  // An option retry can update only the page and viewer that requested it.
  const visit = useMemo(
    () => ({}),
    [initialPage, locale, query, cursor, session, readerOwner, fixedResourceScope?.kind, fixedResourceScope?.id],
  );
  const currentVisit = useRef(visit);
  currentVisit.current = visit;
  const [retry, setRetry] = useState<{ owner: typeof visit; value: SearchFacetRetry }>();
  const recovered = retry?.owner === visit ? retry.value : undefined;
  const recoveredLabels = recovered && 'labels' in recovered ? recovered.labels : undefined;
  data = useMemo(() => {
    if (!initialPage || !recovered) return initialPage;
    return 'initial' in recovered
      ? applySearchFacetState(initialPage, recovered.initial, locale)
      : { ...initialPage, selectedFacetLabels: { ...initialPage.selectedFacetLabels, ...recovered.labels } };
  }, [initialPage, recovered, locale]);
  if (data)
    data = searchPageForRecovery(
      data,
      invalidation && invalidation.owner === sourceData ? invalidation.state : data.recovery,
    );
  const initialOptionsPending = presentationPending || Boolean(data?.refinement?.deferred && !data.refinement.initial);
  const railControl = useFilterRail(railPreference);
  const hydrated = railControl.desktop !== undefined;
  const viewport: FilterSurface | undefined = !hydrated ? undefined : railControl.desktop ? 'desktop' : 'mobile';
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterSurface = filtersOpen ? viewport : undefined;
  const router = useRouter({ warn: false });
  const typeControlId = useId();
  const applyDescriptionId = useId();
  const filterCopy = filterApplicationCopy(locale);
  const filterPanelId = 'search-filters';
  const personal = useDiscoveryPersonalResults({
    source: data?.discovery,
    request: data?.queryState ? discoveryRequest(data.queryState, requestLanguages(locale)) : undefined,
    locale,
    returnTo:
      searchHref ??
      discoverySearchHref(
        locale,
        data?.queryState ?? { query, facets: {}, type: undefined, cursor: undefined, sort: undefined },
      ),
    enabled:
      !readWindow &&
      !!data?.discovery &&
      !!data.queryState &&
      !data.queryState.geo &&
      !filtersOnly &&
      !(data.discovery.status === 'restart' && searchRequiresCurrentReader(data.queryState)),
  });
  if (!readWindow && data?.discovery && personal.state) data = { ...data, discovery: personal.state };
  // SearchVisit fixes the scope. Carry only committed rows and the small, count-free choice
  // lists across a refinement. The new address owns selection, links, commands and cursors.
  const previousWindow = useRef<
    | {
        reader: string;
        advanced: boolean;
        page: SearchPageData;
        choices: {
          label: string | undefined;
          groups: ReturnType<typeof catalogueGroups>;
          characters: boolean;
          addTag: boolean;
          tags: ReadonlyMap<string, string> | undefined;
        };
      }
    | undefined
  >(undefined);
  const previous =
    standalone &&
    readerOwner &&
    previousWindow.current?.reader === readerOwner &&
    previousWindow.current.advanced === advancedSearch
      ? previousWindow.current
      : undefined;
  const pendingWindow = data?.recovery?.status === 'loading' ? previous?.page : undefined;
  const pendingChoices =
    pendingWindow ||
    (data?.recovery?.status === 'ready' &&
      initialOptionsPending &&
      (!data.conditionMetadata || data.conditionMetadata.digest === previous?.page.conditionMetadata?.digest))
      ? previous?.choices
      : undefined;
  const options = messageOptions(locale);
  const unitMessages = {
    missing: () => m.search_quantity_unit_missing({}, options),
    unitless: () => m.search_quantity_unitless_count({}, options),
    marker: (unit: string) => m.search_quantity_unit_marker({ unit }, options),
    notAdmitted: (unit: string) => m.search_quantity_unit_not_admitted({ unit }, options),
    unavailable: (unit: string) => m.search_quantity_unit_label_unavailable({ unit }, options),
  };
  const type = data?.type;
  const result = data?.result;
  const discovery = data?.discovery;
  const selectedFacets = data?.selectedFacets ?? {};
  const resourceLanguage = data?.resourceLanguage;
  const committedInput: SearchLoaderDeps = data?.queryState ?? {
    query,
    type,
    facets: selectedFacets,
    cursor,
    sort: data?.sort === 'rating' || data?.sort === 'distance' ? data.sort : undefined,
    ratingPopulation: data?.ratingPopulation,
  };
  const committedState: SearchLoaderDeps = fixedResourceScope
    ? {
        ...committedInput,
        resourceScope: fixedResourceScope,
        filter: searchFilterWithScope(committedInput.filter, fixedResourceScope),
      }
    : committedInput;
  const currentScope = committedState.resourceScope ?? parseSearchResourceScope(committedState.filter).scope;
  const hrefFor = (state: SearchLoaderDeps) => {
    const fixed = fixedResourceScope
      ? {
          ...state,
          resourceScope: fixedResourceScope,
          filter: searchFilterWithScope(state.filter, fixedResourceScope),
        }
      : state;
    return hrefForState?.(fixed) ?? discoverySearchHref(locale, fixed);
  };
  const preparingResults = searchPreparing(data?.recovery);
  const recoverable =
    preparingResults || ['unavailable', 'index-not-ready', 'source-not-ready'].includes(data?.recovery?.status ?? '');
  // Freshness is sampled for each read. The native cursor and admitted addresses own window continuity.
  const windowNavigation = useSearchWindow({
    readWindow,
    readerOwner,
    cursor: committedState.cursor,
    href: (cursor) => hrefFor({ ...committedState, cursor }),
    locale,
    session,
    ready: data?.recovery?.status === 'ready',
    settled: data?.recovery?.status !== 'loading',
    recoverable,
    isCurrent,
    enabled: !filtersOnly && isCurrent(),
    // Allow Previous during preparation without consuming the pending Back-to-row focus.
    resultReturn: standalone && !preparingResults,
  });
  const filterApplicability =
    data?.refinementApplicability ??
    (data?.discovery?.status === 'ready' ? data.discovery.page.applicability : undefined);
  const typeApplicability = filterApplicability?.type ?? 'unknown';
  const statementApplicability = filterApplicability?.statement ?? 'unknown';
  const typeRefinementAvailable = typeApplicability === 'all' || typeApplicability === 'partial';
  const statementRefinementAvailable = statementApplicability === 'all' || statementApplicability === 'partial';
  // The recovery link selects alternatives in one Type predicate. Keep them in the
  // released picker so narrowing never adds an intersecting predicate or needs live facets.
  const assetTypes = standalone && typeRefinementAvailable ? assetScope(committedState) : undefined;
  const catalogueAlternatives = Boolean(
    standalone &&
    typeRefinementAvailable &&
    selectedFacets.type?.length &&
    (assetTypes || isBookCatalogueSearch(committedState)),
  );
  const simpleConditions = conditionFacets(committedState.condition);
  // A shared condition can encode the same controls as a native search. Repeated
  // statements are AND, while a multi-value facet is OR. Keep those trees intact.
  const projectCondition = Boolean(
    standalone &&
    !localEditor &&
    !committedState.type &&
    !Object.keys(committedState.facets).length &&
    simpleConditions.length &&
    new Set(simpleConditions.map(({ property }) => property)).size === simpleConditions.length &&
    simpleConditions.every(({ property, value, clause }) =>
      property === 'type'
        ? 'type' in clause && typeRefinementAvailable && data?.conditionMetadata?.types[value]
        : property !== RESOURCE_LANGUAGE_PROPERTY &&
          statementRefinementAvailable &&
          data?.refinement?.properties.some((entry) => entry.property === property && entry.mode === 'values'),
    ),
  );
  // An appended batch has its own evidence and cursor, but the same filter editor.
  const editorState = readWindow ? { ...committedState, cursor: undefined } : committedState;
  const stateKey = JSON.stringify([editorState, locale, session, projectCondition]);
  const composition = useConditionComposition(stateKey);
  const latestStateKey = useRef(stateKey);
  latestStateKey.current = stateKey;
  const filterFocus = useFilterSurfaceFocus(stateKey);
  const [rangeDraftState, setRangeDraftState] = useState(() => createRangeDraftState(stateKey));
  if (rangeDraftState.key !== stateKey) setRangeDraftState(createRangeDraftState(stateKey));
  const baseline = {
    condition: data?.condition,
    languages: committedState.languages,
    type: committedState.type,
    kinds: committedState.kinds,
    facets: committedState.facets,
  };
  if (projectCondition) {
    baseline.condition = undefined;
    baseline.type = simpleConditions.find(({ property }) => property === 'type')?.value;
    baseline.facets = Object.fromEntries(
      simpleConditions.filter(({ property }) => property !== 'type').map(({ property, value }) => [property, [value]]),
    );
  }
  const [draft, setDraft] = useState(() => createFilterDraft(stateKey, baseline));
  const [revertedKey, setRevertedKey] = useState<string>();
  const [revertVersion, setRevertVersion] = useState(0);
  const conditionDraftState = useRef<ConditionEditorDraftState | undefined>(undefined);
  const [editingResource, setEditingResource] = useState(false);
  const conditionDraftOwner = JSON.stringify([stateKey, session, data?.conditionMetadata?.digest]);
  const bookDraftOwner = `${conditionDraftOwner}-${revertVersion}`;
  const tagDraft = useBookTagDraft(bookDraftOwner);
  const { dismissSearch: dismissTagSearch } = tagDraft;
  const retainedConditionOwner = useRef(conditionDraftOwner);
  if (retainedConditionOwner.current !== conditionDraftOwner) {
    retainedConditionOwner.current = conditionDraftOwner;
    conditionDraftState.current = undefined;
  }
  if (draft.key !== stateKey) {
    setDraft(createFilterDraft(stateKey, baseline));
  }
  const draftFacets = draft.facets ?? {};
  const collection = (standalone || !!localEditor) && currentScope?.kind === 'collection';
  const collectionBook = collection && bookCriteriaType(committedState) === 'schema:Book';
  const readyCollectionBook =
    collectionBook &&
    standalone &&
    !filtersOnly &&
    !!session &&
    data?.recovery?.status === 'ready' &&
    !!result &&
    isCurrent();
  const release = data?.conditionMetadata;
  const pageTags = useMemo(
    () => (readyCollectionBook && result && release ? collectionResultTags(result, release) : undefined),
    [readyCollectionBook, result, release],
  );
  const readingScope = { type: draft.type, facets: draftFacets, kinds: draft.kinds };
  const draftBookType = bookCriteriaType(readingScope);
  const excludedTag = collection ? excludedCollectionTag(draft.condition) : undefined;
  const exactTags =
    collection &&
    !editingResource &&
    !conditionEditorHasRawEdits(conditionDraftState.current) &&
    draftBookType === 'schema:Book' &&
    bookFields(draftBookType, data?.conditionMetadata)?.tags &&
    (!draft.condition || (excludedTag && !draftFacets[bookKeywords]?.length));
  const publicCatalogue =
    (standalone || !!localEditor) && !currentScope && !searchRequiresCurrentReader(committedState);
  const bookType = publicCatalogue ? bookCriteriaType(committedState) : undefined;
  const plainBook =
    standalone && bookType && data?.recovery?.status === 'closed' ? plainBookSearch(committedState) : undefined;
  const supportsTags =
    publicCatalogue &&
    (committedState.type || committedState.facets.type?.length) &&
    conditionConceptProperty(release?.properties[bookKeywords]) &&
    data?.refinement?.properties.some((field) => field.property === bookKeywords && field.mode === 'values');
  const appliedBook = bookConditions(
    bookType === 'schema:Book' || supportsTags ? committedState.condition : undefined,
    {
      lengths: bookType === 'schema:Book',
    },
  );
  const fields =
    publicCatalogue &&
    statementRefinementAvailable &&
    !presentationPending &&
    (!data?.recovery || data.recovery.status === 'ready')
      ? bookFields(draftBookType, data?.conditionMetadata)
      : undefined;
  const counts =
    fields?.counts.filter((key) => {
      const range = committedState.ranges?.[key];
      return (
        data?.refinement?.properties.some((field) => field.property === key && field.mode === 'range') &&
        (!range || isBookCountRange(range))
      );
    }) ?? [];
  const assetData =
    publicCatalogue && statementRefinementAvailable && !initialOptionsPending && data?.recovery?.status === 'ready'
      ? data
      : undefined;
  const assetPage =
    assetTypes && !filtersOnly && !embedded && assetData?.queryState && discovery?.status === 'ready'
      ? discovery.page
      : undefined;
  const assets = useMemo(
    () =>
      assetData &&
      assetCriteria(
        committedState,
        assetData.conditionMetadata,
        assetData.refinement,
        assetPage && { page: assetPage, locale, yearProperties: assetData.yearProperties },
      ),
    [assetData, committedState, assetPage, locale],
  );
  const pageValues = assets?.pageValues;
  const draftTypes = draftFacets.type;
  const offerPageValues =
    pageValues &&
    assetTypes &&
    !draft.type &&
    !draft.kinds?.length &&
    !editingResource &&
    draftTypes?.length === assetTypes.length &&
    assetTypes.every((type) => draftTypes.includes(type)) &&
    draftFacets['rezics:assetKind']?.length === 1 &&
    draftFacets['rezics:assetKind'][0] === assets?.kind;
  const showBookTags =
    !!fields?.tags &&
    !editingResource &&
    conditionTreeCanSubmit(draft.condition) &&
    !conditionEditorHasRawEdits(conditionDraftState.current);
  const readingAvailable =
    publicCatalogue &&
    statementRefinementAvailable &&
    data?.recovery?.status === 'ready' &&
    !initialOptionsPending &&
    !assets &&
    (advancedSearch || data.refinement?.initial?.status === 'ready');
  const preferredReading =
    readingAvailable && !editingResource
      ? readingChoices(readingScope, release, data?.refinement?.properties ?? [])
      : [];
  const appliedReading = readingAvailable
    ? readingChoices(committedState, release, data?.refinement?.properties ?? [])
    : [];
  const readingLabel = (property: string) =>
    property === 'schema:genre'
      ? m.search_book_facet_genre({}, options)
      : property === 'schema:publisher'
        ? draftBookType === 'bf:Instance'
          ? m.literary_edition_catalogue_publisher({}, options)
          : m.release_search_publisher({}, options)
        : property === 'schema:translator'
          ? m.literary_edition_compare_translator({}, options)
          : property === RESOURCE_LANGUAGE_PROPERTY
            ? m.literary_edition_reading_language({}, options)
            : undefined;
  const compactBooks = !!(fields?.tags || counts.length || preferredReading.length);
  const compact = compactBooks || !!assets?.choices;
  // The facet owns this one bare NOT. Don't start a scoped entity lookup just to show it again.
  const manualAdvanced = compact || (exactTags && !!excludedTag);
  const [advancedOwner, setAdvancedOwner] = useState<string>();
  const advancedNeeded =
    !manualAdvanced || advancedOwner === conditionDraftOwner || conditionEditorHasRawEdits(conditionDraftState.current);
  const draftRanges = { ...committedState.ranges };
  const grid =
    draft.grid !== undefined
      ? draft.grid
      : assets?.packed
        ? {
            edge: String(assets.packed.cellWidth),
            columns: String(assets.packed.columns),
            rows: String(assets.packed.rows),
          }
        : undefined;
  const dimensions = grid && gridRanges(grid);
  const manualSheet = Object.entries(rangeDraftState.properties).some(
    ([key, value]) => Object.hasOwn(sheetUnits, key) && !value.removed,
  );
  const invalidGrid = !!grid && !dimensions;
  if (draft.grid !== undefined) {
    for (const key of Object.keys(sheetUnits)) delete draftRanges[key];
  }
  const invalidRanges: string[] = [];
  for (const [property, rangeDraft] of Object.entries(
    rangeDraftState.key === stateKey ? rangeDraftState.properties : {},
  )) {
    if (rangeDraft.removed) {
      delete draftRanges[property];
      continue;
    }
    const definition = data?.refinement?.properties.find(
      (entry) => entry.property === property && entry.mode === 'range',
    );
    const range = definition ? rangeFromDraft(rangeDraft, definition) : undefined;
    if (
      assets?.triangleRange &&
      property === triangles &&
      ![rangeDraft.lower, rangeDraft.upper].every((value) => /^\d*$/.test(value))
    )
      invalidRanges.push(property);
    else if (range && (!counts.some((key) => property === key) || isBookCountRange(range)))
      draftRanges[property] = range;
    else invalidRanges.push(property);
  }
  // A prior removal in More filters must not erase one of the four newly chosen bounds.
  if (draft.grid && dimensions) Object.assign(draftRanges, dimensions.ranges);
  const draftBook = bookConditions(draft.condition, { lengths: true });
  const characterRange = draftRanges[bookCharacters];
  const exactBand =
    characterRange &&
    readBookCharacterBands({
      statement: { property: bookCharacters, range: characterRange },
    });
  const characterInput = rangeDraftState.properties[bookCharacters];
  const customLength = (!!characterRange && !exactBand) || invalidRanges.includes(bookCharacters);
  const canChooseLength =
    draftBookType === 'schema:Book' &&
    (counts.includes(bookCharacters) || pendingChoices?.characters) &&
    !committedState.filter &&
    !draftBook.advancedLength &&
    !(draftBook.bands && (characterRange || customLength)) &&
    !editingResource &&
    !conditionEditorHasRawEdits(conditionDraftState.current) &&
    conditionTreeCanSubmit(draft.condition);
  function chooseLengths(next: BookCharacterBand[]) {
    setDraft((previous) => ({ ...previous, condition: draftBook.withBands(next) }));
    if (characterInput || committedState.ranges?.[bookCharacters]) {
      setRangeDraftState((previous) => {
        if (previous.key !== stateKey) return previous;
        const properties = { ...previous.properties };
        if (committedState.ranges?.[bookCharacters])
          properties[bookCharacters] = { lower: '', upper: '', unit: '1', removed: true, invalid: false };
        else delete properties[bookCharacters];
        return { ...previous, properties };
      });
    }
  }
  const lengths = canChooseLength
    ? { selected: draftBook.bands ?? exactBand ?? [], custom: customLength, onChange: chooseLengths }
    : undefined;
  const editedState: SearchLoaderDeps = {
    ...conditionSearchState(committedState, draft.condition, draft.languages),
    type: draft.type,
    kinds: draft.kinds,
    facets: draftFacets,
    ranges: draftRanges,
    resourceScope: currentScope,
  };
  const admit = useMemo(
    () => (data?.conditionMetadata ? conditionAdmission(data.conditionMetadata) : undefined),
    [data?.conditionMetadata],
  );
  const localIssues = admit?.(draft.condition, editedState) ?? [];
  const issues = [
    ...(data?.problem?.errors ?? []),
    ...(draft.attempted || draft.condition !== baseline.condition ? localIssues : []),
  ];
  const advancedDetails = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (issues.length > 0 && advancedDetails.current) advancedDetails.current.open = true;
  }, [issues.length, data?.problem, filterSurface]);
  const editing =
    !!tagDraft.pending ||
    discoverySearchHref(locale, editedState) !==
      discoverySearchHref(locale, { ...committedState, ...(projectCondition ? baseline : {}), cursor: undefined }) ||
    invalidGrid ||
    Object.keys(rangeDraftState.properties).length > 0 ||
    conditionEditorHasRawEdits(conditionDraftState.current);
  const conceptFilter = data?.conditionMetadata ? conditionConceptSuggestionFilter(data.conditionMetadata) : undefined;
  const requiresCurrentReader = !!data?.queryState && searchRequiresCurrentReader(data.queryState);
  const conceptLookup = {
    enabled: !!conceptFilter && !!data?.conditionMetadata?.digest && !requiresCurrentReader,
    ...(conceptFilter ? { filter: conceptFilter } : {}),
    ...(data?.conditionMetadata?.digest ? { releaseDigest: data.conditionMetadata.digest } : {}),
    lifetimeKey: JSON.stringify([locale, session, data?.conditionMetadata?.digest, committedState]),
    key: JSON.stringify([locale, session, data?.conditionMetadata?.digest, committedState, draft.condition]),
    ...(!conceptFilter || !data?.conditionMetadata?.digest
      ? { blocked: 'metadata' as const }
      : committedState.resourceScope
        ? { blocked: 'scope' as const }
        : requiresCurrentReader
          ? { blocked: 'private' as const }
          : {}),
  };
  const currentTagNames = useBookTagLabels(
    appliedBook.tags,
    conceptLookup.enabled && data?.recovery?.status === 'ready' && statementRefinementAvailable,
  );
  const tagNames = pendingChoices?.tags
    ? new Map([
        ...pendingChoices.tags,
        ...(pendingChoices.groups.find((group) => group.property === bookKeywords)?.choices ?? []).map(
          ({ value, name }) => [value, name] as const,
        ),
      ])
    : currentTagNames;
  // A settled empty search has no facet labels. Resolve only the first batch of missing,
  // applied public identities, never the result rows or a private collection's operands.
  const facetState = data?.refinement?.initial;
  const optionRequest = initialOptions?.owner === facetOwner ? initialOptions.request : data?.refinement?.failedRequest;
  const checkOptions =
    standalone &&
    sourceData?.queryState &&
    session &&
    optionRequest?.length &&
    facetState?.status === 'preparing' &&
    facetPreparing(facetState, committedState.resourceScope?.kind === 'collection')
      ? optionRequest
      : undefined;
  const missingChoices =
    facetState && facetState.status !== 'ready'
      ? []
      : appliedReading.flatMap((property) =>
          property === RESOURCE_LANGUAGE_PROPERTY
            ? []
            : (selectedFacets[property] ?? []).filter(
                (id) => referenceId.test(id) && !data?.selectedFacetLabels[property]?.[id]?.text.trim(),
              ),
        );
  const readingNames = useSubjectLabelPage(missingChoices, conceptLookup.lifetimeKey);
  const readingName = (property: string, id: string) =>
    data?.selectedFacetLabels[property]?.[id]?.text.trim() || readingNames.get(id)?.trim();
  const number = new Intl.NumberFormat(locale);
  const label = (labels: Record<string, string> | undefined, fallback: string) =>
    localizedLabel(labels ?? {}, locale).text.trim() || fallback;
  const constraints: {
    key: string;
    text: string;
    chip?: ReactNode;
    state: SearchLoaderDeps;
    details?: unknown;
    lang?: string;
    description?: string;
    descriptionLang?: string;
  }[] = [];
  const add = (
    key: string,
    label: string | { text: string; chip: ReactNode },
    state: SearchLoaderDeps,
    details?: unknown,
    lang?: string,
    description?: string,
    descriptionLang?: string,
  ) =>
    constraints.push({
      key,
      ...(typeof label === 'string' ? { text: label } : label),
      state: { ...state, cursor: undefined },
      details,
      ...(lang ? { lang } : {}),
      ...(description ? { description } : {}),
      ...(descriptionLang ? { descriptionLang } : {}),
    });
  if (type && !catalogueHost)
    add(
      'type',
      `${m.search_subject_type({}, options)}: ${label(data?.typeLabels, plainBook ? m.work_franchise_kind_book({}, options) : presentationPending ? m.candidate_loading({}, options) : m.search_constraint_identity_kind_unavailable({}, options))}`,
      {
        ...committedState,
        type: undefined,
      },
      { type },
    );
  if (committedState.geo)
    add(
      'geo',
      m.search_input_field_geo({}, options),
      {
        ...committedState,
        geo: undefined,
        sort: committedState.sort === 'distance' ? undefined : committedState.sort,
      },
      { geo: committedState.geo },
    );
  const kindLabels = namedKinds(
    discovery?.status === 'ready' ? discovery.page.kinds : undefined,
    committedState.kinds ?? [],
    locale,
  );
  for (const kind of committedState.kinds ?? []) {
    const kindLabel = kindLabels.get(kind)!;
    const description = pickText(bundledTypeDescriptions(kind) ?? {}, locale);
    add(
      `kind:${kind}`,
      kind === type && committedState.kinds?.length === 1 && kindLabel.lang === locale && !kindLabel.unnamed
        ? m.search_kind_navigation_only({ type: kindLabel.name }, options)
        : m.search_result_kind({}, options) + ': ' + (kindLabel.unnamed ? kindLabel.text : kindLabel.name),
      { ...committedState, kinds: committedState.kinds?.filter((value) => value !== kind) },
      { kind },
      kindLabel.lang,
      description.text,
      description.lang ?? undefined,
    );
  }
  // An explicit Browse selection survives a failed read. It grants no refinement capability.
  const pendingCatalogue = standalone && publicCatalogue && (recoverable || data?.recovery?.status === 'loading');
  const appliedAssetTypes = assetTypes ?? (pendingCatalogue ? assetScope(committedState) : undefined);
  const collectionTagName = (id: string) => {
    const page = data?.refinement?.initial;
    const values =
      page?.status === 'ready'
        ? (page.page.facets.find((facet) => facet.property === bookKeywords)?.values ?? pageTags)
        : page?.status === 'preparing' || (page?.status === 'unavailable' && page.code !== 'invalid_facet_response')
          ? pageTags
          : undefined;
    const name = label(
      values?.find((entry) => entry.value === id)?.labels,
      data?.selectedFacetLabels[bookKeywords]?.[id]?.text.trim() ?? '',
    );
    const peers = values?.map((entry) => entry.value);
    return [name, shortenIdentifier(id, peers)].filter(Boolean).join(' · ');
  };
  const addFacet = (key: string, property: string, value: string, remaining: SearchLoaderDeps) => {
    if (collectionBook && property === bookKeywords && selectedFacets[property]?.length === 1) {
      add(key, m.search_book_tag_required({ tag: collectionTagName(value) }, options), remaining, { property, value });
      return;
    }
    const pendingGroup = pendingChoices?.groups.find((group) => group.property === property);
    const pendingLabel = pendingGroup?.choices.find((choice) => choice.value === value)?.name;
    if (pendingGroup && pendingLabel) {
      add(key, pendingGroup.label + ': ' + pendingLabel, remaining, { property, value });
      return;
    }
    if (property === 'rezics:assetKind' && standalone && publicCatalogue) {
      const definition = data?.conditionMetadata?.properties[property];
      const choices: readonly string[] =
        !data?.conditionMetadata && pendingCatalogue
          ? browseAssetKinds
          : definition?.datatype === 'string'
            ? assetCodeOptions(property, definition.value?.pattern)
            : [];
      if (choices.includes(value)) {
        add(key, assetCodeLabel(value, locale), remaining, { property, value });
        return;
      }
    }
    const assetLabel = property === assetFormat ? assetValueLabel(property, value, locale) : undefined;
    if (assetTypes && (property === assetFormat || property === assetLicence)) {
      const text =
        assetLabel ?? (property === assetLicence ? m.asset_search_licence({}, options) + ' · ' + value : value);
      add(key, text, remaining, { property, value });
      return;
    }
    const page = data?.refinement?.initial;
    const valueLabels =
      page?.status === 'ready'
        ? page.page.facets.find((entry) => entry.property === property)?.values.find((entry) => entry.value === value)
            ?.labels
        : undefined;
    const selectedLanguage =
      property === RESOURCE_LANGUAGE_PROPERTY
        ? resourceLanguage?.selected.find((entry) => entry.value === value)
        : undefined;
    const languageLabel =
      property === RESOURCE_LANGUAGE_PROPERTY ? localizedLabel(valueLabels ?? {}, locale) : undefined;
    if (appliedReading.includes(property) && property !== RESOURCE_LANGUAGE_PROPERTY) {
      const name = readingName(property, value);
      if (name) {
        const peers = (selectedFacets[property] ?? []).filter((id) => readingName(property, id) === name);
        const suffix = peers.length > 1 ? ' · ' + shortenIdentifier(value, peers) : '';
        add(key, readingLabel(property) + ': ' + name + suffix, remaining, { property, value });
        return;
      }
    }
    const fallbackValue =
      property === RESOURCE_LANGUAGE_PROPERTY
        ? selectedLanguage?.needsRepair
          ? m.search_resource_language_repair({ value }, options)
          : selectedLanguage?.canonical
            ? languageDisplayName(selectedLanguage.canonical, locale)
            : value
        : initialOptionsPending || data?.recovery?.status === 'loading'
          ? m.candidate_loading({}, options)
          : preparingResults ||
              data?.recovery?.status === 'index-not-ready' ||
              data?.recovery?.status === 'source-not-ready' ||
              (data?.refinement?.initial?.status === 'preparing' && !recoveredLabels?.[property])
            ? m.search_constraint_identity_value_preparing({}, options)
            : m.search_constraint_identity_value_unavailable({}, options);
    add(
      key,
      `${
        property === 'type'
          ? !type && ((selectedFacets.type?.length ?? 0) < 2 || catalogueAlternatives)
            ? m.search_subject_type({}, options)
            : m.search_subject_types({}, options)
          : appliedReading.includes(property)
            ? readingLabel(property)
            : property === RESOURCE_LANGUAGE_PROPERTY
              ? m.search_resource_language({}, options)
              : label(
                  data?.conditionMetadata?.properties[property]?.labels,
                  presentationPending
                    ? m.candidate_loading({}, options)
                    : m.search_constraint_identity_property_unavailable({}, options),
                )
      }: ${
        property === RESOURCE_LANGUAGE_PROPERTY
          ? languageLabel?.text.trim() || fallbackValue
          : assetLabel
            ? assetLabel
            : label(
                valueLabels ?? (property === 'type' ? data?.conditionMetadata?.types[value]?.labels : undefined),
                data?.selectedFacetLabels[property]?.[value]?.text.trim() || fallbackValue,
              )
      }`,
      remaining,
      { property, value },
      languageLabel?.lang,
    );
  };
  for (const [property, values] of Object.entries(selectedFacets)) {
    if (property === 'type' && appliedAssetTypes?.length === 2) {
      add(
        'asset-types',
        m.asset_search_scope({}, options),
        {
          ...committedState,
          facets: Object.fromEntries(Object.entries(selectedFacets).filter(([key]) => key !== 'type')),
        },
        { type: { in: values } },
      );
      continue;
    }
    for (const value of values)
      addFacet(`facet:${property}:${value}`, property, value, {
        ...committedState,
        facets: { ...selectedFacets, [property]: values.filter((entry) => entry !== value) },
      });
  }
  const rangeLabel = (property: string, range: FilterRange) => {
    const field = data?.conditionMetadata?.properties[property];
    const name = label(
      field?.labels,
      presentationPending
        ? m.candidate_loading({}, options)
        : m.search_constraint_identity_property_unavailable({}, options),
    );
    const { gte, lte } = range;
    if (field?.datatype === 'time' && range.type === undefined && range.unit === undefined) {
      if (gte !== undefined && lte !== undefined) return `${name}: ${gte === lte ? gte : `${gte}–${lte}`}`;
      if (gte !== undefined) return `${name}: ≥ ${gte}`;
      if (lte !== undefined) return `${name}: ≤ ${lte}`;
    }
    const unit =
      field?.datatype === 'quantity'
        ? searchQuantityUnitText(range.unit, field.units ?? [], locale, unitMessages)
        : range.unit;
    const bounds = `${gte === undefined ? '…' : `≥ ${gte}`} – ${lte === undefined ? '…' : `≤ ${lte}`}`;
    return `${name}: ${bounds}${unit ? ` (${unit})` : ''}`;
  };
  const addExpression = (key: 'filter' | 'condition', value: DiscoveryFilterDocument, remaining: SearchLoaderDeps) => {
    const details = { [key]: value };
    if ('statement' in value && 'range' in value.statement && !value.statement.qualifiers?.length) {
      const { property, range } = value.statement;
      add(key, rangeLabel(property, range), remaining, details);
      return;
    }
    if ('saved' in value) {
      const name = releasedPresetName(data?.conditionMetadata, locale, value.saved);
      const title = presetText(name.text);
      const identity =
        title === value.saved
          ? value.saved
          : {
              text: `${title} · ${value.saved}`,
              chip: (
                <>
                  {title} <bdi className="inline-block max-w-full text-xs text-muted-foreground">{value.saved}</bdi>
                </>
              ),
            };
      add(key, identity, remaining, details, name.lang);
      return;
    }
    // A group is one removal target even when one of its children has a released name.
    const operator =
      'and' in value ? m.condition_and : 'or' in value ? m.condition_or : 'not' in value ? m.condition_not : undefined;
    const label = m.search_constraint_expression({}, options);
    add(key, operator ? `${label} · ${operator({}, options)}` : label, remaining, details);
  };
  const appliedExcluded = collectionBook ? excludedCollectionTag(committedState.condition) : undefined;
  if (appliedExcluded) {
    add(
      'collection-exclusion',
      m.search_book_tag_excluded({ tag: collectionTagName(appliedExcluded) }, options),
      { ...committedState, condition: undefined },
      committedState.condition,
    );
  } else if (appliedBook.tags.length || appliedBook.bands) {
    const tagLabel = tagLabels(appliedBook.tags, tagNames, options);
    for (const band of appliedBook.bands ?? []) {
      const remaining = appliedBook.bands!.filter((key) => key !== band);
      add(
        'book-length:' + band,
        {
          text: m.search_book_characters({}, options) + ' ' + bookCharacterBandLabel(band, options.locale),
          chip: m.search_book_band_chip({ range: bookCharacterBandLabel(band, options.locale) }, options),
        },
        { ...committedState, condition: appliedBook.withBands(remaining) },
        bookCharacterFilter([band]),
      );
    }
    for (const tag of appliedBook.tags) {
      add(
        `book-tag:${tag.index}`,
        tagLabel(tag),
        { ...committedState, condition: appliedBook.without(tag.index) },
        tag.clause,
      );
    }
    if (appliedBook.other) {
      addExpression('condition', appliedBook.other, { ...committedState, condition: appliedBook.onlyChoices });
    }
  } else if (simpleConditions.length) {
    simpleConditions.forEach(({ property, value }, index) => {
      const rest = simpleConditions.filter((_, position) => position !== index).map(({ clause }) => clause);
      addFacet(`condition:${index}`, property, value, {
        ...committedState,
        condition: rest.length > 1 ? { and: rest } : rest[0],
      });
    });
  } else if (committedState.condition)
    addExpression('condition', committedState.condition, { ...committedState, condition: undefined });
  if (assets?.packed) {
    const { width, height, columns, rows } = assets.packed;
    const entries = Object.entries(committedState.ranges ?? {});
    add(
      'asset-grid',
      m.asset_search_sheet({ width, height }, options) + ' · ' + columns + ' × ' + rows,
      {
        ...committedState,
        ranges: Object.fromEntries(entries.filter(([key]) => !Object.hasOwn(sheetUnits, key))),
      },
      Object.fromEntries(entries.filter(([key]) => Object.hasOwn(sheetUnits, key))),
    );
  }
  const ranges = Object.entries(committedState.ranges ?? {});
  const pairedCounts =
    standalone && !!bookType && ranges.filter(([key, range]) => isBookCount(key) && isBookCountRange(range)).length > 1;
  for (const [property, range] of ranges) {
    if (assets?.packed && Object.hasOwn(sheetUnits, property)) continue;
    const remaining = {
      ...committedState,
      ranges: Object.fromEntries(ranges.filter(([key]) => key !== property)),
    };
    if (assets?.triangleRange && property === triangles && (range.gte !== undefined || range.lte !== undefined)) {
      const lower = range.gte === undefined ? undefined : BigInt(range.gte).toLocaleString(locale);
      const upper = range.lte === undefined ? undefined : BigInt(range.lte).toLocaleString(locale);
      const bounds = lower && upper ? lower + '–' + upper : lower ? '≥ ' + lower : '≤ ' + upper;
      add('range:' + property, m.asset_search_triangles({}, options) + ' ' + bounds, remaining, { property, range });
      continue;
    }
    if (bookType && isBookCount(property) && isBookCountRange(range)) {
      add(`range:${property}`, countRangeLabel(property, range, options, pairedCounts), remaining, { property, range });
      continue;
    }
    add(`range:${property}`, rangeLabel(property, range), remaining, { property, range });
  }
  for (const tag of committedState.languages ?? [])
    add(`language:${tag}`, `${m.condition_language({}, options)}: ${languageDisplayName(tag, locale)}`, {
      ...committedState,
      languages: committedState.languages?.filter((entry) => entry !== tag),
    });
  const composer = useSearchComposer();
  const visibleQuery = useVisibleSearchQuery();
  if (standalone && !composer && !fixedResourceScope && currentScope)
    add(
      'scope',
      currentScope.kind === 'realm'
        ? m.realm_resource_label({}, options)
        : m.library_following_kind_collection({}, options),
      searchStateWithoutScope(committedState),
      currentScope,
    );
  const filterWithoutScope = currentScope ? removeSearchResourceScope(committedState.filter) : committedState.filter;
  if (filterWithoutScope) {
    const expression = appliedFilterExpression(filterWithoutScope);
    const remaining = {
      ...committedState,
      filter: searchFilterWithScope(undefined, currentScope),
    };
    if (expression) addExpression('filter', expression, remaining);
    else add('filter', m.search_constraint_expression({}, options), remaining);
  }
  const showScope = !standalone && !fixedResourceScope ? currentScope : undefined;
  const activeFilterCount = constraints.length;
  useLayoutEffect(() => () => filterFocus.retire(), [filterFocus, viewport]);
  const [advancedPanel, setAdvancedPanel] = useState<string>();
  const [inspectFilters, setInspectFilters] = useState<string>();
  const desktopPanel = useRef<HTMLDivElement>(null);
  const openFilters = useCallback(() => {
    const owner = latestStateKey.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const desktop = window.matchMedia('(min-width: 1024px)').matches;
    const surface = desktop ? 'desktop' : 'mobile';
    const id = filterFocus.begin({
      owner,
      kind: 'open',
      surface,
      opener,
      document,
      ...(desktop ? { resolveDestination: () => desktopPanel.current } : {}),
    });
    setFiltersOpen(true);
    if (desktop) filterFocus.schedule(id, owner);
  }, [filterFocus]);
  const closeFilters = useCallback(() => {
    const owner = latestStateKey.current;
    const surfaceRoot = desktopPanel.current ?? document.querySelector<HTMLElement>('[role="dialog"]');
    const id = filterFocus.begin({
      owner,
      kind: 'close',
      document,
      ...(surfaceRoot ? { surfaceRoot } : {}),
    });
    dismissTagSearch();
    setAdvancedPanel(undefined);
    setInspectFilters(undefined);
    setFiltersOpen(false);
    filterFocus.schedule(id, owner);
  }, [dismissTagSearch, filterFocus]);
  useEffect(() => {
    if (filterSurface === 'desktop') filterFocus.restoreOpen(latestStateKey.current, 'desktop');
  }, [filterFocus, filterSurface]);
  useEffect(() => {
    if (initiallyOpen) openFilters();
  }, [initiallyOpen, openFilters]);
  useEffect(() => {
    if (!localEditor && data?.problem?.errors?.some(({ pointer }) => pointer !== '/text')) openFilters();
  }, [data?.problem, openFilters, localEditor]);

  const hasFilterPanel = data !== undefined;
  const labelCounts = new Map<string, number>();
  for (const { text } of constraints) labelCounts.set(text, (labelCounts.get(text) ?? 0) + 1);
  const constraintLabel = (text: string, index: number) =>
    (labelCounts.get(text) ?? 0) > 1
      ? m.search_constraint_identity_filter({ number: number.format(index + 1), label: text }, options)
      : text;

  const catalogue =
    standalone && !catalogueHost && publicCatalogue && !filtersOnly
      ? bookCatalogueSelection(committedState)
      : undefined;
  const subjectPrefix = m.search_subject_type({}, options) + ': ';
  const conditionTypes = simpleConditions.flatMap(({ property }, index) =>
    property === 'type' ? ['condition:' + index] : [],
  );
  const hasSubjectType = Boolean(type || selectedFacets.type?.length || conditionTypes.length || catalogue);
  const scopeKeys = new Set([
    'type',
    'asset-types',
    ...conditionTypes,
    ...(selectedFacets.type ?? []).map((item) => 'facet:type:' + item),
  ]);
  if (catalogue && committedState.condition) scopeKeys.add('condition');
  if (catalogue && committedState.filter) scopeKeys.add('filter');
  const chipLabel = (text: string, index: number) =>
    standalone &&
    hasSubjectType &&
    !committedState.kinds?.length &&
    labelCounts.get(text) === 1 &&
    text.startsWith(subjectPrefix)
      ? text.slice(subjectPrefix.length)
      : constraintLabel(text, index);
  const typedCatalogue = publicCatalogue && hasSubjectType;
  const modelFamily =
    selectedFacets.type?.length === 3 &&
    ['rezics:AIModel', 'rezics:AIModelRelease', 'rezics:AIModelFamily'].every((value) =>
      selectedFacets.type?.includes(value),
    );
  const singleType =
    type ?? (catalogue?.length === 1 ? catalogue[0] : undefined) ?? (projectCondition ? baseline.type : undefined);
  const catalogueLabel = !typedCatalogue
    ? undefined
    : singleType
      ? label(data?.typeLabels, '') ||
        label(data?.conditionMetadata?.types[singleType]?.labels, '') ||
        pendingChoices?.label
      : modelFamily
        ? m.discover_ai_models({}, options)
        : assetTypes?.length === 2
          ? m.asset_search_scope({}, options)
          : catalogue?.length === BOOK_CATALOGUE_TYPES.length
            ? m.books_catalogue_title({}, options)
            : undefined;

  const summaries = constraints.flatMap(({ key, text }, index) =>
    catalogueLabel && scopeKeys.has(key) ? [] : [chipLabel(text, index)],
  );
  const summary =
    summaries.length > 4
      ? [...summaries.slice(0, 2), '+' + number.format(summaries.length - 4), ...summaries.slice(-2)].join(' · ')
      : summaries.join(' · ');
  const cataloguePlaceholder =
    (singleType ?? bookType) === 'schema:Book' ? m.search_book_placeholder({}, options) : undefined;
  const filterRegion = useMemo(
    () => ({
      activeCount: activeFilterCount,
      pendingLabel: editing ? filterCopy.pending : undefined,
      catalogue: typedCatalogue,
      catalogueLabel,
      cataloguePlaceholder,
      summary,
      open: openFilters,
      expanded: filterSurface !== undefined,
      controls: filterPanelId,
    }),
    [
      activeFilterCount,
      editing,
      filterCopy.pending,
      openFilters,
      filterSurface,
      filterPanelId,
      typedCatalogue,
      catalogueLabel,
      cataloguePlaceholder,
      summary,
    ],
  );
  const outlet = useRegisterHeaderSearchFilters(hasFilterPanel && !localEditor, filterRegion);
  const mountedPanel = standalone ? outlet : null;
  const editor = localEditor ?? mountedPanel?.editor;
  const editingBookTag = !editor && filterSurface === 'mobile' && showBookTags && tagDraft.active;
  const submitLabel = tagDraft.pending
    ? m.search_book_finish_tag({ tag: tagDraft.pending.name }, options)
    : editor
      ? m.search_submit({}, options)
      : filterCopy.apply;
  const applied =
    projectCondition && !editing ? { ...committedState, cursor: undefined } : projectCollectionScope(editedState);
  const pendingRequest = editor ? { ...applied, query: editor.query } : applied;
  const collectionBlocked = collectionBlocksApply(pendingRequest);
  const previewKey = editor
    ? JSON.stringify([locale, session, readerOwner, pendingRequest, data?.conditionMetadata?.digest])
    : undefined;
  const [preview, setPreview] = useState<string>();
  // Do not revive an earlier preview after undoing an edit or dismissing the editor.
  useLayoutEffect(() => {
    setPreview(undefined);
  }, [previewKey, rangeDraftState, draft, editingResource, tagDraft.pending]);
  const canPreview =
    !!editor &&
    !collectionBlocked &&
    !tagDraft.pending &&
    !editingResource &&
    data?.recovery?.status !== 'loading' &&
    hasResultSearchIntent(pendingRequest) &&
    !invalidGrid &&
    !invalidRanges.length &&
    !localIssues.length &&
    !conditionEditorHasRawEdits(conditionDraftState.current);

  const revertStatus = useRef<HTMLParagraphElement>(null);
  const nativeObservation = discovery?.status === 'ready' ? discovery.page : result;
  const checkpoint = nativeObservation?.as_of;
  const requestOwnerKey = JSON.stringify([stateKey, committedState.cursor, locale, session]);
  const recoveryOwnerKey = JSON.stringify([requestOwnerKey, readerOwner, checkpoint]);
  const retryFocus = useSearchRetryFocus(
    {
      scope: requestOwnerKey,
      locale,
      session,
      checkpoint,
      ...(nativeObservation ? { observation: nativeObservation } : {}),
      reader: readerOwner,
    },
    data?.recovery?.status !== 'loading',
  );
  const { SaveQuery, selectionFromExecuted } = useSearchLibraryActionHost();
  const saveAccess = standalone && session === null ? 'pending' : signedOut ? 'signed-out' : 'host';
  const savedQuery = selectionFromExecuted(committedState);
  const share = !embedded && data?.recovery?.status === 'ready' && data.queryState && !data.queryState.geo && (
    <QuerySharePreview
      key={JSON.stringify([stateKey, locale, session])}
      locale={locale}
      changed={editing}
      toolbar={standalone}
      linkOnly={standalone && savedQuery.state === 'invalid'}
      prepare={async (signal) => {
        const restriction = queryShareRestriction(committedState);
        if (restriction) return restriction;
        return prepareShareWithLocale({
          signal,
          data: {
            query: committedState.query,
            ...(committedState.syntax ? { syntax: committedState.syntax } : {}),
            locale,
            facetValues: committedState.facets,
            type: committedState.type,
            kinds: committedState.kinds,
            languages: committedState.languages,
            condition: committedState.condition,
            ranges: committedState.ranges,
            filter: committedState.filter,
            sort: committedState.sort,
            resourceScope: committedState.resourceScope,
            ratingPopulation: committedState.ratingPopulation,
            reader: session ?? undefined,
          },
        });
      }}
    />
  );
  const save =
    saveAccess !== 'pending' &&
    savedQuery.state === 'admitted' &&
    (saveAccess === 'signed-out' && searchHref ? (
      <AccountActionDialog
        returnTo={searchHref}
        trigger={
          <Button type="button" variant="ghost" className="ui-control">
            <Bookmark aria-hidden className="size-4" />
            {m.library_saved_query_create({}, options)}
          </Button>
        }
      />
    ) : (
      <SaveQuery id="catalogue-search" selection={savedQuery} />
    ));
  const feedState = fixedResourceScope ? committedState : (incoming?.queryState ?? committedState);
  const showBookCriteria =
    bookType && (appliedBook.tags.length > 0 || !!appliedBook.bands || ranges.some(([key]) => isBookCount(key)));
  const feedTitle = [query.trim(), ...constraints.slice(0, 2).map((item, index) => chipLabel(item.text, index))]
    .filter(Boolean)
    .join(' · ');
  const feedAction = (standalone || fixedResourceScope) &&
    !filtersOnly &&
    !editing &&
    saveAccess !== 'pending' &&
    nativeObservation &&
    data?.recovery?.status === 'ready' && (
      <SaveSearchFeed
        locale={locale}
        state={feedState}
        criteria={
          showBookCriteria && (
            <div className="min-w-0 space-y-1 text-sm wrap-anywhere">
              <SearchCriteria state={feedState} data={data} locale={locale} bookTagNames={tagNames} confirmation />
            </div>
          )
        }
        title={showBookCriteria && constraints.length > 2 ? feedTitle + ' …' : feedTitle}
        signInHref={saveAccess === 'signed-out' && searchHref ? websiteSignInHref(searchHref) : undefined}
      />
    );
  function navigate(href: string) {
    if (!isCurrent() || !router) return;
    const path = new URL(href, 'https://rezics.invalid').pathname;
    const inCatalogue = catalogueHost && searchHref && path === new URL(searchHref, 'https://rezics.invalid').pathname;
    if (!standalone || !(isGeneralSearchPath(path) || inCatalogue)) {
      void router.navigate({ href });
      return;
    }
    const source = document.activeElement;
    const removing = source?.matches(
      '[data-search-constraints] a:focus-visible, [data-filter-option][aria-current]:focus-visible',
    );
    void router.navigate({ href, resetScroll: false, hashScrollIntoView: false }).then(() => {
      requestAnimationFrame(() => {
        if (
          router.state.location.publicHref !== href ||
          source?.isConnected ||
          document.activeElement !== document.body
        )
          return;
        const region = document.querySelector<HTMLElement>('[data-search-page] [data-search-results]');
        region?.focus({ preventScroll: true });
        if (region && removing) return revealAfterRemoval(region);
        const bounds = region?.getBoundingClientRect();
        if (bounds && (bounds.top < 0 || bounds.top > window.innerHeight)) region?.scrollIntoView?.({ block: 'start' });
      });
    });
  }
  function followResult(event: MouseEvent<HTMLElement>) {
    windowNavigation.followResult(event, navigate);
  }
  const clearResourceLanguage = () =>
    setDraft((previous) => ({
      ...previous,
      facets: Object.fromEntries(
        Object.entries(previous.facets ?? {}).filter(([property]) => property !== RESOURCE_LANGUAGE_PROPERTY),
      ),
    }));
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    if (!isCurrent()) {
      event.preventDefault();
      return;
    }
    if (editingBookTag || tagDraft.pending) {
      event.preventDefault();
      if (tagDraft.pending && !composition.isComposing()) tagDraft.review();
      return;
    }
    if (collectionBlocked || editingResource || composition.isComposing() || (editor && !editor.validate())) {
      event.preventDefault();
      return;
    }
    setDraft((previous) => ({ ...previous, attempted: true }));
    setRevertedKey(undefined);
    if (localIssues.length || invalidGrid || invalidRanges.length || router) event.preventDefault();
    if (invalidRanges.length) {
      setRangeDraftState((previous) => ({
        ...previous,
        properties: Object.fromEntries(
          Object.entries(previous.properties).map(([property, range]) => [
            property,
            { ...range, invalid: invalidRanges.includes(property) },
          ]),
        ),
      }));
    }
    if (localIssues.length || invalidGrid || invalidRanges.length) {
      const form = event.currentTarget;
      if (advancedDetails.current && localIssues.length) advancedDetails.current.open = true;
      requestAnimationFrame(() =>
        form
          .querySelector<HTMLElement>('[data-condition-errors], [data-search-range-error], [aria-invalid="true"]')
          ?.focus(),
      );
      return;
    }
    if (editor) {
      event.preventDefault();
      editor.submit(pendingRequest);
      return;
    }
    if (router) {
      const nextHref = discoverySearchHref(locale, applied);
      const params = new URL(nextHref, 'https://rezics.invalid').searchParams;
      const action = new URL(formAction ?? `/${locale}/search`, 'https://rezics.invalid');
      for (const [key, value] of params) action.searchParams.append(key, value);
      // Applying equivalent values also finishes raw edits when the URL owner does not change.
      if (nextHref === discoverySearchHref(locale, committedState)) {
        setDraft(createFilterDraft(stateKey, baseline));
        setRangeDraftState(createRangeDraftState(stateKey));
        conditionDraftState.current = undefined;
        setRevertVersion((previous) => previous + 1);
      }
      if (filterSurface) closeFilters();
      navigate(standalone ? hrefFor(applied) : `${action.pathname}${action.search}`);
    }
  };
  const invalidInput = (event: React.FormEvent<HTMLFormElement>) => {
    setDraft((previous) => ({ ...previous, attempted: true }));
    if (!(event.target instanceof HTMLElement)) return;
    for (
      let ancestor = event.target.parentElement;
      ancestor && ancestor !== event.currentTarget;
      ancestor = ancestor.parentElement
    )
      if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
  };
  const revertDraft = () => {
    const expectedKey = stateKey;
    if (latestStateKey.current !== expectedKey) return;
    setDraft((previous) => resetFilterDraft(previous, expectedKey, latestStateKey.current, baseline));
    setRangeDraftState(createRangeDraftState(expectedKey));
    conditionDraftState.current = undefined;
    setRevertVersion((previous) => previous + 1);
    editor?.revert();
    setRevertedKey(expectedKey);
    requestAnimationFrame(() => {
      if (latestStateKey.current === expectedKey) revertStatus.current?.focus();
    });
  };
  const follow = (event: React.MouseEvent<HTMLElement>) => {
    const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if (
      !router ||
      !anchor ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    navigate(anchor.getAttribute('href')!);
  };
  const textError = data?.recovery?.status === 'invalid' ? data.recovery.textError : undefined;
  const browsing = isRealmDiscoverySearch(committedState) && !result && !discovery && !data?.recovery;
  const criteriaToolbar = standalone && !filtersOnly && !textError && !browsing && hasFilterPanel;
  const scopeEntries =
    criteriaToolbar && typedCatalogue && !catalogueHost && !committedState.kinds?.length
      ? constraints.filter(({ key }) => scopeKeys.has(key))
      : [];
  const optionsWithTypes = data?.recovery?.status === 'ready' && typeRefinementAvailable && !editing;
  const typeName =
    catalogueLabel ||
    (scopeEntries.length === 1
      ? chipLabel(scopeEntries[0]!.text, constraints.indexOf(scopeEntries[0]!))
      : m.search_subject_types({}, options));
  const scopeMenu = scopeEntries.length > 0 && (
    <CatalogueScope title={m.search_subject_type({}, options)} label={typeName} navigationAddress={searchHref}>
      <div onClick={follow} className="grid min-w-0 gap-1 text-sm wrap-anywhere">
        {scopeEntries.map((item) => (
          <a
            key={item.key}
            href={hrefFor(item.state)}
            className="ui-touch-target flex min-h-10 min-w-0 items-center gap-2 rounded-md px-2 py-1 font-medium hover:bg-muted"
          >
            <XIcon aria-hidden className="size-4 shrink-0" />
            {m.search_empty_remove_type(
              { type: scopeEntries.length === 1 ? typeName : chipLabel(item.text, constraints.indexOf(item)) },
              options,
            )}
          </a>
        ))}
        {catalogue && optionsWithTypes && data?.conditionMetadata && (
          <BookCatalogueNavigation
            state={committedState}
            selection={catalogue}
            metadata={data.conditionMetadata}
            locale={locale}
            hrefFor={hrefFor}
          />
        )}
      </div>
    </CatalogueScope>
  );
  const resultHeading = standalone && heading == null && !filtersOnly && (
    <PageHeading
      className={cn(
        'text-[1.0625rem] tracking-normal text-pretty sm:text-lg',
        criteriaToolbar &&
          !scopeMenu &&
          ((query && visibleQuery === query) || (!query && !catalogueLabel && discovery)) &&
          'sr-only',
      )}
    >
      {scopeMenu || (!query && catalogueLabel) || (!query && m.search_page_title({}, options))}
      {query && (
        <span className={scopeMenu ? 'sr-only' : undefined}>
          <span className="sr-only">{m.search_page_title({}, options)} </span>
          <bdi>{query}</bdi>
        </span>
      )}
    </PageHeading>
  );
  const technicalDetails = constraints.some(({ details }) => details !== undefined) && (
    <dl data-search-constraint-details className="space-y-3">
      {constraints.map(({ key, text, details, description, descriptionLang }, index) =>
        details !== undefined ? (
          <div key={key} className="min-w-0 space-y-1">
            <dt className="font-medium wrap-anywhere">
              {m.search_constraint_identity_filter({ number: number.format(index + 1), label: text }, options)}
            </dt>
            {description && <dd lang={descriptionLang}>{description}</dd>}
            <dd className="min-w-0">
              <code
                tabIndex={0}
                className="block max-w-full rounded-sm select-text whitespace-pre-wrap wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {JSON.stringify(details, null, 2)}
              </code>
            </dd>
          </div>
        ) : null,
      )}
    </dl>
  );
  const resetRequest: SearchLoaderDeps = {
    ...committedState,
    facets: selectedFacets.type?.length ? { type: selectedFacets.type } : {},
    condition: undefined,
    ranges: {},
    cursor: undefined,
  };
  const canReset =
    typedCatalogue &&
    !catalogue &&
    !plainBook &&
    !committedState.filter &&
    !projectCondition &&
    (committedState.condition || ranges.length || Object.keys(selectedFacets).some((key) => key !== 'type'));
  const clearDraft = () => {
    setDraft({
      ...createFilterDraft(stateKey, { ...baseline, facets: resetRequest.facets, condition: undefined }),
      grid: null,
    });
    setRangeDraftState({
      key: stateKey,
      properties: Object.fromEntries(
        ranges.map(([key, range]) => [
          key,
          { lower: '', upper: '', unit: ('unit' in range && range.unit) || '', removed: true, invalid: false },
        ]),
      ),
    });
    conditionDraftState.current = undefined;
    setRevertVersion((previous) => previous + 1);
  };
  const clearFilters = !!canReset && !editing && (
    <a
      href={hrefFor(resetRequest)}
      onClick={follow}
      aria-label={m.refinement_clear({}, options)}
      className="relative inline-flex min-h-8 items-center rounded-md px-1.5 text-[0.8125rem] text-muted-foreground whitespace-nowrap before:absolute before:inset-x-0 before:-inset-y-1 hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-destination sm:text-sm"
    >
      {m.search_filter_clear_short({}, options)}
    </a>
  );
  const filterStatus = (
    <>
      {plainBook && (
        <a
          className={cn(
            buttonVariants({ variant: 'outline' }),
            'ui-touch-target h-auto max-w-full whitespace-normal wrap-anywhere',
          )}
          href={hrefFor(plainBook)}
          onClick={follow}
        >
          {m.search_book_remove_filters({}, options)}
        </a>
      )}
      {editing && (
        <p role="status" className="text-sm text-muted-foreground">
          {filterCopy.pending}
        </p>
      )}
      {draft.attempted && localIssues.length > 0 && !filterSurface && (
        <p
          role="alert"
          tabIndex={-1}
          data-search-composition-errors
          className="rounded-sm text-sm text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {m.search_reader_condition_filter_review({}, options)}
        </p>
      )}
    </>
  );
  const resourceLanguageCurrentness = resourceLanguage?.asOf
    ? m.search_resource_language_current(
        {
          date: new Intl.DateTimeFormat(locale, {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: 'UTC',
          }).format(new Date(resourceLanguage.asOf)),
        },
        options,
      )
    : undefined;
  const kindDirectory =
    data?.discovery?.status === 'ready'
      ? { initial: data.discovery.page.kinds, checkpoint: data.discovery.page.as_of }
      : data?.queryState?.resourceScope?.kind === 'realm' && data.result?.kinds
        ? { initial: data.result.kinds, checkpoint: data.result.as_of }
        : undefined;
  // A Discovery continuation belongs to the whole admitted page, even when its directory fields are unchanged.
  const kindDirectoryOwner = kindDirectory
    ? JSON.stringify([
        data?.queryState,
        locale,
        session,
        readerOwner,
        data?.discovery?.status === 'ready' ? data.discovery.page : kindDirectory,
      ])
    : '';
  const selectedTypeCondition = Boolean(type || selectedFacets.type?.length);
  const selectedStatementCondition =
    Object.keys(selectedFacets).some((property) => property !== 'type') ||
    Object.keys(data?.ranges ?? {}).length > 0 ||
    Boolean(draft.condition);
  const ownerOnlyPopulation = typeApplicability === 'none' && statementApplicability === 'none';
  const retainedFilterCondition = ownerOnlyPopulation && Boolean(removeSearchResourceScope(data?.queryState?.filter));
  const retainedUnavailableCondition =
    (selectedTypeCondition && typeApplicability === 'none') ||
    (selectedStatementCondition && statementApplicability === 'none') ||
    retainedFilterCondition;
  const partialRefinement = typeApplicability === 'partial' || statementApplicability === 'partial';
  const unavailableSemanticCondition =
    (selectedTypeCondition && typeApplicability === 'unknown') ||
    (selectedStatementCondition && statementApplicability === 'unknown');
  // Keep applied properties inside Refinement's bounded first page, even on
  // shared links that initially load the catalogue-wide property directory.
  const refinementPriority = (property: string) =>
    pageValues?.has(property) || (collection && (!type || collectionBook) && property === bookKeywords)
      ? -1
      : standalone &&
          (baseline.facets[property]?.length ||
            committedState.ranges?.[property] ||
            (collectionBook && isBookCount(property)))
        ? 0
        : property === RESOURCE_LANGUAGE_PROPERTY
          ? 1
          : 2;
  const filterRefinementProperties = applicableRefinementProperties(
    data?.refinement?.properties ?? [],
    filterApplicability,
  )
    .filter(
      (entry) =>
        !counts.some((property) => property === entry.property) &&
        !assets?.keys.includes(entry.property) &&
        !(grid && Object.hasOwn(sheetUnits, entry.property)) &&
        (entry.property === 'type' ? typeRefinementAvailable : statementRefinementAvailable) &&
        (entry.mode !== 'types' || (selectedFacets.type?.length && !catalogueAlternatives)) &&
        !(
          entry.property === RESOURCE_LANGUAGE_PROPERTY &&
          resourceLanguage?.applicability !== 'applicable' &&
          resourceLanguage?.applicability !== 'partial'
        ),
    )
    .map((entry) =>
      entry.property === RESOURCE_LANGUAGE_PROPERTY
        ? {
            ...entry,
            labels: { ...entry.labels, [locale]: m.search_resource_language({}, options) },
            help: [m.search_resource_language_help({}, options), resourceLanguageCurrentness].filter(Boolean).join(' '),
          }
        : entry,
    )
    .sort((left, right) => refinementPriority(left.property) - refinementPriority(right.property));

  const typeChoices = Object.entries(data?.conditionMetadata?.types ?? {}).map(([value, definition]) => ({
    value,
    label: label(definition.labels, m.search_constraint_identity_kind_unavailable({}, options)),
  }));
  if (draft.type && !data?.conditionMetadata?.types[draft.type])
    typeChoices.unshift({
      value: draft.type,
      label: label(data?.typeLabels, m.search_constraint_identity_kind_unavailable({}, options)),
    });

  const refinement = !initialOptionsPending && filterRefinementProperties.length ? data?.refinement : undefined;
  const featuredKeys = assets?.choices
    ? [assetFormat, assetLicence]
    : preferredReading.filter((key) => filterRefinementProperties.some((entry) => entry.property === key));
  const refinementFields = (surface: 'desktop' | 'mobile', featured = false) => {
    if (!data || !refinement) return null;
    const fields = featured
      ? featuredKeys.flatMap((key) =>
          (assets ? refinement.properties : filterRefinementProperties).filter((field) => field.property === key),
        )
      : filterRefinementProperties.filter((field) => !featuredKeys.includes(field.property));
    if (!fields.length) return null;
    const properties = fields.map((field) => {
      if (!assets && featured) {
        const title = readingLabel(field.property);
        if (title) return { ...field, labels: { [locale]: title } };
      }
      if (!assets || (!featured && !pageValues?.has(field.property))) return field;
      const licence = field.property === assetLicence;
      const hasValues =
        draftFacets[field.property]?.length ||
        (offerPageValues && pageValues?.has(field.property)) ||
        (refinement.initial?.status === 'ready' &&
          refinement.initial.page.facets.some((entry) => entry.property === field.property && entry.values.length));
      return {
        ...field,
        labels: { [locale]: licence ? m.asset_search_licence({}, options) : m.asset_search_format({}, options) },
        ...(licence && hasValues && { help: m.asset_search_terms({}, options) }),
      };
    });
    const facetValues = featuredKeys.length
      ? Object.fromEntries(Object.entries(draftFacets).filter(([key]) => featured === featuredKeys.includes(key)))
      : draftFacets;
    const reading = featured && !assets;
    const pageExamples =
      reading && release && result && !refinement.initial && !refinement.deferred
        ? readingPageChoices(readingScope, release, result, featuredKeys)
        : undefined;
    const windowKey = JSON.stringify([refinement.key, session, readerOwner, collectionBook && committedState.cursor]);
    return (
      <div
        role="group"
        aria-label={m.refinement_property({}, options)}
        className={cn('min-w-0', !reading && 'border-t border-border/60 pt-5')}
      >
        <Refinement
          key={`${surface}-${featured}-${featuredKeys.join(',')}-${!featured && !!grid}-${!!checkOptions}-${windowKey}`}
          initialChecking={!!checkOptions}
          fixedProperties={featured}
          readingChoices={reading}
          readingNames={readingNames}
          pageExamples={pageExamples}
          rangeDraftKey={stateKey}
          rangeDraftState={rangeDraftState}
          onRangeDraftChange={(property: string, draft: RangeDraft) =>
            setRangeDraftState((previous) => updateRangeDraft(previous, stateKey, property, draft))
          }
          data={{
            ...refinement,
            properties,
          }}
          selectedLabels={Object.fromEntries(
            Object.entries(recoveredLabels ?? {}).flatMap(([property, labels]) => {
              const first = facetValues[property]?.[0];
              const name = first && labels[first]?.text;
              return name ? [[property, name]] : [];
            }),
          )}
          showSummary={false}
          deferNavigation
          collectionBook={readyCollectionBook && draftBookType === 'schema:Book'}
          collectionTag={
            exactTags
              ? {
                  excluded: excludedTag,
                  pageTags: (draftFacets[bookKeywords]?.length ?? 0) <= 1 ? pageTags : undefined,
                  onExclude: (id) =>
                    setDraft((previous) => {
                      if (previous !== draft) return previous;
                      const { [bookKeywords]: _required, ...facets } = previous.facets ?? {};
                      return {
                        ...previous,
                        facets,
                        condition: id ? { not: { statement: { property: bookKeywords, in: [id] } } } : undefined,
                      };
                    }),
                }
              : undefined
          }
          onConditionsChange={(next) =>
            setDraft((previous) => ({
              ...previous,
              facets: featuredKeys.length ? { ...previous.facets, ...next.facetValues } : next.facetValues,
            }))
          }
          onNavigate={navigate}
          hrefForConditions={() => hrefFor({ ...committedState, cursor: undefined })}
          clearActions={
            resourceLanguage?.actions.clear
              ? { [RESOURCE_LANGUAGE_PROPERTY]: m.search_resource_language_clear({}, options) }
              : {}
          }
          preserveSelectedWhenUnavailable={[RESOURCE_LANGUAGE_PROPERTY]}
          resultChoices={offerPageValues ? pageValues : undefined}
          selectionLimits={{
            ...Object.fromEntries(preferredReading.map((key) => [key, FILTER_LIMITS.in])),
            [RESOURCE_LANGUAGE_PROPERTY]: RESOURCE_LANGUAGE_SELECTION_LIMIT,
            [assetFormat]: FILTER_LIMITS.in,
            [assetLicence]: FILTER_LIMITS.in,
          }}
          conditions={{
            ...(draft.type ? { type: draft.type } : {}),
            facetValues,
            ...(draft.kinds ? { kinds: draft.kinds } : {}),
            ...(draft.languages ? { languages: draft.languages } : {}),
            ...(data.queryState?.filter ? { filter: data.queryState.filter } : {}),
            ...(data.queryState?.resourceScope ? { resourceScope: data.queryState.resourceScope } : {}),
            ...(data.queryState?.ratingPopulation ? { ratingPopulation: data.queryState.ratingPopulation } : {}),
            ranges: draftRanges,
            ...(draft.condition ? { condition: draft.condition } : {}),
          }}
          query={query}
          locale={locale}
          load={async (facets, signal) => {
            const response = await readPageRefinement(
              {
                query,
                ...(committedState.syntax ? { syntax: committedState.syntax } : {}),
                type,
                facets: selectedFacets,
                cursor: undefined,
                sort: undefined,
                ...(data.queryState?.kinds ? { kinds: data.queryState.kinds } : {}),
                ...(data.queryState?.languages ? { languages: data.queryState.languages } : {}),
                ...(data.queryState?.filter ? { filter: data.queryState.filter } : {}),
                ...(data.queryState?.resourceScope ? { resourceScope: data.queryState.resourceScope } : {}),
                ...(data.queryState?.ratingPopulation ? { ratingPopulation: data.queryState.ratingPopulation } : {}),
                ...(data.ranges ? { ranges: data.ranges } : {}),
                ...(data.condition ? { condition: data.condition } : {}),
              },
              facets,
              locale,
              signal,
              session,
            );
            const state =
              searchUsesSession(committedState) &&
              facetSearchInvalidation(
                response,
                data.refinement?.deferred
                  ? 'checked-book'
                  : searchNeedsAdvanced(committedState)
                    ? 'personal'
                    : 'public-anonymous',
              );
            if (!signal.aborted && sourceData && currentVisit.current === visit && currentView.current()) {
              if (state) setInvalidation({ owner: sourceData, state });
              if (
                state ||
                response.status === 'restart' ||
                response.status === 'refused' ||
                response.status === 'withheld'
              )
                setRetry(undefined);
              else if (response.status === 'ready') {
                const update = searchFacetRetry(data, facets, response, locale);
                if (update)
                  setRetry((previous) => {
                    if (previous?.owner !== visit || 'initial' in update) return { owner: visit, value: update };
                    if ('initial' in previous.value) return previous;
                    return { owner: visit, value: { labels: { ...previous.value.labels, ...update.labels } } };
                  });
              }
            }
            return response;
          }}
          {...(data.sort === 'rating' ? { sort: 'rating' as const } : {})}
        />
      </div>
    );
  };
  const moreFields = (surface: 'desktop' | 'mobile') => (
    <>
      {resourceLanguage?.applicability === 'not-applicable' && (type || resourceLanguage.selected.length > 0) && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.search_resource_language_not_applicable({}, options)}
        </p>
      )}
      {resourceLanguage?.applicability === 'unknown' && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.search_resource_language_metadata_unavailable({}, options)}
        </p>
      )}
      {partialRefinement && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.search_refinement_partial({}, options)}
        </p>
      )}
      {ownerOnlyPopulation && !retainedUnavailableCondition && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.search_refinement_owner_only({}, options)}
        </p>
      )}
      {retainedUnavailableCondition && (
        <div role="status" className="space-y-2 text-sm text-muted-foreground">
          <p>{m.search_refinement_not_applicable({}, options)}</p>
          {data?.queryState && (
            <a className={linkClass} href={hrefFor({ ...data.queryState, kinds: undefined, cursor: undefined })}>
              {m.search_kind_navigation_all({}, options)}
            </a>
          )}
        </div>
      )}
      {unavailableSemanticCondition && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.search_refinement_metadata_unavailable({}, options)}
        </p>
      )}
      {resourceLanguage?.applicability !== 'applicable' &&
        resourceLanguage?.applicability !== 'partial' &&
        resourceLanguage?.actions.clear && (
          <Button type="button" variant="outline" size="sm" onClick={clearResourceLanguage}>
            {m.search_resource_language_clear({}, options)}
          </Button>
        )}
      {(draft.languages ?? []).map((tag) => (
        <input key={tag} type="hidden" name="language" value={tag} />
      ))}
      {(!kindDirectory || !data?.queryState) && !!draft.kinds?.length && (
        <KindSelectionSummary
          chosen={new Set(draft.kinds)}
          rows={[
            ...namedKinds(
              {
                values: [],
                omitted: [
                  ...(kindDirectory?.initial.values ?? []),
                  ...(kindDirectory?.initial.omitted ?? []),
                  ...(result?.kinds?.values ?? []),
                  ...(result?.kinds?.omitted ?? []),
                ],
              },
              draft.kinds ?? [],
              locale,
            ).values(),
          ]}
          locale={locale}
          hydrated={hydrated}
          onChange={(kinds) => setDraft((previous) => ({ ...previous, kinds }))}
        />
      )}
      {/* A mounted Refinement already submits every selected value outside its visible properties. */}
      {!refinement &&
        Object.entries(draftFacets).flatMap(([property, values]) =>
          values.map((value) => (
            <input key={`${property}:${value}`} type="hidden" name={`f.${property}`} value={value} />
          )),
        )}
      {(catalogueHost || !typeRefinementAvailable || presentationPending) && draft.type && (
        <input type="hidden" name="type" value={draft.type} />
      )}
      {!catalogueHost && (kindDirectory || typeRefinementAvailable) && (
        <section
          aria-label={m.home_kind_label({}, options)}
          className="min-w-0 space-y-4 border-t border-border/60 pt-5"
        >
          {kindDirectory && data?.queryState && (
            <DiscoveryKinds
              key={kindDirectoryOwner}
              collection={currentScope?.kind === 'collection'}
              initial={kindDirectory.initial}
              checkpoint={kindDirectory.checkpoint}
              locale={locale}
              selected={draft.kinds ?? []}
              selectionNames={{
                values: draft.kindNames?.owner === kindDirectoryOwner ? draft.kindNames.values : [],
                save: (values) =>
                  setDraft((previous) => ({
                    ...previous,
                    kindNames: values.length ? { owner: kindDirectoryOwner, values } : undefined,
                  })),
              }}
              onSelectionChange={(kinds) => setDraft((previous) => ({ ...previous, kinds }))}
              hydrated={hydrated}
              onRefresh={onRetry ? () => void onRetry() : undefined}
              onRefreshFocus={retryFocus.captureRetryFocus}
              onRefusalFocus={(source) => retryFocus.captureRetryFocus(source, true)}
              onRefusal={(state) => {
                if (sourceData && currentData.current === sourceData) setInvalidation({ owner: sourceData, state });
              }}
              load={async (kindCursor, signal) => {
                const response = await readKindsWithLocale({
                  data: {
                    ...data.queryState!,
                    facetValues: selectedFacets,
                    locale,
                    kindCursor,
                    ...(session ? { reader: session } : {}),
                  },
                  signal,
                });
                return response;
              }}
            />
          )}
          {typeRefinementAvailable && !presentationPending && (
            <Field>
              <FieldLabel htmlFor={`${typeControlId}-${surface}`}>{m.search_subject_type({}, options)}</FieldLabel>
              <p className="text-sm text-muted-foreground">{m.search_subject_type_help({}, options)}</p>
              <Select<string, boolean>
                multiple={catalogueAlternatives}
                name={catalogueAlternatives ? undefined : 'type'}
                items={typeChoices}
                value={catalogueAlternatives ? (draftFacets.type ?? []) : draft.type || null}
                onValueChange={(next) => {
                  setDraft((previous) =>
                    Array.isArray(next)
                      ? { ...previous, facets: { ...previous.facets, type: next } }
                      : { ...previous, type: next || undefined },
                  );
                }}
              >
                <SelectTrigger id={`${typeControlId}-${surface}`} className="ui-touch-target w-full min-w-0">
                  <SelectValue placeholder={m.search_all_subject_types({}, options)} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {!catalogueAlternatives && (
                      <SelectItem value={null}>{m.search_all_subject_types({}, options)}</SelectItem>
                    )}
                    {typeChoices.map(({ value, label }) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
        </section>
      )}
      {initialOptionsPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.candidate_loading({}, options)}
        </p>
      )}
      {!pageValues && refinementFields(surface)}
      <input type="hidden" name="filter" value={applied.filter ?? ''} />
      {currentScope?.kind === 'realm' ? (
        <RealmAuthorSearchEntry locale={locale} realmId={currentScope.id} />
      ) : !currentScope && !draft.type && !embedded ? (
        <RealmAuthorSearchEntry locale={locale} />
      ) : null}
      {statementRefinementAvailable && !presentationPending ? (
        <details
          ref={advancedDetails}
          onToggle={(event) => {
            if (manualAdvanced && event.currentTarget.open) setAdvancedOwner(conditionDraftOwner);
          }}
          open={
            (surface === 'desktop' && !standalone && !editor) ||
            (!manualAdvanced && Boolean(draft.condition || draft.languages?.length)) ||
            issues.length > 0 ||
            !data?.conditionMetadata
          }
          className="min-w-0 border-t border-border/60 pt-5"
        >
          <NativeDisclosureSummary className="cursor-pointer content-center rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            {m.condition_heading({}, options)}
          </NativeDisclosureSummary>
          <div className="pt-3">
            {advancedNeeded || issues.length ? (
              <ConditionEditor
                key={`${stateKey}-${revertVersion}`}
                draftState={conditionDraftState}
                onResourceEditing={setEditingResource}
                onDraftInput={() => setDraft((previous) => ({ ...previous }))}
                requestIdentity={JSON.stringify([stateKey, session])}
                requestResources={{ viewer: searchSessionSubject(session) }}
                value={draft.condition}
                onChange={(condition) => setDraft((previous) => ({ ...previous, condition }))}
                metadata={data?.conditionMetadata}
                conceptLookup={conceptLookup}
                preventImplicitSubmit={composition.preventImplicitSubmit}
                locale={locale}
                entityLookup={conditionEntityLookupContext(data, locale, session)}
                issues={issues}
                values={Object.fromEntries(
                  data?.refinement?.initial?.status === 'ready'
                    ? data.refinement.initial.page.facets.map(({ property, values }) => [property, values])
                    : [],
                )}
                languages={draft.languages}
                onLanguages={(languages) => setDraft((previous) => ({ ...previous, languages }))}
                showApply={false}
                submitCondition={false}
                framed={false}
                showHeading={false}
              />
            ) : null}
          </div>
        </details>
      ) : null}
      {applied.condition && (
        <input type="hidden" name="condition" disabled={editingResource} value={JSON.stringify(applied.condition)} />
      )}
      {!presentationPending && !data?.conditionMetadata && data?.recovery?.status !== 'loading' && !localEditor && (
        <a className={linkClass} href={hrefFor(committedState)}>
          {m.search_facet_retry({}, options)}
        </a>
      )}
      {data?.queryState?.filter && <p className="text-sm text-muted-foreground">{m.condition_retained({}, options)}</p>}
    </>
  );
  // Project admitted choices once for all placements. A pending list can borrow only names and values.
  const publicChoices =
    typedCatalogue &&
    statementRefinementAvailable &&
    !presentationPending &&
    data?.recovery?.status === 'ready' &&
    release?.digest &&
    !initialOptionsPending &&
    !editingResource;
  const priorityKeys = assets?.choices ? [assetFormat, assetLicence] : preferredReading;
  const quickFields = publicChoices
    ? applicableRefinementProperties(data?.refinement?.properties ?? [], filterApplicability)
        .filter(
          (field) =>
            field.mode === 'values' &&
            (bookType !== 'schema:Book' ||
              ['schema:genre', bookKeywords, RESOURCE_LANGUAGE_PROPERTY].includes(field.property)) &&
            (field.property !== RESOURCE_LANGUAGE_PROPERTY ||
              resourceLanguage?.applicability === 'applicable' ||
              resourceLanguage?.applicability === 'partial'),
        )
        .sort((a, b) => Number(priorityKeys.includes(b.property)) - Number(priorityKeys.includes(a.property)))
    : [];
  const groups =
    pendingChoices?.groups ??
    (publicChoices && release
      ? catalogueGroups({
          metadata: release,
          fields: quickFields,
          initial: facetState,
          examples:
            !facetState && result
              ? readingPageChoices(
                  readingScope,
                  release,
                  result,
                  quickFields.map((field) => field.property),
                )
              : undefined,
          pageValues,
          selected: draftFacets,
          selectedLabel: readingName,
          labels: (property) =>
            readingLabel(property) ??
            (property === assetFormat
              ? m.asset_search_format({}, options)
              : property === assetLicence
                ? m.asset_search_licence({}, options)
                : undefined),
          locale: options.locale,
        })
      : []);
  const quickTags =
    showBookTags ||
    (supportsTags &&
      publicChoices &&
      !draftFacets[bookKeywords]?.length &&
      !conditionEditorHasRawEdits(conditionDraftState.current) &&
      (groups.some((entry) => entry.property === bookKeywords) || draftBook.tags.length > 0));
  const advanced = advancedPanel === stateKey || !!issues.length || editingResource || invalidRanges.length > 0;
  const selectedTags =
    draft.tagNames?.owner === conditionDraftOwner ? new Map([...tagNames, ...draft.tagNames.values]) : tagNames;
  const panelTags = quickTags ? selectedTags : pendingChoices?.tags;
  useLayoutEffect(() => {
    if (
      standalone &&
      readerOwner &&
      data?.recovery?.status === 'ready' &&
      (data.result || data.discovery?.status === 'ready')
    ) {
      previousWindow.current = {
        reader: readerOwner,
        advanced: advancedSearch,
        page: data,
        choices: pendingChoices ?? {
          label: catalogueLabel,
          groups,
          characters: !!lengths,
          tags: panelTags,
          addTag: showBookTags,
        },
      };
    } else if (!pendingWindow) previousWindow.current = undefined;
  });
  const panels = cataloguePanels({ groups, lengths, tags: panelTags });
  const panelAvailable = typedCatalogue && !!(panels.side || panels.top);
  // A quick panel may appear when a deferred read settles. Keep an already open editor in place.
  useLayoutEffect(() => {
    if (!editor && filterSurface && !panelAvailable && (compactBooks || assets) && !advanced)
      setAdvancedPanel(stateKey);
  }, [editor, filterSurface, panelAvailable, compactBooks, assets, advanced, stateKey]);
  const common = panelAvailable && !advanced;
  const sheetChoices = common && filterSurface === 'mobile' && !editor && !editingBookTag;
  const compactProps = {
    locale: options.locale,
    selection: { facets: draftFacets, condition: draft.condition },
  };
  // Desktop links work before hydration. Drop the hidden panels once a narrow viewport is known.
  const showQuickPanel =
    viewport !== 'mobile' && !filtersOnly && standalone && panelAvailable && !editing && !localIssues.length;
  function quickHref(change: CatalogueChange) {
    const next: SearchLoaderDeps = { ...committedState, ...baseline, cursor: undefined };
    if ('lengths' in change) {
      next.condition = draftBook.withBands(change.lengths);
      if (next.ranges?.[bookCharacters]) {
        next.ranges = { ...next.ranges };
        delete next.ranges[bookCharacters];
      }
    } else Object.assign(next, change);
    if (admit?.(next.condition, next).length) return;
    return hrefFor(next);
  }
  function quickPanel(placement: 'side' | 'top') {
    const panel = panels[placement];
    if (!showQuickPanel || (panels.side && !railControl.expanded) || !panel) return null;
    return (
      <div
        className={cn('hidden min-w-0 lg:block', placement === 'top' && 'pt-1 pb-2.5')}
        id={placement === 'top' && !panels.side ? 'search-filter-entry' : undefined}
        tabIndex={placement === 'top' && !panels.side ? -1 : undefined}
        onClick={follow}
        data-catalogue-filters=""
      >
        <CatalogueFilters
          placement={placement}
          {...compactProps}
          {...panel}
          hrefFor={quickHref}
          moreTags={
            (showBookTags || pendingChoices?.addTag) && (
              <Button
                disabled={!showBookTags}
                variant="ghost"
                type="button"
                size="sm"
                onClick={() => {
                  tagDraft.begin();
                  openFilters();
                }}
                className="ui-touch-target rounded-md text-muted-foreground"
              >
                {m.search_book_add_tag({}, options)}
              </Button>
            )
          }
        />
      </div>
    );
  }
  const side = quickPanel('side');
  const top = quickPanel('top');
  const rail = side && (
    <FilterRail
      id="search-filter-entry"
      tabIndex={-1}
      control={railControl}
      title={m.search_filters({}, options)}
      collapseLabel={m.search_filters_collapse({}, options)}
      clear={clearFilters}
    >
      {side}
    </FilterRail>
  );
  const openAdvanced = () => {
    setAdvancedPanel(stateKey);
    openFilters();
  };
  const expandRail = showQuickPanel && panels.side && !railControl.expanded;
  const count = activeFilterCount - scopeEntries.length;
  const filterLabel = m.search_filters({}, options);
  const entrance = !side && !top && (
    <FilterTrigger
      id="search-filter-entry"
      control={railControl}
      label={filterLabel}
      count={count > 0 ? number.format(count) : undefined}
      aria-label={
        assets
          ? assets.kind === 'model'
            ? m.asset_search_models({}, options)
            : m.asset_search_grid({}, options)
          : filterLabel
      }
      aria-controls={filterSurface ? filterPanelId : undefined}
      aria-haspopup={expandRail ? undefined : 'dialog'}
      aria-expanded={(!standalone && !hydrated) || filterSurface !== undefined}
      onClick={expandRail ? railControl.show : filterSurface ? closeFilters : openFilters}
    />
  );
  const editAction = (dismiss?: (then: () => void) => void) => (
    <>
      {panelAvailable && (
        <Button
          type="button"
          variant="ghost"
          aria-haspopup="dialog"
          className="ui-touch-target h-auto gap-2 rounded-md px-2 whitespace-normal"
          onClick={() => (dismiss ? dismiss(openAdvanced) : openAdvanced())}
        >
          <SlidersHorizontalIcon aria-hidden />
          {m.search_advanced_filters({}, options)}
        </Button>
      )}
      {composer && (
        <Button
          type="button"
          variant="ghost"
          aria-haspopup="dialog"
          className="ui-touch-target h-auto gap-2 rounded-md px-2 whitespace-normal"
          onClick={() => {
            const edit = () => composer.current?.editFilters();
            if (dismiss) dismiss(edit);
            else edit();
          }}
        >
          <PencilIcon aria-hidden />
          {m.search_edit_criteria({}, options)}
        </Button>
      )}
      {searchLinks}
    </>
  );

  // A chip represents one condition with no visible control. Its destination always
  // removes the original occurrence, even when several meanings have the same name.
  const represented = new Set(scopeEntries.map((item) => item.key));
  const inSheet = new Set<string>();
  const concise = new Map<string, string>();
  const negatives = new Set<string>();
  for (const group of groups) {
    const visible = (side && panels.side?.groups.includes(group)) || (top && panels.top?.groups.includes(group));
    for (const choice of group.choices) {
      const projected = projectCondition
        ? simpleConditions.findIndex(({ property, value }) => property === group.property && value === choice.value)
        : -1;
      const key = projected < 0 ? 'facet:' + group.property + ':' + choice.value : 'condition:' + projected;
      if (visible) represented.add(key);
      if (panels.stack.groups.includes(group)) inSheet.add(key);
      if (group.property === 'schema:genre') concise.set(key, choice.name);
    }
  }
  if (lengths && !lengths.custom) {
    const fields = lengths.selected.map((band) => 'book-length:' + band);
    if (exactBand) fields.push('range:' + bookCharacters);
    for (const key of fields) {
      inSheet.add(key);
      if (top) represented.add(key);
    }
  }
  for (const tag of appliedBook.tags) {
    const key = 'book-tag:' + tag.index;
    if (side && panelTags) represented.add(key);
    if (panelTags) inSheet.add(key);
    if (tag.excluded) negatives.add(key);
    const name = catalogueTagName(tag, appliedBook.tags, tagNames, options.locale, panels.stack.tagChoices);
    const label = tag.excluded ? m.search_book_tag_excluded : m.search_book_tag_required;
    concise.set(key, label({ tag: name }, options));
  }
  const removals = constraints.flatMap(({ key, text, chip, state, lang, description }, index) => {
    if (represented.has(key)) return [];
    const name = constraintLabel(text, index);
    const short = labelCounts.get(text) === 1 ? (concise.get(key) ?? chip ?? chipLabel(text, index)) : name;
    return [
      {
        key,
        link: (
          <FilterChip
            key={key}
            title={text}
            aria-description={description}
            aria-label={m.refinement_remove({ value: name }, options)}
            href={hrefFor(state)}
            excluded={negatives.has(key)}
          >
            <span lang={lang}>{name.includes(short) ? short : name}</span>
          </FilterChip>
        ),
      },
    ];
  });
  const review = (hidden: number) => {
    const extra = removals.slice(-hidden);
    if (extra.some(({ key }) => !inSheet.has(key))) {
      setInspectFilters(stateKey);
      openAdvanced();
    } else openFilters();
  };
  const otherRemovals =
    inspectFilters === stateKey && !editing && !editor
      ? removals.filter(({ key }) => !inSheet.has(key) && !counts.some((field) => key === 'range:' + field))
      : [];
  const summaryRow = removals.length ? (
    <FilterSummary
      data-search-constraints=""
      label={filterCopy.current}
      moreLabel={(count) => m.search_filters_overflow({ count: number.format(count) }, options)}
      onMore={review}
      clear={!side && clearFilters}
      onClick={follow}
    >
      {removals.map(({ link }) => link)}
    </FilterSummary>
  ) : (
    !side && clearFilters
  );
  const filterEntrance = (
    <div className="min-w-0 flex-1 space-y-2">
      {(!editor || standalone) && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          {resultHeading}
          {!resultHeading && query && <bdi className="block text-lg font-semibold wrap-anywhere">{query}</bdi>}
          {showScope && (
            <p className="text-sm text-muted-foreground wrap-anywhere">
              {showScope.kind === 'realm'
                ? m.realm_resource_label({}, options)
                : m.library_following_kind_collection({}, options)}{' '}
              <ResourceIdentifier value={showScope.id} locale={locale} />
            </p>
          )}
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1">
            {feedAction}
            {standalone && editAction()}
            {entrance}
          </div>
        </div>
      )}
      {filterStatus}
      {summaryRow}
      {technicalDetails && (
        <ResourceDetails label={m.search_constraint_identity_details({}, options)} locale={locale}>
          {technicalDetails}
        </ResourceDetails>
      )}
    </div>
  );
  const results = (
    <SearchResultsRegion
      ratingViewer={advancedSearch && standalone && session ? searchSessionSubject(session) : undefined}
      subjectRestricted={standalone && hasSubjectType}
      key={standalone ? undefined : readWindow ? readerOwner : JSON.stringify([stateKey, locale, session, readerOwner])}
      query={query}
      result={result}
      locale={locale}
      type={type}
      selectedFacets={selectedFacets}
      criteriaToolbar={
        criteriaToolbar
          ? {
              edit: editAction,
              scope: heading ?? resultHeading,
              filters: entrance,
              technicalDetails: technicalDetails && (
                <details className="min-w-0 basis-full border-t pt-2 text-sm wrap-anywhere" data-search-technical="">
                  <NativeDisclosureSummary className="cursor-pointer text-muted-foreground">
                    {m.search_constraint_identity_details({}, options)}
                  </NativeDisclosureSummary>
                  <div className="mt-3 space-y-3">
                    {catalogueHost && type && <code>{type}</code>}
                    <p>
                      {m.search_context_languages(
                        {
                          languages:
                            (committedState.languages ?? requestLanguages(locale)).join(', ') ||
                            m.search_context_default_languages({}, options),
                        },
                        options,
                      )}
                    </p>
                    {technicalDetails}
                  </div>
                </details>
              ),
              refinements: (
                <div className={cn('min-w-0 border-b', pendingWindow && 'border-destination/60')}>
                  {top}
                  {filterStatus}
                  {summaryRow}
                </div>
              ),
              feed: feedAction,
              bookTagNames: bookType ? tagNames : undefined,
            }
          : undefined
      }
      share={share}
      save={editing ? null : save}
      saveAccess={saveAccess}
      data={data}
      pendingWindow={pendingWindow}
      onRetry={onRetry}
      optionProgress={
        checkOptions &&
        facetState?.status === 'preparing' && (
          <SearchProgress
            target={optionHost}
            progress={
              <p role="status" className="text-sm text-muted-foreground">
                {m.search_reader_facets_not_ready({}, options)}
              </p>
            }
            key={recoveryOwnerKey}
            receipt={facetState}
            locale={locale}
            limit={12}
            delay={preparationDelay}
            retryAt={facetState.retryAt}
            read={() => {
              if (currentView.current() && currentData.current === sourceData)
                setOptionCheck({ owner: facetOwner, request: checkOptions });
            }}
          />
        )
      }
      onCheckSpelling={onCheckSpelling}
      retryState={committedState}
      recoveryOwnerKey={recoveryOwnerKey}
      onNavigate={navigate}
      onResultLink={standalone ? followResult : undefined}
      retryFocus={retryFocus}
      currentSearchHref={searchHref}
      personal={personal}
      windowNavigation={windowNavigation}
      hrefForState={hrefFor}
      formAction={formAction}
      standalone={standalone}
      onEditQuery={onEditQuery}
    />
  );

  const filterContents = (surface: 'desktop' | 'mobile') => (
    <div
      className={cn(
        'min-w-0',
        surface === 'mobile' && common ? 'space-y-2' : 'space-y-4 pt-2',
        editingBookTag && 'min-h-[calc(85dvh-10rem)]',
      )}
    >
      {checkOptions && filterSurface === surface && !editingBookTag && (
        <div className="flex flex-wrap items-center gap-2" ref={setOptionHost} />
      )}
      <input type="hidden" name="q" value={editor?.query ?? query} />
      {embedded && fixedResourceScope?.kind === 'realm' && <input type="hidden" name="view" value="catalogue" />}
      {committedState.sort && <input type="hidden" name="sort" value={committedState.sort} />}
      {committedState.geo && <input type="hidden" name="geo" value={JSON.stringify(committedState.geo)} />}
      {committedState.ratingPopulation && (
        <input type="hidden" name={RATING_POPULATION_FIELD} value={committedState.ratingPopulation} />
      )}
      {!editingBookTag && !editor && !common && (compactBooks || assets) && composer ? (
        <Button
          type="button"
          variant="link"
          className={cn(linkClass, 'max-w-full whitespace-normal')}
          aria-label={m.search_book_switch({}, options)}
          onClick={() => {
            filterFocus.retire();
            setFiltersOpen(false);
            composer.current?.editFilters();
          }}
        >
          <PencilIcon aria-hidden="true" />
          <bdi className="min-w-0 wrap-anywhere">{query || m.search_book_switch({}, options)}</bdi>
        </Button>
      ) : (
        !common &&
        !editingBookTag &&
        !editor &&
        query && <bdi className="block font-medium wrap-anywhere lg:hidden">{query}</bdi>
      )}
      {otherRemovals.length > 0 ? (
        <ul
          role="list"
          data-search-review-removals=""
          aria-label={filterCopy.current}
          className="flex min-w-0 flex-wrap items-center gap-1"
        >
          {otherRemovals.map(({ key, link }) => (
            <li key={key} className="min-w-0 max-w-full">
              {link}
            </li>
          ))}
        </ul>
      ) : (
        !panelAvailable &&
        !compact &&
        constraints.length > 0 && (
          <details className="min-w-0 border-t border-border pt-3 lg:hidden">
            <NativeDisclosureSummary className="cursor-pointer content-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {filterCopy.current} ({number.format(activeFilterCount)})
            </NativeDisclosureSummary>
            <ul className="space-y-2 pt-2 text-sm text-muted-foreground">
              {constraints.map(({ key, text, lang }) => (
                <li key={key} lang={lang} className="wrap-anywhere">
                  {text}
                </li>
              ))}
            </ul>
          </details>
        )
      )}
      {panelAvailable && !editingBookTag && !sheetChoices && (
        <div className="flex w-full gap-1 rounded-lg bg-muted p-1">
          {[false, true].map((value) => (
            <Button
              key={String(value)}
              type="button"
              variant={value === advanced ? 'outline' : 'ghost'}
              aria-pressed={advanced === value}
              className="ui-touch-target h-auto min-h-9 min-w-0 flex-1 rounded-md whitespace-normal wrap-anywhere"
              disabled={!value && (!!issues.length || editingResource || invalidRanges.length > 0)}
              onClick={() => setAdvancedPanel(value ? stateKey : undefined)}
            >
              {(value ? m.search_advanced_filters : m.search_basic_filters)({}, options)}
            </Button>
          ))}
        </div>
      )}
      {common && !editingBookTag && (
        <CatalogueFilters
          placement="stack"
          {...compactProps}
          {...panels.stack}
          onChange={(change) => {
            if ('lengths' in change) chooseLengths(change.lengths);
            else setDraft((previous) => ({ ...previous, ...change }));
          }}
        />
      )}
      {assets && !common && (
        <>
          {assets.triangleRange && (
            <TriangleLimit
              options={options}
              draft={
                rangeDraftState.properties[triangles] ?? {
                  lower: committedState.ranges?.[triangles]?.gte?.toString() ?? '',
                  upper: committedState.ranges?.[triangles]?.lte?.toString() ?? '',
                  unit: '1',
                  invalid: false,
                }
              }
              onChange={(value) =>
                setRangeDraftState((previous) => updateRangeDraft(previous, stateKey, triangles, value))
              }
            />
          )}
          {assets.grid && !manualSheet && (
            <SheetGrid
              options={options}
              value={grid}
              invalid={invalidGrid && draft.attempted}
              onChange={(grid) => setDraft((previous) => ({ ...previous, grid }))}
            />
          )}
          {assets.choices && refinementFields(surface, true)}
          {pageValues && refinementFields(surface)}
        </>
      )}
      <div className={sheetChoices ? 'flex min-w-0 flex-wrap items-center justify-between gap-1' : 'contents'}>
        {compactBooks && (
          <BookCriteria
            key={bookDraftOwner}
            counts={counts}
            lengths={lengths}
            advanced={!common}
            compactTags={common}
            tags={showBookTags}
            tagOnly={editingBookTag}
            tagDraft={tagDraft}
            ranges={committedState.ranges}
            drafts={rangeDraftState}
            condition={draft.condition}
            lookup={conceptLookup}
            labels={selectedTags}
            options={options}
            accessHint={!advancedSearch && isBookCatalogueSearch(committedState)}
            preventImplicitSubmit={composition.preventImplicitSubmit}
            onRange={(property, value) => {
              if (property === bookCharacters && lengths && draftBook.bands)
                setDraft((previous) => ({ ...previous, condition: draftBook.withBands([]) }));
              setRangeDraftState((previous) => updateRangeDraft(previous, stateKey, property, value));
            }}
            onCondition={(condition, names) =>
              setDraft((previous) => ({
                ...previous,
                condition,
                ...(names && { tagNames: { owner: conditionDraftOwner, values: names } }),
              }))
            }
          />
        )}
        {sheetChoices && (
          <Button
            type="button"
            variant="ghost"
            aria-pressed={false}
            className="ui-touch-target ms-auto h-auto min-w-0 rounded-md px-2 text-sm text-muted-foreground whitespace-normal wrap-anywhere"
            onClick={() => setAdvancedPanel(stateKey)}
          >
            {m.search_advanced_filters({}, options)}
          </Button>
        )}
      </div>
      {!showBookTags && tagDraft.pending && <PendingBookTag draft={tagDraft} locale={options.locale} />}
      {!common && !editingBookTag && preferredReading.length > 0 && refinementFields(surface, true)}
      {!common && !editingBookTag && moreFields(surface)}
      {Object.entries(draftRanges).map(([property, range]) => (
        <input key={property} type="hidden" name={`r.${property}`} value={JSON.stringify(range)} />
      ))}
      {!editingBookTag && draft.attempted && invalidRanges.length > 0 && (
        <div role="alert" tabIndex={-1} data-search-range-error className="text-sm text-destructive">
          <p>{m.refinement_invalid_range({}, options)}</p>
          <ul>
            {invalidRanges.map((property) => (
              <li key={property}>
                {label(data?.conditionMetadata?.properties[property]?.labels, property)}{' '}
                <code className="break-all">{property}</code>
              </li>
            ))}
          </ul>
        </div>
      )}
      {canPreview && preview === previewKey && (
        <SearchPreview key={previewKey} request={pendingRequest} locale={locale} session={session} />
      )}
      <div
        role="group"
        aria-label={submitLabel}
        className={cn(
          'sticky bottom-0 z-10 flex-wrap items-center gap-2 border-t border-border/60 bg-background py-3',
          surface === 'mobile' &&
            'gap-1.5 [&>button]:h-auto [&>button]:max-w-full [&>button]:px-2 [&>button]:whitespace-normal',
          editingBookTag ? 'hidden' : 'flex',
          (surface === 'mobile' || editor) && 'pb-[max(1rem,env(safe-area-inset-bottom))]',
          !standalone && !editor && !compact && 'lg:static',
        )}
      >
        {panelAvailable && !editor && !tagDraft.pending && !committedState.filter && !projectCondition && (
          <Button
            type="button"
            variant="ghost"
            className="ui-touch-target me-auto rounded-md px-0 text-muted-foreground"
            disabled={!(canReset || editing) || editingResource}
            onClick={clearDraft}
          >
            {m.refinement_clear({}, options)}
          </Button>
        )}
        <Button
          type="submit"
          disabled={editingBookTag || ((collectionBlocked || editingResource) && !tagDraft.pending)}
          formNoValidate={!!tagDraft.pending}
          variant={tagDraft.pending ? 'link' : 'default'}
          className={cn(
            'ui-touch-target',
            panelAvailable && !editor && 'rounded-md',
            tagDraft.pending &&
              'h-auto max-w-full px-1 whitespace-normal wrap-anywhere text-destination underline underline-offset-4',
          )}
          aria-describedby={tagDraft.pending ? undefined : `${applyDescriptionId}-${surface}`}
        >
          {common && !editor && !tagDraft.pending ? (
            <>
              <span className="sr-only">{submitLabel}</span>
              <span aria-hidden>{m.search_apply({}, options)}</span>
            </>
          ) : (
            submitLabel
          )}
        </Button>
        {editor && (
          <Button
            type="button"
            variant="outline"
            data-search-preview
            disabled={!canPreview || preview === previewKey}
            onClick={() => {
              if (editor.validate() && !composition.isComposing()) setPreview(previewKey);
            }}
          >
            {m.search_preview({}, options)}
          </Button>
        )}
        {(editing || draft.attempted || (editor && editor.query !== query)) && (
          <Button type="button" variant="outline" className="ui-touch-target" onClick={revertDraft}>
            {m.search_filter_revert_action({}, options)}
          </Button>
        )}
        <p
          id={`${applyDescriptionId}-${surface}`}
          role={collectionBlocked ? 'status' : undefined}
          className={collectionBlocked ? 'basis-full text-sm text-muted-foreground' : 'sr-only'}
        >
          {collectionBlocked ? m.search_collection_apply_blocked({}, options) : filterCopy.help}
        </p>
        <p
          ref={revertStatus}
          role="status"
          aria-live="polite"
          tabIndex={-1}
          className="basis-full rounded-sm text-sm text-muted-foreground empty:sr-only focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {!editing && (!editor || editor.query === query) && revertedKey === stateKey
            ? m.search_filter_revert_status({}, options)
            : ''}
        </p>
      </div>
    </div>
  );

  const desktopOpen = !editor && ((!hydrated && !standalone) || filterSurface === 'desktop');
  const panelForm = editor && (
    <div
      className="min-w-0 space-y-4"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || composition.isComposing(event)) return;
        event.preventDefault();
        editor.dismiss();
      }}
    >
      <form
        key={stateKey}
        {...composition.handlers}
        id="header-search-filter-form"
        method="get"
        action={`/${locale}/search`}
        onSubmit={submit}
        onInvalidCapture={invalidInput}
      >
        {filterContents('desktop')}
      </form>
    </div>
  );
  const desktopFilters = desktopOpen && (
    <div
      id={filterPanelId}
      ref={desktopPanel}
      role="region"
      aria-label={m.search_filters({}, options)}
      tabIndex={-1}
      className="min-w-0"
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          composition.isComposing(event) ||
          !event.currentTarget.contains(event.target as Node)
        )
          return;
        if (event.key === 'Escape') {
          event.preventDefault();
          closeFilters();
        }
      }}
      onClick={follow}
    >
      <div className="flex items-center justify-between gap-2">
        {hydrated ? (
          <DialogTitle>{m.search_filters({}, options)}</DialogTitle>
        ) : (
          <h2 className="font-semibold">{m.search_filters({}, options)}</h2>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ui-touch-target"
          hidden={!hydrated}
          onClick={closeFilters}
        >
          <XIcon aria-hidden="true" />
          <span className="sr-only">{m.search_close_filters({}, options)}</span>
        </Button>
      </div>
      <form
        key={stateKey}
        {...composition.handlers}
        id="desktop-filter-form"
        method="get"
        onSubmit={submit}
        onInvalidCapture={invalidInput}
        action={formAction ?? `/${locale}/search`}
      >
        {filterContents('desktop')}
      </form>
    </div>
  );
  const filterControls = (
    <>
      {desktopOpen && hydrated ? (
        <Dialog
          open
          onOpenChange={(shown) => {
            if (!shown) closeFilters();
          }}
        >
          <DialogContent showCloseButton={false} initialFocus={desktopPanel} finalFocus={false} className="sm:max-w-xl">
            {desktopFilters}
          </DialogContent>
        </Dialog>
      ) : (
        desktopFilters
      )}
      {!editor && filterSurface === 'mobile' && (
        <BottomSheet
          open
          className={editingBookTag ? 'scroll-pb-0' : 'scroll-pb-20 pb-0!'}
          onOpenChange={(open) => {
            if (!open) closeFilters();
          }}
          closeLabel={m.search_close_filters({}, options)}
          title={editingBookTag ? m.search_book_tags({}, options) : m.search_filters({}, options)}
        >
          <form
            key={stateKey}
            {...composition.handlers}
            id={filterPanelId}
            method="get"
            action={formAction ?? `/${locale}/search`}
            onSubmit={submit}
            onInvalidCapture={invalidInput}
            onClick={follow}
          >
            {filterContents('mobile')}
          </form>
        </BottomSheet>
      )}
    </>
  );

  if (localEditor) return panelForm;
  if (filtersOnly) {
    if (!hasFilterPanel) return null;
    return (
      <div className="w-full space-y-4">
        {filterEntrance}
        {filterControls}
      </div>
    );
  }

  const suggestion = standalone && !editing && data?.recovery?.status === 'ready' && refineSearch(committedState);
  const content =
    textError && textError.query === query && committedState.query === query ? (
      standalone ? (
        <div role="alert" className="space-y-2 rounded-md border border-border p-3">
          <p>
            {queryTextDiagnosis(textError.diagnostic, options)}{' '}
            {m.search_text_position({ position: textError.diagnostic.codePointStart + 1 }, options)}
          </p>
          <Button type="button" variant="outline" onClick={() => onEditQuery?.(textError.diagnostic)}>
            {m.search_text_label({}, options)}
          </Button>
        </div>
      ) : (
        <QueryTextRecovery
          key={JSON.stringify([stateKey, locale, session])}
          value={query}
          syntax={committedState.syntax}
          diagnostic={textError.diagnostic}
          locale={locale}
          retryAt={data?.recovery && 'retryAt' in data.recovery ? data.recovery.retryAt : undefined}
          onApply={(value) => {
            void router?.navigate({
              href: hrefFor({ ...committedState, query: value, cursor: undefined }),
            });
          }}
        />
      )
    ) : browsing ? (
      <SearchRealmDiscovery
        key={JSON.stringify([locale, stateKey, realmDiscovery])}
        initial={realmDiscovery ?? { kind: 'loading' }}
        locale={locale}
        {...(realmDiscoveryRead ? { read: realmDiscoveryRead } : {})}
      />
    ) : (
      results
    );

  return (
    <section
      className={cn('mx-auto min-w-0', standalone ? 'max-w-[65rem] max-sm:px-1' : 'max-w-7xl')}
      data-search-page-settled={standalone && data?.recovery?.status !== 'loading' ? '' : undefined}
    >
      {!criteriaToolbar && (heading ?? (!standalone && <PageHeading>{m.search_heading({}, options)}</PageHeading>))}
      {!criteriaToolbar && (hasFilterPanel ? filterEntrance : resultHeading)}
      {suggestion && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 rounded-md bg-muted px-3 py-1.5 text-sm">
          {suggestion.type !== committedState.type && <span>{m.work_franchise_kind_book({}, options)}</span>}
          <SearchTextMeaning query={suggestion.query} locale={locale} />
          <a className={cn(linkClass, 'underline underline-offset-4')} onClick={follow} href={hrefFor(suggestion)}>
            {m.search_refine_try({}, options)}
          </a>
        </div>
      )}
      {committedState.syntax && usesQueryTextOperators(committedState.query) && (
        <SearchTextMeaning query={committedState.query} locale={locale} />
      )}
      {hasFilterPanel ? (
        <>
          {mountedPanel && createPortal(panelForm, mountedPanel.target)}
          {filterControls}
          <FilterLayout rail={rail} className={!standalone ? 'max-w-none' : undefined}>
            {standalone && data?.recovery?.status === 'ready' && data.queryState?.geo && result && (
              <SearchMapHandoff
                state={data.queryState}
                locale={locale}
                reader={session}
                isCurrent={() => isCurrent() && currentData.current === sourceData}
                onNavigate={router ? navigate : undefined}
              />
            )}
            {content}
          </FilterLayout>
        </>
      ) : (
        content
      )}
    </section>
  );
}

/** Search-owned Realm catalogue section mounted by the existing Realm page composition. */
export function RealmCatalogueSearch({
  realmId,
  locale,
  enabled,
  isCurrent,
}: {
  realmId: string;
  locale: string;
  enabled: boolean;
  isCurrent: () => boolean;
}) {
  const location = useLocation();
  const browserSession = useSession();
  const reader = searchSessionOwner(browserSession);
  const search = location.search as Record<string, unknown>;
  const queryState = realmCatalogueSearchLoaderDeps(search, realmId);
  const resourceScope = queryState.resourceScope!;
  const pathname = location.pathname;
  const publicPathname = new URL(location.publicHref, 'https://rezics.invalid').pathname;
  // A filter form has no results fragment to select the Catalogue tab on a Realm page.
  const pageSearch = new URLSearchParams({ view: 'catalogue' });
  if (search.node === 'boards' || search.node === 'publications') pageSearch.set('node', search.node);
  if (typeof search.cursor === 'string' && search.cursor) pageSearch.set('cursor', search.cursor);
  const action = `${publicPathname}?${pageSearch}`;
  const hrefForState = (state: SearchLoaderDeps) => {
    const url = new URL(
      discoverySearchHref(locale, state, { pathname: publicPathname, cursorParam: 'searchCursor' }),
      'https://rezics.invalid',
    );
    if (search.node === 'boards' || search.node === 'publications') url.searchParams.set('node', search.node);
    if (typeof search.cursor === 'string' && search.cursor) url.searchParams.set('cursor', search.cursor);
    url.hash = 'search-results';
    return `${url.pathname}${url.search}${url.hash}`;
  };
  const currentHref = hrefForState(queryState);
  const heading = (
    <h2
      id="realm-catalogue-works"
      tabIndex={-1}
      className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-xl font-semibold"
    >
      {m.realm_catalogue_works_heading({}, messageOptions(locale))}
    </h2>
  );
  if (searchRequiresCurrentReader(queryState) && !reader)
    return (
      <SearchPage
        query={queryState.query}
        data={{ ...searchUnavailablePage(queryState), recovery: { status: 'session' } }}
        locale={locale}
        session={null}
        searchHref={currentHref}
        fixedResourceScope={resourceScope}
        hrefForState={hrefForState}
        formAction={action}
        heading={heading}
        embedded
        isCurrent={isCurrent}
      />
    );
  return (
    <LoadedRealmCatalogueSearch
      key={searchSessionLifetime(locale, { ...queryState, cursor: undefined }, reader ?? undefined)}
      queryState={queryState}
      locale={locale}
      {...(reader ? { reader } : {})}
      pathname={pathname}
      searchHref={currentHref}
      hrefForState={hrefForState}
      formAction={action}
      heading={heading}
      enabled={enabled}
      isCurrent={isCurrent}
    />
  );
}

function LoadedRealmCatalogueSearch({
  queryState,
  locale,
  reader,
  pathname,
  searchHref,
  hrefForState,
  formAction,
  heading,
  enabled,
  isCurrent,
}: {
  queryState: SearchLoaderDeps;
  locale: string;
  reader?: string;
  pathname: string;
  searchHref: string;
  hrefForState: (state: SearchLoaderDeps) => string;
  formAction: string;
  heading: ReactNode;
  enabled: boolean;
  isCurrent: () => boolean;
}) {
  const { data, readerOwner, retry, readWindow } = useSearchQuery(
    locale,
    queryState,
    reader,
    {
      pathname,
      cursorParam: 'searchCursor',
      realmId: queryState.resourceScope!.id,
    },
    enabled,
  );
  const retained = useRef<{ owner: string; page: SearchPageData } | undefined>(undefined);
  if (retained.current?.owner !== readerOwner) retained.current = undefined;
  if (data.recovery?.status === 'ready') retained.current = { owner: readerOwner, page: data };
  else if (!['loading', 'unavailable', 'index-not-ready', 'source-not-ready'].includes(data.recovery?.status ?? ''))
    retained.current = undefined;
  const visible = realmCatalogueWindow(data, retained.current?.page);
  return (
    <SearchPage
      query={queryState.query}
      data={visible}
      locale={locale}
      session={reader ?? null}
      readerOwner={readerOwner}
      readWindow={readWindow}
      searchHref={searchHref}
      onRetry={() => {
        if (isCurrent()) retry();
      }}
      fixedResourceScope={queryState.resourceScope}
      hrefForState={hrefForState}
      formAction={formAction}
      heading={heading}
      embedded
      isCurrent={isCurrent}
    />
  );
}

// Retain current callers while the reusable region owns the only query implementation.
export { ScopeChip } from './header-search/scope-chip';
export type { SearchScope, SearchScopeKind } from './header-search/types';
