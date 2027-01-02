import { quotationSource } from '@rezics/definitions/contract';
import { carryRecoveryCut, recoveryCut, type RecoveryCut } from './recovery-cut.ts';
import {
  geoSearchAfter,
  GEO_PREPARATION_CURSOR,
  geoSearchPagePreparing,
  matchSearchGeo,
  readGeoDistancePage,
  readGeoRankPage,
  type GeoPagePosition,
  type GeoPageProgress,
  readGeoSearchAfter,
  searchGeoCohort,
} from './geo-execution.ts';
import { createScopePreparationStore } from './scope-preparation-store.ts';
import { prepareGameGenreSearch } from './game-genre.ts';
import type { SearchGeoMatch } from './geo-contract.ts';
import { openScopedGeoClusters } from './geo-clusters.ts';
import { GEO_BATCH_LIMIT } from '@rezics/geo-contract';
import { readRecoveryFreshness } from './recovery-freshness.ts';
import { createBookCaptureReads, createBookRelevanceReads, type CompleteBookReads } from './book-relevance-reads.ts';
import {
  admitFilter,
  admitDiscoveryFilter,
  FilterError,
  parseDiscoveryFilter,
  positiveDiscoveryFilter,
  positiveFilter,
  relationFacetProperty,
  type DiscoveryFilterDocument,
  type FilterDocument,
  type FilterRelease,
  type SpoilerThreshold,
} from '@rezics/filter';
import { createHash, randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { isDeepStrictEqual } from 'node:util';
import { catalogueFacetPredicate } from './catalogue-facet-predicate.ts';
import canonicalize from 'canonicalize';
import { systemClock } from '../clock.ts';
import { SEARCH_GLOBAL_CONTEXT as GLOBAL_CONTEXT } from './global-context.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { ProblemError } from '../http/problem-error.ts';
import { compileKinds, kindDigest, retainCurrent, type KindSnapshot } from './query.ts';
import { boundedActiveRelease } from '../semantic/definitions.ts';
import type { FacetDiscoveryScope } from './facet-discovery-contract.ts';
import {
  decodeSearchCursor,
  encodeSearchCursor,
  encodeRetainedSearchCursor,
  encodeTypeCollectionRankCursor,
  retainedSearchContinuation,
  typeCollectionRankContinuation,
  type SearchSortValue,
} from './cursor.ts';
import { isTypeCollectionRankCurrent, readBookPreview, readTypeCollectionRank } from './type-collection-rank.ts';
import { composedBookCandidates, composedBookCurrent, composedBookFigures } from './composed-book-reads.ts';
import { validateRequestSourceSnapshot } from './request-source-snapshot.ts';
import type { FactClause, Hit as CheckedHit } from './disclosure/check.ts';
import type { SearchDisclosureApplication } from './disclosure-application.ts';
import {
  createSearchDisclosureApplication,
  createSearchIndexRequest,
  runSearchSource,
} from './disclosure-application.ts';
import { analyzeInstalledMany } from './engine-analysis.ts';
import { admitFacetCreditQualifiers, admitFacets, validateFacets, type FacetRequest } from './facets.ts';
import { compileFilter } from './filter.ts';
import { createFreshness, readFreshness } from './freshness.ts';
import { searchObservation } from './search-context.ts';
import { admitProperties, projectFacts, projectHit, validateHitOptions } from './hits.ts';
import {
  discoveryIndexUuid,
  hasSubjectNameOrder,
  readSubjectCalendarFormat,
  readSubjectCalendarQueryFormat,
  readSubjectIndexUuid,
  readSubjectMapping,
  readSubjectSortAllocation,
  readSubjectSortFormat,
  SUBJECT_SORT_FORMAT,
  subjectGenerations,
  subjectIndexName,
} from './indices.ts';
import { CALENDAR_INDEX_FORMAT, type CalendarPhysicalIdentity } from './release-search-calendar.ts';
import type { ReleaseSearchCandidateReservation } from './release-search-native-stream.ts';
import {
  RELEASE_GROUPING_LIMITS,
  ReleaseGroupingRestartRequired,
  ReleaseGroupingUnavailable,
  type ReleaseGroupingBasis,
  type ReleaseGroupingRequest,
} from './release-search-grouping.ts';
import { readReleaseSearchChildren, readReleaseSearchGroups } from './release-search-source.ts';
import { bindReleaseSearchText } from './release-search-text.ts';
import { ReleaseSearchCursorInvalid } from './release-search-cursor.ts';
import { OpenSearchError, type OpenSearch } from './opensearch.ts';
import { publicHitFigures } from './public-figures.ts';
import {
  hasReleasedTemplates,
  installTemplates,
  searchSubjectHits,
  suggestSubjects,
  type SubjectHit,
  type SearchPlan,
} from './query.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { admitHitPayload } from './query-payload.ts';
import { observeSearchIdentityEpoch } from './identity-epoch.ts';
import { pairedCanonicalKeyset, resolveBookPreviewWindow, resolveCanonicalKeyset } from './canonical-keyset.ts';
import { decodeRatingCursor, encodeRatingCursor, type RatingPhase } from './rating-cursor.ts';
import { normalizePublicRatingFigure, type PublicRatingEpoch } from './rating-source.ts';
import { subjectConsumer } from './consumer-name.ts';
import { registerSearchScopeRuntime, createSearchScopeForService } from './service-scope.ts';
import { readScopedFacetDiscovery } from './scoped-facet-admission.ts';
import { createScopedFacetApplication } from './scoped-facet-application.ts';
import type { LeafOptions } from '../semantic/scope-leaf-evidence.ts';
import { ScopeWork, scopeAllowance } from './scope-work.ts';
import { readSavedCatalogueMembers, type SavedCatalogueMembers } from './service-saved-collection.ts';
import type { IndexedSubject, RelationFacetMatch, SubjectSource } from './source.ts';
import { compileText, parseText, positiveText } from './text.ts';
import { publicCatalogueKindCounts } from './kind-count-proof.ts';
import { bookTitleQuery, groupedBookEditions } from './book-title-results.ts';
import { openSubjectPage } from './subject-page-progress.ts';
import type { TitleWorkCandidates } from './public-filter-coverage-page.ts';
import { collectUsefulPage } from './useful-page.ts';
import { finishPublicFilterPit } from './public-filter-consumer.ts';
import { readPublicSearchPage } from './public-runtime.ts';
import { catalogueOpeningContext } from './catalogue-opening.ts';
import type { PublicFilterConsumerOperations, PublicFilterConsumerCapture } from './public-filter-consumer-contract.ts';
import type { SearchHit as NativeSearchHit } from './query.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import {
  admitFacetPage,
  authenticateFacetCursors,
  readFacetDiscovery,
  validateFacetCursorRelease,
} from './facet-discovery-runtime.ts';
import type { FacetDiscovery200Response } from './facet-discovery-contract.ts';
import { preparedCataloguePlan } from './prepared-catalogue.ts';
import { terminalKeywordOperand } from '../semantic/index.ts';
import { ownSubjectRequest } from './service-request.ts';
import { readRealmPage } from './realm-rating-page.ts';
import { readRealmRatingOrder } from './realm-rating-order.ts';
import { readCollectionSearch } from './collection-search.ts';
import { readEventSearch } from './event-search.ts';
import { mandatorySuggestionTypes } from './public-suggestion-input.ts';
import { prepareSuggestionResource, suggestionCollection, type SuggestionResource } from './suggestion-resource.ts';
import { readScopedSuggestionPage } from './scoped-suggestion-page.ts';
import { executeScopedSuggestions } from './scoped-suggestion.ts';
import { boundMatchEvidencePage, compileMatchEvidence, projectMatchEvidence } from './match-evidence.ts';
import { completeSuggestionWorkContext, type SuggestionWorkContextReader } from './suggestion-context.ts';
import {
  containsRealmPredicate,
  hasBookCharacterSearchShape,
  hasPublicBookSearchShape,
  readGameGenreSearch,
  isGameCatalogueTypeList,
  isBookPreviewWindow,
  isBasicSearchText,
  invalid,
  unsupported,
  type SearchRequestPlanner,
} from './request.ts';
import type {
  GroupedReleaseSearchRequest,
  PublicSearchPage,
  PublicSearchReadContext,
  SearchFilterDocument,
  SearchRequest,
  SearchResult as Result,
  SearchServiceOptions,
  SearchServiceContract,
} from './service-contract.ts';
import type { SearchCursorPlanner } from './service-cursor.ts';
import type { SearchResultAssembler } from './service-results.ts';

export type SearchServiceModules = Readonly<{
  request: SearchRequestPlanner;
  cursor: SearchCursorPlanner;
  result: SearchResultAssembler;
}>;

const EDITION_TITLE_CANDIDATE_LIMIT = 8;
const EDITION_TITLE_MAX_BYTES = 4_096;
const EDITION_TITLE_QUERY_BYTES = 16 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function containsCalendarRange(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsCalendarRange);
  if (!isRecord(value)) return false;
  if (isRecord(value.statement) && isRecord(value.statement.range) && value.statement.range.type === 'time')
    return true;
  return Object.values(value).some(containsCalendarRange);
}

/** Remove the one top-level request scope leaf; the admitted native Scope carries its membership. */
function scopedCatalogueCondition(value: unknown, scope: FacetDiscoveryScope): unknown {
  if (value === undefined || value === '') return undefined;
  let document = value;
  if (typeof value === 'string') {
    try {
      document = JSON.parse(value);
    } catch {
      invalid('/conditions', 'invalid_format');
    }
  }
  const leaves: { kind: string; leaf: Record<string, unknown>; operand: unknown }[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) {
      for (const child of node) visit(child);
      return;
    }
    if (!isRecord(node)) return;
    for (const kind of ['realm', 'collection'])
      if (Object.hasOwn(node, kind)) leaves.push({ kind, leaf: node, operand: node[kind] });
    for (const [key, child] of Object.entries(node)) if (key !== 'realm' && key !== 'collection') visit(child);
  };
  visit(document);
  if (!leaves.length) return document;
  const candidate = leaves[0]!;
  const topLevel =
    document === candidate.leaf ||
    (isRecord(document) &&
      Object.keys(document).length === 1 &&
      Array.isArray(document.and) &&
      document.and.includes(candidate.leaf));
  if (
    leaves.length !== 1 ||
    !topLevel ||
    candidate.kind !== scope.kind ||
    Object.keys(candidate.leaf).length !== 1 ||
    !isRecord(candidate.operand) ||
    Object.keys(candidate.operand).length !== 1 ||
    !Object.hasOwn(candidate.operand, 'id') ||
    typeof candidate.operand.id !== 'string' ||
    candidate.operand.id.toLowerCase() !== scope.id.toLowerCase()
  )
    invalid('/conditions', 'invalid_format');
  if (document === candidate.leaf) return undefined;
  const remaining = (document as { and: unknown[] }).and.filter((entry) => entry !== candidate.leaf);
  if (!remaining.length) return undefined;
  return remaining.length === 1 ? remaining[0] : { and: remaining };
}

function indexNotReady(): ProblemError {
  return new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

function requireRequestTime(deadline: number): void {
  if (!Number.isFinite(deadline) || Date.now() >= deadline) throw indexNotReady();
}

/** Native owners receive the ambient deadline; their terminal result must still belong to this request. */
async function requestStep<T>(operation: () => Promise<T>, deadline = deadlineFor(10_000)): Promise<T> {
  requireRequestTime(deadline);
  const result = await operation();
  requireRequestTime(deadline);
  return result;
}

/** An undecidable candidate cannot be skipped by a page, aggregate or suggestion continuation. */
async function requireCurrentTextMatch(result: Promise<RelationFacetMatch>): Promise<boolean> {
  const match = await result;
  if (match === 'not_proven') throw indexNotReady();
  return match;
}

/** Preserve already classified adapter failures while native evidence recovery owns preparation. */
function sourceRequest<T>(operation: () => Promise<T>): Promise<T> {
  return runSearchSource(
    () => requestStep(operation),
    (error) => error instanceof ProblemError,
  );
}

function containsOwnerPredicate(value: unknown): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const node = value as Record<string, unknown>;
  if (Object.hasOwn(node, 'owner')) return true;
  if ('not' in node && containsOwnerPredicate(node.not)) return true;
  return ['and', 'or'].some((key) => Array.isArray(node[key]) && node[key].some(containsOwnerPredicate));
}

function containsUnsupportedDiscoveryLeaf(value: unknown): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const node = value as Record<string, unknown>;
  if (Object.hasOwn(node, 'kind') || Object.hasOwn(node, 'ratingQuestion')) return true;
  if ('not' in node && containsUnsupportedDiscoveryLeaf(node.not)) return true;
  return ['and', 'or'].some((key) => Array.isArray(node[key]) && node[key].some(containsUnsupportedDiscoveryLeaf));
}

/** Narrow the opt-in discovery grammar before passing it to catalogue-only readers. */
function catalogueFilter(value: SearchFilterDocument): FilterDocument {
  if (containsRealmPredicate(value) || containsUnsupportedDiscoveryLeaf(value)) unsupported('/filter');
  return value as FilterDocument;
}

function scopeEvaluationReservation(work: ScopeWork, rawKeys: number) {
  const allowance = work.remaining();
  const remaining = allowance.remaining;
  return {
    rawKeys,
    native: {
      points: remaining.nativePoints,
      witnesses: remaining.witnessKeys,
      rows: remaining.nativeRows,
      bytes: remaining.bytes,
      emptySeeks: remaining.emptySeeks,
    },
    allowance,
  };
}

function project(subject: IndexedSubject, languages?: readonly string[]): Result {
  const hit = projectHit(subject, { descriptions: false, ...(languages === undefined ? {} : { languages }) });
  return {
    id: hit.id,
    type: hit.type,
    labels: hit.labels,
  };
}

