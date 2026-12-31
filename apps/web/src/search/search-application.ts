import type { KernelClient } from '@rezics/client';
import { searchCardProperties } from '@rezics/filter';
import { orderAssetFilters } from '../features/catalogue/asset-specifications';
import { pickText } from '@rezics/composition';
import type { Release } from '../subject/definitions';
import { assetScope } from './asset-scope';
import { bookCriteriaType, bookFields, bookKeywords } from './book-criteria-model';
import {
  publicCatalogueSearchRequest,
  isFilteredBookSearch,
  realmSearchRequest,
  type SearchPageRequest,
} from './search-request';
import {
  applicableRefinementProperties,
  conditionFacets,
  refinementProperties,
  type RefinementApplicability,
} from './refinement/model';
import {
  readEmbeddedFacetResponse,
  readFacetPage,
  facetProblem,
  facetRequest,
  refinementKey,
  type FacetState,
  type RequestedFacet,
} from './refinement/request';
import { scopedFacetQuery, scopedRefinementRequests } from './refinement/scoped-refinement';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { conditionMetadata } from './condition-editor-model';
import {
  facetSearchInvalidation,
  readSearchOutcome,
  searchPageForRecovery,
  searchUnavailablePage,
  type SearchOutcome,
  type SearchRecoveryState,
} from './search-recovery';
import { collectionBlocksApply, collectionOrRealmRating, mixedKinds } from './search-scope-restart';
import { hasResultSearchIntent } from './search-intent';
import {
  RESOURCE_LANGUAGE_PROPERTY,
  resourceLanguageRefinement,
  withoutResourceLanguageSelection,
} from './language-refinement';
import {
  searchNeedsAdvanced,
  searchRequiresCurrentReader,
  searchSessionLifetime,
  searchUsesSession,
} from './scoped-search-lifetime';
import type {
  SearchApplication,
  SearchApplicationContext,
  BookSearchPresentation,
  SearchFacetValueLabel,
  SearchPageData,
  SearchRequestParams,
} from './search-query-contract';
import type { SearchLoaderDeps } from './search-params';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function allowedType(release: Release, type: unknown): type is string {
  return typeof type === 'string' && Object.hasOwn(release.types, type) && isRecord(release.types[type]);
}

/** Keep the page's pure request state available to secondary Search operations such as kind traversal. */
export function requestParams(data: SearchRequestParams): SearchLoaderDeps {
  return {
    query: data.query,
    ...(data.syntax ? { syntax: data.syntax } : {}),
    type: data.type,
    facets: data.facetValues,
    ...(data.ranges ? { ranges: data.ranges } : {}),
    ...(data.condition ? { condition: data.condition } : {}),
    cursor: data.cursor,
    sort: data.sort,
    ...(data.geo ? { geo: data.geo } : {}),
    kinds: data.kinds,
    languages: data.languages,
    filter: data.filter,
    resourceScope: data.resourceScope,
    ratingPopulation: data.ratingPopulation,
  };
}

function selectedFacetValueLabels(
  page: SearchPageData,
  result: FacetState | undefined,
  locale: string,
): SearchPageData['selectedFacetLabels'] {
  const selected: Record<string, string[]> = Object.assign(Object.create(null), page.selectedFacets);
  for (const { property, value } of conditionFacets(page.condition))
    selected[property] = [...(selected[property] ?? []), value];
  const admitted = result?.status === 'ready' ? result.page.facets : [];
  return Object.fromEntries(
    Object.entries(selected).map(([property, values]) => {
      const nativeFacet = admitted.find((facet) => facet.property === property);
      return [
        property,
        Object.fromEntries(
          values.flatMap((value) => {
            const labels = nativeFacet?.values.find((entry) => entry.value === value)?.labels;
            if (!labels) return [];
            const picked = pickText(labels, locale);
            return picked.text.trim()
              ? [
                  [
                    value,
                    {
                      text: picked.text,
                      ...(picked.lang ? { lang: picked.lang } : {}),
                    } satisfies SearchFacetValueLabel,
                  ],
                ]
              : [];
          }),
        ),
      ];
    }),
  );
}

export type SearchFacetRetry =
  | { initial: Extract<FacetState, { status: 'ready' }> }
  | { labels: SearchPageData['selectedFacetLabels'] };

