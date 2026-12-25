import type { KernelClient } from '@rezics/client';
import { searchCardProperties } from '@rezics/filter';
import { orderAssetFilters } from '../features/catalogue/asset-specifications';
import { pickText } from '@rezics/composition';
import type { Release } from '../subject/definitions';
import { bookCatalogueSearchRequest, isFilteredBookSearch, realmSearchRequest } from './search-request';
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
import { hasResultSearchIntent } from './search-intent';
import {
  RESOURCE_LANGUAGE_PROPERTY,
  resourceLanguageRefinement,
  withoutResourceLanguageSelection,
} from './language-refinement';
import { searchRequiresCurrentReader, searchSessionLifetime } from './scoped-search-lifetime';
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
  facets: Record<string, string[]>,
  result: FacetState | undefined,
  locale: string,
): SearchPageData['selectedFacetLabels'] {
  const admitted = result?.status === 'ready' ? result.page.facets : [];
  return Object.fromEntries(
    Object.entries(facets).map(([property, values]) => {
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

/** The initial options have the same presentation whether Search awaited them or the page received them later. */
export function applySearchFacetState(
  page: SearchPageData,
  result: FacetState | undefined,
  locale: string,
): SearchPageData {
  const selected: Record<string, string[]> = Object.assign(Object.create(null), page.selectedFacets);
  for (const { property, value } of conditionFacets(page.condition))
    selected[property] = [...(selected[property] ?? []), value];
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
    selectedFacetLabels: selectedFacetValueLabels(selected, result, locale),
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
  const requiresCurrentReader = searchRequiresCurrentReader(queryState);
  if (requiresCurrentReader && (!reader || data.reader !== reader.owner))
    return { ...searchUnavailablePage(queryState), recovery: { status: 'session' } };

  const type = data.type;
  const languages = data.languages ?? adapters.requestLanguages(data.locale);
  const bookRequest = bookCatalogueSearchRequest(queryState, languages);
  const hasSearch =
    hasResultSearchIntent(queryState) ||
    queryState.resourceScope !== undefined ||
    (queryState.sort === 'rating' && queryState.ratingPopulation !== undefined);
  let client: KernelClient | undefined;
  const kernel = () => (client ??= adapters.createClient(data.locale));
  const sendSearch = async (
    request: NonNullable<Parameters<ReturnType<typeof kernel>['subjects']['$search']['post']>[0]>,
  ) =>
    kernel().subjects.$search.post(data.panel ? { ...request, limit: data.panel === 'editor' ? 1 : 3 } : request, {
      ...(reader?.authorization ? { headers: { authorization: reader.authorization } } : {}),
      fetch: { signal, cache: 'no-store' },
    });

  let refinementRequests: ReturnType<typeof scopedRefinementRequests> | undefined;
  if (bookRequest === null) {
    try {
      refinementRequests = scopedRefinementRequests(queryState, adapters.requestLanguages(data.locale), []);
    } catch {
      refinementRequests = undefined;
    }
  }
  const body = refinementRequests?.search;
  const filteredBookRequest =
    body &&
    data.representation !== 'subjects-v1' &&
    reader === undefined &&
    data.reader === undefined &&
    isFilteredBookSearch(queryState)
      ? data.bookFamilyRecovery && queryState.cursor === undefined && data.kindCursor === undefined
        ? { ...body, emptyRecovery: false as const }
        : body
      : undefined;
  // Preview uses the same producer and predicate, with no facet batch, continuation or recovery expansion.
  if (data.panel === 'preview') {
    if (!hasSearch || queryState.cursor || (data.sort === 'rating' && data.ratingPopulation))
      return searchUnavailablePage(queryState);
    const request =
      bookRequest ??
      (data.resourceScope?.kind === 'realm' || data.geo ? realmSearchRequest(queryState, languages) : body);
    if (!request) return searchUnavailablePage(queryState);
    const outcome = await readSearchOutcome(request, sendSearch, signal);
    const page = { ...searchUnavailablePage(queryState), recovery: outcome.recovery };
    if (outcome.result) page.result = outcome.result;
    if (outcome.discovery) page.discovery = outcome.discovery;
    return searchPageForRecovery(panelPage(page, 3));
  }
  const earlyRequest = bookRequest ?? (data.deferBookFacets === true ? filteredBookRequest : undefined);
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
    earlyRequest && hasSearch
      ? await readSearchOutcome(earlyRequest, sendSearch, signal, bookRequest ? 'subjects' : 'request')
      : undefined;
  const assembly = {
    adapters,
    data,
    context,
    queryState,
    languages,
    hasSearch,
    body,
    bookRequest,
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

async function assemblePage(
  {
    adapters,
    data,
    context,
    queryState,
    languages,
    hasSearch,
    body,
    bookRequest,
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
    bookRequest: ReturnType<typeof bookCatalogueSearchRequest>;
    filteredBookRequest?: ReturnType<typeof scopedRefinementRequests>['search'] | undefined;
    kernel: () => KernelClient;
    sendSearch: Parameters<typeof readSearchOutcome>[1];
  },
  release: Release | undefined,
  earlyOutcome: SearchOutcome | undefined,
): Promise<SearchPageData> {
  const { signal, reader } = context;
  const type = data.type;
  const realmCatalogue = queryState.resourceScope?.kind === 'realm';
  const requiresCurrentReader = searchRequiresCurrentReader(queryState);
  const knownType = release && allowedType(release, type) ? type : undefined;
  const selectedSemanticKinds =
    release && data.kinds?.length ? data.kinds.filter((kind) => allowedType(release, kind)) : undefined;
  // A multi-Type refinement should carry the same bounded card facts as the single-Type entrance.
  const selectedTypes = bookRequest?.filter.type.in ?? data.facetValues.type;
  const refinedTypes =
    release && selectedTypes?.length
      ? selectedTypes.filter((kind) => allowedType(release, kind))
      : selectedSemanticKinds;
  const { years, properties } = release
    ? searchCardProperties(release, knownType ? [knownType] : refinedTypes)
    : { years: [], properties: [] };
  const refinementTypes = knownType ?? refinedTypes;
  const roster =
    release && !data.geo
      ? orderAssetFilters(refinementProperties(release, refinementTypes), data.facetValues['rezics:assetKind'])
      : [];
  // Keep the protocol's language and type slots, then give active filters first claim on the bounded label preview.
  const conditionProperties = new Set(conditionFacets(data.condition).map(({ property }) => property));
  const priority = (property: string) => {
    if (property === RESOURCE_LANGUAGE_PROPERTY) return 0;
    if (property === 'type') return 1;
    return data.facetValues[property]?.length || conditionProperties.has(property) ? 2 : 3;
  };
  const orderedFacets = roster
    .filter((entry) => entry.mode === 'values' || entry.mode === 'types')
    .sort((left, right) => priority(left.property) - priority(right.property));
  const keepType = requiresCurrentReader || Boolean(data.facetValues.type?.length);
  const facetQuery = (() => {
    if (!body || !orderedFacets.length || data.geo) return;
    try {
      return scopedFacetQuery(withoutResourceLanguageSelection(queryState), adapters.requestLanguages(data.locale));
    } catch {
      return;
    }
  })();
  const facetPreview =
    facetQuery && (data.representation !== 'subjects-v1' || realmCatalogue)
      ? { query: facetQuery, properties: orderedFacets.slice(0, 9).map(({ property }) => property), keepType }
      : undefined;
  const realmRatingUnavailable = data.sort === 'rating' && data.ratingPopulation !== undefined;
  const runSearch = hasSearch || body !== undefined;
  const searchPromise = runSearch
    ? (async () => {
        // No installed Content complete-order adapter exists yet. Never ask Global Search and relabel it.
        if (realmRatingUnavailable) return { recovery: { status: 'unavailable' } as SearchRecoveryState };
        if (earlyOutcome) {
          signal.throwIfAborted();
          return earlyOutcome;
        }
        if (!body) return { recovery: { status: 'invalid' } as SearchRecoveryState };
        const preview = facetPreview ? { facetPreview } : {};
        if (realmCatalogue || data.geo) {
          const request = {
            ...realmSearchRequest(queryState, adapters.requestLanguages(data.locale)),
            ...(properties.length ? { properties } : {}),
            ...preview,
          };
          return readSearchOutcome(request, sendSearch, signal, 'subjects');
        }
        if (filteredBookRequest) return readSearchOutcome({ ...filteredBookRequest, ...preview }, sendSearch, signal);
        const request = {
          ...body,
          ...(!hasSearch || !properties.length ? {} : { properties }),
          ...(!hasSearch ? { limit: 1 } : {}),
        };
        if (data.representation !== 'subjects-v1') {
          return readSearchOutcome({ ...request, ...preview }, sendSearch, signal);
        }
        const { representation: _representation, kindPage: _metadata, kindCountLeaf: _counts, ...legacy } = request;
        return readSearchOutcome(legacy, sendSearch, signal);
      })()
    : Promise.resolve(undefined);

  const outcome = await searchPromise;
  const result = hasSearch && outcome && 'result' in outcome ? outcome.result : undefined;
  const discovery = outcome && 'discovery' in outcome ? outcome.discovery : undefined;
  // A successful exact catalogue read is Subject-only. Expose its released fields for on-demand
  // refinement without an extra read on entry or inferring coverage for mixed discovery.
  const bookCatalogue = Boolean(bookRequest && result && refinedTypes?.length === bookRequest.filter.type.in.length);
  const executedFilter = bookRequest?.filter ?? body?.filter;
  const applicability =
    discovery?.status === 'ready'
      ? discovery.page.applicability
      : (bookCatalogue || realmCatalogue || data.geo) && outcome?.recovery.status === 'ready'
        ? ({ type: 'all', statement: 'all' } satisfies RefinementApplicability)
        : undefined;
  const requestedFacets = applicableRefinementProperties(orderedFacets, applicability)
    .slice(0, 8)
    .map(({ property }) => ({ property, size: 10 }));
  let facetResult: FacetState | undefined;
  let deferred: RequestedFacet[] | undefined;
  const canDefer =
    data.deferBookFacets === true &&
    reader === undefined &&
    data.reader === undefined &&
    !data.geo &&
    !queryState.resourceScope &&
    !requiresCurrentReader &&
    outcome &&
    'bookDisclosureChecked' in outcome &&
    outcome.bookDisclosureChecked === true;
  if (
    facetQuery &&
    (discovery?.status === 'ready' || (realmCatalogue && result !== undefined)) &&
    requestedFacets.length
  ) {
    // The type picker uses released definitions. Native type options only back an existing type facet selection.
    // Keep the current admission request and the same remaining properties in the bounded public batch.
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
  }
  const recovery = !outcome
    ? undefined
    : ['session', 'closed', 'denied'].includes(outcome.recovery.status)
      ? outcome.recovery
      : (facetSearchInvalidation(facetResult, requiresCurrentReader ? 'personal' : 'public-anonymous') ??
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
    ...(release ? { conditionMetadata: conditionMetadata(release) } : {}),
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
              mode: requiresCurrentReader ? 'personal' : 'public-anonymous',
            }),
            properties: roster,
            ...(deferred ? { deferred } : {}),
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
    ...(realmRatingUnavailable ? { ratingReadiness: { status: 'unavailable' as const } } : {}),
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