// OpenSearch may wrap a missing script in a search phase error with root causes.
function missingTemplate(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false;
  const details = error as { reason?: unknown; caused_by?: unknown; root_cause?: unknown };
  if (
    typeof details.reason === 'string' &&
    (/unable to find script \[/.test(details.reason) ||
      (/stored script|stored template/.test(details.reason) && /does not exist|not found|missing/.test(details.reason)))
  )
    return true;
  return (
    missingTemplate(details.caused_by) ||
    (Array.isArray(details.root_cause) && details.root_cause.some(missingTemplate))
  );
}

export function createSearchExecution(config: SearchServiceOptions, modules: SearchServiceModules) {
  const {
    pool,
    client: rawClient,
    prefix,
    source,
    ratings,
    realmSubjects,
    realmSubjectsForReader,
    realmRatings,
    realmSubjectCapabilities,
    cursors,
    clock = systemClock,
    facetSample = 10_000,
    facetProvider,
    publicFilters,
    preparePublic,
    suggestionWorkContext,
    disclosure: suppliedDisclosure,
    facetAccess,
    library,
    geo: geoSource,
    // Definition releases store value.pattern on the property schema. Keep that object so pattern compilation stays cached.
    release: releaseOverride,
  } = config;
  type RequestLifetime = {
    deadline: number;
    ended: boolean;
    indexRequest: ReturnType<typeof createSearchIndexRequest>;
  };
  const requests = new AsyncLocalStorage<RequestLifetime>();
  function requestDeadline(): number {
    const request = requests.getStore();
    if (request?.ended) throw indexNotReady();
    const deadline = Math.min(request?.deadline ?? Infinity, deadlineFor(10_000));
    requireRequestTime(deadline);
    return deadline;
  }
  async function transport<T>(
    options: { timeoutMs?: number; work?: { deadline: number } } | undefined,
    send: (timeoutMs: number) => Promise<T>,
  ): Promise<T> {
    const deadline = Math.min(requestDeadline(), options?.work?.deadline ?? Infinity);
    // OpenSearch owns cancellation and response-body cleanup for this timeout. Never race its promise.
    return requestStep(
      () => send(Math.min(options?.timeoutMs ?? Infinity, Math.max(1, Math.floor(deadline - Date.now())))),
      deadline,
    );
  }
  const client: OpenSearch = {
    request<T>(...args: Parameters<OpenSearch['request']>) {
      const [method, path, body, options] = args;
      return transport(options, (timeoutMs) => rawClient.request<T>(method, path, body, { ...options, timeoutMs }));
    },
    bulk<T>(...args: Parameters<OpenSearch['bulk']>) {
      const [lines, options] = args;
      return transport(options, (timeoutMs) => rawClient.bulk<T>(lines, { ...options, timeoutMs }));
    },
  };
  if (rawClient.bulkRaw)
    client.bulkRaw = <T>(...args: Parameters<NonNullable<OpenSearch['bulkRaw']>>) => {
      const [body, options] = args;
      return transport(options, (timeoutMs) => rawClient.bulkRaw!<T>(body, { ...options, timeoutMs }));
    };
  const disclosure =
    suppliedDisclosure ??
    createSearchDisclosureApplication({
      analyze: (index, analyzer, texts, options) =>
        analyzeInstalledMany(client, index, { analyzer, text: texts }, options),
    });
  const currentTextForIncarnation = (index: string, indexUuid: string) =>
    disclosure.currentTextForIncarnation(index, indexUuid, requestDeadline);
  const readActiveRelease = () => boundedActiveRelease(pool, requestDeadline(), indexNotReady);
  const { request: requestPlanner, cursor: cursorPlanner, result: resultAssembler } = modules;
  const scopePreparation = createScopePreparationStore(pool, prefix);
  const scopedFacets = createScopedFacetApplication({
    ...(facetAccess === undefined ? {} : { access: facetAccess }),
  });
  const release = releaseOverride
    ? () => requestStep(releaseOverride)
    : async () => ((await readActiveRelease())?.release as FilterRelease | undefined) ?? null;
  async function acquireFacetProvider(context: { deadline: number }) {
    const provider = facetProvider ? await requestStep(() => facetProvider(context), context.deadline) : undefined;
    if (provider || publicFilters === undefined) return provider;
    return requestStep(() => publicFilters().facetProvider(context, preparePublic), context.deadline);
  }
  const realmRelease = releaseOverride
    ? async (expected?: string) => {
        const current = await release();
        if (!current) return null;
        const digest = kindDigest(current);
        return expected !== undefined && expected !== digest ? null : { digest, release: current };
      }
    : undefined;
  if (!Number.isSafeInteger(facetSample) || facetSample < 1)
    throw new RangeError('facetSample must be a positive safe integer');
  const freshness = new Map<number, ReturnType<typeof createFreshness>>();

  let templatesInstalled = false;
  let requireInstall = false;
  async function readyTemplates(installationClient: OpenSearch) {
    // A metered page reserves the fixed install set. Keep that path and
    // every retry after a missing or failed installation on the same budget.
    if (!requireInstall && installationClient === client && (await hasReleasedTemplates(client, prefix))) return;
    requireInstall = true;
    await installTemplates(installationClient, prefix);
  }
  let installing: { deadline: number; done: Promise<void> } | undefined;
  function requestIndex(installationClient = client) {
    return createSearchIndexRequest({
      async install() {
        if (templatesInstalled) return;
        const deadline = requestDeadline();
        // A caller with a shorter lifetime must keep its own transport deadline.
        if (installing && installing.deadline <= deadline) return installing.done;
        const done = readyTemplates(installationClient);
        installing = { deadline, done };
        try {
          await done;
          templatesInstalled = true;
        } finally {
          if (installing?.done === done) installing = undefined;
        }
      },
      unavailable(error) {
        if (!(error instanceof OpenSearchError)) return false;
        const body = error.body as { error?: unknown } | null;
        if (missingTemplate(body?.error)) {
          templatesInstalled = false;
          requireInstall = true;
          return true;
        }
        return error.type === 'index_not_found_exception';
      },
    });
  }

  async function indexRequest<T>(operation: () => Promise<T>): Promise<T> {
    const deadline = requestDeadline();
    return (requests.getStore()?.indexRequest ?? requestIndex())(() => requestStep(operation, deadline));
  }

  async function executeRequest<T, Context extends { deadline: number; scope?: LeafOptions }>(
    context: Context | undefined,
    operation: (context: Context | undefined) => Promise<T>,
    budgetMs = 10_000,
  ): Promise<T> {
    const requested = context?.deadline ?? deadlineFor(budgetMs);
    requireRequestTime(requested);
    // An explicit caller supplies the fallback budget when there is no ambient request.
    const deadline = Math.min(
      requested,
      deadlineFor(Math.max(1, requested - Date.now())),
      context?.scope?.deadline ?? Infinity,
    );
    requireRequestTime(deadline);
    const request: RequestLifetime = { deadline, ended: false, indexRequest: requestIndex() };
    const bounded = context
      ? { ...context, deadline, ...(context.scope ? { scope: { ...context.scope, deadline } } : {}) }
      : undefined;
    return withRequestDeadline(deadline, () =>
      requests.run(request, async () => {
        try {
          return await requestStep(() => operation(bounded), deadline);
        } finally {
          request.ended = true;
        }
      }),
    );
  }

  async function freshAliasGeneration(search = client): Promise<number> {
    const { active } = await subjectGenerations(search, prefix);
    if (active === null) throw indexNotReady();
    return active;
  }

  // Physical alias reads and in-flight template installation belong to one caller's deadline.
  const aliasGeneration = freshAliasGeneration;

  async function ratingEpoch(): Promise<PublicRatingEpoch> {
    try {
      if (!ratings) throw indexNotReady();
      const value = await requestStep(() => ratings.epoch());
      if (
        !value ||
        typeof value !== 'object' ||
        value.questionId !== STANDARD_QUESTION_ID ||
        value.populationId !== GLOBAL_CONTEXT.id ||
        !(value.priorEpoch === null || (Number.isSafeInteger(value.priorEpoch) && value.priorEpoch > 0))
      )
        throw indexNotReady();
      return { questionId: value.questionId, populationId: value.populationId, priorEpoch: value.priorEpoch };
    } catch {
      throw indexNotReady();
    }
  }

  async function ratingCandidates(
    hits: Awaited<ReturnType<typeof searchSubjectHits>>['hits'],
    rating: PublicRatingEpoch,
    positions: ReadonlyMap<number, bigint>,
  ) {
    // Disclosure returns these same candidate objects through its smaller Hit interface.
    const accepted = new Set<object>();
    const partitions = new Map<number, string[]>();
    for (const hit of hits) partitions.set(hit.partition, [...(partitions.get(hit.partition) ?? []), hit.id]);
    for (const [partition, ids] of partitions) {
      let snapshot;
      try {
        snapshot = await requestStep(() => ratings!.read(partition, [...new Set(ids)]));
        if (
          snapshot.partition !== partition ||
          typeof snapshot.position !== 'bigint' ||
          snapshot.position < 0n ||
          snapshot.position !== positions.get(partition) ||
          !(snapshot.figures instanceof Map) ||
          [...snapshot.figures.keys()].some((id) => !ids.includes(id))
        )
          throw indexNotReady();
      } catch {
        throw indexNotReady();
      }
      for (const hit of hits.filter((hit) => hit.partition === partition)) {
        const raw = snapshot.figures.get(hit.id);
        let figure;
        if (snapshot.figures.has(hit.id)) {
          try {
            figure = normalizePublicRatingFigure(raw, {
              questionId: rating.questionId,
              populationId: rating.populationId,
              subjectId: hit.id,
            });
          } catch {
            // A stale or unproven candidate is consumed, never reranked into the other phase.
            continue;
          }
        }
        const eligible =
          rating.priorEpoch !== null && figure?.priorEpoch === rating.priorEpoch && figure.score !== null;
        if (
          hit.ratingPhase === 'scored'
            ? eligible && figure!.score === hit.sort[0]
            : hit.ratingPhase === 'unscored' && !eligible
        )
          accepted.add(hit);
      }
    }
    return accepted;
  }

  async function discoveryGeneration(search = client): Promise<number> {
    const generation = await indexRequest(() => aliasGeneration(search));
    const format = await indexRequest(() => readSubjectSortFormat(search, prefix, generation));
    if (format !== SUBJECT_SORT_FORMAT) throw indexNotReady();
    return generation;
  }

  async function observation(generation: number, deadline: number, forRecovery = false, pair?: RecoveryCut['pair']) {
    const reader = retainCurrent(freshness, generation, () =>
      createFreshness(pool, subjectConsumer(prefix, generation)),
    );
    try {
      const compound = forRecovery
        ? await readRecoveryFreshness(
            pool,
            subjectConsumer(prefix, generation),
            subjectIndexName(prefix, generation),
            deadline,
            pair,
          ).catch(() => undefined)
        : undefined;
      const observed = compound ?? (await reader.current({ deadline }));
      if (publicFilters && observed.behind > 0 && Date.now() - observed.asOf.getTime() > 300_000) throw indexNotReady();
      const result = searchObservation(observed);
      return compound ? carryRecoveryCut(compound, result) : result;
    } catch {
      throw indexNotReady();
    }
  }

  async function asOf(generation: number, deadline: number): Promise<string> {
    return (await observation(generation, deadline)).as_of;
  }

  async function executedIdentity(deadline: number, freshSearch = false): Promise<string> {
    const identity = await sourceRequest(() => observeSearchIdentityEpoch(pool, deadline, freshSearch));
    if (identity.status === 'preparing') throw indexNotReady();
    return identity.digest;
  }

  async function admitSuggestedSubjects(subjects: readonly IndexedSubject[]): Promise<IndexedSubject[]> {
    const canonical = await sourceRequest(() => resolveCanonicalKeyset(pool, subjects));
    if (canonical.status === 'preparing') throw indexNotReady();
    const unique: IndexedSubject[] = [];
    const seen = new Set<string>();
    for (const subject of subjects) {
      const terminal = canonical.accepted.get(subject);
      if (!terminal) continue;
      const id = canonical.canonicalId(terminal);
      if (seen.has(id)) continue;
      seen.add(id);
      unique.push(terminal);
    }
    return unique;
  }

  async function admitQuery(
    text: ReturnType<typeof parseText> | undefined,
    filter: SearchFilterDocument | undefined,
    current?: FilterRelease,
    nativeOrder = false,
    spoilerThreshold?: SpoilerThreshold,
    inverse = false,
  ) {
    let admitted;
    if (filter) {
      const active = current ?? (await release());
      if (!active) throw new ProblemError('semantic_not_ready', { headers: { 'retry-after': '1' } });
      try {
        if (containsRealmPredicate(filter)) {
          if (containsUnsupportedDiscoveryLeaf(filter)) unsupported('/filter');
          admitted = admitDiscoveryFilter(parseDiscoveryFilter(filter), active, new Set(), {
            owner: true,
            ...(inverse ? { inverse: true as const } : {}),
            ...(spoilerThreshold !== undefined ? { spoilerThreshold } : {}),
          });
        } else {
          admitted = admitFilter(filter as FilterDocument, active, {
            ...(containsOwnerPredicate(filter) ? { owner: true as const } : {}),
            ...(inverse ? { inverse: true as const } : {}),
            ...(spoilerThreshold !== undefined ? { spoilerThreshold } : {}),
          });
        }
      } catch (error) {
        if (error instanceof FilterError)
          throw new ProblemError(error.problem, {
            errors: error.errors.map(({ pointer, code }) => ({ pointer: `/filter${pointer}`, code })),
          });
        throw error;
      }
    }
    if (
      !publicFilters &&
      !nativeOrder &&
      (text || admitted) &&
      !(text && positiveText(text)) &&
      !(
        admitted &&
        (containsRealmPredicate(admitted)
          ? positiveDiscoveryFilter(admitted as DiscoveryFilterDocument)
          : positiveFilter(admitted as FilterDocument))
      )
    )
      unsupported(text ? '/text' : '/filter');
    return admitted;
  }

  async function groupedReleaseSearch(
    principal: 'anonymous' | `account:${string}`,
    submitted: GroupedReleaseSearchRequest,
    now = clock().getTime(),
    active?: { digest: string; head?: number; release: FilterRelease } | null,
    readContext?: PublicSearchReadContext,
  ) {
    const deadline = readContext?.deadline ?? deadlineFor(10_000);
    const child = submitted.work !== undefined;
    const childCursor = submitted.childCursor;
    if ((childCursor !== undefined && !child) || (child && submitted.cursor !== undefined))
      invalid(child ? '/cursor' : '/work', 'invalid_format');
    if (childCursor !== undefined && (typeof childCursor !== 'string' || !childCursor))
      invalid('/childCursor', 'invalid_format');
    if (submitted.sort !== undefined && submitted.sort !== 'name' && submitted.sort !== 'relevance')
      unsupported('/sort');
    if (submitted.filter === undefined) unsupported('/filter');
    if (submitted.geo !== undefined) unsupported('/geo');

    const request = ownSubjectRequest({ ...submitted, sort: submitted.sort ?? 'name' });
    const { text, filter, sort, hitOptions, spoilerThreshold } = requestPlanner.admit(request);
    if (sort !== 'name' && sort !== 'relevance') unsupported('/sort');
    if (!filter || containsRealmPredicate(filter) || containsOwnerPredicate(filter)) unsupported('/filter');

    const native = active === undefined && !releaseOverride ? await readActiveRelease() : active;
    const current = native?.release ?? (releaseOverride ? await release() : undefined);
    if (!current || (publicFilters && !native)) throw indexNotReady();
    const releaseDigest = native?.digest ?? kindDigest(current);
    const releaseHead = native?.head;
    const admitted = await admitQuery(text, filter, current, false, spoilerThreshold ?? 0);
    if (!admitted || containsRealmPredicate(admitted) || containsOwnerPredicate(admitted)) unsupported('/filter');
    if (hitOptions.properties) admitProperties(hitOptions.properties, current);
    if (!source.canonicalNames) throw indexNotReady();

    const generation = await indexRequest(aliasGeneration);
    const precise = containsCalendarRange(admitted);
    const formats = precise
      ? await indexRequest(() => readSubjectCalendarQueryFormat(client, prefix, generation))
      : undefined;
    const sortFormat = formats
      ? formats.sortFormat
      : await indexRequest(() => readSubjectSortFormat(client, prefix, generation));
    if (sortFormat !== SUBJECT_SORT_FORMAT || (precise && !formats?.indexUuid)) throw indexNotReady();
    const calendarFormat = formats?.calendarFormat ?? null;
    const index = subjectIndexName(prefix, generation);
    const indexUuid = formats?.indexUuid ?? (await indexRequest(() => discoveryIndexUuid(client, index)));
    const physical: CalendarPhysicalIdentity = { generation, indexUuid, incarnation: indexUuid };
    const currentTextDisclosure = text ? currentTextForIncarnation(index, indexUuid) : undefined;
    const currentText = bindReleaseSearchText(currentTextDisclosure?.matcher, text, () => {
      throw indexNotReady();
    });

    const compiledText = text ? compileText(text, { field: 'search_text', prefix: 't' }) : undefined;
    const compiledFilter = compileFilter(admitted as FilterDocument, {
      prefix: 'f',
      relationOverflow: true,
      ...(calendarFormat === null ? {} : { calendarFormat }),
    });
    const overflowProperties = [
      ...new Set(compiledFilter.leaves.flatMap((leaf) => (leaf.facet === 'statement' ? [leaf.property] : []))),
    ];
    const relationProperties = overflowProperties.filter((property) => relationFacetProperty(current, property));
    const nativePlan: SearchPlan = {
      ...(compiledText
        ? {
            query: compiledText.query,
            boost: compiledText.leaves
              .filter((leaf) => !leaf.negated)
              .map((leaf) => leaf.value)
              .join(' '),
          }
        : {}),
      filter: compiledFilter.query,
      ...(overflowProperties.length ? { overflowProperties } : {}),
      sort,
      generation,
      size: RELEASE_GROUPING_LIMITS.children,
    };
    const groupingRequest = {
      releaseDigest,
      filter: admitted as FilterDocument,
      ...(submitted.text === undefined ? {} : { text: submitted.text }),
      sort,
      languages: hitOptions.languages ?? ['en'],
      spoilerThreshold: (spoilerThreshold ?? 0) as SpoilerThreshold,
      ...(hitOptions.properties ? { properties: hitOptions.properties } : {}),
      groupLimit: RELEASE_GROUPING_LIMITS.groups,
      childLimit: RELEASE_GROUPING_LIMITS.children,
      previewLimit: RELEASE_GROUPING_LIMITS.preview,
    } as const;
    const reservations = new Map<string, ReleaseSearchCandidateReservation>();
    const reserve = (value: ReleaseSearchCandidateReservation) => {
      const fields = [
        value.observations,
        value.ownerReads,
        value.nameSeeks,
        value.keys,
        value.sourceReads,
        value.completeWorkLinkReads,
        value.completeWorkLinkOperations,
        value.authorityObservations,
        value.searchReads,
      ];
      if (
        !value.pool ||
        fields.some((field) => !Number.isSafeInteger(field) || field < 0) ||
        value.observations + value.authorityObservations > 4096 ||
        value.nameSeeks > 4096
      )
        throw new ReleaseGroupingUnavailable();
      const prior = reservations.get(value.pool);
      const total = {
        pool: value.pool,
        observations: (prior?.observations ?? 0) + value.observations,
        ownerReads: (prior?.ownerReads ?? 0) + value.ownerReads,
        nameSeeks: (prior?.nameSeeks ?? 0) + value.nameSeeks,
        keys: (prior?.keys ?? 0) + value.keys,
        sourceReads: (prior?.sourceReads ?? 0) + value.sourceReads,
        completeWorkLinkReads: (prior?.completeWorkLinkReads ?? 0) + value.completeWorkLinkReads,
        completeWorkLinkOperations: (prior?.completeWorkLinkOperations ?? 0) + value.completeWorkLinkOperations,
        authorityObservations: (prior?.authorityObservations ?? 0) + value.authorityObservations,
        searchReads: (prior?.searchReads ?? 0) + value.searchReads,
      };
      if (
        Object.values(total).some((field) => typeof field === 'number' && !Number.isSafeInteger(field)) ||
        total.nameSeeks > RELEASE_GROUPING_LIMITS.seeks * 4096
      )
        throw new ReleaseGroupingUnavailable();
      reservations.set(value.pool, total);
    };
    const assertPhysical = async () => {
      const latestGeneration = await indexRequest(freshAliasGeneration);
      const latestUuid = await indexRequest(() =>
        discoveryIndexUuid(client, subjectIndexName(prefix, latestGeneration)),
      );
      if (latestGeneration !== generation || latestUuid !== indexUuid) throw new ReleaseGroupingRestartRequired();
    };
    const assertRelease = async () => {
      if (releaseOverride) {
        const latest = await sourceRequest(release);
        if (!latest || kindDigest(latest) !== releaseDigest) throw new ReleaseGroupingRestartRequired();
        return;
      }
      const latest = await sourceRequest(readActiveRelease);
      if (latest?.digest !== releaseDigest || (releaseHead !== undefined && latest.head !== releaseHead))
        throw new ReleaseGroupingRestartRequired();
    };
    const observeBasis = async (): Promise<ReleaseGroupingBasis> => {
      await assertRelease();
      await assertPhysical();
      const population = await sourceRequest(() => source.canonicalNames!.observe({ deadline }));
      const ready = await indexRequest(() => readSubjectCalendarFormat(client, prefix, generation));
      const calendarReady = ready === CALENDAR_INDEX_FORMAT;
      if (precise && !calendarReady) throw new ReleaseGroupingRestartRequired();
      await assertRelease();
      await assertPhysical();
      const epochValue = canonicalize({
        releaseDigest,
        releaseHead: releaseHead ?? null,
        physical,
        population,
        calendarReady,
      });
      if (epochValue === undefined) throw new ReleaseGroupingUnavailable();
      return {
        releaseDigest,
        physical,
        epoch: createHash('sha256').update(epochValue).digest('hex'),
        calendarReadyFor: calendarReady ? physical : null,
      };
    };
    const relationRelease = async () => {
      await assertRelease();
      return { digest: releaseDigest, head: releaseHead ?? 0, release: current };
    };
    const currentMatches = async (
      _request: ReleaseGroupingRequest,
      keys: readonly { id: string; partition: number; securityRevision: number }[],
    ) => {
      if (!keys.length) return new Set<string>();
      reserve({
        pool: 'semantic',
        observations: 0,
        ownerReads: 0,
        nameSeeks: 0,
        keys: keys.length,
        sourceReads: keys.length,
        completeWorkLinkReads: 0,
        completeWorkLinkOperations: 0,
        authorityObservations: 0,
        searchReads: 0,
      });
      const hits = keys.map((key) => ({ ...key, matched: [] as string[] }));
      const checked = await sourceRequest(() =>
        disclosure.checkHits(source, hits, new Map(), {
          ...(admitted === undefined ? {} : { filter: catalogueFilter(admitted) }),
          relationProperties,
          spoilerThreshold: spoilerThreshold ?? 0,
          observeRelationRelease: relationRelease,
          ...(currentText ? { currentText } : {}),
        }),
      );
      if (checked.relationRejected) throw new ReleaseGroupingRestartRequired();
      return new Set(checked.passed.map(({ hit }) => hit.id));
    };
    try {
      const page = child
        ? await readReleaseSearchChildren({
            pool,
            source,
            cursors,
            principal,
            release: current,
            request: groupingRequest,
            nativePlan,
            generation,
            prefix,
            client,
            relationProperties,
            ...(currentText ? { currentText } : {}),
            observeBasis,
            deadline,
            observeRelationRelease: relationRelease,
            now,
            runSource: sourceRequest,
            runSearch: indexRequest,
            reserve,
            currentMatches,
            work: submitted.work!,
            ...(childCursor === undefined ? {} : { cursor: childCursor }),
          })
        : await readReleaseSearchGroups({
            pool,
            source,
            cursors,
            principal,
            release: current,
            request: groupingRequest,
            nativePlan,
            generation,
            prefix,
            client,
            relationProperties,
            ...(currentText ? { currentText } : {}),
            observeBasis,
            deadline,
            observeRelationRelease: relationRelease,
            now,
            runSource: sourceRequest,
            runSearch: indexRequest,
            reserve,
            currentMatches,
            ...(submitted.cursor === undefined ? {} : { cursor: submitted.cursor }),
          });
      await assertRelease();
      await assertPhysical();
      const as_of = await asOf(generation, deadline);
      if (currentTextDisclosure) {
        requireRequestTime(deadline);
        currentTextDisclosure.retain();
      }
      return { ...page, as_of };
    } catch (error) {
      if (error instanceof ReleaseSearchCursorInvalid) invalid(child ? '/childCursor' : '/cursor', 'invalid_format');
      if (error instanceof ReleaseGroupingRestartRequired) throw new ProblemError('search_restart_required');
      if (error instanceof ReleaseGroupingUnavailable) throw indexNotReady();
      throw error;
    }
  }

  // Library reads saved catalogue members through its injected Search service; this closure is that same service.
  const savedCatalogueMembers: SavedCatalogueMembers = (input) => readSavedCatalogueMembers(service, input);

  const events: NonNullable<SearchServiceContract['events']> = (principal, request, now, active, context) =>
    executeRequest(context, async (reader) => {
      if (!reader) throw indexNotReady();
      return readEventSearch(
        {
          pool,
          client,
          prefix,
          cursors,
          clock,
          ...(library && { library }),
          observeRelease: readActiveRelease,
          identity: () => executedIdentity(reader.deadline, true),
          index: () =>
            indexRequest(async () => {
              const generation = await freshAliasGeneration();
              const indexUuid = await readSubjectIndexUuid(client, prefix, generation);
              if (!(await readSubjectMapping(client, prefix, generation)).eventIndex) throw indexNotReady();
              return { generation, indexUuid };
            }),
          async publication(generation) {
            // A lagging generation cannot supply a gap-free chronological seek. Fall back to
            // native inventory. A clean frontier still needs the independent privacy closure.
            const current = await readRecoveryFreshness(
              pool,
              subjectConsumer(prefix, generation),
              subjectIndexName(prefix, generation),
              reader.deadline,
            );
            if (recoveryCut(current)) return current.asOf.toISOString();
          },
          runSearch: indexRequest,
        },
        principal,
        request,
        now,
        active,
        reader,
      );
    });

  const service = {
    events,
    releaseGroups: groupedReleaseSearch,
    savedCatalogueMembers,
    readEditionTitleCandidates(title: string, deadline: number) {
      const operand = title.normalize('NFC').trim();
      if (!operand || Buffer.byteLength(operand) > EDITION_TITLE_MAX_BYTES)
        return Promise.resolve({ ids: [], complete: false });

      const until = Math.min(deadline, deadlineFor(10_000));
      return withRequestDeadline(until, () =>
        requestStep(async () => {
          const generation = await freshAliasGeneration();
          const incarnation = await readSubjectIndexUuid(client, prefix, generation);
          const observed = await readFreshness(pool, subjectConsumer(prefix, generation), { deadline: until });
          const size = EDITION_TITLE_CANDIDATE_LIMIT + 1;
          // The indexed name_key normalizer accepts the literal directly. Reading the physical
          // target needs no stored template installation, public Search capture, or repair.
          const { body } = await client.request<{ hits: { hits: { _id: string }[] } }>(
            'POST',
            `/${subjectIndexName(prefix, generation)}/_search`,
            {
              query: { bool: { filter: [{ term: { type: 'bf:Instance' } }, { term: { 'names.exact': operand } }] } },
              _source: ['partition', 'security_revision'],
              size,
              sort: [{ id: 'asc' }],
              track_total_hits: false,
            },
            {
              query: { allow_partial_search_results: false },
              work: { bytes: EDITION_TITLE_QUERY_BYTES, deadline: until, settle() {} },
            },
          );
          assertCompleteSearch(body);
          admitHitPayload(body, { size, sort: 'id', generation }, prefix);
          const { hits } = body.hits;
          if (
            (await freshAliasGeneration()) !== generation ||
            (await readSubjectIndexUuid(client, prefix, generation)) !== incarnation
          )
            throw indexNotReady();
          return {
            ids: hits.slice(0, EDITION_TITLE_CANDIDATE_LIMIT).map(({ _id }) => _id),
            complete: observed.behind === 0 && hits.length <= EDITION_TITLE_CANDIDATE_LIMIT,
          };
        }, until),
      );
    },
    async search(
      principal: 'anonymous' | `account:${string}`,
      request: SearchRequest,
      now = clock().getTime(),
      active?: { digest: string; head?: number; release: FilterRelease } | null,
      readContext?: PublicSearchReadContext,
      capturedBook?: () => void,
      completeBooks?: CompleteBookReads,
    ): Promise<PublicSearchPage> {
      const deadline = readContext?.deadline ?? deadlineFor(10_000);
      request = ownSubjectRequest(request);
      const clusterRead = readContext?.geoClusters;
      if (clusterRead) {
        if (
          !request.geo ||
          request.cursor !== undefined ||
          request.kindCursor !== undefined ||
          request.population !== undefined ||
          readContext?.savedCollection
        )
          unsupported('/geoClusters');
        // Count the same native selection up to the exact scoped projection bound.
        request.limit = GEO_BATCH_LIMIT;
      }
      const admission = requestPlanner.admit(request, true);
      const previewDay = request.bookPreviewDay;
      if (previewDay !== undefined && (readContext?.savedCollection || readContext?.bookPage))
        unsupported('/bookPreviewDay');
      const { text, filter, geo: geoCriteria, limit, hitOptions, spoilerThreshold } = admission;
      const distanceOrder = admission.sort === 'distance';
      const sort = admission.sort === 'distance' ? 'id' : admission.sort;
      const geoReader = readContext?.scope;
      const geographicSource = geoCriteria ? geoSource?.() : undefined;
      async function readGeoCut<T>(read: () => Promise<T>): Promise<T> {
        try {
          return await read();
        } catch (error) {
          if (
            clusterRead &&
            clusterRead.request.cursor === undefined &&
            error instanceof ProblemError &&
            error.code === 'search_restart_required'
          )
            throw indexNotReady();
          throw error;
        }
      }
      if (geoCriteria && (!geoReader || !geographicSource)) throw indexNotReady();
      if (geoCriteria && (geoReader?.actor?.kind !== 'account' || principal !== `account:${geoReader.actor.accountId}`))
        throw new ProblemError('platform_closed');
      const geo =
        geoCriteria && geoReader && geographicSource
          ? await readGeoCut(() => sourceRequest(() => geographicSource.observe(geoCriteria, geoReader)))
          : undefined;
      if (clusterRead && !geo?.clusters) throw indexNotReady();
      // One lookup serves filter admission and the requested properties.
      const native = active === undefined && !releaseOverride ? await readActiveRelease() : active;
      const current = native?.release ?? (releaseOverride ? await release() : undefined);
      if (publicFilters && !native) throw indexNotReady();
      const gameSelector = readGameGenreSearch(request, filter);
      const zoneConsumer = readContext?.zoneConsumer;
      if (zoneConsumer !== undefined) {
        const actor = readContext?.scope?.actor;
        if (
          !/^[0-9a-f]{64}$/.test(zoneConsumer) ||
          !native ||
          readContext?.savedCollection ||
          !actor ||
          principal !== (actor.kind === 'anonymous' ? 'anonymous' : `account:${actor.accountId}`) ||
          sort !== 'name' ||
          text ||
          (!gameSelector && !isGameCatalogueTypeList(request, filter))
        )
          throw new ProblemError('search_restart_required');
      }
      if (admission.collection) {
        // The Library observation covers the relevant identities, including excluded
        // originals. Neither a catalogue-wide identity epoch nor a public prefix does.
        if (!native?.head || !readContext || !library) throw indexNotReady();
        const release = { ...native, head: native.head };
        const collection = admission.collection;
        return sourceRequest(() =>
          readCollectionSearch({
            pool,
            library,
            clock,
            source,
            client,
            prefix,
            cursors,
            request,
            principal,
            now,
            admission,
            collection,
            reader: readContext,
            release,
            ratingEpoch,
            async observeRelease() {
              const current = await readActiveRelease();
              if (current?.digest !== release.digest || current.head !== release.head)
                throw new ProblemError('search_restart_required');
              return release;
            },
            async index(search, guestTitle) {
              if (guestTitle) {
                const generation = await indexRequest(() => aliasGeneration(search));
                const indexUuid = await indexRequest(() => readSubjectSortAllocation(search, prefix, generation));
                return { generation, indexUuid };
              }
              const generation = await discoveryGeneration(search);
              const indexUuid = await indexRequest(() => readSubjectIndexUuid(search, prefix, generation));
              return { generation, indexUuid };
            },
          }),
        );
      }
      const gameGenre = gameSelector
        ? await sourceRequest(() =>
            prepareGameGenreSearch(pool, principal, current, readContext, gameSelector, deadline),
          )
        : undefined;
      const bookPage =
        readContext?.bookPage && !text && sort === 'name' && hasPublicBookSearchShape(request)
          ? readContext.bookPage
          : undefined;
      const recoverEmpty =
        !gameGenre &&
        Boolean(publicFilters) &&
        readContext?.emptyRecovery === true &&
        Boolean(text) &&
        !request.cursor &&
        !request.kindCursor &&
        !request.population;
      const characterSearch =
        !readContext?.savedCollection && hasBookCharacterSearchShape(request) && (!text || isBasicSearchText(text));
      const rankedCatalogue =
        Boolean(text) && sort === 'relevance' && !readContext?.savedCollection && hasPublicBookSearchShape(request);
      const freshRankedCatalogue = rankedCatalogue && request.cursor === undefined;
      const identityEpoch = await (bookPage
        ? (bookPage.identityEpoch ??= executedIdentity(deadline))
        : executedIdentity(deadline, freshRankedCatalogue));
      const executedRequest = cursorPlanner.bindExecutionRequest(
        gameGenre || zoneConsumer
          ? {
              ...admission,
              bindingRequest: {
                ...admission.bindingRequest,
                catalogueRelease: native?.digest ?? kindDigest(current!),
                ...(gameGenre && { gameGenre: { kind: gameSelector, id: gameGenre.id ?? null } }),
                ...(zoneConsumer && { zoneConsumer }),
              },
            }
          : admission,
        identityEpoch,
      );
      const bindingRequest = executedRequest.bindingRequest;
      const kinds: KindSnapshot | undefined = current
        ? compileKinds(current, native?.digest ?? kindDigest(current))
        : undefined;
      const releaseBinding = native ? { digest: native.digest, head: native.head } : null;
      const assertCurrentRelease = async () => {
        if (!current) return;
        if (releaseBinding) {
          if (readContext?.savedCollection || zoneConsumer || (geo && readContext?.geoConsumer)) {
            // The owner rechecks its selected immutable release after completing the configured query.
            return;
          }
          const latest = await sourceRequest(readActiveRelease);
          if (
            latest?.digest !== releaseBinding.digest ||
            (releaseBinding.head !== undefined && latest.head !== releaseBinding.head)
          )
            throw new ProblemError('search_restart_required');
        } else if (releaseOverride) {
          const latest = await sourceRequest(release);
          if (!latest || kindDigest(latest) !== kinds!.digest) throw new ProblemError('search_restart_required');
        }
      };
      if ((filter || hitOptions.properties) && !current)
        throw new ProblemError('semantic_not_ready', { headers: { 'retry-after': '1' } });
      if (gameGenre && !gameGenre.id) {
        if (request.cursor !== undefined) throw new ProblemError('search_restart_required');
        const empty = resultAssembler.assemble(executedRequest, {
          subjects: [],
          next: null,
          as_of: new Date(now).toISOString(),
          freshness: { state: 'unavailable' },
        }).page;
        await requestStep(async () => readContext?.complete(empty));
        await sourceRequest(gameGenre.confirm);
        await assertCurrentRelease();
        return empty;
      }
      const admitted = await admitQuery(
        text,
        gameGenre?.filter ?? filter,
        current ?? undefined,
        request.population !== undefined,
        spoilerThreshold,
        !request.population,
      );
      if (hitOptions.properties) admitProperties(hitOptions.properties, current!);
      if (request.kindCursor !== undefined && typeof request.kindCursor !== 'string')
        invalid('/kindCursor', 'invalid_type');
      if (request.population) {
        // Selected populations never query public rating fields or acquire a public result cache.
        if (request.kindCursor !== undefined) unsupported('/kindCursor');
        const binding = {
          operation: 'subjects.search.realm_rating',
          principal,
          request: { ...bindingRequest, meaningDigest: kinds?.digest ?? null },
        };
        // Authenticate before native authority/evidence reads, including malformed continuations.
        if (request.cursor !== undefined) {
          const decoded = await decodeSearchCursor(cursors, binding, request.cursor, now);
          if (!decoded.ok) {
            if (decoded.reason === 'expired') throw new ProblemError('search_restart_required');
            invalid('/cursor', 'invalid_format');
          }
        }
        const query = {
          principal,
          populationId: request.population.realm,
          release: current ?? undefined,
          meaningDigest: kinds?.digest,
          text,
          filter: admitted === undefined ? undefined : catalogueFilter(admitted),
          deadline,
          ...(readContext?.realmAuthority ? { authority: readContext.realmAuthority } : {}),
        };
        return readRealmPage(service, readContext, query, realmRatings, async (ratings) => {
          const ordered = await readRealmRatingOrder({
            ratings,
            source,
            cursors,
            binding,
            limit,
            now,
            ...(request.cursor === undefined ? {} : { cursor: request.cursor }),
            query,
          });
          const results = ordered.subjects.map((subject) =>
            projectHit(subject, {
              ...hitOptions,
              matchEvidence: text ? { state: 'unavailable' } : { state: 'absent' },
            }),
          );
          if (hitOptions.properties) {
            const facts = await sourceRequest(() =>
              projectFacts(source, ordered.subjects, hitOptions.properties!, hitOptions.languages),
            );
            results.forEach((hit, index) => (hit.facts = facts[index]!));
          }
          const response = resultAssembler.assemble(executedRequest, {
            subjects: await sourceRequest(() => publicHitFigures(pool, results)),
            next: ordered.next,
            as_of: ordered.as_of,
            freshness: { state: 'unavailable' },
          }).page;
          await requestStep(async () => readContext?.complete(response));
          await requestStep(() => ordered.finalize());
          await assertCurrentRelease();
          return response;
        });
      }
      const realmScopedRequest = admitted !== undefined && containsRealmPredicate(admitted);
      if (clusterRead && realmScopedRequest) unsupported('/filter');
      if (geo && admitted && containsOwnerPredicate(admitted)) unsupported('/filter');
      const scopedRequest = admitted !== undefined && (containsOwnerPredicate(admitted) || realmScopedRequest);
      let scope: ReturnType<typeof createSearchScopeForService> | undefined;
      let preparedScope: Awaited<ReturnType<NonNullable<typeof scope>['prepare']>> | undefined;
      let scopeWork: ScopeWork | undefined;
      if (scopedRequest) {
        const options = readContext?.scope;
        if (!options) throw indexNotReady();
        scope = createSearchScopeForService(service, options);
        scopeWork = new ScopeWork(scopeAllowance(700, randomUUID()));
        if (realmScopedRequest) {
          if (containsUnsupportedDiscoveryLeaf(admitted)) unsupported('/filter');
          const preparedRealm = await sourceRequest(() =>
            scope!.realm.prepare(admitted as DiscoveryFilterDocument, scopeWork!.remaining(), kindDigest(current!)),
          );
          scopeWork.native(preparedRealm.work);
          const generation = await indexRequest(aliasGeneration);
          const format = await indexRequest(() => readSubjectSortFormat(client, prefix, generation));
          if (format !== SUBJECT_SORT_FORMAT) throw indexNotReady();
          const index = subjectIndexName(prefix, generation);
          const indexUuid = await indexRequest(() => discoveryIndexUuid(client, index));
          const compiledText = text ? compileText(text, { field: 'search_text', prefix: 't' }) : undefined;
          const textBoost = compiledText?.leaves
            .filter((leaf) => !leaf.negated)
            .map((leaf) => leaf.value)
            .join(' ');
          const searchBasis = scope!.realm.searchBasis(preparedRealm.scope, {
            ...(request.text === undefined ? {} : { text: request.text }),
            ...(compiledText ? { textQuery: compiledText.query, textBoost: textBoost! } : {}),
            generation,
            indexUuid,
          });
          const binding = {
            operation: 'subjects.search',
            request: cursorPlanner.bindScopeRequest(executedRequest, searchBasis),
            principal,
          };
          let cursor: Awaited<ReturnType<typeof decodeSearchCursor>> | undefined =
            request.cursor === undefined ? undefined : await decodeSearchCursor(cursors, binding, request.cursor, now);
          if (cursor && !cursor.ok) {
            if (cursor.reason === 'expired') throw new ProblemError('search_restart_required');
            invalid('/cursor', 'invalid_format');
          }
          if (cursor?.ok && cursor.generation !== generation) throw new ProblemError('search_restart_required');
          const after = cursor?.ok ? cursorPlanner.scopeAfter('name', cursor.after) : null;
          const kindAfter =
            request.kindCursor === undefined
              ? undefined
              : kinds
                ? await cursorPlanner.decodeKind(cursors, binding, request.kindCursor, generation, kinds.digest, now)
                : (() => {
                    throw new ProblemError('search_restart_required');
                  })();
          const page = await sourceRequest(() =>
            scope!.realm.searchPage(preparedRealm.scope, {
              basis: searchBasis,
              ...(request.text === undefined ? {} : { text: request.text }),
              ...(compiledText ? { textQuery: compiledText.query, textBoost: textBoost! } : {}),
              generation,
              indexUuid,
              after,
              quota: limit,
              allowance: scopeWork!.remaining(),
            }),
          );
          scopeWork.native(page.work);
          if (page.status !== 'ready' || !isDeepStrictEqual(page.basis, searchBasis)) throw indexNotReady();
          const shown = [...page.subjects];
          if (shown.length !== page.hits.length) throw new ProblemError('search_restart_required');
          const results = shown.map((subject) =>
            projectHit(subject, {
              ...hitOptions,
              matchEvidence: text ? { state: 'unavailable' } : { state: 'absent' },
            }),
          );
          if (hitOptions.properties) {
            const facts = await sourceRequest(() =>
              projectFacts(source, shown, hitOptions.properties!, hitOptions.languages),
            );
            results.forEach((hit, index) => (hit.facts = facts[index]!));
          }
          const publicResults = await sourceRequest(() => publicHitFigures(pool, results));
          const observed = await observation(generation, deadline);
          const metadata = kinds?.page(
            kindAfter,
            hitOptions.languages ?? [],
            publicCatalogueKindCounts(
              shown.map((subject) => subject.type),
              {
                continuation: request.cursor !== undefined || request.kindCursor !== undefined,
                exhausted: page.exhausted,
              },
            ),
          );
          const nextAfter = page.after;
          if (!page.exhausted && nextAfter === null) throw new ProblemError('search_restart_required');
          const response = resultAssembler.assemble(executedRequest, {
            subjects: publicResults,
            ...(metadata
              ? {
                  kinds: {
                    values: metadata.values,
                    next:
                      metadata.after === null
                        ? null
                        : await cursorPlanner.encodeKind(
                            cursors,
                            binding,
                            generation,
                            kinds!.digest,
                            metadata.after,
                            now,
                          ),
                  },
                }
              : {}),
            next: page.exhausted
              ? null
              : await encodeSearchCursor(cursors, binding, { generation, after: [...nextAfter!] }, now),
            ...observed,
          }).page;
          await requestStep(async () => readContext?.complete(response));
          const currentHits = await sourceRequest(() => disclosure.checkHits(source, page.hits, new Map()));
          if (
            currentHits.passed.length !== shown.length ||
            currentHits.passed.some(({ subject }, position) => subject.id !== shown[position]!.id)
          )
            throw new ProblemError('search_restart_required');
          const final = await sourceRequest(() =>
            scope!.realm.evaluate(
              preparedRealm.scope,
              shown.map((subject) => subject.id),
              scopeWork!.remaining(),
            ),
          );
          scopeWork.native(final.work);
          if (
            final.basis !== preparedRealm.scope.basis ||
            final.values.length !== shown.length ||
            final.values.some((value) => value !== true)
          )
            throw new ProblemError('search_restart_required');
          if ((await indexRequest(() => discoveryIndexUuid(client, index))) !== indexUuid)
            throw new ProblemError('search_restart_required');
          if ((await indexRequest(freshAliasGeneration)) !== generation)
            throw new ProblemError('search_restart_required');
          return response;
        } else {
          const nativeOrder = !text && (sort === 'name' || sort === 'collections') ? sort : undefined;
          preparedScope = await sourceRequest(() =>
            scope!.prepare(admitted as FilterDocument, {
              releaseDigest: native?.digest ?? kindDigest(current!),
              ...(nativeOrder ? { nativeOrder, pageSize: limit } : {}),
              allowance: scopeWork!.remaining(),
            }),
          );
          scopeWork.native(scope.work(preparedScope));
        }
      }
      const cursorRequest = preparedScope
        ? cursorPlanner.bindScopeRequest(executedRequest, preparedScope.basis)
        : bindingRequest;
      const binding = {
        operation: 'subjects.search',
        request: geo
          ? {
              query: cursorRequest,
              release: releaseBinding ?? kinds?.digest ?? null,
              consumer: readContext?.geoConsumer ?? null,
              savedCollection: readContext?.savedCollection ?? null,
            }
          : readContext?.savedCollection
            ? { query: cursorRequest, savedCollection: readContext.savedCollection, release: native!.digest }
            : cursorRequest,
        principal,
      };
      // Preserve a known unsafe candidate total across continuations in the signed
      // scope; the request/principal binding and keyset payload stay unchanged.
      const lowerBoundBinding = { ...binding, operation: 'subjects.search.lower_bound' };
      let inexact = false;
      let cursor =
        request.cursor === undefined ? undefined : await decodeSearchCursor(cursors, binding, request.cursor, now);
      if (cursor && !cursor.ok && cursor.reason === 'invalid') {
        cursor = await decodeSearchCursor(cursors, lowerBoundBinding, request.cursor!, now);
        inexact = cursor.ok;
      }
      if (cursor && !cursor.ok) {
        if (cursor.reason === 'expired') throw new ProblemError('search_restart_required');
        invalid('/cursor', 'invalid_format');
      }
      if (cursor?.ok && geo) cursor = { ...cursor, after: readGeoSearchAfter(geo, cursor.after) };
      const preparationCheckpoint = geo && cursor?.after[0] === GEO_PREPARATION_CURSOR ? cursor.after[1] : undefined;
      const geoOpeningAfter =
        typeof preparationCheckpoint === 'string' && /^[A-Za-z0-9_-]{43}$/.test(preparationCheckpoint)
          ? cursor!.after.length > 2
            ? cursor!.after.slice(2)
            : undefined
          : cursor?.after;
      const directGeo = geo !== undefined;

      const cursorIndexUuid = cursor?.ok ? cursor.indexUuid : undefined;
      const publicContinuation = cursor?.ok ? retainedSearchContinuation(cursor.after) : null;
      const rankedCursor = cursor?.ok ? typeCollectionRankContinuation(cursor.after) : null;
      const requestedRankTypes =
        publicFilters &&
        native &&
        !geo &&
        !readContext?.savedCollection &&
        !preparedScope &&
        !text &&
        (sort === 'collections' || previewDay !== undefined) &&
        admitted &&
        'type' in admitted
          ? [...new Set(admitted.type.in)]
          : [];
      const rankTypes =
        requestedRankTypes.length > 0 && requestedRankTypes.length <= 2 ? requestedRankTypes : undefined;
      if (
        rankedCursor &&
        (!rankTypes ||
          rankedCursor.release !== native!.digest ||
          rankedCursor.after.length !== (previewDay === undefined ? 3 : 2))
      )
        throw new ProblemError('search_restart_required');
      if (publicFilters && cursor && !directGeo && !publicContinuation && !rankedCursor)
        throw new ProblemError('search_restart_required');
      if (directGeo && publicContinuation) throw new ProblemError('search_restart_required');
      if (!publicFilters && publicContinuation) throw new ProblemError('search_restart_required');
      // Authenticate the original operation/request/viewer before reading dynamic rating metadata.
      const rating = sort === 'rating' ? await ratingEpoch() : undefined;
      if (
        publicContinuation &&
        (rating
          ? !publicContinuation.rating ||
            publicContinuation.rating.questionId !== rating.questionId ||
            publicContinuation.rating.populationId !== rating.populationId ||
            publicContinuation.rating.priorEpoch !== rating.priorEpoch
          : publicContinuation.rating !== undefined)
      )
        throw new ProblemError('search_restart_required');
      let ratingPhase: RatingPhase | undefined;
      if (rating) {
        if (request.cursor !== undefined && !publicContinuation) {
          const decoded = await decodeRatingCursor(
            cursors,
            inexact ? lowerBoundBinding : binding,
            rating,
            request.cursor,
            now,
          );
          if (!decoded.ok) {
            if (decoded.reason === 'restart' || decoded.reason === 'expired')
              throw new ProblemError('search_restart_required');
            invalid('/cursor', 'invalid_format');
          }
          cursor = decoded;
          ratingPhase = decoded.phase;
        }
      }
      // Pin the active generation before querying, including empty queries. Every
      // refill targets that physical index even if the alias switches during validation.
      const generation = await (bookPage
        ? (bookPage.generation ??= indexRequest(aliasGeneration))
        : indexRequest(aliasGeneration));
      if (cursor && cursor.generation !== generation) throw new ProblemError('search_restart_required');
      const title =
        !geo && !preparedScope && !readContext?.savedCollection && !rating
          ? bookTitleQuery(request.text, sort, admitted)
          : undefined;
      const titlePage =
        title &&
        source.readCompleteWorkLinks &&
        rankedCatalogue &&
        publicFilters &&
        (!publicContinuation || publicContinuation.scoredLiteral)
          ? await sourceRequest(() =>
              openSubjectPage(
                pool,
                deadline,
                {
                  binding,
                  releaseBinding,
                  target: subjectIndexName(prefix, generation),
                  title,
                  limit,
                  viewer: readContext?.bookViewer?.actor,
                  cursor: request.cursor,
                },
                limit,
                request.cursor !== undefined,
              ),
            )
          : undefined;
      const retained = titlePage?.prior?.continuation ?? publicContinuation;
      if (
        retained &&
        (retained.queried.consumer.physicalTarget !== subjectIndexName(prefix, generation) ||
          retained.queried.consumer.meaningDigest !== native?.digest)
      )
        throw new ProblemError('search_restart_required');
      // Retained reads own a physical PIT or a generation build. A direct, name-addressed query must
      // independently bracket its engine observation and bind any continuation to that exact index.
      const readDirectIndex = async () => {
        const uuid = await indexRequest(() => readSubjectIndexUuid(client, prefix, generation));
        if (!publicFilters || !directGeo) return { uuid, cursor: uuid };
        const freshness = await sourceRequest(() =>
          readRecoveryFreshness(
            pool,
            subjectConsumer(prefix, generation),
            subjectIndexName(prefix, generation),
            deadline,
          ),
        );
        const indexed = recoveryCut(freshness);
        if (!indexed) throw indexNotReady();
        return {
          uuid,
          cursor: createHash('sha256')
            .update(JSON.stringify([uuid, indexed.digest]))
            .digest('hex'),
        };
      };
      const directIndex = publicFilters && !directGeo ? undefined : await readDirectIndex();
      const directIndexUuid = directIndex?.cursor;
      if (cursor && directIndexUuid !== undefined && cursorIndexUuid !== directIndexUuid)
        throw new ProblemError('search_restart_required');
      const directCursor = directIndexUuid === undefined ? {} : { indexUuid: directIndexUuid };
      const clusterPage =
        clusterRead && geo && directIndexUuid !== undefined
          ? await openScopedGeoClusters({
              cursors,
              binding,
              request: clusterRead.request,
              cut: { generation, indexUuid: directIndexUuid, geo: geo.basis },
              now,
            })
          : undefined;
      const assertDirectIndex = async () => {
        if (directIndexUuid !== undefined && (await readDirectIndex()).cursor !== directIndexUuid)
          throw new ProblemError('search_restart_required');
      };
      // The Search cut must cover the native changes that could alter this early spatial restriction.
      const geographicCohort =
        geo && !distanceOrder ? await readGeoCut(() => sourceRequest(() => searchGeoCohort(geo))) : undefined;
      // Only new Subject generations attest the postings. Older generations keep the complete decimal plan.
      const characterMapping =
        characterSearch && publicFilters
          ? await indexRequest(() => readSubjectMapping(client, prefix, generation))
          : undefined;
      const characterIndex = characterMapping?.bookCharacterIndex === true;
      const formats =
        admitted && containsCalendarRange(admitted)
          ? await indexRequest(() => readSubjectCalendarQueryFormat(client, prefix, generation))
          : undefined;
      const directKeyword =
        text?.kind === 'term' &&
        (sort === 'id' || sort === 'name') &&
        !hitOptions.properties &&
        !hitOptions.descriptions &&
        spoilerThreshold === undefined &&
        !geo &&
        !readContext?.savedCollection &&
        !preparedScope &&
        !rating
          ? terminalKeywordOperand(admitted as FilterDocument | undefined)
          : undefined;
      const terminalKeyword = !request.cursor && directKeyword;
      const canReadTerminal =
        !retained &&
        !characterSearch &&
        !geo &&
        !request.cursor &&
        !readContext?.savedCollection &&
        !preparedScope &&
        !rating &&
        text &&
        (sort === 'relevance' || !!terminalKeyword);
      const shareTerminalMapping = canReadTerminal && publicFilters && !bookPage && !formats;
      let sortFormatAdmitted = false;
      const assertSortFormat = async () => {
        const readFormat = () => indexRequest(() => readSubjectSortFormat(client, prefix, generation));
        const mapping = characterMapping ?? formats;
        const format = mapping
          ? mapping.sortFormat
          : await (bookPage ? (bookPage.sortFormat ??= readFormat()) : readFormat());
        if (format !== SUBJECT_SORT_FORMAT) throw indexNotReady();
      };
      if (!shareTerminalMapping) await assertSortFormat();
      const calendarFormat = formats?.calendarFormat ?? null;

      const compiledText = text ? compileText(text, { field: 'search_text', prefix: 't' }) : undefined;
      const matchEvidencePlan = compiledText ? compileMatchEvidence(compiledText) : undefined;
      const physicalTarget = subjectIndexName(prefix, generation);
      let retainedText = text && directIndex ? currentTextForIncarnation(physicalTarget, directIndex.uuid) : undefined;
      let requestText: ReturnType<SearchDisclosureApplication['currentText']> | undefined;
      const compiledFilter =
        admitted && !preparedScope
          ? compileFilter(admitted as FilterDocument, {
              prefix: 'f',
              relationOverflow: true,
              ...(calendarFormat === null ? {} : { calendarFormat }),
            })
          : undefined;
      const overflowProperties = [
        ...new Set(compiledFilter?.leaves.flatMap((leaf) => (leaf.facet === 'statement' ? [leaf.property] : []))),
      ];
      const relationProperties = overflowProperties.filter((property) => relationFacetProperty(current!, property));
      const clauses = new Map<string, FactClause>(compiledFilter?.leaves.map((leaf) => [leaf.name, leaf]));
      const plan = {
        ...(compiledText
          ? {
              query: compiledText.query,
              boost: compiledText.leaves
                .filter((leaf) => !leaf.negated)
                .map((leaf) => leaf.value)
                .join(' '),
            }
          : {}),
        ...(compiledFilter ? { filter: compiledFilter.query } : {}),
        ...(overflowProperties.length ? { overflowProperties } : {}),
        sort,
      };
      const taggedCatalogue =
        !preparedScope &&
        !geo &&
        !rating &&
        !readContext?.savedCollection &&
        preparedCataloguePlan({
          ...plan,
          text,
          filterDocument: admitted as FilterDocument | undefined,
          size: limit,
          pageSize: limit,
        });
      const kindAfter =
        request.kindCursor === undefined
          ? undefined
          : kinds
            ? await cursorPlanner.decodeKind(cursors, binding, request.kindCursor, generation!, kinds.digest, now)
            : (() => {
                throw new ProblemError('search_restart_required');
              })();
      let overflow = false;
      const kindTypes: string[] = [];
      // Observe every checked snapshot, including rejected candidates: current overflow can
      // precede its indexed marker, so an exact candidate total would also be unsafe there.
      const sourcePositions = new Map<number, bigint>();
      const evidenceById = new Map<string, NativeSearchHit['engineEvidence']>();
      // Only the engine needs the value predicate for nomination. The batched
      // current selection below checks every Game or release before projection.
      const disclosureSource: SubjectSource =
        (!gameGenre && overflowProperties.length) || rating
          ? {
              async read(partition, ids) {
                const snapshot = await source.read(partition, ids);
                validateRequestSourceSnapshot(snapshot, partition, ids);
                if (rating) {
                  const previous = sourcePositions.get(partition);
                  if (previous !== undefined && previous !== snapshot.position) throw indexNotReady();
                  sourcePositions.set(partition, snapshot.position);
                }
                overflow ||= snapshot.subjects.some((subject) =>
                  subject.relationFacetOverflow?.some((property) => overflowProperties.includes(property)),
                );
                return snapshot;
              },
              count: (partition) => source.count(partition),
              ...(characterSearch &&
                source.readBookCharacterCandidates && {
                  readBookCharacterCandidates: source.readBookCharacterCandidates.bind(source),
                }),
              ...(directKeyword &&
                source.prepareBookKeywords && { prepareBookKeywords: source.prepareBookKeywords.bind(source) }),
              ...((directKeyword ||
                characterSearch ||
                taggedCatalogue ||
                compiledFilter?.leaves.some(
                  (leaf) => leaf.facet === 'statement' && 'inverse' in leaf && leaf.inverse,
                )) &&
                source.readAnchors && { readAnchors: source.readAnchors.bind(source) }),
              ...(source.prepareRelationFacets
                ? { prepareRelationFacets: source.prepareRelationFacets.bind(source) }
                : {}),
              ...(source.matchRelationFacets ? { matchRelationFacets: source.matchRelationFacets.bind(source) } : {}),
            }
          : text && hasPublicBookSearchShape(request) && source.readCatalogueTextCandidate
            ? {
                ...source,
                async read(partition, ids) {
                  if (ids.length === 1) {
                    const current = await source.readCatalogueTextCandidate!(ids[0]!);
                    if (current) return current;
                  }
                  return source.read(partition, ids);
                },
              }
            : source;
      const evaluateScope = async (ids: readonly string[]) => {
        if (!scope || !preparedScope || !scopeWork) throw indexNotReady();
        if (ids.length === 0) return [] as const;
        const evaluation = await sourceRequest(() =>
          scope.evaluate(preparedScope!, [...ids], scopeEvaluationReservation(scopeWork!, ids.length)),
        );
        scopeWork.native(scope.work(evaluation));
        if (
          evaluation.basis.canonical !== preparedScope.basis.canonical ||
          evaluation.values.length !== ids.length ||
          evaluation.progress !== null ||
          evaluation.values.includes('not_proven')
        )
          throw indexNotReady();
        return evaluation.values;
      };
      let canonicalIds: Awaited<ReturnType<typeof resolveCanonicalKeyset<IndexedSubject>>> | undefined;
      const viewer = readContext?.bookViewer;
      const batchBookText =
        rankedCatalogue &&
        principal === 'anonymous' &&
        !viewer &&
        !preparedScope &&
        text?.kind === 'term' &&
        admitted &&
        'type' in admitted &&
        admitted.type.in.length === 1 &&
        admitted.type.in[0] === 'schema:Book';
      const geographicHits = new Map<string, NativeSearchHit>();
      const geographicMatches = new Map<string, SearchGeoMatch>();
      async function checkBookViewer(checked: ReadonlyMap<NativeSearchHit, IndexedSubject>) {
        if (!viewer || !checked.size) return checked;
        const allowed = await sourceRequest(() =>
          viewer.readAllowed(
            [...checked.values()].map(({ id }) => id),
            deadline,
          ),
        );
        return new Map([...checked].filter(([, { id }]) => allowed.get(id) === true));
      }
      const checkCandidates = async (
        hits: readonly NativeSearchHit[],
        readCanonical = resolveCanonicalKeyset<IndexedSubject>,
        completeKeywords = false,
      ) => {
        if (bookPage && admitted && 'type' in admitted && !hitOptions.descriptions && !hitOptions.properties) {
          const batch = composedBookCandidates({
            owner: bookPage,
            pool,
            source,
            disclosure,
            hits,
            types: admitted.type.in,
          });
          if (batch) {
            const { canonical, checked } = await sourceRequest(() => batch);
            if (canonical.status !== 'ready') throw indexNotReady();
            canonicalIds = canonical;
            const readable = await checkBookViewer(checked);
            for (const [hit, subject] of readable) evidenceById.set(subject.id, hit.engineEvidence);
            return readable;
          }
        }
        sourcePositions.clear();
        const currentTextDisclosure = text
          ? (retainedText?.matcher ?? (requestText ??= disclosure.currentText(physicalTarget)))
          : undefined;
        const { passed, relationRejected, textRejected, outcomes } = await sourceRequest(() =>
          disclosure.checkHits(disclosureSource, hits, clauses, {
            ...(directKeyword && { includeOutcomes: true, allowDefiniteRelationNonmatches: true }),
            ...(completeKeywords && { requireLiveKeyword: true }),
            // Both terminal checks and retained pages can span an unrelated home advance.
            // Prove every original again at the closing cut, including any live predicate rejects.
            ...((taggedCatalogue || directKeyword || characterSearch || gameGenre) && { requireStablePage: true }),
            ...(characterSearch && { bookCharacterDeadline: deadline }),
            ...((rankTypes || gameGenre || text || (admitted && 'type' in admitted)) &&
            !hitOptions.properties &&
            !preparedScope &&
            !rating
              ? { candidateTermsDeadline: deadline }
              : {}),
            ...(admitted && !preparedScope
              ? {
                  filter: gameGenre?.candidateType ?? catalogueFilter(admitted),
                  relationProperties: gameGenre ? [] : relationProperties,
                  ...(spoilerThreshold === undefined ? {} : { spoilerThreshold }),
                  observeRelationRelease: async () => {
                    await assertCurrentRelease();
                    return current
                      ? { release: current, digest: kinds!.digest, head: releaseBinding?.head ?? 0 }
                      : null;
                  },
                }
              : {}),
            ...((batchBookText || characterSearch || gameGenre) && currentTextDisclosure && text
              ? {
                  // checkHits supplies only current, eligible originals, including unconsumed lookahead.
                  async currentTextBatch(subjects: readonly IndexedSubject[]) {
                    const matches = await currentTextDisclosure.matchesTexts(subjects, text);
                    if (matches.includes('not_proven')) throw indexNotReady();
                    return matches;
                  },
                }
              : currentTextDisclosure && text
                ? {
                    currentText: (subject: IndexedSubject) =>
                      requireCurrentTextMatch(currentTextDisclosure.matchesText(subject, text)),
                  }
                : {}),
          }),
        );
        if (
          directKeyword &&
          (textRejected ||
            relationRejected ||
            !outcomes ||
            outcomes.length !== hits.length ||
            outcomes.some((match) => match !== true && match !== false))
        )
          throw indexNotReady();
        if ((geo || characterSearch) && relationRejected) throw indexNotReady();
        inexact ||= relationRejected === true;
        const ratingAccepted = rating ? await ratingCandidates([...hits], rating, sourcePositions) : undefined;
        const subjects = new Map(passed.map(({ hit, subject }) => [hit, subject]));
        let scopedMatches: Set<string> | undefined;
        if (scope && preparedScope && scopeWork && passed.length) {
          const ids = passed.map(({ subject }) => subject.id);
          const values = await evaluateScope(ids);
          scopedMatches = new Set(ids.filter((_, index) => values[index] === true));
        }
        const disclosed: IndexedSubject[] = [];
        for (const hit of hits) {
          if (rating && hit.ratingPhase !== 'scored' && hit.ratingPhase !== 'unscored') throw indexNotReady();
          const subject = subjects.get(hit);
          if (
            subject &&
            (!scopedMatches || scopedMatches.has(subject.id)) &&
            (!ratingAccepted || ratingAccepted.has(hit))
          )
            disclosed.push(subject);
        }
        const canonical = await sourceRequest(() => readCanonical(pool, disclosed));
        if (canonical.status === 'preparing') throw indexNotReady();
        const checked = new Map<(typeof hits)[number], IndexedSubject>();
        for (const hit of hits) {
          const subject = subjects.get(hit);
          if (!subject || !canonical.accepted.has(subject)) continue;
          checked.set(hit, subject);
        }
        canonicalIds = canonical;
        let readable = await checkBookViewer(checked);
        if (geo && readable.size) {
          const matches = await sourceRequest(() =>
            matchSearchGeo(
              geo,
              [...readable.values()].map(({ id }) => id),
            ),
          );
          if (distanceOrder && [...readable.values()].some(({ id }) => matches.get(id)?.distanceMeters === undefined))
            throw new ProblemError('search_restart_required');
          for (const [id, match] of matches) {
            const previous = geographicMatches.get(id);
            if (previous && !isDeepStrictEqual(previous, match)) throw new ProblemError('search_restart_required');
            geographicMatches.set(id, match);
          }
          readable = new Map([...readable].filter(([, { id }]) => matches.has(id)));
        }
        for (const [hit, subject] of readable) {
          if (geo) geographicHits.set(subject.id, hit);
          evidenceById.set(subject.id, hit.engineEvidence);
        }
        return readable;
      };
      const titleChecks: (() => Promise<boolean>)[] = [];
      const closeTitleChecks = async () => {
        for (const check of titleChecks) if (!(await check())) throw new ProblemError('search_restart_required');
      };
      const checkTitleCandidates = async (
        hits: readonly NativeSearchHit[],
        titleWorks?: TitleWorkCandidates,
        completeKeywords = false,
      ) => {
        const checked = await checkCandidates(hits, undefined, completeKeywords);
        if (!title || !current || !checked.size || !source.readCompleteWorkLinks) return checked;
        const readLinks = source.readCompleteWorkLinks.bind(source);
        // The collector still needs the canonical identities from its ranked window after a keyed read.
        const original = canonicalIds;
        const matcher = retainedText?.matcher ?? (requestText ??= disclosure.currentText(physicalTarget));
        const grouped = await groupedBookEditions({
          source: { readCompleteWorkLinks: (home, ids) => sourceRequest(() => readLinks(home, ids)) },
          release: current,
          title,
          subjects: checked,
          match: matcher.matchesText,
          ...(titlePage && { trackParent: titlePage.track }),
          async more(ids) {
            const nominees = await titleWorks?.(ids);
            if (!nominees?.length) return new Map();
            return checkCandidates(nominees.filter((hit): hit is NativeSearchHit => !('key' in hit)));
          },
          recheck: checkCandidates,
          closing: titleChecks,
        });
        canonicalIds = original;
        if (titlePage) {
          for (const subject of checked.values()) titlePage.track(subject.id);
          if (viewer) titlePage.track(viewer.actor.accountId);
        }
        return grouped.size ? new Map([...checked].filter(([, subject]) => !grouped.has(subject.id))) : checked;
      };
      if (
        scope &&
        preparedScope &&
        scopeWork &&
        !text &&
        (sort === 'id' || sort === 'name' || sort === 'collections') &&
        !hitOptions.descriptions &&
        !hitOptions.properties
      ) {
        const nativeHits: NativeSearchHit[] = [];
        let after: SearchSortValue[] | null = null;
        let exhausted = false;
        if (sort === 'id') {
          const afterSubject = cursor?.ok ? cursorPlanner.scopeAfter('id', cursor.after) : null;
          const page = await sourceRequest(() =>
            scope!.prefix(preparedScope!, {
              afterSubject,
              quota: limit,
              budget: Math.min(256, limit + 1),
              allowance: scopeWork!.remaining(),
            }),
          );
          if (page.basis.canonical !== preparedScope.basis.canonical || !page.usage.work)
            throw new ProblemError('search_restart_required');
          scopeWork.native(page.usage.work);
          nativeHits.push(...page.hits);
          exhausted = page.exhausted;
          after = page.coveredThrough === null ? null : [page.coveredThrough];
          if (!exhausted && after === null) throw indexNotReady();
          if (nativeHits.length < limit && !exhausted) throw indexNotReady();
        } else if (sort === 'name') {
          let orderedAfter: readonly [string | null, string] | null = cursor?.ok
            ? cursorPlanner.scopeAfter('name', cursor.after)
            : null;
          let covered: readonly [string | null, string] | null = null;
          while (nativeHits.length < limit) {
            const quota = Math.min(99, limit - nativeHits.length);
            const page = await sourceRequest(() =>
              scope!.orderedPrefix(preparedScope!, {
                order: 'name',
                after: orderedAfter,
                quota,
                budget: quota + 1,
                allowance: scopeWork!.remaining(),
              }),
            );
            if (page.basis.canonical !== preparedScope.basis.canonical)
              throw new ProblemError('search_restart_required');
            if (page.order !== 'name') throw new ProblemError('search_restart_required');
            scopeWork.native(page.usage.work);
            nativeHits.push(...page.hits.map((hit) => ({ ...hit, sort: [...hit.sort] })));
            covered = page.coveredThrough;
            exhausted = page.exhausted;
            if (nativeHits.length >= limit || exhausted) break;
            if (page.hits.length === 0 || covered === null) throw indexNotReady();
            orderedAfter = covered;
          }
          after = covered === null ? null : [...covered];
          if (!exhausted && after === null) throw indexNotReady();
          if (nativeHits.length < limit && !exhausted) throw indexNotReady();
        } else {
          let orderedAfter: readonly [number, string | null, string] | null = cursor?.ok
            ? cursorPlanner.scopeAfter('collections', cursor.after)
            : null;
          let covered: readonly [number, string | null, string] | null = null;
          while (nativeHits.length < limit) {
            const quota = Math.min(99, limit - nativeHits.length);
            const page = await sourceRequest(() =>
              scope!.orderedPrefix(preparedScope!, {
                order: 'collections',
                after: orderedAfter,
                quota,
                budget: quota + 1,
                allowance: scopeWork!.remaining(),
              }),
            );
            if (page.basis.canonical !== preparedScope.basis.canonical)
              throw new ProblemError('search_restart_required');
            if (page.order !== 'collections') throw new ProblemError('search_restart_required');
            scopeWork.native(page.usage.work);
            nativeHits.push(...page.hits.map((hit) => ({ ...hit, sort: [...hit.sort] })));
            covered = page.coveredThrough;
            exhausted = page.exhausted;
            if (nativeHits.length >= limit || exhausted) break;
            if (page.hits.length === 0 || covered === null) throw indexNotReady();
            orderedAfter = covered;
          }
          after = covered === null ? null : [...covered];
          if (!exhausted && after === null) throw indexNotReady();
          if (nativeHits.length < limit && !exhausted) throw indexNotReady();
        }
        if (new Set(nativeHits.map((hit) => hit.id)).size !== nativeHits.length) throw indexNotReady();
        const checked = await checkCandidates(nativeHits);
        if (checked.size !== nativeHits.length) throw new ProblemError('search_restart_required');
        const shown = nativeHits.map((hit) => checked.get(hit)!);
        const results = shown.map((subject) =>
          projectHit(subject, {
            ...hitOptions,
            matchEvidence: text ? { state: 'unavailable' } : { state: 'absent' },
          }),
        );
        const publicResults = await sourceRequest(() => publicHitFigures(pool, results));
        const observed = await observation(generation!, deadline, recoverEmpty && exhausted && !publicResults.length);
        const metadata = kinds?.page(
          kindAfter,
          hitOptions.languages ?? [],
          publicCatalogueKindCounts(
            shown.map((subject) => subject.type),
            {
              continuation: request.cursor !== undefined || request.kindCursor !== undefined,
              exhausted,
            },
          ),
        );
        const response = resultAssembler.assemble(executedRequest, {
          subjects: publicResults,
          ...(metadata
            ? {
                kinds: {
                  values: metadata.values,
                  next:
                    metadata.after === null
                      ? null
                      : await cursorPlanner.encodeKind(
                          cursors,
                          binding,
                          generation!,
                          kinds!.digest,
                          metadata.after,
                          now,
                        ),
                },
              }
            : {}),
          next: exhausted
            ? null
            : await encodeSearchCursor(
                cursors,
                binding,
                { generation: generation!, ...directCursor, after: after ?? [] },
                now,
              ),
          ...observed,
        }).page;
        if (recoverEmpty && !response.subjects.length && response.next === null) carryRecoveryCut(observed, response);
        await requestStep(async () => readContext?.complete(response));
        const finalValues = await evaluateScope(shown.map((subject) => subject.id));
        if (finalValues.some((value) => value !== true)) throw new ProblemError('search_restart_required');
        if ((await indexRequest(freshAliasGeneration)) !== generation)
          throw new ProblemError('search_restart_required');
        await assertDirectIndex();
        await assertCurrentRelease();
        return response;
      }
      const runtime = directGeo ? undefined : publicFilters?.();
      if (publicFilters && !directGeo && (!runtime || !readContext)) throw indexNotReady();
      const context = { deadline };
      const capturePlan = {
        ...plan,
        ...(characterIndex && { bookCharacterIndex: true as const }),
        ...(!readContext?.savedCollection &&
        !preparedScope &&
        !text &&
        sort === 'name' &&
        hasPublicBookSearchShape(request)
          ? { bookTypeList: true as const }
          : {}),
        generation,
        filterDocument: preparedScope ? undefined : (admitted as FilterDocument | undefined),
        text,
        pageSize: limit,
        size: Math.min(200, 2 * limit + 1),
        ...(retained?.frontier.after ? { after: retained.frontier.after } : {}),
        ...(rating
          ? { rating, ...(retained?.frontier.ratingPhase ? { ratingPhase: retained.frontier.ratingPhase } : {}) }
          : {}),
      };
      let operations: PublicFilterConsumerOperations | undefined;
      let capture: PublicFilterConsumerCapture | undefined;
      let disposeRetainedPage: (() => Promise<void>) | undefined;
      let published = false;
      let firstPagePit: Extract<PublicFilterConsumerCapture, { status: 'captured' }> | undefined;
      const indexedTypeList = !readContext?.savedCollection && !text && sort === 'name' && filter && 'type' in filter;
      const orderedPredicate = (characterIndex || gameGenre) && !text && sort === 'name';
      const readNameOrder = () => indexRequest(() => hasSubjectNameOrder(client, prefix, generation!));
      const hasNameOrder = () => (bookPage ? (bookPage.nameOrdered ??= readNameOrder()) : readNameOrder());
      try {
        const rank =
          !retained && rankTypes
            ? await sourceRequest(async () => {
                const window = {
                  physicalTarget: subjectIndexName(prefix, generation!),
                  incarnation: await indexRequest(() => readSubjectIndexUuid(client, prefix, generation!)),
                  types: rankTypes,
                  limit,
                  deadline,
                  ...(rankedCursor && { continuation: rankedCursor }),
                };
                return previewDay === undefined
                  ? readTypeCollectionRank(pool, window)
                  : readBookPreview(pool, window, previewDay);
              })
            : undefined;
        if (rankedCursor && rank?.state !== 'ready') throw new ProblemError('search_restart_required');
        const rankPage = rank?.state === 'ready' ? rank : undefined;
        const terminal =
          !rankPage && canReadTerminal && runtime?.readTerminalSubject
            ? await indexRequest(() =>
                runtime.readTerminalSubject!(
                  capturePlan,
                  bookPage
                    ? context
                    : catalogueOpeningContext(deadline, pool, rawClient, prefix, {
                        generation,
                        meaning: native ?? undefined,
                        ...(shareTerminalMapping && {
                          admitSortFormat: () => {
                            sortFormatAdmitted = true;
                          },
                        }),
                      }),
                ),
              )
            : undefined;
        if (shareTerminalMapping && !sortFormatAdmitted) await assertSortFormat();
        if (terminal && text) retainedText = currentTextForIncarnation(physicalTarget, terminal.incarnation);
        const terminalCandidates = terminal
          ? await checkTitleCandidates(terminal.hits, undefined, !!terminalKeyword)
          : undefined;
        if (runtime && !rankPage && !terminal) {
          if (retained) {
            if (
              (indexedTypeList || orderedPredicate) &&
              retained.queried.snapshot.kind === 'pit' &&
              !(await hasNameOrder())
            )
              throw new ProblemError('search_restart_required');
            operations = await indexRequest(() =>
              runtime.resumeRequest(
                retained.queried,
                context,
                readContext?.savedCollection || zoneConsumer ? native!.digest : undefined,
                bookPage,
              ),
            );
          } else {
            // A name-ordered type list already has its predicate and order in the
            // physical index. Its first page need not materialize the whole type.
            // A union can fill a raw preparation segment before we can prove its end.
            // Walk the retained ID order with the ordinary PIT allowance. Keep every
            // rejected ordinal and the original predicate through continuation.
            const boundedOrder =
              (taggedCatalogue && taggedCatalogue.branching) ||
              ((indexedTypeList || orderedPredicate) && (await hasNameOrder()));
            const boundedRelevance =
              (rankedCatalogue || characterIndex || (gameGenre && sort === 'relevance')) &&
              !preparedScope &&
              text &&
              isBasicSearchText(text);
            const snapshot = boundedOrder ? 'pit' : boundedRelevance ? 'bounded-relevance' : 'prepared';
            const bind = () =>
              runtime.bindRequest(
                { plan: capturePlan, snapshot },
                context,
                readContext?.savedCollection || zoneConsumer ? native!.digest : undefined,
                bookPage,
              );
            const bound = await indexRequest(() => (capturedBook ? bookCapture(bind) : bind()));
            if (bound.capture.status === 'captured') firstPagePit = bound.capture;
            operations = bound.operations;
            capture = bound.capture;
            if (capture.status === 'captured') capturedBook?.();
          }
        }
        const installed = operations;
        if (installed && text) {
          const queried = capture?.status === 'captured' ? capture.queried : retained?.queried;
          if (queried?.consumer.physicalTarget === physicalTarget)
            retainedText = currentTextForIncarnation(physicalTarget, queried.consumer.incarnation);
        }
        const retainedRead = installed
          ? await indexRequest(async () => {
              const preview =
                principal === 'anonymous' &&
                !bookPage &&
                !viewer &&
                !preparedScope &&
                !readContext?.savedCollection &&
                !text &&
                !title &&
                sort === 'name' &&
                isBookPreviewWindow(request);
              const page = await readPublicSearchPage<IndexedSubject>({
                operations: installed,
                context,
                plan: capturePlan,
                ...(capture ? { capture } : {}),
                ...(runtime && { releaseExhausted: runtime.releaseExhausted }),
                ...(preparePublic ? { prepare: preparePublic } : {}),
                ...(retained ? { continuation: retained } : {}),
                ...(titlePage && {
                  pendingPage: {
                    ids: titlePage.prior?.ids ?? [],
                    ...(titlePage.complete && { complete: titlePage.complete }),
                    async restore(hits) {
                      const checked = await checkCandidates(hits);
                      return hits.map((hit) => {
                        const subject = checked.get(hit);
                        if (!subject || subject.id !== hit.id) throw new ProblemError('search_restart_required');
                        return subject;
                      });
                    },
                    async checkpoint(continuation, values) {
                      const progress = await sourceRequest(() =>
                        titlePage.checkpoint(
                          continuation,
                          values.map(({ id }) => id),
                        ),
                      );
                      await closeTitleChecks();
                      await assertCurrentRelease();
                      return progress;
                    },
                  },
                }),
                check: (hits, works, firstPitWindow) =>
                  preview && firstPitWindow
                    ? checkCandidates(hits, (pool, subjects) =>
                        resolveBookPreviewWindow(pool, subjects, hits.length, limit),
                      )
                    : checkTitleCandidates(hits, works),
                canonicalId: (subject) =>
                  canonicalIds && canonicalIds.status === 'ready' ? canonicalIds.canonicalId(subject) : subject.id,
              });
              disposeRetainedPage = page.dispose;
              return page;
            })
          : undefined;
        if (
          retainedRead &&
          (retainedRead.continuation.queried.consumer.physicalTarget !== subjectIndexName(prefix, generation) ||
            retainedRead.continuation.queried.consumer.meaningDigest !== native?.digest)
        )
          throw request.cursor ? new ProblemError('search_restart_required') : indexNotReady();
        // A composed page can delegate either phase to its shared reader.
        const rankIdentity = rankPage && !bookPage ? pairedCanonicalKeyset<IndexedSubject>() : undefined;
        const rankCandidates = rankPage ? await checkCandidates(rankPage.hits, rankIdentity?.open) : undefined;
        if (rankPage && rankCandidates?.size !== rankPage.hits.length)
          throw new ProblemError('search_restart_required');
        const readGeoHits = async (
          ids: readonly string[] | undefined,
          after: readonly SearchSortValue[] | undefined,
          size: number,
        ) => {
          if (ids?.length === 0) return { hits: [] };
          const filter =
            ids === undefined
              ? plan.filter
              : { bool: { filter: [{ ids: { values: ids } }, ...(plan.filter ? [plan.filter] : [])] } };
          const page = await indexRequest(() =>
            searchSubjectHits(client, prefix, {
              ...plan,
              ...(matchEvidencePlan ? { query: matchEvidencePlan.query, matchEvidence: matchEvidencePlan } : {}),
              ...(filter === undefined ? {} : { filter }),
              generation,
              size,
              ...(after === undefined ? {} : { after }),
            }),
          );
          overflow ||= page.overflow === true;
          return page;
        };
        const geoScope =
          geo && publicFilters && directIndexUuid
            ? createHash('sha256')
                .update(
                  canonicalize({
                    kind: clusterRead ? 'geo-clusters-v2' : 'geo-page',
                    request: binding.request,
                    geo: geo.basis,
                    index: directIndexUuid,
                    cohort: geographicCohort ? [...geographicCohort].sort() : null,
                    start: geoOpeningAfter ?? null,
                  })!,
                )
                .digest('hex')
            : undefined;
        let settleGeoPage: (() => Promise<void>) | undefined;
        async function assertCurrentGeoAuthority() {
          if (!geo) return;
          // A home can become unreadable without moving the indexed outbox position.
          // A retained frontier also covers exclusions that this request has not read again.
          if ((await executedIdentity(deadline)) !== identityEpoch || !(await sourceRequest(() => geo.current())))
            throw new ProblemError('search_restart_required');
        }
        type NativeGeoPage = {
          exhausted: boolean;
          values: IndexedSubject[];
          after: readonly SearchSortValue[] | undefined;
        };
        async function prepareGeoPage<Position extends GeoPagePosition>(
          run: (preparation: {
            progress?: GeoPageProgress<Position>;
            saveProgress?(progress: GeoPageProgress<Position>): Promise<void>;
          }) => Promise<NativeGeoPage>,
        ): Promise<NativeGeoPage> {
          if (!geoScope || !geo) return run({});
          const record = await sourceRequest(() => scopePreparation.geoPage<Position>(geoScope, deadline));
          try {
            const page = await run({
              ...(record ? { progress: record.progress } : {}),
              async saveProgress(progress) {
                if (clusterRead && overflow) throw indexNotReady();
                await assertDirectIndex();
                await assertCurrentRelease();
                await assertCurrentGeoAuthority();
                const owner = createHash('sha256').update(principal).digest('hex');
                const saved = await sourceRequest(() =>
                  scopePreparation.saveGeoPage(geoScope, owner, record, progress, deadline),
                );
                if (saved && readContext?.geoConsumer && !clusterRead) {
                  const checkpoint = createHash('sha256').update(canonicalize(progress.frontier)!).digest('base64url');
                  const next = await encodeSearchCursor(
                    cursors,
                    binding,
                    {
                      generation,
                      ...directCursor,
                      after: geoSearchAfter(geo, [GEO_PREPARATION_CURSOR, checkpoint, ...(geoOpeningAfter ?? [])]),
                    },
                    now,
                  );
                  throw geoSearchPagePreparing(next);
                }
              },
            });
            if (record) settleGeoPage = () => scopePreparation.settleGeoPage(geoScope, record, deadline);
            return page;
          } catch (error) {
            if (record && error instanceof ProblemError && error.code === 'search_restart_required')
              await sourceRequest(() => scopePreparation.resetGeoPage(geoScope, record, deadline));
            throw error;
          }
        }
        const clusterDecisions: {
          hits: readonly NativeSearchHit[];
          checked: ReadonlyMap<NativeSearchHit, IndexedSubject>;
        }[] = [];
        async function checkGeoCandidates(hits: readonly NativeSearchHit[]) {
          const checked = await checkCandidates(hits);
          if (clusterRead && hits.length) clusterDecisions.push({ hits, checked });
          return checked;
        }
        const readGeoCandidates = async (ids: readonly string[]) => {
          const page = await readGeoHits(ids, undefined, ids.length);
          const checked = await checkGeoCandidates(page.hits);
          return new Map([...checked].map(([hit, value]) => [hit.id, value]));
        };
        const geographicPage = await readGeoCut(async () =>
          !geo
            ? undefined
            : distanceOrder
              ? await prepareGeoPage<string>((preparation) =>
                  readGeoDistancePage({
                    ...preparation,
                    geo,
                    limit,
                    ...(geoOpeningAfter === undefined ? {} : { after: geoOpeningAfter }),
                    readCandidates: readGeoCandidates,
                  }),
                )
              : await prepareGeoPage<readonly SearchSortValue[]>((preparation) =>
                  readGeoRankPage({
                    ...preparation,
                    limit,
                    ...(geoOpeningAfter === undefined ? {} : { after: geoOpeningAfter }),
                    readCandidates: readGeoCandidates,
                    async read(after, size) {
                      const page = await readGeoHits(geographicCohort, after, size);
                      const checked = await checkGeoCandidates(page.hits);
                      return page.hits.map((hit) => ({ subjectId: hit.id, after: hit.sort, value: checked.get(hit) }));
                    },
                  }),
                ),
        );
        if (clusterRead) {
          if (!clusterPage || !geo?.clusters || !geographicPage || overflow) throw indexNotReady();
          const readClusters = geo.clusters.bind(geo);
          const completed: PublicSearchPage = { subjects: [], next: null, as_of: new Date(now).toISOString() };
          const proveCurrentCohort = () =>
            readGeoCut(async () => {
              await requestStep(async () => readContext?.complete(completed));
              for (const { hits, checked } of clusterDecisions) {
                const current = await checkCandidates(hits);
                if (
                  current.size !== checked.size ||
                  hits.some((hit) => !isDeepStrictEqual(current.get(hit), checked.get(hit)))
                )
                  throw new ProblemError('search_restart_required');
              }
              if (overflow) throw indexNotReady();
              if ((await indexRequest(freshAliasGeneration)) !== generation)
                throw new ProblemError('search_restart_required');
              await assertDirectIndex();
              await assertCurrentRelease();
              if (settleGeoPage) await sourceRequest(settleGeoPage);
              await assertCurrentGeoAuthority();
            });
          // A filled window witnesses one additional admitted hit. Its full checked batch,
          // including the lookahead and any retained locators, participates in the final proof.
          if (!geographicPage.exhausted) {
            await proveCurrentCohort();
            // A continuation could only have been issued for a smaller, complete population.
            throw new ProblemError(
              clusterRead.request.cursor === undefined ? 'geo_cohort_limit' : 'search_restart_required',
            );
          }
          const ids = geographicPage.values.map(({ id }) => id);
          const pins = [...new Set(ids)].sort().map((subjectId) => {
            const match = geographicMatches.get(subjectId);
            if (!match) throw indexNotReady();
            return { subjectId, versionId: match.versionId };
          });
          if (pins.length !== ids.length) throw indexNotReady();
          const cells = await readGeoCut(() => sourceRequest(() => readClusters(clusterRead.request, pins)));
          const clusters = await clusterPage(pins, cells);
          await proveCurrentCohort();
          clusterRead.complete(clusters);
          return completed;
        }
        const useful = geographicPage
          ? {
              status: geographicPage.exhausted ? ('exhausted' as const) : ('filled' as const),
              values: geographicPage.values,
              frontier: { after: geographicPage.after, ratingPhase: undefined },
            }
          : terminal && terminalCandidates
            ? {
                status: 'exhausted' as const,
                values: terminal.hits.flatMap((hit) =>
                  terminalCandidates.has(hit) ? [terminalCandidates.get(hit)!] : [],
                ),
                frontier: { after: undefined, ratingPhase: undefined },
              }
            : rankPage && rankCandidates
              ? {
                  status: rankPage.exhausted ? ('exhausted' as const) : ('filled' as const),
                  values: rankPage.hits.map((hit) => rankCandidates.get(hit)!),
                  frontier: { after: rankPage.hits.at(-1)?.sort, ratingPhase: undefined },
                }
              : (retainedRead?.page ??
                (await collectUsefulPage({
                  limit,
                  frontier: {
                    ...(cursor?.after === undefined ? {} : { after: cursor.after }),
                    ...(ratingPhase === undefined ? {} : { ratingPhase }),
                  },
                  read: async ({ after, ratingPhase: phase, size }) => {
                    const page = await indexRequest(() =>
                      searchSubjectHits(client, prefix, {
                        ...plan,
                        ...(matchEvidencePlan
                          ? { query: matchEvidencePlan.query, matchEvidence: matchEvidencePlan }
                          : {}),
                        generation,
                        size,
                        ...(after === undefined ? {} : { after }),
                        ...(rating ? { rating, ...(phase ? { ratingPhase: phase } : {}) } : {}),
                      }),
                    );
                    overflow ||= page.overflow === true;
                    return page;
                  },
                  check: checkTitleCandidates,
                  canonicalId: (subject) =>
                    canonicalIds && canonicalIds.status === 'ready' ? canonicalIds.canonicalId(subject) : subject.id,
                })));
        // Never publish a partial page or a raw-candidate continuation on work-bound exhaustion.
        // Native preparation must own the retained input; a request cannot fabricate a job.
        if (useful.status === 'preparing') throw indexNotReady();
        const exhausted = useful.status === 'exhausted';
        const after = useful.frontier.after;
        ratingPhase = useful.frontier.ratingPhase;
        // A complete release window may have no matching linked Games. Its signed
        // successor still covers the whole checked window, including every exclusion.
        const gameWindow = gameGenre
          ? await sourceRequest(() => gameGenre.membership(useful.values.map(({ id }) => id)))
          : undefined;
        const shown = useful.values.filter((_, index) => !gameWindow || gameWindow.matches[index] === true);
        const results = boundMatchEvidencePage(
          shown.map((subject) => ({
            ...projectHit(subject, hitOptions),
            ...(geo ? { geo: geographicMatches.get(subject.id)! } : {}),
            matchEvidence: projectMatchEvidence(subject, evidenceById.get(subject.id), matchEvidencePlan),
          })),
        );
        kindTypes.push(...shown.map((subject) => subject.type));
        if (hitOptions.properties) {
          const facts = await sourceRequest(() =>
            projectFacts(source, shown, hitOptions.properties!, hitOptions.languages),
          );
          results.forEach((hit, index) => (hit.facts = facts[index]!));
        }
        const publicResults = await sourceRequest(
          () => (bookPage && composedBookFigures({ pool, hits: results })) ?? publicHitFigures(pool, results),
        );
        // Exactly one freshness observation; verify dynamic context after all response work, even for empty pages.
        const observed = await (bookPage
          ? (bookPage.observation ??= observation(generation, deadline))
          : observation(generation, deadline, recoverEmpty && exhausted && !publicResults.length));
        if (rating) {
          const currentRating = await ratingEpoch();
          if (
            currentRating.questionId !== rating.questionId ||
            currentRating.populationId !== rating.populationId ||
            currentRating.priorEpoch !== rating.priorEpoch
          )
            throw new ProblemError('search_restart_required');
        }
        const cursorBinding = overflow || inexact ? lowerBoundBinding : binding;
        const metadata = (geo || gameGenre ? undefined : kinds)?.page(
          kindAfter,
          hitOptions.languages ?? [],
          publicCatalogueKindCounts(kindTypes, {
            continuation:
              request.cursor !== undefined ||
              request.kindCursor !== undefined ||
              Boolean(retainedRead || rankPage || terminal),
            exhausted,
          }),
        );
        const response = resultAssembler.assemble(executedRequest, {
          subjects: publicResults,
          ...(metadata
            ? {
                kinds: {
                  values: metadata.values,
                  next:
                    metadata.after === null
                      ? null
                      : await cursorPlanner.encodeKind(
                          cursors,
                          binding,
                          generation!,
                          kinds!.digest,
                          metadata.after,
                          now,
                        ),
                },
              }
            : {}),
          next: exhausted
            ? null
            : rankPage
              ? await encodeTypeCollectionRankCursor(
                  cursors,
                  cursorBinding,
                  generation!,
                  { cut: rankPage.cut, after: rankPage.hits.at(-1)!.sort },
                  native!.digest,
                  now,
                )
              : retainedRead
                ? await encodeRetainedSearchCursor(
                    cursors,
                    cursorBinding,
                    generation!,
                    retainedRead.continuation,
                    now,
                    geo,
                  )
                : rating
                  ? await encodeRatingCursor(
                      cursors,
                      cursorBinding,
                      rating,
                      { generation: generation!, ...directCursor, phase: ratingPhase!, after: after! },
                      now,
                    )
                  : await encodeSearchCursor(
                      cursors,
                      cursorBinding,
                      { generation: generation!, ...directCursor, after: geo ? geoSearchAfter(geo, after!) : after! },
                      now,
                    ),
          ...observed,
        }).page;
        if (recoverEmpty && !response.subjects.length && response.next === null) carryRecoveryCut(observed, response);
        // This operation's final observation must follow all query and source work;
        // another request's in-flight alias read cannot bracket this response.
        await requestStep(async () =>
          completeBooks
            ? completeBooks(response, async (reader) =>
                metadata?.after
                  ? cursorPlanner.encodeKind(
                      cursors,
                      { ...binding, principal: reader.principal },
                      generation!,
                      kinds!.digest,
                      metadata.after,
                      reader.now,
                    )
                  : null,
              )
            : readContext?.complete(response),
        );
        if (scope && preparedScope && shown.length) {
          const finalValues = await evaluateScope(shown.map((subject) => subject.id));
          if (finalValues.some((value) => value !== true)) throw new ProblemError('search_restart_required');
        }
        if (rankPage && rankCandidates) {
          const current = await checkCandidates(rankPage.hits, rankIdentity?.confirm);
          if (
            current.size !== rankCandidates.size ||
            rankPage.hits.some((hit) => !isDeepStrictEqual(current.get(hit), rankCandidates.get(hit))) ||
            (await indexRequest(() => readSubjectIndexUuid(client, prefix, generation!))) !==
              rankPage.cut.incarnation ||
            !(await sourceRequest(() => isTypeCollectionRankCurrent(pool, rankPage.cut, deadline)))
          )
            throw new ProblemError('search_restart_required');
        }
        if (viewer && shown.length) {
          const allowed = await sourceRequest(() =>
            viewer.readAllowed(
              shown.map(({ id }) => id),
              deadline,
            ),
          );
          if (shown.some(({ id }) => allowed.get(id) !== true)) throw new ProblemError('search_restart_required');
        }
        if (geo && shown.length) {
          const nativeHits = shown.map(({ id }) => geographicHits.get(id));
          if (nativeHits.some((hit) => hit === undefined)) throw indexNotReady();
          const finalHits = await checkCandidates(nativeHits as NativeSearchHit[]);
          if (
            finalHits.size !== shown.length ||
            shown.some((subject, index) => !isDeepStrictEqual(finalHits.get(nativeHits[index]!), subject))
          )
            throw new ProblemError('search_restart_required');
        }
        if (terminal && terminalCandidates) {
          const current = await checkTitleCandidates(terminal.hits, undefined, !!terminalKeyword);
          if (
            current.size !== terminalCandidates.size ||
            terminal.hits.some((hit) => !isDeepStrictEqual(current.get(hit), terminalCandidates.get(hit)))
          )
            throw new ProblemError('search_restart_required');
        }
        if (!terminal) await closeTitleChecks();
        const assertAlias = async () => {
          if ((await indexRequest(freshAliasGeneration)) !== generation)
            throw new ProblemError('search_restart_required');
        };
        await ((bookPage && composedBookCurrent('aliasCurrent', bookPage, String(generation), assertAlias)) ??
          assertAlias());
        if (directIndexUuid !== undefined) await assertDirectIndex();
        if (retainedRead) {
          await indexRequest(retainedRead.finalize);
          await indexRequest(retainedRead.release);
        }
        if (gameWindow) await sourceRequest(gameWindow.confirm);
        await ((bookPage &&
          composedBookCurrent('releaseCurrent', bookPage, JSON.stringify(releaseBinding), assertCurrentRelease)) ??
          assertCurrentRelease());
        if (settleGeoPage) await sourceRequest(settleGeoPage);
        await assertCurrentGeoAuthority();
        if (terminal && !(await sourceRequest(terminal.finish))) throw indexNotReady();
        if (retainedText) {
          requireRequestTime(deadline);
          retainedText.retain();
        }
        published = true;
        return response;
      } catch (error) {
        if (titlePage?.prior && error instanceof ProblemError && error.code === 'search_restart_required') {
          await sourceRequest(titlePage.discard);
          if (!request.cursor) throw indexNotReady();
        }
        throw error;
      } finally {
        try {
          // Hydration/cursor failures still release the SAME page use. Disposing
          // failed work never substitutes for the missing final disclosure.
          await disposeRetainedPage?.();
        } finally {
          if (firstPagePit) finishPublicFilterPit(firstPagePit.queried, published);
          await operations?.close();
        }
      }
    },

    async facets(
      principal: 'anonymous' | `account:${string}`,
      request: FacetRequest,
      now = clock().getTime(),
      context: { deadline: number; scope?: LeafOptions } = { deadline: deadlineFor(30_000) },
    ): Promise<FacetDiscovery200Response> {
      request = ownSubjectRequest(request);
      const identityEpoch = await executedIdentity(context.deadline);
      if (request.scope !== undefined) {
        const provider = await acquireFacetProvider(context);
        if (!provider) throw indexNotReady();
        return readScopedFacetDiscovery(cursors, provider, request, async (scopedRequest) => {
          if (!context.scope) throw indexNotReady();
          if (
            scopedRequest.conditions !== undefined &&
            scopedRequest.filter !== undefined &&
            !isDeepStrictEqual(scopedRequest.conditions, scopedRequest.filter)
          )
            invalid('/conditions', 'invalid_format');
          const submitted = scopedRequest.conditions ?? scopedRequest.filter;
          const catalogueCondition = scopedCatalogueCondition(submitted, scopedRequest.scope);
          const kindCondition = scopedRequest.kinds?.length ? { type: { in: [...scopedRequest.kinds] } } : undefined;
          const effectiveFilter = kindCondition
            ? catalogueCondition === undefined
              ? kindCondition
              : { and: [catalogueCondition, kindCondition] }
            : catalogueCondition;
          const normalized = requestPlanner.admit({
            ...(scopedRequest.text === undefined ? {} : { text: scopedRequest.text }),
            filter: effectiveFilter,
          });
          const languages = validateHitOptions({ languages: scopedRequest.languages }).languages;
          const current = await release();
          if (!current) throw new ProblemError('semantic_not_ready', { headers: { 'retry-after': '1' } });
          let universe: ReturnType<typeof catalogueFacetPredicate>;
          try {
            universe = catalogueFacetPredicate(current, normalized.filter);
          } catch (error) {
            if (error instanceof FilterError) throw new ProblemError(error.problem, { errors: error.errors });
            throw error;
          }
          // A release without concrete types cannot define a projectable Source meaning.
          if (universe.kind === 'empty')
            throw new ProblemError('semantic_not_ready', { headers: { 'retry-after': '1' } });
          const admitted = await admitQuery(normalized.text, universe.predicate, current, false, undefined, true);
          if (!admitted) throw indexNotReady();
          const catalogue = catalogueFilter(admitted);

          const scope = createSearchScopeForService(service, context.scope);
          const scopeWork = new ScopeWork(scopeAllowance(700, randomUUID()));
          const meaning = {
            text: normalized.text ?? null,
            filter: admitted,
            kinds: scopedRequest.kinds ?? null,
            release: kindDigest(current),
            languages: languages ?? null,
          };
          if (scopedRequest.scope.kind === 'realm') {
            const prepared = await sourceRequest(() =>
              scope.realm.prepare(
                { and: [{ realm: { id: scopedRequest.scope.id } }, catalogue] },
                scopeWork.remaining(),
                kindDigest(current),
              ),
            );
            scopeWork.native(prepared.work);
            return {
              principal,
              identityEpoch,
              text: normalized.text,
              filter: catalogue,
              originalFilter: normalized.filter === undefined ? undefined : catalogueFilter(normalized.filter),
              release: current,
              languages,
              now,
              context: { deadline: context.deadline },
              scope: scopedFacets.admitRealm({
                resource: scopedRequest.scope,
                scope,
                prepared: prepared.scope,
                realms: scope.realm.realms(prepared.scope),
                work: scopeWork,
                principal,
                meaning,
              }),
            };
          }
          const prepared = await sourceRequest(() =>
            scope.prepare(catalogue, {
              releaseDigest: kindDigest(current),
              collectionId: scopedRequest.scope.id,
              restartOnNativeChange: true,
              allowance: scopeWork.remaining(),
            }),
          );
          scopeWork.native(scope.work(prepared));
          return {
            principal,
            identityEpoch,
            text: normalized.text,
            filter: catalogue,
            originalFilter: normalized.filter === undefined ? undefined : catalogueFilter(normalized.filter),
            release: current,
            languages,
            now,
            context: { deadline: context.deadline },
            scope: scopedFacets.admitCollection({
              resource: scopedRequest.scope,
              scope,
              prepared,
              work: scopeWork,
              principal,
              meaning,
            }),
          };
        });
      }
      const { languages: languageChain, ...facetRequest } = request;
      const { languages } = validateHitOptions({ languages: languageChain });
      const facets = validateFacets(facetRequest);
      const kinds = request.kinds;
      admitFacetPage(facets);
      const { text, filter } = requestPlanner.admit({
        ...(request.text === undefined ? {} : { text: request.text }),
        filter: request.filter,
      });
      const positions = await authenticateFacetCursors(cursors, {
        principal,
        identityEpoch,
        text,
        ...(request.textField === undefined ? {} : { textField: request.textField }),
        ...(request.creditQualifiers === undefined ? {} : { creditQualifiers: request.creditQualifiers }),
        originalFilter: filter === undefined ? undefined : catalogueFilter(filter),
        ...(kinds ? { kinds } : {}),
        facets,
        languages,
        now,
      });
      const current = await release();
      if (!current) throw new ProblemError('semantic_not_ready', { headers: { 'retry-after': '1' } });
      const creditQualifiers = admitFacetCreditQualifiers(request, current);
      validateFacetCursorRelease(positions, current);
      const admitted = await admitQuery(text, filter, current, false, undefined, true);
      const catalogue = admitted === undefined ? undefined : catalogueFilter(admitted);
      admitFacets(facets, catalogue, current);
      // The native factory must resolve the actual registered catalogue/meaning/identity context.
      // Neither preview buckets nor a guessed Global/type configuration can replace this boundary.
      const provider = await acquireFacetProvider(context);
      if (!provider) throw indexNotReady();
      return readFacetDiscovery(
        cursors,
        provider,
        {
          principal,
          identityEpoch,
          text,
          ...(request.textField === undefined ? {} : { textField: request.textField }),
          ...(creditQualifiers === undefined ? {} : { creditQualifiers }),
          filter: catalogue,
          originalFilter: filter === undefined ? undefined : catalogueFilter(filter),
          ...(kinds ? { kinds } : {}),
          release: current,
          facets,
          languages,
          now,
          context,
        },
        positions,
      );
    },

    async suggest(
      q: string,
      limit = 8,
      languages?: string[],
      read?: {
        deadline: number;
        creativeWorks?: boolean;
        filter?: unknown;
        scope?: LeafOptions;
        recoveryPair?: RecoveryCut['pair'];
        recoveryCut?: (cut: RecoveryCut | undefined) => void;
        suggestionWorkContext?: SuggestionWorkContextReader;
        complete(page: { subjects: Result[]; as_of: string }): Promise<void>;
      },
    ) {
      const contextDeadline = read?.deadline ?? deadlineFor(10_000);
      languages = ownSubjectRequest(languages);
      if (typeof q !== 'string' || q.length > 128 || [...q].length < 1 || [...q].length > 64)
        invalid('/q', 'out_of_range');
      if (!Number.isInteger(limit) || limit < 1 || limit > 10) invalid('/limit', 'out_of_range');
      const options = validateHitOptions({ languages });
      await executedIdentity(contextDeadline);
      let currentTextDisclosure: ReturnType<SearchDisclosureApplication['currentText']> | undefined;
      const verifySuggestionHits = async (hits: readonly CheckedHit[], expected: readonly Result[]) => {
        const { passed: current } = await sourceRequest(() =>
          disclosure.checkHits(
            source,
            hits.map((hit) => ({ ...hit, matched: [] })),
            new Map(),
            {
              candidateTermsDeadline: contextDeadline,
              currentText: (subject) => requireCurrentTextMatch(currentTextDisclosure!.matchesPrefix(subject, q)),
            },
          ),
        );
        const projected = new Map(current.map(({ subject }) => [subject.id, project(subject, options.languages)]));
        return (
          projected.size === expected.length &&
          expected.every((subject) => isDeepStrictEqual(projected.get(subject.id), subject))
        );
      };
      const contextReader = read?.suggestionWorkContext ?? suggestionWorkContext;
      const completePage = <T extends Result>(
        page: { subjects: readonly T[]; as_of: string },
        hits?: readonly CheckedHit[],
      ) =>
        requestStep(() =>
          completeSuggestionWorkContext(page, {
            ...(contextReader
              ? {
                  reader: async (input: Parameters<SuggestionWorkContextReader>[0]) => {
                    const snapshot = await requestStep(() => contextReader(input));
                    return { ...snapshot, isCurrent: () => requestStep(() => snapshot.isCurrent()) };
                  },
                }
              : {}),
            languages: options.languages ?? [],
            deadline: contextDeadline,
            complete: (page) => requestStep(async () => read?.complete(page)),
            ...(hits
              ? {
                  verifyCurrent: () =>
                    verifySuggestionHits(
                      hits,
                      page.subjects.map(({ id, type, labels }) => ({ id, type, labels })),
                    ),
                }
              : {}),
          }),
        );
      const generation = await discoveryGeneration();
      const suggestionAsOf = async () => {
        if (!read?.recoveryCut) return asOf(generation, contextDeadline);
        const pair = read.recoveryPair;
        if (
          pair &&
          (pair.discovery.prefix !== prefix ||
            pair.subjectGeneration !== generation ||
            pair.subjectUuid !== (await indexRequest(() => readSubjectIndexUuid(client, prefix, generation))))
        )
          throw new ProblemError('search_restart_required');
        const observed = await observation(generation, contextDeadline, true, pair);
        read.recoveryCut(recoveryCut(observed));
        return observed.as_of;
      };
      currentTextDisclosure = disclosure.currentText(subjectIndexName(prefix, generation));
      const request = read?.filter === undefined ? undefined : requestPlanner.admit({ filter: read.filter }, true);
      let parsed = request?.filter;
      const current = request || read?.creativeWorks ? await readActiveRelease() : undefined;
      if (request && !current) throw indexNotReady();
      const collection = request?.collection ? suggestionCollection(request.collection, current!.release) : undefined;
      if (read?.creativeWorks) {
        // Resolve quote targets (including inherited work parts) against the release checked again at disclosure.
        if (!current) throw indexNotReady();
        if (request) invalid('/picker', 'invalid_format');
        const works = Object.keys(current.release.types).filter((type) => quotationSource(current.release, type));
        if (!works.length) throw indexNotReady();
        parsed = requestPlanner.admit({ filter: { type: { in: works } } }).filter;
      }
      const admitted = parsed ? await admitQuery(undefined, parsed, current?.release, false) : collection?.residual;
      const realm = admitted && containsRealmPredicate(admitted) ? (admitted as DiscoveryFilterDocument) : undefined;
      const catalogue = admitted === undefined || realm ? undefined : catalogueFilter(admitted);
      if (request && !admitted && !collection) throw indexNotReady();
      if ((admitted || collection) && !publicFilters) throw indexNotReady();

      if ((admitted || collection) && publicFilters) {
        if (!current) throw indexNotReady();
        const context = { deadline: contextDeadline };
        const runtime = publicFilters();
        const catalogueTypes = admitted ? mandatorySuggestionTypes(admitted) : undefined;
        const plan = {
          purpose: 'suggest' as const,
          prefix: q,
          size: 2 * limit + 1,
          ...(catalogueTypes && { catalogueTypes }),
          generation,
          filterDocument: undefined,
          text: undefined,
        };
        let scope: ReturnType<typeof createSearchScopeForService> | undefined;
        let preparedScope: Awaited<ReturnType<NonNullable<typeof scope>['prepare']>> | undefined;
        let scopeWork: ScopeWork | undefined;
        let resource: SuggestionResource | undefined;
        if (realm || collection) {
          if (!read?.scope) throw indexNotReady();
          const reader = read.scope;
          scopeWork = new ScopeWork(scopeAllowance(700, randomUUID()));
          resource = await sourceRequest(() =>
            prepareSuggestionResource({
              service,
              pool,
              clock,
              reader,
              work: scopeWork!,
              release: current.digest,
              windowSize: plan.size,
              ...(library && { library }),
              ...(realm && { realm }),
              ...(collection && { collectionId: collection.collectionId }),
            }),
          );
        }
        if (catalogue && containsOwnerPredicate(catalogue)) {
          if (!read?.scope) throw indexNotReady();
          scope = createSearchScopeForService(service, read.scope);
          scopeWork = new ScopeWork(scopeAllowance(700, randomUUID()));
          preparedScope = await sourceRequest(() =>
            scope!.prepare(catalogue, {
              releaseDigest: current.digest,
              allowance: scopeWork!.remaining(),
            }),
          );
          scopeWork.native(scope.work(preparedScope));
        }
        let completed: Awaited<ReturnType<typeof completeSuggestionWorkContext<Result>>> | undefined;
        const actor = read?.scope?.actor;
        const residual = resource || !catalogueTypes || !catalogue || !('type' in catalogue);
        const response = await executeScopedSuggestions({
          ...(residual && {
            readProgress: (callbacks) =>
              readScopedSuggestionPage({
                ...callbacks,
                pool,
                runtime,
                context,
                plan: { ...plan, pageSize: limit },
                ...(resource?.individualMembership && { individualMembership: true as const }),
                release: current.digest,
                binding: {
                  prefix,
                  admitted,
                  collection: collection?.collectionId,
                  languages: options.languages,
                  actor,
                  basis: resource?.basis ?? preparedScope?.basis,
                },
                ...(actor?.kind === 'account' && { viewer: actor.accountId }),
                ...(preparePublic && { prepare: preparePublic }),
                readSource: sourceRequest,
                readIndex: indexRequest,
              }),
          }),
          ...(runtime.readScopedSuggestion
            ? {
                readTerminal: (receive) => indexRequest(() => runtime.readScopedSuggestion!(plan, context, receive)),
              }
            : {}),
          async readRetained(readPage) {
            const bound = await indexRequest(() => runtime.bindSuggestion(plan, context));
            try {
              const prepare = async () => {
                if (bound.capture.status === 'captured' || bound.capture.status === 'preparing')
                  await preparePublic?.(bound.capture.repair);
              };
              if (bound.capture.status !== 'captured') {
                await prepare();
                throw indexNotReady();
              }
              const capture = bound.capture;
              return await bound.operations.withScopedPage(capture, context, (coverage) =>
                readPage({ coverage, queried: capture.queried, prepare }),
              );
            } finally {
              try {
                if (bound.capture.status === 'captured')
                  await bound.operations.closeObservation(bound.capture.queried, context);
              } finally {
                await bound.operations.close();
              }
            }
          },
          deadline: context.deadline,
          limit,
          generation,
          ...(catalogue && { filter: catalogue }),
          ...(resource && { resource }),
          release: current.release,
          source,
          currentText: (subject) => requireCurrentTextMatch(currentTextDisclosure!.matchesPrefix(subject, q)),
          ...(scope ? { scope } : {}),
          ...(preparedScope ? { preparedScope } : {}),
          ...(scopeWork ? { scopeWork } : {}),
          readSource: sourceRequest,
          project: (subject) => project(subject, options.languages),
          asOf: suggestionAsOf,
          freshGeneration: () => indexRequest(freshAliasGeneration),
          releaseIsCurrent: async () => (await readActiveRelease())?.digest === current.digest,
          complete: async (page) => {
            completed = await completePage(page);
          },
          admitCanonical: admitSuggestedSubjects,
        });
        return completed ?? response;
      }
      const assemble = async (hits: readonly SubjectHit[]) => {
        const { passed } = await sourceRequest(() =>
          disclosure.checkHits(
            source,
            hits.map((hit) => ({ ...hit, matched: [] })),
            new Map(),
            {
              candidateTermsDeadline: contextDeadline,
              currentText: (subject) => requireCurrentTextMatch(currentTextDisclosure!.matchesPrefix(subject, q)),
            },
          ),
        );
        const visible = (await admitSuggestedSubjects(passed.map(({ subject }) => subject))).slice(0, limit);
        const visibleHits = visible.map((subject) => {
          const row = passed.find((entry) => entry.subject.id === subject.id);
          if (!row) throw indexNotReady();
          return row.hit;
        });
        const page = {
          subjects: visible.map((subject) => project(subject, options.languages)),
          as_of: await suggestionAsOf(),
        };
        const response = await completePage(page, visibleHits);
        if ((await indexRequest(freshAliasGeneration)) !== generation)
          throw new ProblemError('search_restart_required');
        return response;
      };
      if (publicFilters) {
        const context = { deadline: contextDeadline };
        const runtime = publicFilters();
        const plan = {
          purpose: 'suggest' as const,
          prefix: q,
          size: 2 * limit,
          generation,
          filterDocument: undefined,
          text: undefined,
        };
        const terminal = runtime.readTerminalSuggestion
          ? await indexRequest(() => runtime.readTerminalSuggestion!(plan, context))
          : undefined;
        if (terminal) {
          const response = await assemble(terminal.hits);
          if (!(await indexRequest(() => terminal.finish()))) throw indexNotReady();
          return response;
        }
        const bound = await indexRequest(() => runtime.bindSuggestion(plan, context));
        const preparing = async (): Promise<never> => {
          if (bound.capture.status === 'captured' || bound.capture.status === 'preparing')
            await preparePublic?.(bound.capture.repair);
          throw indexNotReady();
        };
        try {
          if (bound.capture.status !== 'captured') return await preparing();
          const observation = bound.capture.queried;
          const queried = await indexRequest(() => bound.operations.query(observation, context));
          if (queried.status !== 'queried') return await preparing();
          const response = await assemble(queried.result);
          const final = await bound.operations.readStatus(
            { queried: queried.queried, execution: queried.execution },
            context,
          );
          if (final.status !== 'observed' || final.blocking.length) return await preparing();
          return response;
        } finally {
          try {
            if (bound.capture.status === 'captured')
              await bound.operations.closeObservation(bound.capture.queried, context);
          } finally {
            await bound.operations.close();
          }
        }
      }
      const hits = await indexRequest(() => suggestSubjects(client, prefix, { text: q, size: 2 * limit, generation }));
      return assemble(hits);
    },
  };
  const search = service.search;
  const bookReads = createBookRelevanceReads();
  const bookCapture = createBookCaptureReads();
  service.search = (principal, request, now, active, context) =>
    executeRequest(context, (bounded) => {
      const permits = bounded?.bookAdmission;
      if (
        !publicFilters ||
        !bounded ||
        !permits ||
        !active ||
        bounded.savedCollection ||
        bounded.bookPage ||
        bounded.realmAuthority ||
        request.cursor !== undefined ||
        !request.text ||
        (request.sort ?? 'relevance') !== 'relevance' ||
        !hasPublicBookSearchShape(request)
      )
        return search(principal, request, now, active, bounded);
      const owned = ownSubjectRequest(request);
      const admitted = requestPlanner.admit(owned);
      if (!admitted.text || !isBasicSearchText(admitted.text)) return search(principal, owned, now, active, bounded);
      const time = now ?? clock().getTime();
      const publicKey = [active.digest, active.head ?? null, owned, bounded.emptyRecovery === true] as const;
      // A cohort shares the selected page, so every signed reader needs the same resource authority.
      const key = bounded.bookViewer ? [...publicKey, bounded.bookViewer.actor] : publicKey;
      return permits.wait(() =>
        bookReads(
          canonicalize(key)!,
          {
            principal,
            now: time,
            deadline: bounded.deadline,
            complete: (page) => permits.run(() => bounded.complete(page)),
          },
          (captured, complete) =>
            permits.run((wait) =>
              search(
                principal,
                owned,
                time,
                active,
                bounded,
                captured,
                complete && ((page, cursor) => wait(() => complete(page, cursor))),
              ),
            ),
        ),
      );
    });
  service.releaseGroups = (principal, request, now, active, context) =>
    executeRequest(context, (bounded) => groupedReleaseSearch(principal, request, now, active, bounded));
  const facets = service.facets;
  service.facets = (principal, request, now, context) =>
    executeRequest(context, (bounded) => facets(principal, request, now, bounded), 30_000);
  const suggest = service.suggest;
  service.suggest = (q, limit, languages, context) =>
    executeRequest(context, (bounded) => suggest(q, limit, languages, bounded));
  service.savedCatalogueMembers = (input) => executeRequest(input.scope, () => savedCatalogueMembers(input));
  registerSearchScopeRuntime(service, {
    runIndexRequest: (metered, read) => requestIndex(metered)(read),
    pool,
    client,
    prefix,
    source,
    release,
    clock,
    ...(publicFilters ? { publicFilters } : {}),
    ...(realmRelease ? { realmRelease } : {}),
    ...(realmSubjects ? { realmSubjects } : {}),
    ...(realmSubjectsForReader ? { realmSubjectsForReader } : {}),
    ...(realmSubjectCapabilities ? { realmSubjectCapabilities } : {}),
    ...(library ? { library } : {}),
  });
  return service;
}