/** A smaller panel can name its own selected values without replacing the failed page of options. */
export function searchFacetRetry(
  page: SearchPageData,
  request: RequestedFacet[],
  response: Extract<FacetState, { status: 'ready' }>,
  locale: string,
): SearchFacetRetry | undefined {
  const initial = page.refinement?.initial;
  const expected = page.refinement?.deferred ?? page.refinement?.failedRequest;
  if (!initial || initial.status === 'ready' || !expected || request.some((entry) => entry.cursor !== undefined))
    return;
  if (
    expected.length === request.length &&
    expected.every(
      ({ property, size }, index) => property === request[index]?.property && size === request[index]?.size,
    )
  )
    return { initial: response };
  const labels = selectedFacetValueLabels(page, response, locale);
  for (const property of Object.keys(labels)) {
    if (!response.page.facets.some((facet) => facet.property === property)) delete labels[property];
  }
  if (Object.keys(labels).length) return { labels };
}

/** The initial options have the same presentation whether Search awaited them or the page received them later. */
export function applySearchFacetState(
  page: SearchPageData,
  result: FacetState | undefined,
  locale: string,
): SearchPageData {
  return {
    ...page,
    ...(page.refinement && result ? { refinement: { ...page.refinement, initial: result } } : {}),
    resourceLanguage: resourceLanguageRefinement(
      page.refinement?.properties ?? [],
      page.selectedFacets[RESOURCE_LANGUAGE_PROPERTY] ?? [],
      result ?? (page.facetsAvailable ? undefined : { status: 'unavailable', code: 'release_unavailable' }),
      page.facetsAvailable,
      page.refinementApplicability?.statement,
    ),
    selectedFacetLabels: selectedFacetValueLabels(page, result, locale),
    facetIndexNotReady: result?.status === 'preparing',
  };
}

export type SearchApplicationAdapters = Readonly<{
  createClient(locale: string): KernelClient;
  readRelease(): Promise<Release>;
  requestLanguages(locale: string): string[];
}>;

/** Build one Search use case around the current generated client provider and the owner's release/language readers. */
export function createSearchApplication(adapters: SearchApplicationAdapters): SearchApplication {
  return {
    read: (data, context) => readSearch(adapters, data, context),
    queryKey: (locale, params, reader) => ['search', 'discovery-v1', searchSessionLifetime(locale, params, reader)],
    loadingPage: (params) => searchPageForRecovery(searchUnavailablePage(params), { status: 'loading' }),
    unavailablePage: (params) => searchUnavailablePage(params),
  };
}

async function readSearch(
  adapters: SearchApplicationAdapters,
  data: SearchRequestParams,
  context: SearchApplicationContext,
): Promise<SearchPageData> {
  const { signal, reader } = context;
  const queryState = requestParams(data);
  if (searchUsesSession(queryState) ? !reader || data.reader !== reader.owner : !!reader || data.reader !== undefined)
    return { ...searchUnavailablePage(queryState), recovery: { status: 'session' } };

  const type = data.type;
  const languages = data.languages ?? adapters.requestLanguages(data.locale);
  const catalogueRequest = publicCatalogueSearchRequest(queryState, languages);
  const hasSearch =
    hasResultSearchIntent(queryState) ||
    queryState.resourceScope !== undefined ||
    (queryState.sort === 'rating' && queryState.ratingPopulation !== undefined);
  let client: KernelClient | undefined;
  const kernel = () => (client ??= adapters.createClient(data.locale));
  const collectionPage = !data.panel && queryState.resourceScope?.kind === 'collection';
  const visit = collectionPage && context.collectionVisit;
  const sendSearch = async (request: SearchPageRequest) =>
    kernel().subjects.$search.post(data.panel ? { ...request, limit: data.panel === 'editor' ? 1 : 3 } : request, {
      headers: {
        ...(reader?.authorization && { authorization: reader.authorization }),
        ...(visit && { 'Search-Visit': visit }),
      },
      fetch: { signal, cache: 'no-store' },
    });

  let refinementRequests: ReturnType<typeof scopedRefinementRequests> | undefined;
  if (!catalogueRequest) {
    try {
      refinementRequests = scopedRefinementRequests(queryState, adapters.requestLanguages(data.locale), []);
    } catch {
      refinementRequests = undefined;
    }
  }
  const body = refinementRequests?.search;
  const filteredBookRequest =
    body && !reader?.authorization && isFilteredBookSearch(queryState)
      ? data.bookFamilyRecovery && queryState.cursor === undefined && data.kindCursor === undefined
        ? { ...body, emptyRecovery: false as const }
        : body
      : undefined;
  // Preview uses the same producer and predicate, with no facet batch, continuation or recovery expansion.
  if (data.panel === 'preview') {
    const recovery = unsupportedOrder(queryState);
    if (recovery) return { ...searchUnavailablePage(queryState), recovery };
    if (!hasSearch || queryState.cursor) return searchUnavailablePage(queryState);
    const request =
      catalogueRequest ??
      (data.resourceScope || collectionOrRealmRating(queryState) || data.geo
        ? realmSearchRequest(queryState, languages)
        : body);
    if (!request) return searchUnavailablePage(queryState);
    const outcome = await readSearchOutcome(request, sendSearch, signal);
    const page = { ...searchUnavailablePage(queryState), recovery: outcome.recovery };
    if (outcome.result) page.result = outcome.result;
    if (outcome.discovery) page.discovery = outcome.discovery;
    return searchPageForRecovery(panelPage(page, 3));
  }
  const earlyRequest = catalogueRequest ?? (data.deferBookFacets === true ? filteredBookRequest : undefined);
  let definitionsSettled = false;
  const definitions = (async () => {
    try {
      return await adapters.readRelease();
    } catch {
      return undefined;
    } finally {
      definitionsSettled = true;
    }
  })();
  const earlyOutcome =
    earlyRequest && hasSearch ? await readSearchOutcome(earlyRequest, sendSearch, signal) : undefined;
  const assembly = {
    adapters,
    data,
    context,
    queryState,
    languages,
    hasSearch,
    body,
    catalogueRequest,
    filteredBookRequest,
    kernel,
    sendSearch,
  };
  if (
    data.deferBookFacets &&
    filteredBookRequest &&
    earlyOutcome &&
    (earlyOutcome.bookDisclosureChecked || earlyOutcome.recovery.status !== 'ready') &&
    !definitionsSettled
  ) {
    const first = await assemblePage(assembly, undefined, earlyOutcome);
    const bookPresentation = definitions
      .then(async (release): Promise<BookSearchPresentation | undefined> => {
        if (!release || signal.aborted) return undefined;
        const page = await assemblePage(assembly, release, earlyOutcome);
        return {
          ...(page.conditionMetadata ? { conditionMetadata: page.conditionMetadata } : {}),
          ...(page.typeLabels ? { typeLabels: page.typeLabels } : {}),
          ...(page.refinement ? { refinement: page.refinement } : {}),
          ...(page.resourceLanguage ? { resourceLanguage: page.resourceLanguage } : {}),
          yearProperties: page.yearProperties,
          facetsAvailable: page.facetsAvailable,
        };
      })
      .catch(() => undefined);
    const typeLabels = type && first.typeChoices.find((kind) => kind.id === type)?.labels;
    return { ...first, ...(typeLabels ? { typeLabels } : {}), bookPresentation };
  }
  return assemblePage(assembly, await definitions, earlyOutcome);
}

/** A Realm discussion scope can only use name order. A rating population never selects that scope. */
function unsupportedOrder(state: SearchLoaderDeps): SearchRecoveryState | undefined {
  if (state.resourceScope?.kind === 'collection' && collectionBlocksApply(state))
    return { status: 'collection-order-unsupported', collectionId: state.resourceScope.id };
  if (
    state.sort === 'rating' &&
    (state.resourceScope?.kind === 'realm' || state.geo || (state.ratingPopulation && mixedKinds(state)))
  )
    return { status: 'invalid', problem: { code: 'unsupported_query' } };
}

async function assemblePage(
  {
    adapters,
    data,
    context,
    queryState,
    languages,
    hasSearch,
    body,
    catalogueRequest,
    filteredBookRequest,
    kernel,
    sendSearch,
  }: {
    adapters: SearchApplicationAdapters;
    data: SearchRequestParams;
    context: SearchApplicationContext;
    queryState: SearchLoaderDeps;
    languages: string[];
    hasSearch: boolean;
    body: ReturnType<typeof scopedRefinementRequests>['search'] | undefined;
    catalogueRequest: ReturnType<typeof publicCatalogueSearchRequest>;
    filteredBookRequest?: ReturnType<typeof scopedRefinementRequests>['search'] | undefined;
    kernel: () => KernelClient;
    sendSearch: Parameters<typeof readSearchOutcome>[1];
  },
  release: Release | undefined,
  earlyOutcome: SearchOutcome | undefined,
): Promise<SearchPageData> {
  const { signal, reader } = context;
  const type = data.type;
  const resourceCatalogue = !!queryState.resourceScope;
  const nativeCatalogue = resourceCatalogue || collectionOrRealmRating(queryState) || !!data.geo;
  const requiresCurrentReader = searchRequiresCurrentReader(queryState);
  const knownType = release && allowedType(release, type) ? type : undefined;
  const selectedSemanticKinds =
    release && data.kinds?.length ? data.kinds.filter((kind) => allowedType(release, kind)) : undefined;
  // A multi-Type refinement should carry the same bounded card facts as the single-Type entrance.
  const filter = catalogueRequest?.filter;
  const genre = filter && 'saved' in filter;
  const selectedTypes =
    filter && 'type' in filter && filter.type
      ? filter.type.in
      : filter && 'and' in filter
        ? ['schema:Book']
        : data.facetValues.type;
  const refinedTypes =
    release && selectedTypes?.length
      ? selectedTypes.filter((kind) => allowedType(release, kind))
      : selectedSemanticKinds;
  const { years, properties }: ReturnType<typeof searchCardProperties> = release
    ? searchCardProperties(release, knownType ? [knownType] : refinedTypes)
    : { years: [], properties: [] };
  const metadata = release && conditionMetadata(release);
  // Keep the same display properties on Next. Never trade a released card fact for a tag.
  if (
    data.standalone &&
    !data.panel &&
    queryState.resourceScope?.kind === 'collection' &&
    bookCriteriaType(queryState) === 'schema:Book' &&
    metadata?.digest &&
    bookFields('schema:Book', metadata)?.tags &&
    properties.length < 4 &&
    !properties.includes(bookKeywords)
  )
    properties.push(bookKeywords);
  const refinementTypes = knownType ?? refinedTypes;
  const roster =
    release && !data.geo && !genre
      ? orderAssetFilters(refinementProperties(release, refinementTypes), data.facetValues['rezics:assetKind'])
      : [];
  // Keep the protocol's language and type slots, then give active filters first claim on the bounded label preview.
  const conditionProperties = new Set(conditionFacets(data.condition).map(({ property }) => property));
  const priority = (property: string) => {
    if (property === RESOURCE_LANGUAGE_PROPERTY) return 0;
    if (property === 'type') return 1;
    if (data.facetValues[property]?.length || conditionProperties.has(property)) return 2;
    if (data.standalone && knownType === 'schema:Book' && (property === 'schema:genre' || property === bookKeywords))
      return 3;
    return 4;
  };
  const orderedFacets = roster
    .filter((entry) => entry.mode === 'values' || entry.mode === 'types')
    .sort((left, right) => priority(left.property) - priority(right.property));
  // The standalone picker gets both alternatives from the release. Embedded consumers at the same
  // address still use native Type values. Keep the Type predicate in Discovery and every facet query.
  const releasedAssetPicker =
    data.standalone === true &&
    data.panel === undefined &&
    !reader?.authorization &&
    assetScope(queryState)?.length === 2 &&
    refinedTypes?.length === 2;
  const keepType = requiresCurrentReader || (Boolean(data.facetValues.type?.length) && !releasedAssetPicker);
  const facetQuery = (() => {
    if (!body || !orderedFacets.length || data.geo) return;
    try {
      return scopedFacetQuery(withoutResourceLanguageSelection(queryState), adapters.requestLanguages(data.locale));
    } catch {
      return;
    }
  })();
  const facetPreview = facetQuery
    ? { query: facetQuery, properties: orderedFacets.slice(0, 9).map(({ property }) => property), keepType }
    : undefined;
  const orderRecovery = unsupportedOrder(queryState);
  const runSearch = hasSearch || body !== undefined;
  const searchPromise = runSearch
    ? (async () => {
        if (orderRecovery) return { recovery: orderRecovery };
        if (earlyOutcome) {
          signal.throwIfAborted();
          return earlyOutcome;
        }
        if (!body) return { recovery: { status: 'invalid' } as SearchRecoveryState };
        const preview = facetPreview ? { facetPreview } : {};
        if (nativeCatalogue) {
          const request = {
            ...realmSearchRequest(queryState, adapters.requestLanguages(data.locale)),
            ...(properties.length ? { properties } : {}),
            ...(collectionOrRealmRating(queryState) ? {} : preview),
          };
          const preparation =
            !data.panel && queryState.resourceScope?.kind === 'collection'
              ? { owner: !!reader?.authorization, visitor: !!context.collectionVisit }
              : undefined;
          return readSearchOutcome(request, sendSearch, signal, preparation);
        }
        // Discovery supplies each hit's current card facts. Sending the page's year hints as an
        // explicit property list would opt out of holder counts, even for an ordinary title.
        const request = filteredBookRequest ?? body;
        return readSearchOutcome({ ...request, ...(!hasSearch ? { limit: 1 } : {}), ...preview }, sendSearch, signal);
      })()
    : Promise.resolve(undefined);

  const outcome = await searchPromise;
  const result = hasSearch && outcome && 'result' in outcome ? outcome.result : undefined;
  const discovery = outcome && 'discovery' in outcome ? outcome.discovery : undefined;
  // A successful exact catalogue read is Subject-only. Expose its released fields for on-demand
  // refinement without an extra read on entry or inferring coverage for mixed discovery.
  const exactCatalogue = Boolean(
    catalogueRequest && result && (genre || (selectedTypes?.length && refinedTypes?.length === selectedTypes.length)),
  );
  const executedFilter = filter ?? body?.filter;
  const applicability =
    discovery?.status === 'ready'
      ? discovery.page.applicability
      : ((exactCatalogue || nativeCatalogue) && outcome?.recovery.status === 'ready') ||
          (queryState.resourceScope?.kind === 'collection' &&
            (outcome?.recovery.status === 'collection-order-unsupported' || outcome?.recovery.status === 'invalid'))
        ? ({ type: 'all', statement: 'all' } satisfies RefinementApplicability)
        : undefined;
  const requestedFacets = applicableRefinementProperties(orderedFacets, applicability)
    .slice(0, 8)
    .map(({ property }) => ({ property, size: 10 }));
  let facetResult: FacetState | undefined;
  let deferred: RequestedFacet[] | undefined;
  let failedRequest: RequestedFacet[] | undefined;
  const canDefer =
    data.deferBookFacets === true &&
    !reader?.authorization &&
    !data.geo &&
    !queryState.resourceScope &&
    !requiresCurrentReader &&
    outcome &&
    'bookDisclosureChecked' in outcome &&
    outcome.bookDisclosureChecked === true;
  if (
    facetQuery &&
    (discovery?.status === 'ready' || (resourceCatalogue && result !== undefined)) &&
    requestedFacets.length
  ) {
    // Match the preview after applicability and truncation. Keep a sole Type request for admission.
    const options =
      !keepType && requestedFacets.length > 1
        ? requestedFacets.filter(({ property }) => property !== 'type')
        : requestedFacets;
    try {
      if (canDefer) deferred = options;
      else {
        const embedded =
          outcome && 'facetPreview' in outcome && outcome.facetPreview !== undefined
            ? readEmbeddedFacetResponse(outcome.facetPreview)
            : undefined;
        if (outcome && 'facetPreview' in outcome && !embedded) {
          facetResult = { status: 'invalid', code: 'invalid_facet_response' };
        } else
          facetResult = await readFacetPage(facetRequest(facetQuery, options), (request) =>
            embedded
              ? Promise.resolve(embedded)
              : kernel().subjects.$facets.post(request, {
                  ...(reader?.authorization ? { headers: { authorization: reader.authorization } } : {}),
                  fetch: { signal, cache: 'no-store' },
                }),
          ).catch((error): FacetState => {
            if (signal.aborted) throw error;
            if (isPlatformClosedError(error))
              return {
                status: 'refused',
                code: 'platform_closed',
                httpStatus: error.status,
                problem: facetProblem(error.problem),
              };
            return { status: 'unavailable', code: error instanceof Error ? error.name : 'transport_error' };
          });
      }
    } catch (error) {
      if (signal.aborted) throw error;
      facetResult = { status: 'invalid', code: error instanceof Error ? error.name : 'invalid_facet_request' };
    }
    if (facetResult && facetResult.status !== 'ready') failedRequest = options;
  }
  const recovery: SearchRecoveryState | undefined = !outcome
    ? undefined
    : data.resourceScope?.kind === 'collection' &&
        outcome.recovery.status === 'invalid' &&
        outcome.recovery.problem?.code === 'unsupported_query' &&
        !outcome.recovery.textError &&
        !outcome.recovery.problem.errors?.some(({ pointer }) => pointer.startsWith('/text'))
      ? { status: 'collection-order-unsupported', collectionId: data.resourceScope.id }
      : ['session', 'closed', 'denied'].includes(outcome.recovery.status)
        ? outcome.recovery
        : (facetSearchInvalidation(facetResult, searchNeedsAdvanced(queryState) ? 'personal' : 'public-anonymous') ??
          outcome.recovery);
  const problem = recovery && 'problem' in recovery ? recovery.problem : undefined;
  const typeChoices = discovery?.status === 'ready' ? discovery.page.kinds.values : [];
  const hitTypes: Record<string, Record<string, string>> = {};
  if (release)
    for (const subject of result?.subjects ?? [])
      if (allowedType(release, subject.type)) hitTypes[subject.type] = release.types[subject.type]?.labels ?? {};
  const page: SearchPageData = {
    queryState,
    ...(recovery ? { recovery } : {}),
    ...(metadata ? { conditionMetadata: metadata } : {}),
    ...(problem ? { problem } : {}),
    ...(result ? { result } : {}),
    ...(discovery ? { discovery } : {}),
    ...(applicability ? { refinementApplicability: applicability } : {}),
    ...(type ? { type } : {}),
    ...(knownType && release ? { typeLabels: release.types[knownType]?.labels ?? {} } : {}),
    hitTypes,
    yearProperties: years,
    typeChoices,
    groups: [],
    ...(release
      ? {
          refinement: {
            key: refinementKey({
              principal: reader?.owner ?? 'anonymous',
              languages,
              release: release.digest!,
              source: data.resourceScope ? `${data.resourceScope.kind}:${data.resourceScope.id}` : 'public-global',
              text: data.query,
              ...(data.syntax ? { syntax: data.syntax } : {}),
              ...(executedFilter ? { filter: executedFilter } : {}),
              ...(data.resourceScope ? { scope: data.resourceScope } : {}),
              ...(data.ratingPopulation ? { ratingPopulation: data.ratingPopulation } : {}),
              sort: data.sort ?? 'relevance',
              mode: requiresCurrentReader || reader?.authorization ? 'personal' : 'public-anonymous',
            }),
            properties: roster,
            ...(deferred ? { deferred } : {}),
            ...(failedRequest ? { failedRequest } : {}),
          },
        }
      : {}),
    ...(data.ranges ? { ranges: data.ranges } : {}),
    ...(data.condition ? { condition: data.condition } : {}),
    selectedFacets: data.facetValues,
    selectedFacetLabels: {},
    facetsAvailable: release !== undefined,
    facetRetry: false,
    facetIndexNotReady: false,
    staleCursorRestarted: false,
    sort: data.sort ?? 'relevance',
    ...(data.ratingPopulation ? { ratingPopulation: data.ratingPopulation } : {}),
  };
  return searchPageForRecovery(
    applySearchFacetState(data.panel === 'editor' ? panelPage(page, 0) : page, facetResult, data.locale),
  );
}

/** Keep only the requested rows. A full window owns its viewer actions, recovery advice and continuation. */
function panelPage(page: SearchPageData, limit: 0 | 3): SearchPageData {
  if (page.result) {
    const { subjects, as_of, freshness, kinds } = page.result;
    page.result = {
      subjects: subjects.slice(0, limit),
      as_of,
      next: null,
      ...(freshness ? { freshness } : {}),
      ...(kinds ? { kinds } : {}),
    };
  }
  if (page.discovery?.status === 'ready') {
    const { hits, as_of, freshness, kinds, applicability } = page.discovery.page;
    page.discovery = {
      status: 'ready',
      page: {
        hits: hits.slice(0, limit),
        as_of,
        next: null,
        kinds,
        ...(applicability ? { applicability } : {}),
        ...(freshness ? { freshness } : {}),
      },
    };
  }
  return page;
}
