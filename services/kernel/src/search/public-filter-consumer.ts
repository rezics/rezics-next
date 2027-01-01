import { appendSql } from '../database/pg-parameters.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import literalResume from './subject-literal-resume.sql';
import { settleSubjectPage, type SubjectPageSettlement } from './subject-page-progress.ts';
import catalogueResume from './subject-catalogue-resume.sql';
import { transactionQueries } from '../database/transaction-queries.ts';
import { encodePageWork, encodeRetainedWindow, treeByteLength } from './public-filter-codec.ts';
import { settleObservationCloses } from './observation-retirement.ts';
import {
  PUBLIC_FILTER_PREPARATION_BYTE_LIMIT,
  PUBLIC_FILTER_PREPARATION_INPUT_LIMIT,
  publicFilterBudgetExceeded,
} from './public-filter-budget.ts';
import { hasExactPublicFilterMeaning, nativePublicFilterMeaning } from './public-filter-meaning.ts';
import {
  hasStatementHitFilter,
  isPreparedTypeFacet,
  publicFilterCaptureDependencies,
  validateCatalogueCoverage,
} from './public-filter-capture-dependencies.ts';
import { publicFilterCatalogue } from './discovery-catalogue.ts';
import { assetCoveragePlan } from './asset-population.ts';
import { advanceSubjectScore } from './subject-literal-build.ts';
import { subjectScoreOperand } from './subject-score-plan.ts';
import lockLiteral from './subject-literal-lock.sql';
import fallbackLiteral from './subject-literal-fallback.sql';
import { requireScoreReader } from './subject-score-ordered.ts';
import { subjectScoreOwners } from './subject-score-disclosure.ts';
import { isBookViewRequest } from './discovery-request.ts';
import { createRequiredBookTerms } from './book-rank-terms.ts';
import { hasLiteralBookRankKind, readDiscoveryBookRankDelta, type BookRankDelta } from './discovery-book-rank-delta.ts';
import { BOOK_RANK_WINDOW_LIMIT } from './book-rank-window.ts';
import {
  matchesBookShelf,
  pruneBookKeywordCandidates,
  pruneBookShelfCandidates,
  type BookKeywordPruning,
  type BookShelfFacet,
  type BookShelfPruning,
} from './book-keyword-pruning.ts';
import { prepareDirectIdentitySubjectScope } from '../semantic/identity-subject-scope.ts';
import {
  STOCK_BOOK_RANK_GROUP_LIMIT,
  stockBookRankFinalRetention,
  type StockBookRankMember,
  type StockBookRankRetention,
} from './stock-book-rank-window.ts';
import {
  DISCOVERY_BOOK_RANK_CLAIM_BASE_KEYS,
  DISCOVERY_BOOK_RANK_CUT_KEYS,
  DISCOVERY_BOOK_RANK_OPEN_HISTORY_KEYS,
  DISCOVERY_BOOK_RANK_RETENTION_KEYS,
  DISCOVERY_BOOK_RANK_SCOPED_KEYS,
  type RankedBookPitOwner,
} from '../semantic/contract/book-rank.ts';
import { ProblemError } from '../http/problem-error.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import { hasDispatchableRepairCoverage, type RepairCoverageScope } from './public-filter-repair-coverage.ts';
import { verifyPublicFilterRepairSourcePage, PublicFilterRepairSourceError } from './public-filter-custody-source.ts';
import { encodeRepairIntent, encodeStagedRepairWork } from './public-filter-repair-encoding.ts';
import {
  bookComparisonDigest,
  compareOriginalBook,
  originalBookPage,
  type ComparedBook,
} from './existing-book-repair.ts';
import type {
  FreshPitBookAdoption,
  FreshPitTransfer,
  NativePublicFilterPublication,
  NativePublicFilterPublicationCompletion,
} from '../semantic/public-filter-source-binding.ts';
import {
  hasNativePublicFilterRepair,
  joinNativePublicFilterRepair,
  readNativePublicFilterPublicationCompletion,
  readNativePublicFilterRepairStart,
} from './native-bindings.ts';
import interruptedOpenPit from './interrupted-open-pit.sql';
import repairSave from './public-filter-custody-repair-save.sql';
import repairCurrent from './public-filter-custody-repair-current.sql';
import repairEffectSave from './public-filter-custody-repair-effect-save.sql';
import repairEffectSql from './public-filter-custody-repair-effect.sql';
import repairPageSave from './public-filter-custody-repair-page-save.sql';
import repairPageSql from './public-filter-custody-repair-page.sql';
import {
  bookReservedWindowDispatch,
  bookTargetBinding,
  closeExhaustedBookFirstWindow,
  completeBookContinuationWindow,
  completeStableBookFirstWindow,
  completeStableRetainedBookFirstWindow,
  pageControls,
  sealExhaustedBookFirstWindow,
  singlePageControls,
  type ControlPhase,
  type ControlRow,
} from './book-page-controls.ts';
import type { BookIdentityRow } from './composed-book-identities.ts';
import {
  composedBookControl,
  composedBookCapture,
  composedBookIdentities,
  bookPageObservation,
  restoreBookPageCut,
} from './composed-book-reads.ts';
import { isDeepStrictEqual } from 'node:util';
import {
  BookCardPresentationStale,
  installHomeCustodyHandoff,
  installPublicFilterCoveragePage,
  withBookRankFinalCuts,
  withBookRankStableSeal,
  withPublicFilterCoverageStart,
  withPublicFilterRoleClient,
  type BookPageDisclosureCheck,
  type BookPageDisposition,
  type BookPagePresentationClose,
  type BookRankWait,
  type ObserveBookRank,
  type PublicFilterCaptureWitness,
  type TitleWorkCandidates,
} from './public-filter-coverage-page.ts';
import {
  admitFilter,
  parseFilter,
  readBookCharacterSearch,
  walkDiscoveryFilter,
  walkFilter,
  type NumericFilterRange,
} from '@rezics/filter';
import { routeOf } from '../route/route.ts';
import type {
  NativePublicFilterPreparation,
  PrivacyReductionStart,
  PublicFilterConsumer,
  PublicFilterCost,
  PublicFilterDependencyKey,
  PublicFilterProjectionMeaning,
  PublicFilterProjectionRecord,
  PublicFilterSourceBinding,
  PublicFilterSourceBootstrapBinding,
  PublicFilterSourceDefinition,
  PublicSourceBootstrap,
  PublicSourceRepair,
} from '../semantic/index.ts';
import {
  PUBLIC_FILTER_PREPARATION_BATCH_SIZE,
  PUBLIC_FILTER_PREPARATION_RAW_LIMIT,
  type PublicFilterConsumerCaptureInput,
  type PublicFacetPopulationExecution,
  type PublicFacetPopulationSupport,
  type FacetObservation,
} from './public-filter-consumer-contract.ts';
import { compileFilter } from './filter.ts';
import { bookCharacterNomination } from './book-character-index.ts';
import { hasPublicBookSearchShape, isBasicSearchText } from './request.ts';
import { compileText, TEXT_LIMITS, type TextNode } from './text.ts';
import { assertCompleteSearch, exactSearchWindow } from './complete-search.ts';
import {
  subjectIndexName,
  discoveryIndexName,
  currentDiscoveryAliasMatches,
  discoveryPhysicalTargetMatches,
  observeBookPhysicalTarget,
  readCalendarPhysicalIndexUuid,
  readSubjectCreditMappingFormatForIndex,
} from './indices.ts';
import { INDEX_UUID_QUERY, SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { admitSearchPayload, requireSearchOverflow } from './query-payload.ts';
import { SCOPE_HIT_TEMPLATE } from './query-templates.ts';
import { type SearchPlan, type SearchResult } from './query.ts';
import { compileMatchEvidence, readSubjectMatchEvidencePage } from './match-evidence.ts';
import { admitHitPayload } from './query-payload.ts';
import { validateScopeOrderedHit } from './scope-ordered.ts';
import { bulkLines, type IndexAction, type SubjectDocument } from './document.ts';
import { prepareBoundedSortKeys } from './bounded-sort-keys.ts';
import { subjectPartition } from './source.ts';
import { BookAnchorSelectionPending } from './subject-candidates.ts';
import { writeIndexActions } from './write-actions.ts';
import { bookFacetOperand, type BookFacetProperty, FACET_PREPARATION_LIFETIME_MS } from './facet-discovery-native.ts';
import { preparedBookPositions, preparedCataloguePlan } from './prepared-catalogue.ts';
import { createPreparedDiscoveryOutputSegment } from './prepared-discovery-output.ts';
import type { PublicFilterConsumerContext, PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';
import { observationIsDisclosableFromUnknown } from './query-privacy-observation.ts';

/** Internal compilation only. Native Source resolution, custody and disclosure remain mandatory. */
export type CompiledPublicFilterConsumerCapture = Readonly<{
  capture: PublicFilterConsumerCaptureInput;
  meaning: PublicFilterProjectionMeaning;
  filterLeaves: ReturnType<typeof compileFilter>['leaves'];
  textLeaves: ReturnType<typeof compileText>['leaves'];
  dependencyKeys: readonly PublicFilterDependencyKey[];
}>;

function sameKeysetScope(previous: PublicFilterSourceDefinition, next: PublicFilterSourceDefinition): boolean {
  const original = previous.capture;
  const successor = next.capture;
  if ('representation' in original || 'purpose' in original || 'representation' in successor || 'purpose' in successor)
    return false;
  if (!successor.after || previous.meaning.digest !== next.meaning.digest) return false;
  const { after: _oldAfter, ratingPhase: _oldPhase, ...oldQuery } = original;
  const { after: _newAfter, ratingPhase: _newPhase, ...newQuery } = successor;
  return (
    isDeepStrictEqual(previous.source, next.source) &&
    isDeepStrictEqual(previous.dependencyKeys, next.dependencyKeys) &&
    isDeepStrictEqual(oldQuery, newQuery)
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const DISCOVERY_BOOK_RANK_CLAIM_KEYS = DISCOVERY_BOOK_RANK_CLAIM_BASE_KEYS + DISCOVERY_BOOK_RANK_CUT_KEYS;

// Source receipts bind this request size. Keep it stable across Search replay,
// with enough remaining input allowance for producer and independent replay reads.
const PUBLIC_FILTER_REPAIR_INPUT_LIMIT = 64;
const PUBLIC_FILTER_REPAIR_INPUT_RESERVE = 768;
const PUBLIC_FILTER_REPAIR_HOME_LIMIT = 128;
const SUBJECT_PUBLICATION_REPAIR_PAGES_PER_TURN = 4;
export { PUBLIC_FILTER_PREPARATION_INPUT_LIMIT } from './public-filter-budget.ts';
export const PUBLIC_FILTER_PREPARATION_INPUT_RESERVE = 128;

function freeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

/** Check the parsed node shape; syntax/meaning continue to belong to the existing text compiler. */
function validateText(text: TextNode): void {
  const pending: unknown[] = [text];
  const seen = new Set<object>();
  let leaves = 0;
  let bytes = 0;
  while (pending.length) {
    const node = pending.pop();
    if (!record(node) || seen.has(node)) throw new TypeError('Capture text must be a parsed tree');
    seen.add(node);
    // A parsed query has at most one NOT and a bounded number of Boolean nodes per leaf.
    if (seen.size > 4 * TEXT_LIMITS.leaves) throw new RangeError('Capture text exceeds parsed query limits');
    if (node.kind === 'term' || node.kind === 'phrase') {
      if (typeof node.value !== 'string' || !node.value || !node.value.isWellFormed())
        throw new TypeError('Capture text must contain parsed text leaves');
      bytes += Buffer.byteLength(node.value);
      if (++leaves > TEXT_LIMITS.leaves || bytes > TEXT_LIMITS.bytes)
        throw new RangeError('Capture text exceeds parsed query limits');
    } else if (node.kind === 'not') {
      pending.push(node.child);
    } else if (node.kind === 'and' || node.kind === 'or') {
      if (!Array.isArray(node.children) || !node.children.length || node.children.length > TEXT_LIMITS.leaves)
        throw new TypeError('Capture text must contain parsed Boolean children');
      pending.push(...node.children);
    } else throw new TypeError('Capture text must be parsed text');
  }
}

function validateOrder(capture: PublicFilterConsumerCaptureInput): void {
  if (!['id', 'name', 'relevance', 'collections', 'rating'].includes(capture.sort))
    throw new TypeError('Unknown capture order');
  if (
    capture.pageSize !== undefined &&
    (!Number.isInteger(capture.pageSize) || capture.pageSize < 1 || capture.pageSize > 100)
  )
    throw new RangeError('Capture pageSize must be an integer from 1 to 100');
  const maximumWindow = capture.pageSize === undefined ? 100 : Math.max(100, Math.min(200, 2 * capture.pageSize + 1));
  if (!Number.isInteger(capture.size) || capture.size < 1 || capture.size > maximumWindow)
    throw new RangeError(`Capture size must be an integer from 1 to ${maximumWindow}`);
  if (capture.generation !== undefined && (!Number.isSafeInteger(capture.generation) || capture.generation < 1))
    throw new TypeError('Invalid capture generation');
  if (capture.sort !== 'rating' && (capture.rating !== undefined || capture.ratingPhase !== undefined))
    throw new TypeError('Rating metadata requires rating order');
  if (capture.ratingPhase !== undefined && capture.ratingPhase !== 'scored' && capture.ratingPhase !== 'unscored')
    throw new TypeError('Invalid capture rating phase');
  if (capture.sort === 'rating' && capture.rating === undefined)
    throw new TypeError('Rating capture requires native rating metadata');
  if (capture.after === undefined) return;
  const scored = capture.ratingPhase === 'scored';
  const length =
    capture.sort === 'id' ? 1 : capture.sort === 'collections' || (capture.sort === 'rating' && scored) ? 3 : 2;
  if (
    !Array.isArray(capture.after) ||
    capture.after.length !== length ||
    (capture.sort === 'rating' && capture.ratingPhase === undefined) ||
    !capture.after.every(
      (value) => value === null || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)),
    )
  )
    throw new TypeError('Invalid capture keyset');
  const tuple = capture.after;
  const id = tuple[tuple.length - 1];
  if (typeof id !== 'string' || id.length !== 36 || routeOf(id) === null)
    throw new TypeError('Invalid capture keyset id');
  const name = tuple[capture.sort === 'collections' || (capture.sort === 'rating' && scored) ? 1 : 0];
  if (
    (capture.sort === 'name' || capture.sort === 'collections' || capture.sort === 'rating') &&
    name !== null &&
    (typeof name !== 'string' || name.length > 512 || !name.isWellFormed())
  )
    throw new TypeError('Invalid capture keyset name');
  const score = tuple[0];
  if (
    (capture.sort === 'relevance' || capture.sort === 'collections' || (capture.sort === 'rating' && scored)) &&
    (typeof score !== 'number' ||
      !Number.isFinite(score) ||
      (capture.sort === 'collections' && (!Number.isSafeInteger(score) || score < 0)) ||
      (capture.sort === 'rating' && (score < 0 || score > 10)))
  )
    throw new TypeError('Invalid capture keyset score');
}

/**
 * Run before ANY engine, registration or Source I/O. Capture accepts the already expanded shared
 * tree, then readmits it under the exact accepted release with saved expansion disabled.
 * Optional DSL is equality evidence and is never used as the retained semantic input.
 */
export function compilePublicFilterConsumerCapture(
  input: PublicFilterConsumerCaptureInput,
  acceptedMeaning: PublicFilterProjectionMeaning,
): CompiledPublicFilterConsumerCapture {
  if (!record(input) || !Object.hasOwn(input, 'filterDocument') || !Object.hasOwn(input, 'text'))
    throw new TypeError('Capture requires explicit filterDocument and parsed text');
  const copied = structuredClone(input);
  const meaning = nativePublicFilterMeaning(acceptedMeaning) ?? structuredClone(acceptedMeaning);
  if (!hasExactPublicFilterMeaning(meaning)) throw new TypeError('Capture requires an exact accepted release');
  validateOrder(copied);
  if (copied.text !== undefined) validateText(copied.text);
  validateCatalogueCoverage(copied, meaning.release);

  let filterDocument;
  if (copied.filterDocument !== undefined) {
    const parsed = parseFilter(copied.filterDocument);
    for (const node of walkFilter(parsed)) {
      if ('owner' in node) throw new TypeError('Public capture cannot contain owner predicates');
      if ('saved' in node) throw new TypeError('Public capture requires expanded saved filters');
    }
    filterDocument = admitFilter(parsed, meaning.release, { inverse: true });
  }
  const filter =
    filterDocument === undefined ? undefined : compileFilter(filterDocument, { prefix: 'f', relationOverflow: true });
  const text = copied.text === undefined ? undefined : compileText(copied.text, { field: 'search_text', prefix: 't' });
  const properties = [
    ...new Set(filter?.leaves.flatMap((leaf) => (leaf.facet === 'statement' ? [leaf.property] : []))),
  ];
  const derived = {
    query: text?.query,
    filter: filter?.query,
    boost: text?.leaves
      .filter((leaf) => !leaf.negated)
      .map((leaf) => leaf.value)
      .join(' '),
    overflowProperties: properties.length ? properties : undefined,
  };
  for (const key of ['query', 'filter', 'boost'] as const) {
    if (copied[key] !== undefined && !isDeepStrictEqual(copied[key], derived[key]))
      throw new TypeError(`Capture ${key} does not match shared semantic input`);
  }
  const overflowProperties =
    copied.overflowProperties !== undefined ? copied.overflowProperties : derived.overflowProperties;
  if (copied.overflowProperties !== undefined) {
    if (
      !Array.isArray(copied.overflowProperties) ||
      copied.overflowProperties.some((property) => typeof property !== 'string') ||
      (derived.overflowProperties ?? []).some((property) => !copied.overflowProperties!.includes(property))
    )
      throw new TypeError('Capture overflowProperties does not match shared semantic input');
  }
  const capture: PublicFilterConsumerCaptureInput = {
    filterDocument,
    text: copied.text,
    sort: copied.sort,
    size: copied.size,
    ...(copied.pageSize === undefined ? {} : { pageSize: copied.pageSize }),
    ...(copied.bookTypeList === true ? { bookTypeList: true } : {}),
    ...(copied.bookCharacterIndex && { bookCharacterIndex: true as const }),
    ...(copied.typeFacet === true ? { typeFacet: true } : {}),
    ...(copied.facetPopulation === undefined ? {} : { facetPopulation: copied.facetPopulation }),
    ...(copied.catalogueNameSort === true ? { catalogueNameSort: true } : {}),
    ...(copied.catalogueProperties && { catalogueProperties: copied.catalogueProperties }),
    ...(copied.catalogueCoverage === true ? { catalogueCoverage: true } : {}),
    // Engine DSL is optional equality evidence. Retained capture is the admitted tree;
    // attaching derived query/filter/boost makes the binder recompile and reject any
    // structural difference from that extra copy.
    ...(copied.query === undefined ? {} : { query: copied.query }),
    ...(copied.filter === undefined ? {} : { filter: copied.filter }),
    ...(copied.boost === undefined ? {} : { boost: copied.boost }),
    ...(overflowProperties === undefined ? {} : { overflowProperties }),
    ...(copied.after === undefined ? {} : { after: copied.after }),
    ...(copied.generation === undefined ? {} : { generation: copied.generation }),
    ...(copied.rating === undefined ? {} : { rating: copied.rating }),
    ...(copied.ratingPhase === undefined ? {} : { ratingPhase: copied.ratingPhase }),
  };

  const dependencyKeys = publicFilterCaptureDependencies(capture, filter?.leaves ?? []);
  return freeze({
    capture,
    meaning,
    filterLeaves: filter?.leaves ?? [],
    textLeaves: text?.leaves ?? [],
    dependencyKeys,
  });
}

function targetParts(physicalTarget: string): { prefix: string; generation: number } {
  const match = /^([a-z0-9][a-z0-9-]{0,47})subjects-g([1-9][0-9]*)$/.exec(physicalTarget);
  if (!match || match[0] !== physicalTarget) throw new TypeError('Consumer requires one physical subject index');
  const prefix = match[1]!;
  const generation = Number(match[2]);
  if (subjectIndexName(prefix, generation) !== physicalTarget) throw new TypeError('Invalid physical subject index');
  return { prefix, generation };
}

function remaining(context: PublicFilterConsumerContext): number {
  const milliseconds = context.deadline - Date.now();
  if (!Number.isFinite(milliseconds) || milliseconds <= 0)
    throw new SearchUnavailableError('Consumer deadline elapsed');
  return milliseconds;
}

/** Native metadata only; registering this UUID and validating population belong to custody/Source. */
export async function readPublicFilterConsumerIncarnation(
  search: OpenSearch,
  physicalTarget: string,
  context: PublicFilterConsumerContext,
): Promise<string> {
  const mixed = /^([a-z0-9][a-z0-9-]{0,47})discovery-g([1-9][0-9]*)$/.exec(physicalTarget);
  if (mixed) {
    if (discoveryIndexName(mixed[1]!, Number(mixed[2])) !== physicalTarget)
      throw new TypeError('Invalid physical discovery index');
  } else targetParts(physicalTarget);
  const { status, body } = await search.request<unknown>('GET', `/${physicalTarget}/_settings`, undefined, {
    query: INDEX_UUID_QUERY,
    timeoutMs: remaining(context),
  });
  const malformed = () => new SearchUnavailableError('Native consumer index settings are missing or malformed');
  if (status !== 200 || !record(body) || Object.keys(body).length !== 1 || !Object.hasOwn(body, physicalTarget))
    throw malformed();
  const target = body[physicalTarget];
  if (!record(target) || !record(target.settings) || !record(target.settings.index)) throw malformed();
  const uuid = target.settings.index.uuid;
  if (typeof uuid !== 'string' || !uuid.length || uuid === '_na_') throw malformed();
  return uuid;
}

function iteratorSteps(body: unknown): number {
  const malformed = () => new SearchUnavailableError('Native consumer query profile is missing or malformed');
  if (!record(body) || !record(body.profile) || !Array.isArray(body.profile.shards)) throw malformed();
  // Completion is checked before profiling. Every executed shard must still have cost evidence;
  // skipped shards may have no query profile, but duplicates cannot stand in for another shard.
  if (
    !record(body._shards) ||
    typeof body._shards.total !== 'number' ||
    typeof body._shards.skipped !== 'number' ||
    body.profile.shards.length < body._shards.total - body._shards.skipped
  )
    throw malformed();
  const shardIds = new Set<string>();
  let count = 0;
  for (const shard of body.profile.shards) {
    if (
      !record(shard) ||
      typeof shard.id !== 'string' ||
      !shard.id.length ||
      shardIds.has(shard.id) ||
      !Array.isArray(shard.searches) ||
      !shard.searches.length
    )
      throw malformed();
    shardIds.add(shard.id);
    for (const search of shard.searches) {
      if (!record(search) || !Array.isArray(search.query) || !search.query.length) throw malformed();
      const pending: unknown[] = [...search.query];
      while (pending.length) {
        const node = pending.pop();
        if (!record(node) || !record(node.breakdown)) throw malformed();
        for (const field of ['next_doc_count', 'advance_count']) {
          const value = node.breakdown[field];
          if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw malformed();
          count += value;
          if (!Number.isSafeInteger(count)) throw malformed();
        }
        if (node.children !== undefined) {
          if (!Array.isArray(node.children)) throw malformed();
          pending.push(...node.children);
        }
      }
    }
  }
  return count;
}

/** Shared native profiler for ordered preparation's count-free PIT keepalive. */
export const measurePublicFilterIteratorSteps = iteratorSteps;

type OrdinaryPlan = SearchPlan & { sort: 'relevance' | 'name' | 'id' | 'collections' };
type OrdinaryCapture = OrdinaryPlan &
  Pick<
    Partial<PublicFilterConsumerCaptureInput>,
    'bookTypeList' | 'bookCharacterIndex' | 'filterDocument' | 'text' | 'pageSize'
  >;

/** The engine can stop at this ordered window. A Game genre or release year is
 * always checked again from the complete current selection before disclosure. */
function isNameOrderedCatalogueCapture(
  plan: Pick<SearchPlan, 'sort' | 'query' | 'boost' | 'overflowProperties'> &
    Pick<Partial<PublicFilterConsumerCaptureInput>, 'filterDocument'>,
): boolean {
  const filter = plan.filterDocument;
  if (plan.sort !== 'name' || !filter || plan.query !== undefined || plan.boost !== undefined) return false;
  if ('type' in filter) return !plan.overflowProperties?.length;
  if (!('and' in filter) || filter.and.length !== 2 || plan.overflowProperties?.length !== 1) return false;
  const [subject, criterion] = filter.and;
  if (!subject || !('type' in subject) || subject.type.in.length !== 1 || !criterion || !('statement' in criterion))
    return false;
  const clause = criterion.statement;
  if (clause.qualifiers || clause.property !== plan.overflowProperties[0]) return false;
  if (subject.type.in[0] === 'schema:VideoGame' && clause.property === 'schema:genre' && 'in' in clause)
    return !clause.inverse && !clause.concept && clause.in.length === 1 && routeOf(clause.in[0]!) !== null;
  return (
    subject.type.in[0] === 'wd:Q20631656' &&
    clause.property === 'schema:datePublished' &&
    'range' in clause &&
    isDeepStrictEqual(clause.range, { lte: 1999 })
  );
}

type NativePitPayload = {
  pit_id: string;
  _shards: { total: number; skipped: number };
  hits: {
    total: { value: number; relation: 'eq' | 'gte' };
    hits: {
      _id: string;
      _index: string;
      _source: { partition: number; security_revision: number };
      matched_queries?: string[];
      sort: (string | number | null)[];
    }[];
  };
};

function admitPitPayload(body: unknown, plan: OrdinaryPlan, physicalTarget: string): asserts body is NativePitPayload {
  const { prefix, generation } = targetParts(physicalTarget);
  assertCompleteSearch(body);
  admitSearchPayload(body, { ...plan, generation }, prefix);
  if (typeof body.pit_id !== 'string' || !body.pit_id.length)
    throw new SearchUnavailableError('Native consumer PIT response has no locator');
  // The shared validator checks generation-shaped names; PIT membership requires exact physical identity.
  const hits = record(body.hits) ? body.hits.hits : undefined;
  if (!Array.isArray(hits) || hits.some((hit) => !record(hit) || hit._index !== physicalTarget))
    throw new SearchUnavailableError('Native consumer PIT returned another physical index');
}

/**
 * Internal ordinary-sort engine execution, after custody has resolved the exact retained tuple.
 * This returns unapproved native candidates and a PROPOSED successor locator. The caller must
 * persist the exact execution/own rows, validate any renewal through custody and revalidate Source.
 * Prepared and phased rating execution require their retained native custody before composition.
 */
export async function queryPublicFilterConsumerPit(
  search: OpenSearch,
  retainedQueried: PublicFilterQueriedObservation,
  retainedPlan: OrdinaryCapture,
  context: PublicFilterConsumerContext,
  retainPit?: (pit: string) => Promise<void>,
  servingPage = false,
  scorePrimaries?: number,
): Promise<Readonly<{ result: SearchResult; successorPit: string; engineIteratorSteps: number | undefined }>> {
  const queried = structuredClone(retainedQueried);
  const plan = structuredClone(retainedPlan);
  if (queried.snapshot.kind !== 'pit' || 'facetPopulation' in plan)
    throw new TypeError('PIT execution requires a retained hit PIT');
  const { generation } = targetParts(queried.consumer.physicalTarget);
  if (plan.generation !== undefined && plan.generation !== generation)
    throw new TypeError('Retained plan generation does not match its physical target');
  const sort =
    plan.sort === 'relevance'
      ? [{ _score: 'desc' }, { id: 'asc' }]
      : plan.sort === 'name'
        ? [{ name_sort: 'asc' }, { id: 'asc' }]
        : plan.sort === 'collections'
          ? [{ public_collection_count: { order: 'desc', missing: 0 } }, { name_sort: 'asc' }, { id: 'asc' }]
          : [{ id: 'asc' }];
  const bands = plan.bookCharacterIndex && readBookCharacterSearch(plan.filterDocument);
  if (plan.bookCharacterIndex && !bands) throw new TypeError('Missing retained Book bands');
  // Name pages never publish a total. Keep the complete overflow nomination
  // and property dependencies, without counting overflows across the whole index.
  const orderedCatalogue = isNameOrderedCatalogueCapture(plan);
  const hasOverflow = !bands && !orderedCatalogue && (plan.overflowProperties?.length ?? 0) > 0;
  const boundedPage = plan.bookTypeList === true || orderedCatalogue || (!!bands && plan.sort === 'name');
  // Large Boolean profiles repeat the whole query tree per shard and refill.
  // The diagnostic transport can price that execution on the same PIT while
  // comparing every serving field, including overflow counts and the next PIT.
  const cataloguePage =
    servingPage &&
    plan.filterDocument &&
    preparedCataloguePlan({ ...plan, filterDocument: plan.filterDocument, text: plan.text })?.branching;
  const profile = !servingPage || (!boundedPage && !cataloguePage);
  const admittedFilter =
    plan.filter ??
    (plan.filterDocument && compileFilter(plan.filterDocument, { prefix: 'f', relationOverflow: true }).query);
  // Ordinary reads prune before sorting. Literal evidence reconciles the full signed batch
  // and names the positive and negative cases before the append assigns retained ordinals.
  const filter =
    bands && admittedFilter
      ? { bool: { filter: [admittedFilter, bookCharacterNomination(bands, scorePrimaries !== undefined)] } }
      : admittedFilter;
  const evidencePlan = plan.text
    ? compileMatchEvidence(compileText(plan.text, { field: 'search_text', prefix: 't' }))
    : undefined;
  const query =
    boundedPage && !evidencePlan && !plan.query && !plan.boost && filter
      ? filter
      : {
          bool: {
            must: evidencePlan?.query ?? plan.query ?? { match_all: {} },
            ...(filter === undefined ? {} : { filter }),
            ...(plan.boost === undefined
              ? {}
              : {
                  should: [
                    { term: { 'names.exact': { value: plan.boost, boost: 10 } } },
                    { match_phrase: { names: { query: plan.boost, boost: 3 } } },
                  ],
                }),
          },
        };
  const response = await search.request<unknown>(
    'POST',
    '/_search',
    {
      query,
      ...(evidencePlan && { highlight: evidencePlan.highlight }),
      pit: { id: queried.snapshot.pit },
      size: plan.size,
      sort,
      ...(plan.after === undefined ? {} : { search_after: plan.after }),
      // Type lists publish no total. A native threshold of one retains the internal
      // exact/lower-bound contract and lets the sorted collector stop at the page boundary.
      track_total_hits: boundedPage ? 1 : 10_000,
      ...(profile && { profile: true }),
      _source: ['partition', 'security_revision'],
      ...(hasOverflow
        ? { aggs: { overflow: { filter: { terms: { relation_facet_overflow: plan.overflowProperties } } } } }
        : {}),
    },
    {
      timeoutMs: remaining(context),
      ...(scorePrimaries !== undefined && { maxResponseBytes: PUBLIC_FILTER_PREPARATION_BYTE_LIMIT / 2 }),
      query: {
        allow_partial_search_results: false,
        ...(scorePrimaries !== undefined && { pre_filter_shard_size: scorePrimaries }),
        ...((boundedPage || cataloguePage) && {
          filter_path:
            'error,status,timed_out,terminated_early,_shards,pit_id,hits.total,hits.hits' +
            (hasOverflow ? ',aggregations.overflow' : '') +
            (profile ? ',profile' : ''),
        }),
      },
    },
  );
  const { status, body } = response;
  if (record(body) && typeof body.pit_id === 'string' && retainPit) await retainPit(body.pit_id);
  if (status !== 200) throw new SearchUnavailableError('Native consumer PIT query did not complete');
  admitPitPayload(body, plan, queried.consumer.physicalTarget);
  if (scorePrimaries !== undefined) requireScoreReader(body, queried.snapshot.pit, scorePrimaries);
  const evidence = evidencePlan ? readSubjectMatchEvidencePage(body.hits.hits, evidencePlan) : undefined;
  const result: SearchResult = {
    ...(plan.generation === undefined ? {} : { generation: plan.generation }),
    hits: body.hits.hits.map((hit, index) => ({
      id: hit._id,
      index: hit._index,
      partition: hit._source.partition,
      securityRevision: hit._source.security_revision,
      matched: hit.matched_queries ?? [],
      ...(evidence && { engineEvidence: evidence[index]! }),
      sort: hit.sort,
    })),
    total: {
      value: body.hits.total.value,
      relation: body.hits.total.relation === 'eq' ? 'exact' : 'lower_bound',
    },
    ...(hasOverflow ? { overflow: requireSearchOverflow(body) } : {}),
    ...(orderedCatalogue && plan.overflowProperties?.includes('schema:genre') && { overflow: true }),
  };
  return {
    result,
    successorPit: body.pit_id,
    engineIteratorSteps: profile ? iteratorSteps(body) : response.measuredIteratorSteps,
  };
}

/** Count-free, keyed native preparation on the same retained PIT and stored template.
 * The keys restrict work only; the enclosing Source definition still covers the WHOLE predicate/order.
 */
export async function queryScopeOrderedKeys(
  search: OpenSearch,
  queried: PublicFilterQueriedObservation,
  plan: SearchPlan & { sort: 'name' | 'collections' },
  keys: readonly string[],
  context: PublicFilterConsumerContext,
  retainPit: (pit: string) => Promise<void>,
): Promise<{ hits: SearchResult['hits']; engineIteratorSteps: number }> {
  if (queried.snapshot.kind !== 'pit' || keys.length < 1 || keys.length > 100 || new Set(keys).size !== keys.length)
    throw new RangeError('Ordered preparation needs a bounded native input window');
  for (const key of keys) subjectPartition(key);
  const { prefix, generation } = targetParts(queried.consumer.physicalTarget);
  if (plan.generation !== generation) throw new TypeError('Ordered preparation generation changed');
  const sort =
    plan.sort === 'name'
      ? [{ name_sort: { order: 'asc', missing: '_last' } }, { id: 'asc' }]
      : [
          { public_collection_count: { order: 'desc', missing: 0 } },
          { name_sort: { order: 'asc', missing: '_last' } },
          { id: 'asc' },
        ];
  const { status, body } = await search.request<unknown>(
    'POST',
    '/_search/template',
    {
      id: `${prefix}${SCOPE_HIT_TEMPLATE}`,
      params: {
        pit: { id: queried.snapshot.pit, keep_alive: '5m' },
        query: plan.query,
        has_query: plan.query !== undefined,
        filter: { bool: { filter: [{ ids: { values: keys } }, ...(plan.filter ? [plan.filter] : [])] } },
        has_filter: true,
        has_boost: false,
        sort,
        size: keys.length,
        has_after: false,
        has_overflow: !!plan.overflowProperties?.length,
        overflow_properties: plan.overflowProperties,
      },
    },
    { timeoutMs: remaining(context), query: { allow_partial_search_results: false } },
  );
  if (record(body) && typeof body.pit_id === 'string') await retainPit(body.pit_id);
  if (status !== 200) throw new SearchUnavailableError('Ordered Scope native query did not complete');
  assertCompleteSearch(body);
  const { after: _after, ...keyedPlan } = plan;
  admitHitPayload(body, { ...keyedPlan, size: keys.length }, prefix);
  if (!record(body.hits) || !Array.isArray(body.hits.hits) || typeof body.pit_id !== 'string' || !body.pit_id)
    throw new SearchUnavailableError('Ordered Scope native reply has no PIT');
  if (plan.overflowProperties?.length && requireSearchOverflow(body))
    throw new SearchUnavailableError('Ordered Scope native predicate needs complete overflow preparation');
  const hits = body.hits.hits.map((value: unknown) => {
    if (!record(value) || value._index !== queried.consumer.physicalTarget || !keys.includes(value._id as string))
      throw new SearchUnavailableError('Ordered Scope returned another native input or index');
    const source = value._source as { partition: number; security_revision: number };
    return {
      id: value._id as string,
      index: value._index as string,
      partition: source.partition,
      securityRevision: source.security_revision,
      matched: (value.matched_queries ?? []) as string[],
      sort: value.sort as (string | number | null)[],
    };
  });
  for (const hit of hits) validateScopeOrderedHit(plan.sort, hit, queried.consumer.physicalTarget);
  return { hits, engineIteratorSteps: iteratorSteps(body) };
}

/**
 * Internal sink stage only. The enclosing retained repair job supplies actual Source projections
 * and owns their dependency/frontier state; this function neither reads nor advances an ACK.
 * On ambiguity/conflict the job must recover from native/source evidence, never infer a winner.
 */
export async function applyPublicFilterConsumerActions(
  search: OpenSearch,
  retainedConsumer: PublicFilterConsumer,
  retainedActions: readonly IndexAction<SubjectDocument>[],
  requestContext: PublicFilterConsumerContext,
): Promise<void> {
  // Copy before the first await, including document bodies and external versions.
  const consumer = structuredClone(retainedConsumer);
  const actions = structuredClone(retainedActions);
  const context = { deadline: requestContext.deadline };
  targetParts(consumer.physicalTarget);
  if (!consumer.incarnation) throw new TypeError('Repair requires its retained physical incarnation');
  if (!Array.isArray(actions) || actions.length < 1 || actions.length > 1000)
    throw new RangeError('Repair writes require from 1 to 1000 actions');
  const ids = new Set<string>();
  for (const action of actions) {
    if (
      !record(action) ||
      (action.op !== 'index' && action.op !== 'delete') ||
      typeof action.id !== 'string' ||
      ids.has(action.id) ||
      typeof action.version !== 'bigint' ||
      action.version < 1n ||
      action.version > BigInt(Number.MAX_SAFE_INTEGER)
    )
      throw new TypeError('Repair requires unique routable actions with positive native versions');
    const partition = subjectPartition(action.id);
    if (
      action.op === 'index' &&
      (!record(action.document) || action.document.id !== action.id || action.document.partition !== partition)
    )
      throw new TypeError('Repair document does not match its native key');
    ids.add(action.id);
  }
  // Enforce the sink step's byte ceiling before any metadata, normalization or write I/O.
  const admitBytes = (batch: readonly IndexAction<SubjectDocument>[]) => {
    const bytes = bulkLines(consumer.physicalTarget, batch).reduce<number>((total, line) => {
      const serialized = JSON.stringify(line);
      if (serialized === undefined) throw new TypeError('Repair bulk must contain native JSON');
      return total + Buffer.byteLength(serialized) + 1;
    }, 0);
    if (bytes > 4 * 1024 * 1024) throw new RangeError('Repair bulk exceeds 4 MiB');
  };
  admitBytes(actions);

  const target = consumer.physicalTarget;
  if ((await readPublicFilterConsumerIncarnation(search, target, context)) !== consumer.incarnation)
    throw new SearchUnavailableError('Repair physical incarnation changed');
  // Existing name-key preparation and writer are shared with the indexer, not reimplemented.
  // Recompute the actual remaining deadline for each normalization and native bulk request.
  const bounded: OpenSearch = {
    request(method, path, body, options) {
      return search.request(method, path, body, { ...options, timeoutMs: remaining(context) });
    },
    bulk(lines, options) {
      return search.bulk(lines, { ...options, timeoutMs: remaining(context) });
    },
  };
  const prepared = await prepareBoundedSortKeys(bounded, target, actions);
  admitBytes(prepared);
  await writeIndexActions(bounded, target, prepared, { versionConflict: 'reject' });
  // A delete/create race must fail this attempt even if the name and every bulk item look valid.
  if ((await readPublicFilterConsumerIncarnation(search, target, context)) !== consumer.incarnation)
    throw new SearchUnavailableError('Repair physical incarnation changed');
}

import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { hasBookBindingSteps } from '../request/book-binding-steps.ts';
import {
  discardConnection,
  markQueryAccountedPool,
  withConnection,
  withBoundedCommandConnection,
} from '../database/pool.ts';
import { withBoundedReadLifetime, type NativeReadQueryConfig } from '../database/bounded-read-lifetime.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { bookPopulationGenericPlans, cleanBookPopulationStart } from '../semantic/index.ts';
import { advanceNativePublicFilterPreparation } from './native-bindings.ts';
import type {
  PublicCanonicalCaptureInput,
  PublicFilterConsumerOperations,
  PublicFilterConsumerOperationsFactory,
  PublicDiscoveryConsumerOperations,
  PublicFilterConsumerQuery,
  PublicFilterConsumerCapture,
  PublicFilterConsumerRefill,
  PublicFilterConsumerUnavailable,
  PublicFilterConsumerJob,
  PublicFilterConsumerStatus,
} from './public-filter-consumer-contract.ts';
import type {
  AssetClose,
  AssetCloseStage,
  CustodyRegistration,
  CustodyUse,
  CustodyCost,
  CustodyExecution,
  CustodyRankedPitGrant,
  PublicFilterCustody,
} from './public-filter-custody-contract.ts';
import {
  readPopulationProjection,
  readPopulationTerminals,
  type SubjectPopulationProjection,
  type PublicFilterPreparationSegmentEntry,
} from './public-filter-preparation-segment.ts';
import {
  createPublicFilterCustody,
  closeFencedBookLease,
  stepRetainedObservationErasure,
  retireServingPitClaim,
  cancelUndispatchedServingPitClaim,
  encodePublicFilterNativeState as encodeNative,
  decodePublicFilterNativeState as decodeNative,
  readPublicFilterRepairSettlement,
  readWithPublicationWriterRepair,
  type ComparedBookRepair,
  withDiscoveryRepairCustody,
  withPublicFilterRepairAllowance,
} from './public-filter-custody.ts';
import { publicFilterRegistrationIdentity } from './public-filter-registration.ts';
import type {
  RetainedRepairSettlement,
  RetainedRepairPage,
  RetainedSourceRepair,
} from './public-filter-custody-contract.ts';
import { publicFilterSourceOrigin } from './native-bindings.ts';
import { createRatedSubjectSource } from './rated-source.ts';
import { subjectListingSource } from '../library/listing-counts.ts';
import {
  createSearchWriterGuard,
  createDiscoveryRepairWriter,
  readPublicFilterRepairPhysicalTarget,
  readSearchWriterGenerationActions,
  repairWriterPosition,
  type PublicFilterRepairWriterReceipt,
} from './writer-guard.ts';
import {
  createDiscoveryProjection,
  nativeDiscoveryRegistry,
  readDiscoveryWriterPhysicalTarget,
} from './account-discovery.ts';
import { readCandidateAccounts } from './discovery-current.ts';
import { readOwnerCandidates, type DiscoveryOwnerCandidate } from './disclosure/owner-current.ts';
import { discoveryDocumentId } from './discovery-documents.ts';
import { discoveryAliasMatches, discoveryConsumer } from './generations.ts';
import { subjectConsumer } from './consumer-name.ts';
import { validatePublicSuggestionInput } from './public-suggestion-input.ts';
import { compilePublicSuggestion } from './public-suggestion-input.ts';
import {
  type DiscoveryConsumerCaptureInput,
  type DiscoveryConsumerQuery,
  type DiscoveryEngineHit,
  type DiscoveryEngineResult,
  type DiscoveryReadContext,
} from './discovery.ts';
import { compileDiscoveryConsumerCapture } from './discovery-filter.ts';
import { isBookFilterPopulationCapture } from './discovery-candidate-coverage.ts';
import { discoveryNameSort, discoveryNameSortFields, readProjectedDiscoveryHits } from './discovery-query.ts';
import { DISCOVERY_NAME_ROW_SOURCE_FIELDS, DISCOVERY_ROW_SOURCE_FIELDS } from './discovery-documents.ts';
import { retainFacetRepair, retainPublicClose } from './public-preparation-store.ts';

const emptyConsumerCost = (): CustodyCost => ({
  inputKeys: 0,
  candidates: 0,
  accessPoints: 0,
  dependencyPoints: 0,
  engineSearches: 0,
  engineIteratorSteps: 0,
  outputSlots: 0,
  resultWrites: 0,
  frontierWrites: 0,
  statements: 0,
  rows: 0,
  bytes: 0,
  engineRequests: 0,
});
type ConsumerMeter = { -readonly [K in keyof CustodyCost]: number };
class RolledBackBookPresentation extends Error {}

class ConsumerFailure extends Error {
  constructor(readonly reason: PublicFilterConsumerUnavailable['reason']) {
    super(reason);
  }
}
// Only a confirmed zero-row update proves that this caller's physical locator was never enrolled.
class LostWorkUpdate extends ConsumerFailure {
  constructor() {
    super('source_pending');
  }
}

const unpublishedPits = new WeakMap<PublicFilterQueriedObservation, () => void>();

/** The response owner alone can relinquish its freshly captured, unpublished first-page PIT. */
export function finishPublicFilterPit(original: PublicFilterQueriedObservation, published: boolean): void {
  const discard = unpublishedPits.get(original);
  if (!discard) return;
  unpublishedPits.delete(original);
  if (!published) discard();
}

class MixedOwnerPending extends ConsumerFailure {
  constructor() {
    super('source_pending');
  }
}
function bootstrapBinding(binding: PublicFilterSourceBinding): binding is PublicFilterSourceBootstrapBinding {
  return ['begin', 'adopt', 'abort', 'recover', 'repairPage', 'settle'].every(
    (key) => key in binding && typeof Reflect.get(binding, key) === 'function',
  );
}
// Preserve bigint/undefined and arbitrary owner strings without interpreting user JSON as an encoding tag.
function stateTree(value: unknown): unknown {
  if (value === undefined) return ['undefined'];
  if (typeof value === 'bigint') return ['bigint', String(value)];
  if (Array.isArray(value)) return ['array', value.map(stateTree)];
  if (record(value))
    return [
      'object',
      Object.keys(value)
        .sort()
        .map((key) => [key, stateTree(value[key])]),
    ];
  return ['value', value];
}
function stateValue(value: any): any {
  if (value[0] === 'undefined') return undefined;
  if (value[0] === 'bigint') return BigInt(value[1]);
  if (value[0] === 'array') return value[1].map(stateValue);
  if (value[0] === 'object')
    return Object.fromEntries(value[1].map(([key, child]: [string, unknown]) => [key, stateValue(child)]));
  if (value[0] !== 'value') throw new ConsumerFailure('observation_lost');
  return value[1];
}
const encodeState = (value: unknown) => JSON.stringify(stateTree(value));
const decodeState = <T>(value: string): T => stateValue(JSON.parse(value));
type RetainedWindow = Readonly<{
  /** Native Suggestions without sort tuples cannot seed an ordered refill. */
  continuation?: false;
  parent: string | null;
  consumed: number;
  before: readonly (string | number | null)[] | undefined;
  raw: readonly (SearchResult['hits'][number] | DiscoveryEngineHit)[];
  exhausted: boolean;
  keywordPruning?: BookKeywordPruning;
  shelfPruning?: BookShelfPruning;
  rounds: number;
  charged: number;
}>;
const transferServingPit = `WITH owned AS MATERIALIZED (
  SELECT c.partition_no,c.registration,c.bootstrap FROM search.public_filter_pit_claim c
  JOIN semantic.public_filter_bootstrap b USING(partition_no,bootstrap)
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(c.partition_no,c.registration)
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
  WHERE (c.partition_no,c.registration,c.bootstrap)=($1,$2,substring($4::text from 3)::uuid)
    AND c.state='retained' AND c.deadline>$9 AND c.consumer_work=$3 AND r.state='active' AND t.incarnation=$10 AND r.consumer=$11
    AND b.state='adopted' AND b.snapshot_kind='pit' AND b.queried=$5 AND b.coverage_publication IS NOT NULL
    AND b.publication_job IS NULL AND $4=$5 FOR UPDATE OF c
), moved AS (
  UPDATE search.public_filter_observation o SET consumer_work=$6,consumer_bootstrap=$4
  FROM owned c WHERE (o.partition_no,o.registration,o.observation)=(c.partition_no,c.registration,$5)
    AND o.state='open' AND o.consumer_work IS NULL AND o.queried=$7 AND o.covered=$8 AND o.expires_at>$9
  RETURNING c.bootstrap
) UPDATE search.public_filter_pit_claim c SET state='handed',consumer_work=NULL FROM moved
  WHERE (c.partition_no,c.bootstrap)=($1,moved.bootstrap) RETURNING c.bootstrap`;

function rankedBookCapture(plan: PublicCanonicalCaptureInput): boolean {
  return (
    !('representation' in plan) &&
    'sort' in plan &&
    plan.sort === 'relevance' &&
    plan.text?.kind === 'term' &&
    !plan.overflowProperties?.length &&
    hasPublicBookSearchShape({ filter: plan.filterDocument })
  );
}

function isPublishedBookDiscovery(plan: DiscoveryConsumerCaptureInput): boolean {
  if (plan.feedIntroductions) return false;
  return isBookViewRequest({
    representation: plan.representation,
    sort: plan.sort,
    ...(plan.filterDocument === undefined ? {} : { filter: plan.filterDocument }),
    ...(plan.text === undefined ? {} : { text: plan.text }),
    ...(plan.textField === undefined ? {} : { textField: plan.textField }),
    ...(plan.creditQualifiers === undefined ? {} : { creditQualifiers: plan.creditQualifiers }),
  });
}

function singlePublishedBookKeyword(filter: DiscoveryConsumerCaptureInput['filterDocument']) {
  if (!filter) return;
  let value: string | undefined;
  let wordCount: NumericFilterRange | undefined;
  // The published view has already admitted one positive tag leaf and one word-count leaf.
  for (const node of walkDiscoveryFilter(filter)) {
    if (!('statement' in node)) continue;
    const { statement } = node;
    if (statement.property === 'schema:keywords' && 'in' in statement && statement.in.length === 1)
      value = statement.in[0];
    if (statement.property === 'schema:wordCount' && 'range' in statement && statement.range.type === undefined)
      wordCount = statement.range;
  }
  if (value && routeOf(value) !== null && wordCount) return { value, wordCount };
}

function stockRankRoster(members: readonly StockBookRankMember[]) {
  const roster = members.map(({ id, deadline }) => ({ id, deadline }));
  if (
    roster.length >= STOCK_BOOK_RANK_GROUP_LIMIT ||
    new Set(roster.map(({ id }) => id)).size !== roster.length ||
    roster.some(
      ({ id, deadline }) =>
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) || !Number.isSafeInteger(deadline),
    )
  )
    throw new ConsumerFailure('observation_lost');
  return roster;
}

type ConsumerWork = {
  /** Only the opening of an ordinary Subject preparation may choose this producer. */
  scoredLiteral?: true;
  /** Identifies a Source-only build without any ordered Search hit projection. */
  facetPopulation?: string;
  independentPit?: true;
  /** The single-primary lease keeps the exact same native locator through every continuation. */
  fixedDiscoveryPit?: true;
  stockRankMembers?: readonly StockBookRankMember[];
  registration: CustodyRegistration;
  bootstrap: Omit<PublicSourceBootstrap, 'definition'>;
  queried: PublicFilterQueriedObservation | null;
  materializing: PublicFilterQueriedObservation | null;
  populationProjection?: SubjectPopulationProjection;
  /** Older in-flight generations keep their original replayable payload until they settle. */
  prepared?: (SearchResult['hits'][number] | DiscoveryEngineHit)[];
  preparedRows?: { original: string; terminal: string }[];
  projectionSource: PublicSourceRepair['source'] | null;
  after?: readonly (string | number | null)[];
  execution: string | null;
  frontier: string | null;
  repair: RetainedSourceRepair | null;
  repairPage: {
    repairs: readonly RetainedSourceRepair[];
    account?: RetainedRepairPage['account'];
    accountDone?: boolean;
    next: number;
    frontier: string | null;
    complete: boolean;
  } | null;
  records: PublicFilterProjectionRecord[];
  dispatch: Readonly<{ id: string; version: bigint; document: SubjectDocument; state: 'uncertain' | 'visible' }> | null;
  rounds: number;
  charged: number;
  adopted: boolean;
};
function encodeWork(work: ConsumerWork): string {
  return work.repair || work.repairPage?.repairs.length ? encodeStagedRepairWork(work) : encodeState(work);
}
function boundedWork(work: ConsumerWork): string {
  const encoded = encodeWork(work);
  if (Buffer.byteLength(encoded) > 1024 * 1024) throw new ConsumerFailure('dependency_unavailable');
  return encoded;
}
function decodeWork(encoded: string): ConsumerWork {
  try {
    return decodeNative<ConsumerWork>(encoded);
  } catch {
    throw new ConsumerFailure('observation_lost');
  }
}
function bootstrapRepair(
  partition: number,
  consumer: PublicFilterConsumer,
  bootstrap: string,
): PublicFilterConsumerJob {
  return { consumer, job: `${partition}:bootstrap:${encodeURIComponent(bootstrap)}` };
}
function retainedBootstrap(bootstrap: PublicSourceBootstrap): Omit<PublicSourceBootstrap, 'definition'> {
  return {
    id: bootstrap.id,
    consumer: bootstrap.consumer,
    snapshot: bootstrap.snapshot,
    covered: bootstrap.covered,
    ...(bootstrap.coveragePublication ? { coveragePublication: bootstrap.coveragePublication } : {}),
  };
}
function initialCaptureWork(
  registration: CustodyRegistration,
  bootstrap: ConsumerWork['bootstrap'],
  independent?: true,
): ConsumerWork {
  return {
    registration,
    bootstrap,
    ...(independent && { independentPit: true as const }),
    queried: null,
    materializing: null,
    projectionSource: null,
    execution: null,
    frontier: null,
    repair: null,
    repairPage: null,
    records: [],
    dispatch: null,
    rounds: 0,
    charged: 0,
    adopted: false,
  };
}

function rankedBookWorkParts(
  registration: CustodyRegistration,
  consumer: PublicFilterConsumer,
  claim: string,
): readonly [string, string] | undefined {
  // The selected publication is only known inside attachment. Give SQL a
  // single slot in the normal Search encoding for its canonical UUID.
  const publicationSlot = randomUUID();
  const template = boundedWork(
    initialCaptureWork(
      registration,
      {
        id: claim,
        consumer,
        snapshot: 'pit',
        covered: { observation: claim },
        coveragePublication: publicationSlot,
      },
      true,
    ),
  );
  const parts = template.split(publicationSlot);
  return parts.length === 2 ? [parts[0]!, parts[1]!] : undefined;
}

function isTextBookCapture(plan: PublicCanonicalCaptureInput, sort?: 'relevance'): boolean {
  return (
    !('representation' in plan) &&
    'sort' in plan &&
    plan.text !== undefined &&
    (sort === undefined ||
      (plan.sort === sort &&
        isBasicSearchText(plan.text) &&
        !plan.overflowProperties?.length &&
        plan.rating === undefined)) &&
    hasPublicBookSearchShape({ filter: plan.filterDocument })
  );
}
function locatorHome(locator: string): number {
  const matched = /^(0|[1-9][0-9]{0,3}):/.exec(locator);
  if (!matched || Number(matched[1]) > 4095) throw new ConsumerFailure('observation_lost');
  return Number(matched[1]);
}

type NativeGenerationInput = Readonly<{
  job: string;
  consumer: PublicFilterConsumer;
  capture: PublicFilterConsumerCaptureInput | DiscoveryConsumerCaptureInput;
  observation?: string;
  inputLimit: number;
  enrollmentOnly: boolean;
}>;
type NativeGenerationOutcome = (NativePublicFilterPublicationCompletion | PublicFilterConsumerUnavailable) &
  Readonly<{ advanced?: boolean; enrollmentAdvanced?: boolean }>;
const generationSources = new WeakMap<
  PublicDiscoveryConsumerOperations,
  (input: NativeGenerationInput, context: PublicFilterConsumerContext) => Promise<NativeGenerationOutcome>
>();

/** Advance the existing native preparation/repair owner; this grants no serving authority. */
export async function advanceNativeGenerationSource(
  config: Parameters<PublicFilterConsumerOperationsFactory>[0],
  input: NativeGenerationInput,
  context: PublicFilterConsumerContext,
) {
  context = { deadline: context.deadline };
  const operations = await createPublicFilterConsumerOperations(config);
  try {
    return await withRequestDeadline(context.deadline, () => generationSources.get(operations)!(input, context));
  } finally {
    await operations.close();
  }
}

/** Native Source and Search custody are injected; construction performs no Source or engine I/O. */
export const createPublicFilterConsumerOperations: PublicFilterConsumerOperationsFactory = async (config) => {
  if (!config.pool || !config.source || !config.binding || typeof config.clock !== 'function' || !config.search)
    throw new TypeError('Consumer requires its injected native owners');
  const nativeMeaning = nativePublicFilterMeaning(config.meaning);
  const meaning = nativeMeaning ?? freeze(structuredClone(config.meaning));
  if (!nativeMeaning && !hasExactPublicFilterMeaning(meaning))
    throw new TypeError('Consumer requires an exact accepted meaning');
  const target = config.physicalTarget;
  if (!/^[a-z0-9][a-z0-9-]{0,95}$/.test(target)) throw new TypeError('Consumer requires a physical target');
  const binding = config.binding;
  const custody = createPublicFilterCustody(config.pool, binding);
  const pending = new Set<Promise<unknown>>();
  const requiredTerms = config.search.bookRankTerms && createRequiredBookTerms(config.search);
  const owned = new Map<
    string,
    Readonly<{ queried: PublicFilterQueriedObservation; context: PublicFilterConsumerContext; m: Meter }>
  >();
  let closed = false;
  let closing: Promise<void> | undefined;
  let claimRetirement: Promise<void> | undefined;
  const track = <T>(context: PublicFilterConsumerContext, run: () => Promise<T>): Promise<T> => {
    if (closed) return Promise.reject(new ConsumerFailure('observation_lost'));
    const operation = withRequestDeadline(context.deadline, run);
    pending.add(operation);
    void operation.finally(() => pending.delete(operation)).catch(() => {});
    return operation;
  };
  function meter(
    context: PublicFilterConsumerContext,
    maintenance = config.discoveryPreparation === 'repair',
    offeredInputs = PUBLIC_FILTER_PREPARATION_INPUT_LIMIT,
    enrollmentOnly = config.discoveryPreparation === 'enrollment',
  ) {
    context = { deadline: context.deadline };
    const inputLimit = Math.min(offeredInputs, PUBLIC_FILTER_PREPARATION_INPUT_LIMIT);
    const cost: ConsumerMeter = emptyConsumerCost();
    let preparationInputKeys = 0;
    let fundedStatements = 0;
    const add = (next: PublicFilterCost) => {
      for (const key of Object.keys(cost) as (keyof ConsumerMeter)[]) {
        const value = Reflect.get(next, key) ?? 0;
        if (!Number.isSafeInteger(value) || value < 0) throw new ConsumerFailure('dependency_unavailable');
        cost[key] += value;
      }
    };
    const check = () => {
      if (!Number.isSafeInteger(context.deadline) || context.deadline <= Date.now())
        throw new ConsumerFailure('deadline');
      const inputs = Math.max(maintenance ? cost.inputKeys : cost.candidates, preparationInputKeys);
      if (publicFilterBudgetExceeded(cost, inputs, inputLimit)) throw new ConsumerFailure('source_pending');
    };
    const fundSql = (query: string, values: unknown[] | (() => unknown[]) = []) => {
      check();
      cost.statements++;
      const baseBytes = cost.bytes + Buffer.byteLength(query);
      let parameters = typeof values === 'function' ? values() : values;
      // Native page work retains this very statement's reservation. Its encoded
      // byte counter is itself part of the request, so settle the finite decimal
      // length before dispatch instead of saving a snapshot from the prior call.
      for (let attempt = 0; ; attempt++) {
        const bytes = baseBytes + treeByteLength(parameters, 'value');
        if (typeof values !== 'function' || bytes === cost.bytes) {
          cost.bytes = bytes;
          break;
        }
        if (attempt === 8) throw new ConsumerFailure('dependency_unavailable');
        cost.bytes = bytes;
        parameters = values();
      }
      check();
      fundedStatements++;
      return parameters;
    };
    const sql = async <T extends import('pg').QueryResultRow>(
      query: string | Readonly<{ name: string; text: string }>,
      values: unknown[] | (() => unknown[]) = [],
      countedRows = false,
      joined?: PoolClient,
    ) => {
      const text = typeof query === 'string' ? query : query.text;
      const parameters = fundSql(text, values);
      const request: import('pg').QueryConfig & { query_timeout: number } = {
        ...(typeof query === 'string' ? {} : { name: query.name }),
        text,
        values: parameters,
        query_timeout: remaining(context),
      };
      const accountReply = (result: import('pg').QueryResult<T>) => {
        if (!countedRows) cost.rows += result.rows.length;
        cost.bytes += treeByteLength(result.rows, 'value');
        check();
        return result;
      };
      if (joined) return accountReply(await joined.query<T>(request));
      const client = await connect((db) => async (query, values) => accountReply(await db.query<T>(query, values)));
      try {
        return await client.query<T>(request);
      } finally {
        client.release();
      }
    };
    const unavailable = (reason: PublicFilterConsumerUnavailable['reason']): PublicFilterConsumerUnavailable => ({
      status: 'unavailable',
      reason,
      cost,
    });
    const take = <T extends { cost: PublicFilterCost }>(result: T): T => {
      add(result.cost);
      check();
      return result;
    };
    const takePreparation = <T extends { cost: PublicFilterCost }>(
      result: T,
      attachedRankCost?: PublicFilterCost,
    ): T => {
      add(result.cost);
      preparationInputKeys += result.cost.inputKeys;
      if (attachedRankCost) add(attachedRankCost);
      check();
      return result;
    };
    const native: OpenSearch = {
      async request(method, path, body, options) {
        check();
        cost.engineRequests++;
        cost.bytes += treeByteLength(body, 'value');
        if (path.endsWith('/_search') || path.endsWith('/_search/template')) cost.engineSearches++;
        const result = await config.search.request(method, path, body, { ...options, timeoutMs: remaining(context) });
        cost.bytes += treeByteLength(result.body, 'value');
        // Physical keyed repair readbacks have no public query profile. Charge their actual shards;
        // the retained PIT path separately charges its native profile iterator work.
        if (path !== '/_search' && path.endsWith('/_search')) {
          const shards = (result.body as { _shards?: { total?: number } })._shards?.total;
          if (Number.isSafeInteger(shards) && shards! > 0) cost.engineIteratorSteps += shards!;
        }
        check();
        return result as any;
      },
      ...(config.search.bulkRaw
        ? {
            async bulkRaw<T>(body: string, options?: Parameters<NonNullable<OpenSearch['bulkRaw']>>[1]): Promise<T> {
              check();
              cost.engineRequests++;
              cost.bytes += Buffer.byteLength(body);
              const result = await config.search.bulkRaw!<T>(body, { ...options, timeoutMs: remaining(context) });
              cost.bytes += treeByteLength(result, 'value');
              check();
              return result;
            },
          }
        : {}),
      async bulk(lines, options) {
        check();
        cost.engineRequests++;
        cost.bytes += treeByteLength(lines, 'value');
        const result = await config.search.bulk(lines, { ...options, timeoutMs: remaining(context) });
        cost.bytes += treeByteLength(result, 'value');
        check();
        return result as any;
      },
    };
    const rollback = (query: string | NativeReadQueryConfig) =>
      /^\s*ROLLBACK(?:\s+(?:WORK|TRANSACTION))?\s*;?\s*$/i.test(typeof query === 'string' ? query : query.text);
    const reserveQuery = (query: string | NativeReadQueryConfig, values?: unknown[]): NativeReadQueryConfig => {
      const text = typeof query === 'string' ? query : query.text;
      const cleanup = rollback(query);
      if (!cleanup) check();
      const parameters = values ?? (typeof query === 'string' ? [] : (query.values ?? []));
      cost.statements++;
      cost.bytes += Buffer.byteLength(text) + treeByteLength(parameters, 'value');
      const timeout = remaining(context);
      const supplied = typeof query === 'string' ? undefined : query.query_timeout;
      return {
        ...(typeof query === 'string' ? {} : query),
        text,
        values: parameters,
        query_timeout: supplied !== undefined && supplied > 0 ? Math.min(supplied, timeout) : timeout,
      };
    };
    const wrapQuery =
      (db: Pick<Pool, 'query'>, reserved = false) =>
      async (query: string | NativeReadQueryConfig, values?: unknown[]) => {
        const request = reserved ? (query as NativeReadQueryConfig) : reserveQuery(query, values);
        const result = await db.query(request);
        cost.rows += result.rows.length;
        cost.bytes += treeByteLength(result.rows, 'value');
        if (/\b(INSERT|UPDATE|DELETE)\b/.test(request.text)) cost.resultWrites += result.rowCount ?? 0;
        if (!rollback(request)) check();
        return result;
      };
    const lifetimeOptions = {
      deadlineError: () => new ConsumerFailure('deadline'),
      mapError: (error: unknown) => (Date.now() >= context.deadline ? new ConsumerFailure('deadline') : error),
      isUncertainSettledQueryError: () => true,
    };
    const queryMethod = (
      run: (query: string | NativeReadQueryConfig, values?: unknown[]) => Promise<import('pg').QueryResult>,
    ): Pool['query'] =>
      ((query: string | NativeReadQueryConfig, valuesOrCallback?: unknown, callbackArgument?: unknown) => {
        const callback = typeof valuesOrCallback === 'function' ? valuesOrCallback : callbackArgument;
        const completion = run(query, Array.isArray(valuesOrCallback) ? valuesOrCallback : undefined);
        if (typeof callback !== 'function') return completion;
        void completion.then(
          (result) => Reflect.apply(callback, undefined, [null, result]),
          (error: unknown) => Reflect.apply(callback, undefined, [error]),
        );
        return undefined;
      }) as Pool['query'];
    async function connect(observeQuery = wrapQuery): Promise<PoolClient> {
      check();
      return new Promise<PoolClient>((resolve, reject) => {
        let physical: PoolClient | undefined;
        let metered: PoolClient;
        let released = false;
        let retired = false;
        let uncertainty: Error | undefined;
        let unfinished = false;
        let attempted = false;
        let activeQueries = 0;
        let finish!: () => void;
        const returned = new Promise<void>((resolve) => {
          finish = resolve;
        });
        const discard = (_client: PoolClient, error: Error) => {
          uncertainty ??= error;
          discardConnection(physical!, uncertainty);
        };
        const operation = withBoundedReadLifetime(
          (work) =>
            // Keep physical checkout/discard custody on the original Pool. Native
            // callers still own their BEGIN/COMMIT/ROLLBACK and session locks.
            withConnection(config.pool, async (raw) => {
              physical = raw;
              metered = Object.create(raw) as PoolClient;
              // Account the native completion even if its caller has already timed out.
              const observedQuery = observeQuery(raw);
              metered.query = (async (query: string | NativeReadQueryConfig, values?: unknown[]) => {
                if (released || retired) throw new ConsumerFailure('deadline');
                if (uncertainty) throw uncertainty;
                remaining(context);
                const statement = typeof query === 'string' ? query : query.text;
                const terminal = /^\s*(COMMIT|END|ROLLBACK|ABORT)(?:\s+(?:WORK|TRANSACTION))?\s*;?\s*$/i.exec(
                  statement,
                );
                const expected = terminal ? (/^(COMMIT|END)$/i.test(terminal[1]!) ? 'COMMIT' : 'ROLLBACK') : undefined;
                // A terminal command is uncertain until its exact native reply. In
                // particular, COMMIT in an aborted transaction replies ROLLBACK.
                if (/^\s*(BEGIN|START\s+TRANSACTION|COMMIT|END|ROLLBACK|ABORT)\b/i.test(statement)) unfinished = true;
                attempted = true;
                const result = await observedQuery(query, values);
                if (expected) {
                  if (result.command !== expected) {
                    const error = new ConsumerFailure('source_pending');
                    discard(raw, error);
                    throw error;
                  }
                  unfinished = false;
                } else if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(result.command)) {
                  // Chained transactions and savepoint rollback are not evidence
                  // that the session is safe to return to the Pool.
                  unfinished = true;
                }
                return result;
              }) as PoolClient['query'];
              try {
                return await work(metered);
              } catch (error) {
                if (attempted) discard(raw, error instanceof Error ? error : new Error(String(error)));
                throw error;
              } finally {
                if (unfinished || activeQueries > 0) discard(raw, new ConsumerFailure('source_pending'));
                retired = true;
                // Physical custody ends here even when the native owner resumes
                // later. Its retained client can no longer submit cleanup or work.
                finish();
              }
            }),
          discard,
          context.deadline,
          async (bounded) => {
            const client = Object.create(bounded) as PoolClient;
            client.query = queryMethod(async (query, values) => {
              if (released || retired) throw new ConsumerFailure('deadline');
              if (Date.now() >= context.deadline) throw new ConsumerFailure('deadline');
              if (uncertainty) throw uncertainty;
              activeQueries++;
              try {
                return await bounded.query(query, values);
              } finally {
                activeQueries--;
              }
            });
            client.release = (error) => {
              if (released) return;
              released = true;
              if (error || unfinished || activeQueries > 0)
                discard(client, error instanceof Error ? error : new Error('Consumer connection became uncertain'));
              finish();
            };
            resolve(client);
            await returned;
          },
          lifetimeOptions,
        );
        // A late checkout has never run caller SQL. The original owner releases it cleanly.
        void operation.catch(reject);
      });
    }
    const pool = new Proxy(config.pool, {
      get(db, key) {
        if (key === 'query')
          return queryMethod(async (query, values) => {
            const request = reserveQuery(query, values);
            const client = await connect((connection) => wrapQuery(connection, true));
            try {
              return await client.query(request);
            } finally {
              client.release();
            }
          });
        if (key === 'connect')
          return (callback?: Parameters<Pool['connect']>[0]) => {
            const completion = connect();
            if (!callback) return completion;
            void completion.then(
              (client) => callback(null as never, client, client.release),
              (error: Error) => callback(error, undefined as never, undefined as never),
            );
            return undefined;
          };
        const value = Reflect.get(db, key);
        return typeof value === 'function' ? value.bind(db) : value;
      },
    });
    markQueryAccountedPool(pool);
    return {
      cost,
      add,
      check,
      fundSql,
      get fundedStatements() {
        return fundedStatements;
      },
      async submitControls(text: string, values: unknown[], receive: (rows: ControlRow[]) => void) {
        const client = await connect((db) => async (query, parameters) => {
          const result = await db.query(query, parameters);
          receive(result.rows);
          return result;
        });
        try {
          await client.query({ text, values });
        } finally {
          client.release();
        }
      },
      sql,
      observeClient: (client: PoolClient) => ({ ...transactionQueries(client), query: queryMethod(wrapQuery(client)) }),
      unavailable,
      take,
      takePreparation,
      matchLiteralInputs(definition: PublicFilterCost, registration: PublicFilterCost) {
        // First matched the paid definition and registration instead of reading
        // both again during recovery. Count only those lookup inputs once.
        // A cold resolution or a registration retry grants no additional room.
        preparationInputKeys += Math.min(12, definition.inputKeys) + Math.min(8, registration.inputKeys);
      },
      native,
      pool,
      inputLimit,
      maintenance,
      enrollmentOnly,
      enrollmentAdvanced: false,
      suggestionEnrollment: false,
    };
  }
  type Meter = ReturnType<typeof meter>;
  function own(queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext, m: Meter) {
    owned.set(queried.snapshot.observation, { queried, context: Object.freeze({ deadline: context.deadline }), m });
  }
  async function closeExact(
    q: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    abortSource: boolean,
    release?: CustodyUse,
    m?: Meter,
    retireBookSource?: true,
    committedFence?: true,
    assetClose?: AssetClose,
  ) {
    const result = await custody.closeObservation(
      q,
      config.search,
      { deadline: context.deadline },
      release,
      retireBookSource,
      committedFence,
      assetClose,
    );
    m?.add(result.cost);
    if (result.status !== 'closed') throw new ConsumerFailure('observation_lost');
    owned.delete(q.snapshot.observation);
    if (abortSource && bootstrapBinding(binding) && result.consumerWork && !result.sourceRetired) {
      assetClose?.stage?.('source');
      const aborted = await binding.abort({ bootstrap: decodeWork(result.consumerWork).bootstrap.id }, context);
      m?.add(aborted.cost);
      return aborted.status === 'aborted';
    }
    return result.sourceRetired === true;
  }

  const undelivered = new Map<string, { q: PublicFilterQueriedObservation; abortSource: boolean }>();
  let drainingUndelivered = false;
  function retireUndelivered(q: PublicFilterQueriedObservation, abortSource: boolean): void {
    undelivered.set(q.snapshot.observation, { q, abortSource });
    if (drainingUndelivered) return;
    drainingUndelivered = true;
    const drain = (async () => {
      try {
        for (const [id, entry] of undelivered) {
          undelivered.delete(id);
          const current = owned.get(id)?.queried ?? entry.q;
          // Native deletion owns a separate deadline. It cannot advance or renew a serving observation.
          const context = { deadline: Date.now() + 2000 };
          try {
            await withRequestDeadline(context.deadline, () => closeExact(current, context, entry.abortSource));
          } catch {
            // The exact native locator remains durable for subsequent owner cleanup.
          }
        }
      } finally {
        drainingUndelivered = false;
      }
    })();
    pending.add(drain);
    void drain.finally(() => pending.delete(drain)).catch(() => {});
  }
  function markUnpublishedIndependentPit(q: PublicFilterQueriedObservation): void {
    unpublishedPits.set(q, () => retireUndelivered(q, true));
  }

  async function releaseUse(use: CustodyUse, context: PublicFilterConsumerContext, m: Meter) {
    const released = m.take(await custody.release(use, context));
    if (released.status !== 'released')
      throw new ConsumerFailure(released.reason === 'deadline' ? 'deadline' : 'source_pending');
  }
  type WindowCompletion = Readonly<{
    execution: string;
    payload: string;
    window: string;
    raw: number;
    unused: number;
    exhausted: boolean;
  }>;
  type FirstWindowClaim = Readonly<{ registration: string; bootstrap: string; previous: string; encoded: string }>;
  type DeferredBookContinuation = Readonly<{
    completion: WindowCompletion;
    continuation: Readonly<{ work: ConsumerWork; previous: string; encoded: string }>;
  }>;
  type DeferredBookWindow =
    | Readonly<{ completion: WindowCompletion; claim: FirstWindowClaim }>
    | DeferredBookContinuation;
  type FirstBookReservation = Readonly<{ execution: string; size: number; encoded: string; registration: string }>;
  type Page = {
    context: PublicFilterConsumerContext;
    observeRank?: ObserveBookRank;
    ownsCapture: boolean;
    assetPit?: string;
    predecessor?: PublicFilterConsumer;
    bookBinding?: boolean;
    bookRankCut?: 'strict' | 'scoped';
    bookRankPlan?: DiscoveryConsumerCaptureInput;
    bookRankRequestCapture?: string;
    bookRankContinuation?: true;
    /** Known private reference to reconcile if resumed START's commit reply is lost. */
    unconfirmedContinuation?: CustodyUse;
    continuationNotClaimed?: true;
    observationClosedOnFailure?: boolean;
    firstBookHandoff?: Readonly<{ transfer: FreshPitTransfer; previous: string }>;
    firstBookReservation?: FirstBookReservation;
    capturedCut?: Pick<PublicSourceBootstrap, 'definition' | 'covered' | 'bookPopulation' | 'bookRequest'> & {
      queried: PublicFilterQueriedObservation;
      adoptedWork?: string;
    };
    /** One opening only. Work is a comparison operand, never a substitute for enrollment. */
    literalDelivery?: {
      queried: PublicFilterQueriedObservation;
      expectedWork: string;
      cut: Pick<PublicSourceBootstrap, 'definition' | 'covered' | 'bookPopulation' | 'bookRequest'>;
    };
    completedBookWindow?: Readonly<{ execution: string; window: string; work: string }>;
    deferredBookWindow?: DeferredBookWindow;
    stockRank?: import('./discovery-service.ts').BookRankWindowCursor;
    keywordPruning?: BookKeywordPruning;
    shelfPruning?: BookShelfPruning;
    captureWitness?: PublicFilterCaptureWitness;
    bookPopulation?: string;
    bookCut?: Pick<PublicSourceBootstrap, 'definition' | 'covered' | 'bookPopulation' | 'bookRequest'>;
    m: Meter;
    id: string | null;
    queried: PublicFilterQueriedObservation | null;
    start: PrivacyReductionStart | null;
    tail: string | null;
    rounds: number;
    charged: number;
    roleClient?: PoolClient;
    finalPrefix?: { execution: string; consumed: number };
    ownerFinals: (() => Promise<void>)[];
    titleWorkCandidates?: TitleWorkCandidates;
    resumePageCandidates?: TitleWorkCandidates;
    failed: boolean;
    finished: boolean;
    disposed: boolean;
    busy: boolean;
    use: CustodyUse | null;
    bookCloseFence?: CustodyUse;
    bookCloseLease?: Exclude<Awaited<ReturnType<typeof retainPublicClose>>, { status: 'changed' }>;
  };
  const captures = new WeakMap<Extract<PublicFilterConsumerCapture, { status: 'captured' }>, Page>();
  function newPage(context: PublicFilterConsumerContext, ownsCapture = false): Page {
    return {
      context,
      ownsCapture,
      m: meter(context),
      id: null,
      queried: null,
      start: null,
      tail: null,
      rounds: 0,
      charged: 0,
      ownerFinals: [],
      failed: false,
      finished: false,
      disposed: false,
      busy: false,
      use: null,
    };
  }
  // Native page metadata/control work uses the original consumer meter. Reserve
  // misses, locks, FK checks and attempted writes before submitting each statement.
  function reservePageWork(page: Pick<Page, 'm'>, footprint: { points: number; keys: number; writes: number }) {
    page.m.cost.dependencyPoints += footprint.points;
    page.m.cost.inputKeys += footprint.keys;
    page.m.cost.rows += footprint.points;
    page.m.cost.frontierWrites += footprint.writes;
    page.m.check();
  }
  async function pageSql<T extends import('pg').QueryResultRow>(
    page: Pick<Page, 'm' | 'roleClient'>,
    footprint: { points: number; keys: number; writes: number },
    statement: string | Readonly<{ name: string; text: string }>,
    values: () => unknown[],
    client = page.roleClient,
  ) {
    reservePageWork(page, footprint);
    // The returned row is the same keyed control already reserved above.
    // Keep this true even at the result-side budget check and on lost receipts.
    return page.m.sql<T>(statement, values, true, client);
  }
  const stockKeywordPoint = { points: 6, keys: 8, writes: 0 };
  async function bookTopicBasis(page: Page, target: string) {
    const identity = prepareDirectIdentitySubjectScope(target);
    const row = (
      await pageSql<Parameters<typeof identity.decode>[0]>(
        page,
        stockKeywordPoint,
        { name: 'semantic_identity_subject_scope_point_v1', text: identity.text },
        () => identity.values,
      )
    ).rows[0];
    if (!row) return;
    const scope = identity.decode(row);
    if (scope.state === 'singleton') return scope.basis;
  }
  function groupControl(
    page: Page,
    phase: ControlPhase,
    observation: string,
    id: string,
    footprint: { points: number; keys: number; writes: number } | null,
    values: () => unknown[],
  ) {
    const meter = page.m;
    return (
      (page.bookPopulation || (page.bookBinding && ['claim', 'savePit', 'transfer'].includes(phase))) &&
      composedBookControl({
        phase,
        observation,
        id,
        page: phase === 'plan' ? id : page.id,
        pool: config.pool,
        deadline: page.context.deadline,
        fund(text) {
          if (footprint) reservePageWork(page, footprint);
          return meter.fundSql(text, values);
        },
        submit: meter.submitControls,
        receive(rows) {
          if (!footprint) meter.cost.rows += rows.length;
          meter.cost.bytes += treeByteLength(rows, 'value');
          meter.check();
        },
      })
    );
  }
  async function pageControl(
    page: Page,
    phase: ControlPhase,
    observation: string,
    id: string,
    footprint: { points: number; keys: number; writes: number },
    values: () => unknown[],
    client?: PoolClient,
  ) {
    const grouped = !client && groupControl(page, phase, observation, id, footprint, values);
    const row = grouped
      ? await grouped
      : (await pageSql<ControlRow>(page, footprint, singlePageControls[phase], values, client)).rows[0];
    if (row?.id !== id) throw new ConsumerFailure('observation_lost');
    return row;
  }
  function canCommitPopulationRole(page: Page) {
    return (
      !page.bookPopulation &&
      !page.bookBinding &&
      !hasBookBindingSteps() &&
      publicFilterSourceOrigin(config.source)?.pool === config.pool
    );
  }
  async function commitPopulationRole(page: Page, run: () => Promise<void>) {
    return canCommitPopulationRole(page) ? commitPageTransaction(page, 'READ COMMITTED', run) : run();
  }
  async function commitPageTransaction<T>(
    page: Page,
    isolation: 'READ COMMITTED' | 'REPEATABLE READ',
    run: () => Promise<T>,
    options: {
      afterCommit?: (client: PoolClient) => Promise<void>;
      genericPlans?: boolean;
    } = {},
  ): Promise<T> {
    return withBoundedCommandConnection(
      config.pool,
      page.context.deadline,
      async (client) => {
        const begin = `BEGIN ISOLATION LEVEL ${isolation}`;
        if (options.genericPlans) {
          // Keep both command charges while sending the parameter-free setup together.
          page.m.fundSql(begin);
          page.m.fundSql(bookPopulationGenericPlans);
          const result = await client.query(`${begin}; ${bookPopulationGenericPlans}`);
          if (
            !Array.isArray(result) ||
            result.length !== 2 ||
            result[0]?.command !== 'BEGIN' ||
            result[1]?.command !== 'SET'
          )
            throw new ConsumerFailure('source_pending');
          for (const { rows } of result) page.m.cost.bytes += treeByteLength(rows, 'value');
          page.m.check();
        } else await page.m.sql(begin, [], true, client);
        // Reserve the boundary before the first role write. The bounded connection
        // rolls back or discards the session on loss of the native result.
        page.m.fundSql('COMMIT', []);
        page.roleClient = client;
        let value: T;
        try {
          value = await withPublicFilterRoleClient(
            page.context,
            config.pool,
            client,
            run,
            isolation,
            options.genericPlans,
          );
          const result = await client.query('COMMIT');
          if (result.command !== 'COMMIT') throw new ConsumerFailure('source_pending');
          page.m.cost.bytes += treeByteLength(result.rows, 'value');
          page.m.check();
        } catch (error) {
          if (error instanceof BookCardPresentationStale) {
            page.m.fundSql('ROLLBACK', []);
            const rolledBack = await client.query('ROLLBACK');
            if (rolledBack.command !== 'ROLLBACK') throw new ConsumerFailure('observation_lost');
            throw new RolledBackBookPresentation();
          }
          throw error;
        } finally {
          delete page.roleClient;
        }
        if (options.afterCommit) await options.afterCommit(client);
        return value;
      },
      { isUncertainSettledQueryError: () => true },
    );
  }
  function planPage(
    page: Page,
    id: string,
    use: CustodyUse,
    ceiling: number,
    prefix?: PublicFilterConsumerRefill,
    previous: string | null = null,
    continuationWork?: string,
  ) {
    const plan = (client?: PoolClient) =>
      pageControl(
        page,
        'plan',
        use.observation,
        id,
        { points: 8, keys: 18, writes: 1 },
        () => pagePlanValues(page, id, use, ceiling, prefix, previous),
        client,
      );
    // Transactional Book enrollment already holds this lock through START.
    if (continuationWork === undefined || page.unconfirmedContinuation) return plan();
    const lockAndPlan = async () => {
      // A competing page can finish between enrollment and plan. Compare the exact
      // work under lock, then let plan see committed active pages in a new snapshot.
      const parent = prefix?.finishedParent;
      const catalogue = parent?.kind === 'catalogue' || parent?.kind === 'suggestion';
      const resume = catalogue ? catalogueResume : literalResume;
      const locked =
        prefix && parent
          ? await pageSql(
              page,
              { points: 4, keys: 8, writes: 0 },
              {
                name: catalogue ? 'search_lock_catalogue_continuation_v1' : 'search_lock_literal_continuation_v1',
                text: resume.sql,
              },
              () =>
                nativeQueryValues(resume, {
                  home: locatorHome(use.observation),
                  observation: use.observation,
                  work: continuationWork,
                  execution: prefix.execution,
                  consumed: prefix.consumed,
                  candidates: parent.candidates,
                  rounds: parent.rounds,
                  ceiling,
                }),
            )
          : await pageSql(
              page,
              { points: 1, keys: 2, writes: 0 },
              {
                name: 'search_lock_mixed_continuation_v1',
                text: `SELECT 1 FROM search.public_filter_observation
                     WHERE (partition_no,observation)=($1,$2) AND state='open' AND consumer_work=$3 FOR UPDATE`,
              },
              () => [locatorHome(use.observation), use.observation, continuationWork],
            );
      if (locked.rowCount !== 1) throw new ConsumerFailure('observation_lost');
      return plan(page.roleClient);
    };
    return page.roleClient ? lockAndPlan() : commitPageTransaction(page, 'READ COMMITTED', lockAndPlan);
  }
  function pagePlanValues(
    page: Page,
    id: string,
    use: CustodyUse,
    ceiling: number,
    prefix?: PublicFilterConsumerRefill,
    previous: string | null = null,
  ) {
    return [
      locatorHome(use.observation),
      use.observation,
      id,
      use.token,
      Date.now(),
      page.context.deadline,
      prefix?.execution ?? null,
      prefix?.consumed ?? 0,
      previous,
      ceiling,
      encodePageWork(page.m.cost),
    ];
  }
  async function beginPage(
    page: Page,
    q: PublicFilterQueriedObservation,
    use: CustodyUse,
    prefix: PublicFilterConsumerRefill | undefined,
    previous: string | null,
    ceiling: number,
    restoredCursor: boolean,
    continuationWork: string | undefined,
    firstWindow?: Readonly<{
      reserve: (client: PoolClient) => Promise<string>;
      confirm?: (client: PoolClient) => Promise<void>;
    }>,
  ) {
    if (
      page.queried &&
      (page.queried.snapshot.observation !== q.snapshot.observation ||
        !isDeepStrictEqual(page.queried.consumer, q.consumer))
    )
      throw new ConsumerFailure('observation_lost');
    if (page.id !== null) {
      if (!page.start || page.tail !== (prefix?.execution ?? null) || (!prefix && !isDeepStrictEqual(page.queried, q)))
        throw new ConsumerFailure('observation_lost');
      return;
    }
    const id = randomUUID();
    const start = async () => {
      try {
        await planPage(page, id, use, ceiling, prefix, previous, continuationWork);
      } catch (error) {
        if (continuationWork !== undefined && error instanceof ConsumerFailure && error.reason === 'observation_lost')
          page.continuationNotClaimed = true;
        throw error;
      }
      page.id = id;
      page.queried = q;
      page.use = use;
      const observed = await observe(q, null, undefined, page.m, page.context, page, restoredCursor);
      if (!observationIsDisclosableFromUnknown(observed)) throw new ConsumerFailure('source_pending');
      page.start = observed.start;
    };
    if (!firstWindow) return commitPopulationRole(page, start);
    if (!canCommitPopulationRole(page)) throw new ConsumerFailure('observation_lost');
    if (page.roleClient) {
      await start();
      return firstWindow.reserve(page.roleClient);
    }
    return commitPageTransaction(
      page,
      'READ COMMITTED',
      async () => {
        await start();
        return firstWindow.reserve(page.roleClient!);
      },
      firstWindow.confirm ? { afterCommit: firstWindow.confirm } : undefined,
    );
  }
  async function startHandedOffPage(
    page: Page,
    use: CustodyUse,
    q: PublicFilterQueriedObservation,
    ceiling: number,
    handoff:
      | NonNullable<Page['firstBookHandoff']>
      | Readonly<{ client: PoolClient; start: FreshPitBookAdoption['start'] }>,
    adopted: string,
    firstWindow?: Readonly<{ execution: string; size: number; work: ConsumerWork }>,
  ) {
    const id = randomUUID();
    const plan = () => planPage(page, id, use, ceiling);
    const sourceStart = async () => {
      if ('client' in handoff) {
        reservePageWork(page, { points: 8, keys: 18, writes: 1 });
        // Preserve the PLAN reservation encoded in the new page's initial work.
        const values = page.m.fundSql(singlePageControls.plan.text, () => pagePlanValues(page, id, use, ceiling));
        return handoff.start(q, page.context, { reference: use.token, ceiling, work: values[10] as string });
      }
      const moved = await handoff.transfer(q, handoff.previous, adopted, {
        context: page.context,
        async plan(cost) {
          page.m.takePreparation({ cost });
          page.m.cost.frontierWrites += 2;
          await plan();
        },
      });
      if (!('transferred' in moved) || !moved.transferred || !moved.started) {
        page.m.takePreparation(moved);
        throw new ConsumerFailure('source_pending');
      }
      return moved.started;
    };
    const start = () =>
      withPublicFilterCoverageStart(page.context, id, async () => {
        const observed = page.m.take(await sourceStart());
        if (
          observed.status !== 'observed' ||
          observed.coverage !== 'all_native_homes' ||
          !observed.routingComplete ||
          !observationIsDisclosableFromUnknown(observed) ||
          observed.start.observation !== `population:${id}`
        )
          throw new ConsumerFailure('source_pending');
        if (!firstWindow) return { start: observed.start };
        page.id = id;
        page.queried = q;
        page.start = observed.start;
        const reserved = await reservePage(
          page,
          use,
          firstWindow.execution,
          undefined,
          firstWindow.size,
          firstWindow.work,
          adopted,
          true,
          page.roleClient,
        );
        return { start: observed.start, reserved };
      });
    let started: Awaited<ReturnType<typeof start>>;
    if ('client' in handoff) {
      page.roleClient = handoff.client;
      try {
        started = await withPublicFilterRoleClient(page.context, config.pool, handoff.client, start, 'READ COMMITTED');
      } finally {
        delete page.roleClient;
      }
    } else started = await commitPageTransaction(page, 'REPEATABLE READ', start);
    page.id = id;
    page.queried = q;
    page.start = started.start;
    return started.reserved;
  }
  async function reservePage(
    page: Page,
    use: CustodyUse,
    execution: string,
    prefix: PublicFilterConsumerRefill | undefined,
    size: number,
    work: ConsumerWork,
    previous: string,
    engine: boolean,
    client?: PoolClient,
  ) {
    work.rounds = page.rounds + 1;
    work.charged = page.charged + size;
    const encoded = boundedWork(work);
    const reserved = await pageControl(
      page,
      'reserve',
      use.observation,
      page.id!,
      engine ? { points: 13, keys: 31, writes: 4 } : { points: 9, keys: 23, writes: 3 },
      () => [
        locatorHome(use.observation),
        page.id,
        use.observation,
        use.token,
        Date.now(),
        execution,
        prefix?.execution ?? null,
        prefix?.consumed ?? 0,
        size,
        encodeNative({ id: execution, start: page.start!, ownRows: [] }),
        encodePageWork(page.m.cost),
        previous,
        encoded,
        work.bootstrap.id,
        work.rounds,
        work.charged,
        engine,
      ],
      client,
    );
    if (reserved.rounds === undefined || reserved.charged === undefined) throw new ConsumerFailure('observation_lost');
    page.rounds = reserved.rounds;
    page.charged = reserved.charged;
    return encoded;
  }
  function completionValues(
    page: Page,
    completion: WindowCompletion,
    work: string,
    claim?: FirstWindowClaim,
    deferWork = false,
  ) {
    return [
      locatorHome(page.queried!.snapshot.observation),
      page.id,
      completion.execution,
      completion.payload,
      completion.window,
      completion.unused,
      work,
      completion.raw,
      ...(claim
        ? [claim.registration, claim.bootstrap, claim.previous, deferWork ? null : claim.encoded, Date.now()]
        : []),
    ];
  }
  function completedPage(page: Page, completion: WindowCompletion) {
    page.tail = completion.execution;
    page.charged -= completion.unused;
    delete page.deferredBookWindow;
  }
  async function completePage(page: Page, completion: WindowCompletion, firstWindow?: FirstWindowClaim) {
    const completed = await pageControl(
      page,
      firstWindow ? 'completeFirstWindow' : 'complete',
      page.queried!.snapshot.observation,
      page.id!,
      firstWindow ? { points: 7, keys: 15, writes: 4 } : { points: 4, keys: 8, writes: 2 },
      () => completionValues(page, completion, encodePageWork(page.m.cost), firstWindow),
    );
    completedPage(page, completion);
    // A missing claim or stale work cannot undo the completed, paid execution or grant a continuation.
    if (firstWindow && !completed.saved) throw new ConsumerFailure('source_pending');
  }
  async function writeBookContinuation(
    page: Page,
    window: DeferredBookContinuation,
    measured: Pick<Page, 'm' | 'roleClient'> = page,
    encodeCost = () => encodePageWork(measured.m.cost),
  ) {
    const {
      completion,
      continuation: { work, previous, encoded },
    } = window;
    const completed = (
      await pageSql<ControlRow & { owner_busy: boolean }>(
        measured,
        { points: 7, keys: 14, writes: 3 },
        completeBookContinuationWindow,
        () => [
          ...completionValues(page, completion, encodeCost()),
          page.queried!.snapshot.observation,
          previous,
          encoded,
          work.bootstrap.id,
        ],
      )
    ).rows[0];
    if (completed?.id !== page.id) throw new ConsumerFailure('observation_lost');
    return completed;
  }
  async function completeBookContinuation(
    page: Page,
    completion: WindowCompletion,
    work: ConsumerWork,
    previous: string,
    defer = false,
  ) {
    const before = { ...page.m.cost };
    const fundedBefore = page.m.fundedStatements;
    try {
      const encoded = boundedWork(work);
      const window = { completion, continuation: { work, previous, encoded } };
      if (defer) {
        page.deferredBookWindow = window;
        return encoded;
      }
      const completed = await writeBookContinuation(page, window);
      if (completed.owner_busy) {
        // Complete the paid child before the ordinary save can wait for the observation.
        await completePage(page, completion);
        return await save(work, previous, false, page.m, page, 'saveWindow');
      }
      completedPage(page, completion);
      // A stale work pointer still leaves the paid result complete.
      if (!completed.saved) throw new LostWorkUpdate();
      return encoded;
    } catch (error) {
      // Keep the paid result when the larger statement cannot be funded.
      if (page.tail !== completion.execution) {
        // The exact pending child is a one-shot completion CAS, including after a lost reply.
        if (page.m.fundedStatements === fundedBefore) Object.assign(page.m.cost, before);
        await completePage(page, completion).catch(() => {});
      }
      throw error;
    }
  }
  async function completeDeferredBookWindow(page: Page) {
    const window = page.deferredBookWindow;
    if (!window) return;
    if ('claim' in window) await completePage(page, window.completion, window.claim);
    else
      await completeBookContinuation(page, window.completion, window.continuation.work, window.continuation.previous);
  }
  async function abandonDeferredBookWindow(page: Page, window: DeferredBookWindow) {
    const q = page.queried!;
    const context = { deadline: Date.now() + 2000 };
    const cleanup = { m: meter(context, true) };
    const work = () => {
      const cost = { ...page.m.cost };
      for (const key of Object.keys(cost) as (keyof ConsumerMeter)[]) cost[key] += cleanup.m.cost[key];
      return encodePageWork(cost);
    };
    // The known engine result may drain after the serving deadline. The exact pending
    // child is still the CAS, and a completion receipt cannot authorize a response here.
    try {
      const claim = 'claim' in window ? window.claim : undefined;
      const settled =
        'continuation' in window
          ? await writeBookContinuation(page, window, cleanup, work).catch(() => undefined)
          : undefined;
      if (!settled || settled.owner_busy)
        await pageSql(
          cleanup,
          claim ? { points: 7, keys: 15, writes: 4 } : { points: 4, keys: 8, writes: 2 },
          claim ? singlePageControls.completeFirstWindow : singlePageControls.complete,
          () => completionValues(page, window.completion, work(), claim),
        );
      await pageSql(
        cleanup,
        { points: 1, keys: 2, writes: 1 },
        `UPDATE search.public_filter_coverage_page SET state='failed',revision=revision+1,work=$3
         WHERE (partition_no,id)=($1,$2) AND state IN ('open','sealed') RETURNING id`,
        () => [locatorHome(q.snapshot.observation), page.id, work()],
      );
      if (claim) {
        // Require the Source retirement receipt before skipping the outer close.
        page.observationClosedOnFailure = await closeExact(q, context, true, page.use ?? undefined, cleanup.m, true);
        page.use = null;
      }
    } finally {
      if (page.use) {
        try {
          await releaseUse(page.use, context, cleanup.m);
        } finally {
          page.use = null;
        }
      }
    }
  }
  function matchesDiscoveryKinds(kinds: readonly string[]) {
    return (
      !!config.registry &&
      isDeepStrictEqual([...kinds].sort(), config.registry.entries.map((entry) => entry.kind).sort())
    );
  }
  async function mixedGeneration(m: Meter) {
    if (!config.registry) throw new ConsumerFailure('dependency_unavailable');
    const match = /^(.*)discovery-g([1-9][0-9]*)$/.exec(target);
    if (!match) throw new ConsumerFailure('dependency_unavailable');
    const [, prefix, generation] = match;
    const row = (
      await m.sql<{ kinds: string[]; index_uuid: string | null; incarnation: string; state: string }>(
        `SELECT kinds,index_uuid,incarnation::text,state FROM search.discovery_generation
       WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND
         (state IN ('ready','active','retiring') OR ($3 AND state IN ('populating','replaying','reconciling')))`,
        [prefix, generation, Boolean(config.discoveryPreparation)],
      )
    ).rows[0];
    if (!row?.index_uuid || !matchesDiscoveryKinds(row.kinds)) throw new ConsumerFailure('dependency_unavailable');
    if (
      !(await discoveryPhysicalTargetMatches(
        m.native,
        { prefix: prefix!, generation: Number(generation), uuid: row.index_uuid, incarnation: row.incarnation },
        'canonical',
      ))
    )
      throw new ConsumerFailure('incarnation_changed');
    return row.state;
  }
  async function readBookTargetBinding(
    scope: NonNullable<typeof config.discoveryTarget>,
    m: Meter,
    requireCanonical: boolean,
    client?: PoolClient,
    originalObservation?: string,
  ) {
    const bound = await m.sql<{ kinds?: string[] }>(
      `SELECT ${requireCanonical ? 'g.kinds' : '1'} ${bookTargetBinding('($1,$2,$3,$4::uuid,$5)')}${
        originalObservation === undefined
          ? ''
          : ` AND EXISTS (
            SELECT FROM semantic.public_filter_bootstrap request
            JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(request.partition_no,$6)
              AND o.observation=o.consumer_bootstrap
            WHERE (request.partition_no,request.bootstrap)=(0,substr($6,3)::uuid)
              AND request.queried=o.observation AND request.book_request_capture IS NOT NULL
              AND (o.registration,request.read_definition,request.coverage_publication)=(b.registration,b.definition,b.bootstrap)
          )`
      }`,
      [
        scope.prefix,
        scope.generation,
        scope.uuid,
        scope.incarnation,
        meaning.digest,
        ...(originalObservation === undefined ? [] : [originalObservation]),
      ],
      false,
      client,
    );
    if (bound.rowCount !== 1) throw new ConsumerFailure('incarnation_changed');
    if (requireCanonical) {
      const kinds = bound.rows[0]?.kinds;
      if (!kinds || !matchesDiscoveryKinds(kinds)) throw new ConsumerFailure('dependency_unavailable');
    }
  }
  async function qualifyCurrentBookTarget(scope: NonNullable<typeof config.discoveryTarget>, m: Meter) {
    await readBookTargetBinding(scope, m, false);
    if (!(await discoveryPhysicalTargetMatches(m.native, scope))) throw new ConsumerFailure('incarnation_changed');
  }
  async function confirmBookFirstWindow(
    scope: NonNullable<typeof config.discoveryTarget>,
    page: Page,
    q: PublicFilterQueriedObservation,
    use: CustodyUse,
    execution: string,
    options?: { client?: PoolClient; initialKeyword?: string | undefined },
  ) {
    requirePhysicalBinding(q);
    const keyword = options?.initialKeyword;
    const identity = keyword ? prepareDirectIdentitySubjectScope(keyword) : undefined;
    const values: unknown[] = [
      scope.prefix,
      scope.generation,
      scope.uuid,
      scope.incarnation,
      meaning.digest,
      page.id,
      q.snapshot.observation,
      use.token,
      execution,
      encodeNative(q),
    ];
    let statement = bookReservedWindowDispatch;
    if (identity) {
      reservePageWork(page, stockKeywordPoint);
      const point = appendSql(values, identity.text, identity.values);
      statement = {
        name: 'search_book_reserved_window_keyword_dispatch_v1',
        text: `SELECT dispatch.*,
          CASE WHEN dispatch.reserved THEN (SELECT row_to_json(proof) FROM (${point}) proof) END AS keyword
          FROM (${bookReservedWindowDispatch.text}) dispatch`,
      };
    }
    // Reservation can wait on a lock. Recheck the exact attempt and its live lease after commit.
    const dispatch = await pageSql<{
      kinds: string[];
      reserved: boolean;
      keyword?: Parameters<ReturnType<typeof prepareDirectIdentitySubjectScope>['decode']>[0] | null;
    }>(page, { points: 5, keys: 7, writes: 0 }, statement, () => values, options?.client);
    const permitted = dispatch.rows[0];
    if (!permitted) throw new ConsumerFailure('incarnation_changed');
    if (!permitted.reserved) throw new ConsumerFailure('observation_lost');
    if (!matchesDiscoveryKinds(permitted.kinds)) throw new ConsumerFailure('dependency_unavailable');
    if (keyword && identity && permitted.keyword) {
      const observed = identity.decode(permitted.keyword);
      if (observed.state === 'singleton') page.keywordPruning = { keyword, basis: observed.basis };
    }
  }
  function requirePhysicalBinding(q: PublicFilterQueriedObservation) {
    if (q.consumer.physicalTarget !== target || q.consumer.meaningDigest !== meaning.digest)
      throw new ConsumerFailure('incarnation_changed');
    const scope = config.discoveryTarget;
    if (
      scope &&
      (target !== discoveryIndexName(scope.prefix, scope.generation) || q.consumer.incarnation !== scope.uuid)
    )
      throw new ConsumerFailure('incarnation_changed');
    return scope;
  }
  async function physical(
    q: PublicFilterQueriedObservation,
    m: Meter,
    context: PublicFilterConsumerContext,
    bookCheck: 'current' | 'rank' | 'seal' = 'current',
    servingPage = false,
  ) {
    const scope = requirePhysicalBinding(q);
    if (scope) {
      if (config.discoveryPreparation === 'repair') {
        const writer = await readDiscoveryWriterPhysicalTarget(m.pool, m.native, target);
        if (writer.allocation !== scope.incarnation || writer.incarnation !== scope.uuid)
          throw new ConsumerFailure('incarnation_changed');
      } else if (config.discoveryBookView) {
        if (bookCheck !== 'current') {
          // Rank reservation checks the publication after commit. The native
          // page seal owns its separate Book view and active release check.
          m.check();
          // Every member keeps its original logical work limit. Only the transport is shared.
          m.cost.engineRequests++;
          const observed = await observeBookPhysicalTarget(config.search, scope, bookCheck, context.deadline).catch(
            (error: unknown) => {
              m.check();
              throw error;
            },
          );
          m.cost.bytes += observed.bytes;
          m.check();
          if (!observed.matches) throw new ConsumerFailure('incarnation_changed');
        } else await qualifyCurrentBookTarget(scope, m);
      } else if (servingPage && !config.discoveryPreparation && q.snapshot.kind === 'pit') {
        if (!(await currentDiscoveryAliasMatches(m.native, scope))) throw new ConsumerFailure('incarnation_changed');
      } else if (!(await discoveryAliasMatches(m.native, scope))) throw new ConsumerFailure('incarnation_changed');
      m.check();
      return;
    }
    if ((await readCalendarPhysicalIndexUuid(m.native, target)) !== q.consumer.incarnation)
      throw new ConsumerFailure('incarnation_changed');
    m.check();
  }
  async function load(
    job: PublicFilterConsumerJob,
    m: Meter,
    page?: Page,
    enrolledWork?: string | null,
  ): Promise<{ work: ConsumerWork; encoded: string; registration: boolean }> {
    if (job.consumer.physicalTarget !== target) throw new ConsumerFailure('registration_missing');
    const home = locatorHome(job.job);
    const bootstrapPrefix = `${home}:bootstrap:`;
    if (job.job.startsWith(bootstrapPrefix)) {
      const bootstrap = decodeURIComponent(job.job.slice(bootstrapPrefix.length));
      const row = (
        await m.sql<{ consumer_work: string; registration: boolean }>(
          `SELECT consumer_work,false AS registration
        FROM search.public_filter_observation WHERE partition_no=$1 AND consumer_bootstrap=$2 AND state='open' AND consumer_work IS NOT NULL
        UNION ALL SELECT consumer_work,true AS registration FROM search.public_filter_registration
        WHERE partition_no=$1 AND consumer_bootstrap=$2 AND state='active' AND consumer_work IS NOT NULL
        UNION ALL SELECT consumer_work,true AS registration FROM search.public_filter_pit_claim
        WHERE partition_no=$1 AND bootstrap=$3 AND state IN ('new','opening','retained') AND consumer_work IS NOT NULL LIMIT 1`,
          [
            home,
            bootstrap,
            /^0:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(bootstrap) ? bootstrap.slice(2) : null,
          ],
        )
      ).rows[0];
      if (!row?.consumer_work) throw new ConsumerFailure('observation_lost');
      const work = decodeWork(row.consumer_work);
      if (work.bootstrap.id !== bootstrap || !isDeepStrictEqual(work.bootstrap.consumer, job.consumer))
        throw new ConsumerFailure('registration_missing');
      return { work, encoded: row.consumer_work, registration: row.registration };
    }
    const registration = false;
    const grouped =
      enrolledWork === undefined && page && groupControl(page, 'load', job.job, job.job, null, () => [home, job.job]);
    const row =
      enrolledWork !== undefined
        ? { consumer_work: enrolledWork }
        : grouped
          ? await grouped
          : (
              await m.sql<{ consumer_work: string | null }>(
                "SELECT consumer_work FROM search.public_filter_observation WHERE (partition_no,observation)=($1,$2) AND state='open'",
                [home, job.job],
              )
            ).rows[0];
    if (!row?.consumer_work) throw new ConsumerFailure('observation_lost');
    const work = decodeWork(row.consumer_work);
    if (!isDeepStrictEqual(work.bootstrap.consumer, job.consumer)) throw new ConsumerFailure('registration_missing');
    return { work, encoded: row.consumer_work, registration };
  }
  async function save(
    work: ConsumerWork,
    old: string | null,
    registration: boolean,
    m: Meter,
    page?: Page,
    phase?: 'claim' | 'savePit' | 'saveWindow',
  ) {
    const firstWindow = !registration && work.independentPit && phase === 'saveWindow';
    if (firstWindow) delete work.independentPit;
    const encoded = boundedWork(work);
    const q = work.queried ?? work.materializing;
    const values = [
      work.registration.partition,
      registration ? work.registration.id : q!.snapshot.observation,
      encoded,
      old,
      work.bootstrap.id,
    ];
    if (registration && work.independentPit) {
      const saved = await m.sql(
        `UPDATE search.public_filter_pit_claim SET consumer_work=$3
         WHERE (partition_no,registration,bootstrap)=($1,$2,$5) AND consumer_work IS NOT DISTINCT FROM $4
           AND state IN ('new','opening','retained') AND deadline>$6 RETURNING bootstrap`,
        [work.registration.partition, work.registration.id, encoded, old, work.bootstrap.id.slice(2), Date.now()],
      );
      if (saved.rowCount !== 1) throw new ConsumerFailure('source_pending');
      m.cost.frontierWrites++;
      return encoded;
    }
    const observation = q?.snapshot.observation;
    if (firstWindow) {
      // No continuation can escape before this actual retained execution and its
      // durable window. Until then a crashed transfer stays independently reclaimable.
      const saved = await m.sql(
        {
          name: 'search_complete_first_pit_window_v2',
          text: `WITH owned AS MATERIALIZED (
           SELECT c.partition_no,c.bootstrap,c.registration FROM search.public_filter_pit_claim c
           WHERE (c.partition_no,c.registration,c.bootstrap)=($1,$2,substring($5::text from 3)::uuid)
             AND c.state='handed' AND c.deadline>$7 FOR UPDATE
         ), complete AS (
           UPDATE search.public_filter_observation o SET consumer_work=$3
           FROM owned c,search.public_filter_execution e
           WHERE (o.partition_no,o.registration,o.observation)=(c.partition_no,c.registration,$5)
             AND o.consumer_work=$4 AND o.consumer_bootstrap=$5 AND o.state='open'
             AND (e.partition_no,e.observation,e.id)=(o.partition_no,o.observation,$6)
             AND e.consumer_window IS NOT NULL AND (e.page_id IS NULL OR e.page_status='complete')
           RETURNING c.partition_no,c.bootstrap
         ), released AS (
           DELETE FROM search.public_filter_pit_claim c USING complete w
           WHERE (c.partition_no,c.bootstrap)=(w.partition_no,w.bootstrap) AND c.member_until IS NULL
           RETURNING c.bootstrap
         ), scheduled AS (
           UPDATE search.public_filter_pit_claim c SET deadline=c.member_until,retry_after=c.member_until
           FROM complete w WHERE (c.partition_no,c.bootstrap)=(w.partition_no,w.bootstrap)
             AND c.member_until IS NOT NULL AND c.home_published_at IS NULL
           RETURNING c.bootstrap
         ) SELECT bootstrap FROM released UNION ALL SELECT bootstrap FROM scheduled`,
        },
        [
          work.registration.partition,
          work.registration.id,
          encoded,
          old,
          work.bootstrap.id,
          work.execution,
          Date.now(),
        ],
      );
      if (saved.rowCount !== 1) throw new ConsumerFailure('source_pending');
      m.cost.frontierWrites += 2;
      return encoded;
    }
    const grouped =
      page &&
      phase &&
      groupControl(
        page,
        phase,
        registration ? work.registration.id : observation!,
        registration ? work.registration.id : observation!,
        null,
        () => values,
      );
    if (grouped) {
      if (!(await grouped)) throw new LostWorkUpdate();
    } else {
      const result = await m.sql(
        registration
          ? `UPDATE search.public_filter_registration SET consumer_work=$3,consumer_bootstrap=$5
             WHERE (partition_no,id)=($1,$2) AND consumer_work IS NOT DISTINCT FROM $4
               AND (consumer_bootstrap IS NULL OR consumer_bootstrap=$5) AND state='active' RETURNING id`
          : "UPDATE search.public_filter_observation SET consumer_work=$3,consumer_bootstrap=$5 WHERE (partition_no,observation)=($1,$2) AND consumer_work IS NOT DISTINCT FROM $4 AND state='open' RETURNING observation",
        values,
      );
      if (result.rowCount !== 1) throw new LostWorkUpdate();
    }
    m.cost.frontierWrites++;
    // The saved enrollment lets the next worker recover the open PIT even
    // when a later step on this delivery fails.
    if (registration && config.discoveryPreparation === 'repair' && q) owned.delete(q.snapshot.observation);
    return encoded;
  }
  function failure(error: unknown, m: Meter): PublicFilterConsumerUnavailable {
    if (error instanceof ConsumerFailure) return m.unavailable(error.reason);
    if (error instanceof PublicFilterRepairSourceError)
      return m.unavailable(error.reason === 'deadline' ? 'deadline' : 'source_pending');
    if (error instanceof SearchUnavailableError) return m.unavailable('dependency_unavailable');
    throw error;
  }
  async function join(
    q: PublicFilterQueriedObservation,
    execution: string | undefined,
    m: Meter,
    context: PublicFilterConsumerContext,
    restorePage?: 'subject' | 'mixed',
    mixedCoveragePage = restorePage === 'mixed',
  ) {
    const restored = restorePage === 'subject' ? await restoreBookPageCut(binding, q, context) : undefined;
    const result =
      restored ??
      (await binding.join(
        {
          queried: q,
          ...(execution === undefined ? {} : { execution }),
          ...(mixedCoveragePage ? { mixedCoveragePage: true } : {}),
        },
        context,
      ));
    // Opening a cursor page restores its original cut instead of capturing a new one.
    // Only that first lookup contributes its measured native preparation inputs.
    const joined = restorePage && execution === undefined ? m.takePreparation(result) : m.take(result);
    if (joined.status !== 'joined')
      throw new ConsumerFailure(joined.reason === 'deadline' ? 'deadline' : 'source_pending');
    if (
      !isDeepStrictEqual(joined.queried, q) ||
      joined.definition.meaning.digest !== meaning.digest ||
      (execution !== undefined && joined.execution?.id !== execution)
    )
      throw new ConsumerFailure('observation_lost');
    return joined;
  }
  async function observe(
    q: PublicFilterQueriedObservation,
    start: PrivacyReductionStart | null,
    execution: string | undefined,
    m: Meter,
    context: PublicFilterConsumerContext,
    page?: Page,
    restoringPopulation = false,
  ) {
    const request =
      start === null
        ? { kind: 'population' as const, queried: q, start, context }
        : { kind: 'population' as const, queried: q, start, execution: execution!, context };
    // A separately restored page or status reopens its native population.
    // Only that original lookup contributes preparation inputs. A live page
    // keeps its existing candidate allowance through refill and FINAL.
    const charge = restoringPopulation ? m.takePreparation : m.take;
    const pageObservation =
      page?.id && (start === null || !page.bookRankPlan)
        ? bookPageObservation(config.source, page.bookPopulation, page.id, request, charge)
        : undefined;
    const read = () => config.source.readPrivacyReductionHeads(request);
    const observed = pageObservation
      ? await pageObservation
      : charge(await (page?.id && start === null ? withPublicFilterCoverageStart(context, page.id, read) : read()));
    if (observed.status !== 'observed') throw new ConsumerFailure('source_pending');
    if (observed.coverage !== 'all_native_homes' || !observed.routingComplete)
      throw new ConsumerFailure('routing_incomplete');
    return observed;
  }
  async function finishPreparationBuild(
    work: ConsumerWork,
    q: PublicFilterQueriedObservation,
    m: Meter,
    context: PublicFilterConsumerContext,
    publication?: Readonly<{ job: string; settled?: boolean }>,
  ): Promise<'complete' | 'pending' | 'verifying'> {
    if (q.snapshot.kind !== 'prepared') return 'complete';
    if (q.snapshot.build !== work.bootstrap.id) throw new ConsumerFailure('observation_lost');
    const found = m.take(
      await custody.readPreparationFrontier(
        { registration: work.registration, build: q.snapshot.build, generation: q.snapshot.generation },
        context,
      ),
    );
    if (found.status !== 'found') throw new ConsumerFailure('observation_lost');
    const frontier = found.frontier;
    if (Boolean(frontier.literal) !== Boolean(work.scoredLiteral)) throw new ConsumerFailure('observation_lost');
    if (frontier.state === 'facet' || work.facetPopulation !== undefined) {
      if (frontier.state !== 'facet' || !work.facetPopulation || publication)
        throw new ConsumerFailure('observation_lost');
      return 'complete';
    }
    // In-flight observations from the array-backed generation remain readable
    // under their original custody reader and erasure contract.
    if (frontier.state === 'legacy') return 'complete';
    // A publication restart may revisit the original proof after its payload started
    // draining. The verified Source tuple is reusable, and this build stays unavailable to readers.
    if (publication?.settled && frontier.state === 'erasing')
      return frontier.populationVerified === false ? 'pending' : 'complete';
    if (frontier.state === 'complete') return frontier.rawExhausted ? 'complete' : 'pending';
    if (frontier.state !== 'building' || !frontier.rawExhausted) return 'pending';
    const completed = m.take(
      await custody.completePreparationBuild(
        {
          queried: q,
          rawCount: frontier.rawCount,
          outputCount: frontier.outputCount,
          ...(publication ? { populationJob: publication.job } : {}),
        },
        context,
      ),
    );
    if (completed.status !== 'complete' && completed.status !== 'verifying')
      throw new ConsumerFailure('observation_lost');
    return completed.status;
  }
  async function finishPublicationBuild(
    completion: Extract<NativePublicFilterPublicationCompletion, { status: 'complete' }>,
    work: ConsumerWork,
    m: Meter,
    context: PublicFilterConsumerContext,
    settled = false,
  ): Promise<NativeGenerationOutcome> {
    const { publication } = completion;
    const build = await finishPreparationBuild(work, publication.queried, m, context, {
      job: publication.job,
      settled,
    });
    if (build === 'complete') return { ...completion, cost: m.cost };
    return {
      status: 'pending',
      publication,
      reason: 'owner_unavailable',
      advanced: build === 'verifying',
      cost: m.cost,
    };
  }
  async function ownRows(
    hits: readonly SearchResult['hits'][number][],
    m: Meter,
    context: PublicFilterConsumerContext,
    identitiesOnly = false,
    population?: { work: ConsumerWork; rawCount: number; priorTerminals: readonly string[] },
  ) {
    const rows: { original: string; terminal: string }[] = [];
    const accepted: number[] = [];
    const terminals = new Set(population?.priorTerminals);
    // Reserve time to commit the exact checked prefix of a private population window.
    const sourceContext = population ? { deadline: context.deadline - 2000 } : context;
    const readIdentities = identitiesOnly ? config.source.readPublicFilterSubjectIdentities : undefined;
    const subjects = readIdentities ? [...new Set(hits.map((hit) => hit.id))] : [];
    const remaining = m.inputLimit - m.cost.inputKeys;
    if (subjects.length > remaining) throw new ConsumerFailure('source_pending');
    let bySubject: Map<string, BookIdentityRow> | undefined;
    // An unfiltered generation has already reconciled the projected bodies. Its
    // prepared segment retains only the five identity witnesses checked below.
    // Finish a signed multi-page projection in its original order. A redirect,
    // pending owner or incomplete batch keeps the ordinary projection path.
    if (
      population &&
      !population.work.populationProjection &&
      config.source.readPublicFilterSubjectIdentities &&
      hits.length &&
      remaining > hits.length + PUBLIC_FILTER_PREPARATION_INPUT_RESERVE &&
      sourceContext.deadline > Date.now()
    ) {
      const originals = [...new Set(hits.map(({ id }) => id))];
      const result = m.take(
        await config.source.readPublicFilterSubjectIdentities({
          subjects: originals,
          meaning,
          context: sourceContext,
          inputLimit: originals.length,
          requireVisibleOriginals: true,
        }),
      );
      if (result.status === 'observed') {
        const identities = new Map(result.rows.map((row) => [row.subject, row]));
        if (
          result.rows.length !== originals.length ||
          identities.size !== originals.length ||
          originals.some((id) => identities.get(id)?.terminal !== id)
        )
          throw new ConsumerFailure('source_pending');
        bySubject = identities;
      }
    }
    if (readIdentities && subjects.length) {
      const request = {
        subjects,
        meaning,
        inputLimit: remaining,
        context,
      };
      const grouped = composedBookIdentities(config.source, request, (cost) => m.take({ cost }));
      const direct = grouped ? undefined : m.take(await readIdentities(request));
      const identities = grouped ? await grouped : direct?.status === 'observed' ? direct.rows : undefined;
      if (!identities || identities.length !== subjects.length) throw new ConsumerFailure('source_pending');
      bySubject = new Map(identities.map((row) => [row.subject, row]));
    }
    for (const [position, hit] of hits.entries()) {
      m.check();
      const available = m.inputLimit - m.cost.inputKeys;
      if (
        population &&
        (sourceContext.deadline <= Date.now() || available <= PUBLIC_FILTER_PREPARATION_INPUT_RESERVE)
      ) {
        if (rows.length) break;
        throw new ConsumerFailure('source_pending');
      }
      let source = bySubject?.get(hit.id);
      if (!bySubject) {
        const request = {
          subject: hit.id,
          meaning,
          inputLimit: Math.max(1, available - (population ? PUBLIC_FILTER_PREPARATION_INPUT_RESERVE : 0)),
          context: sourceContext,
        };
        const projection = population
          ? await readPopulationProjection(
              config.source,
              request,
              population.rawCount + position,
              population.work.populationProjection,
            )
          : {
              page: await config.source.readPublicFilterProjectionPage({ ...request, frontier: null }),
              next: undefined,
            };
        if (!projection) throw new ConsumerFailure('observation_lost');
        const page = m.take(projection.page);
        if (population && (page.status === 'progress' || page.status === 'changed')) {
          if (projection.next) population.work.populationProjection = projection.next;
          else delete population.work.populationProjection;
          break;
        }
        if (page.status !== 'complete') {
          if (population && rows.length) break;
          throw new ConsumerFailure('source_pending');
        }
        if (population) delete population.work.populationProjection;
        source = page.source;
      }
      if (
        !source ||
        source.subject !== hit.id ||
        source.partition !== hit.partition ||
        source.securityRevision !== String(hit.securityRevision) ||
        source.currentRelease !== meaning.digest
      )
        throw new ConsumerFailure('source_pending');
      rows.push({ original: hit.id, terminal: source.terminal });
      if (!terminals.has(source.terminal)) {
        accepted.push(position);
        terminals.add(source.terminal);
      }
    }
    return { rows, accepted };
  }
  async function proveMetadataRows(
    hits: readonly DiscoveryEngineHit[],
    m: Meter,
    context: PublicFilterConsumerContext,
  ) {
    const candidates: DiscoveryOwnerCandidate[] = [];
    const positions: number[] = [];
    for (const [position, hit] of hits.entries()) {
      if (hit.key.owner !== 'commerce' && hit.key.owner !== 'content') continue;
      if (hit.index !== target) throw new ConsumerFailure('incarnation_changed');
      candidates.push({
        key: hit.key,
        revision: hit.revision,
        sourcePosition: hit.sourcePosition,
        ...(hit.sourceVersion === undefined ? {} : { sourceVersion: hit.sourceVersion }),
      });
      positions.push(position);
    }
    const accepted = new Set<number>();
    if (!candidates.length) return { accepted };
    const registry = config.registry;
    if (!registry?.ownerKey || !registry.getOwnerAdapter || !config.discoveryAccess)
      throw new ConsumerFailure('dependency_unavailable');
    const getOwnerAdapter = registry.getOwnerAdapter;
    const ports = {
      ownerKey: registry.ownerKey,
      async readCurrent(
        kind: DiscoveryOwnerCandidate['key']['kind'],
        ids: readonly string[],
        request: DiscoveryReadContext,
      ) {
        m.cost.inputKeys += ids.length;
        m.cost.accessPoints += ids.length;
        m.cost.dependencyPoints += ids.length;
        m.check();
        const summaries = await getOwnerAdapter(kind).readCurrent(ids, request);
        m.cost.rows += summaries.size;
        m.cost.bytes += treeByteLength([...summaries], 'value');
        m.check();
        return summaries;
      },
    };
    // Physical preparation and custody prove the public population. Request-specific disclosure
    // (including Collection query operands) remains with the selected owner reader.
    const request = {
      actor: { kind: 'anonymous' as const },
      access: config.discoveryAccess,
      deadline: context.deadline,
    };
    const current = await readOwnerCandidates(ports, candidates, request);
    current.forEach((entry, index) => {
      if (entry) accepted.add(positions[index]!);
    });
    return {
      accepted,
      async finish() {
        // Collection observations bind the complete native batch, including withheld positions.
        const final = await readOwnerCandidates(ports, candidates, request);
        if (!isDeepStrictEqual(current, final)) throw new MixedOwnerPending();
      },
    };
  }
  async function ownMixedRows(
    hits: readonly DiscoveryEngineHit[],
    m: Meter,
    context: PublicFilterConsumerContext,
    mode: 'projection' | 'identity' | 'published-book' = 'projection',
    bookKeyword?: ReturnType<typeof singlePublishedBookKeyword>,
  ) {
    const rows: CustodyExecution['ownRows'][number][] = [];
    const accepted: number[] = [];
    const seen = new Set<string>();
    const accounts = hits.filter(({ key }) => key.owner === 'accounts');
    const accountRows = new Map<string, { position: bigint; revision: string }>();
    const readAccounts = async () => {
      if (!accounts.length) return;
      const entry = config.registry?.get('account');
      if (entry?.owner !== 'accounts' || accounts.some(({ key }) => key.kind !== entry.kind))
        throw new ConsumerFailure('dependency_unavailable');
      m.cost.inputKeys += accounts.length;
      m.cost.accessPoints += accounts.length;
      m.cost.dependencyPoints += accounts.length;
      m.check();
      const current = await readCandidateAccounts(
        entry.source,
        accounts.map(({ key }) => key),
        () => {
          throw new MixedOwnerPending();
        },
      );
      for (const { snapshot } of current)
        for (const account of snapshot.accounts)
          accountRows.set(account.id, { position: snapshot.position, revision: String(account.revision) });
    };
    const subjects = [...new Set(hits.filter(({ key }) => key.owner === 'semantic').map(({ key }) => key.id))];
    const nativeIdentities = mode === 'projection' ? undefined : config.source.readPublicFilterSubjectIdentities;
    // Reserve the other owner points before offering the remainder to the
    // independent Source read, including a possible second metadata chunk.
    const anchorAllowance = m.inputLimit - m.cost.inputKeys - hits.length + subjects.length;
    if (nativeIdentities && subjects.length && anchorAllowance < subjects.length)
      throw new ConsumerFailure('source_pending');
    const [metadataRead, accountRead, anchorRead] = await Promise.allSettled([
      proveMetadataRows(hits, m, context),
      readAccounts(),
      nativeIdentities && subjects.length
        ? nativeIdentities({
            subjects,
            meaning,
            inputLimit: anchorAllowance,
            context,
            ...(mode === 'published-book' && { bookTerms: true }),
            ...(bookKeyword && { bookKeyword }),
          })
        : null,
    ]);
    const anchors = anchorRead.status === 'fulfilled' && anchorRead.value ? m.take(anchorRead.value) : null;
    if (metadataRead.status === 'rejected') throw metadataRead.reason;
    if (accountRead.status === 'rejected') throw accountRead.reason;
    if (anchorRead.status === 'rejected') throw anchorRead.reason;
    const metadata = metadataRead.value;
    if (anchors && (anchors.status !== 'observed' || anchors.rows.length !== subjects.length))
      throw new MixedOwnerPending();
    const anchorsById = anchors && new Map(anchors.rows.map((row) => [row.subject, row]));
    for (const [position, item] of hits.entries()) {
      m.check();
      if (item.key.owner === 'accounts') {
        const account = accountRows.get(item.key.id);
        if (!account || account.position < BigInt(item.sourcePosition) || account.revision !== item.revision)
          throw new MixedOwnerPending();
        rows.push({ original: item.key.id, terminal: item.key.id });
        const identity = `accounts:${item.key.id}`;
        if (!seen.has(identity)) {
          accepted.push(position);
          seen.add(identity);
        }
        continue;
      }
      if (item.key.owner !== 'semantic') {
        // Keep a positional row for every examined hit, including a native omission.
        rows.push({ original: item.key.id, terminal: item.key.id, metadataKind: item.key.kind });
        const identity = `${item.key.owner}:${item.key.kind}:${item.key.id}`;
        if (metadata.accepted.has(position) && !seen.has(identity)) {
          accepted.push(position);
          seen.add(identity);
        }
        continue;
      }
      let row: { original: string; terminal: string };
      if (anchorsById) {
        const anchor = anchorsById.get(item.key.id);
        if (
          !anchor ||
          anchor.partition !== subjectPartition(item.key.id) ||
          anchor.securityRevision !== item.revision ||
          anchor.currentRelease !== meaning.digest
        )
          throw new MixedOwnerPending();
        // Do not let a redirected original consume its terminal's rank before current disclosure.
        if (mode === 'published-book' && anchor.terminal !== item.key.id) throw new ConsumerFailure('observation_lost');
        row = { original: item.key.id, terminal: anchor.terminal };
      } else {
        const revision = Number(item.revision);
        if (!Number.isSafeInteger(revision)) throw new ConsumerFailure('source_pending');
        const checked = await ownRows(
          [
            {
              id: item.key.id,
              index: item.index,
              partition: subjectPartition(item.key.id),
              securityRevision: revision,
              matched: [...item.matched],
              sort: [...item.sort],
            },
          ],
          m,
          context,
        );
        row = checked.rows[0]!;
      }
      rows.push(row);
      const identity = `${item.key.owner}:${row.terminal}`;
      if (!seen.has(identity)) {
        accepted.push(position);
        seen.add(identity);
      }
    }
    m.cost.rows += hits.length;
    m.cost.bytes += treeByteLength(hits, 'value');
    return { rows, accepted, finish: metadata.finish, bookTerms: anchors?.bookTerms };
  }
  async function nativeBatch(
    q: PublicFilterQueriedObservation,
    plan: PublicCanonicalCaptureInput,
    size: number,
    after: readonly (string | number | null)[] | undefined,
    use: CustodyUse,
    m: Meter,
    context: PublicFilterConsumerContext,
    servingPage = false,
    rankedBook = false,
    pruning?: BookKeywordPruning | BookShelfPruning,
    fixedDiscoveryPit = false,
    exactSubjects?: readonly string[],
    scorePrimaries?: number,
  ) {
    if (q.snapshot.kind !== 'pit') throw new ConsumerFailure('observation_lost');
    let current = q;
    const originalPit = q.snapshot.pit;
    const retain = async (next: string) => {
      // A membership probe cannot advance or replace the ranked execution's locator.
      if (exactSubjects) {
        if (next !== originalPit) throw new ConsumerFailure('observation_lost');
        return;
      }
      const retained = m.take(await custody.retainPit({ use, queried: current, pit: next }, context));
      if (retained.status !== 'retained') throw new ConsumerFailure('observation_lost');
      current = retained.queried;
      own(current, context, m);
    };
    if ('representation' in plan) {
      if (!config.registry) throw new ConsumerFailure('dependency_unavailable');
      if (rankedBook) await physical(q, m, context, 'rank');
      else await mixedGeneration(m);
      const compiled = compileDiscoveryConsumerCapture(plan, meaning, config.registry);
      // Serving an admitted Book page uses the ranked response itself.
      // Diagnostic transports can measure the same retained PIT separately.
      const profile = !(servingPage && rankedBook && requiresBookRank(plan));
      // A total includes earlier hits even with search_after. Only the original
      // unseeked Book window can prove its complete extent from this count.
      const countWindow = !profile && after === undefined;
      const sort =
        plan.sort === 'relevance'
          ? [{ _score: 'desc' }, { id: 'asc' }, { kind: 'asc' }, { identity: 'asc' }]
          : plan.sort === 'name'
            ? discoveryNameSort
            : [{ id: plan.descendingId ? 'desc' : 'asc' }, { kind: 'asc' }, { identity: 'asc' }];
      const response = await m.native.request<unknown>(
        'POST',
        '/_search',
        {
          query: exactSubjects
            ? {
                bool: {
                  must: compiled.query,
                  filter: [{ term: { owner: 'semantic' } }, { terms: { id: exactSubjects } }],
                },
              }
            : pruning
              ? 'keyword' in pruning
                ? pruneBookKeywordCandidates(compiled.query, pruning.keyword)
                : pruneBookShelfCandidates(compiled.query, pruning)
              : compiled.query,
          ...(compiled.matchEvidence ? { highlight: compiled.matchEvidence.highlight } : {}),
          _source: plan.sort === 'name' ? DISCOVERY_NAME_ROW_SOURCE_FIELDS : DISCOVERY_ROW_SOURCE_FIELDS,
          pit: { id: q.snapshot.pit },
          size,
          sort,
          ...(plan.sort === 'name' && { docvalue_fields: discoveryNameSortFields }),
          ...(profile && { profile: true }),
          track_total_hits: countWindow ? size + 1 : false,
          ...(after === undefined ? {} : { search_after: after }),
        },
        {
          query: {
            allow_partial_search_results: false,
            search_type: 'dfs_query_then_fetch',
            ...(!profile && { filter_path: 'error,status,timed_out,terminated_early,_shards,pit_id,hits' }),
          },
        },
      );
      const body = response.body;
      // A search of this single local reader cannot create a replacement context. Recording an
      // unexpected spelling as an independent successor could delete a sibling's live PIT.
      if (
        (fixedDiscoveryPit || exactSubjects) &&
        (!record(body) ||
          body.pit_id !== originalPit ||
          (fixedDiscoveryPit && (!record(body._shards) || body._shards.total !== 1)))
      )
        throw new ConsumerFailure('observation_lost');
      // FINAL rechecks the exact Book observation and live page reference.
      const retainsOwnedPit = servingPage && config.discoveryBookView && record(body) && body.pit_id === q.snapshot.pit;
      if (!retainsOwnedPit && record(body) && typeof body.pit_id === 'string') await retain(body.pit_id);
      assertCompleteSearch(body);
      if (
        response.status !== 200 ||
        !record(body) ||
        !record(body.hits) ||
        !Array.isArray(body.hits.hits) ||
        body.hits.hits.length > size
      )
        throw new ConsumerFailure('dependency_unavailable');
      const raw = readProjectedDiscoveryHits(body, config.registry, target, {
        sort: plan.sort === 'name' ? 'name' : plan.sort === 'relevance' ? 'relevance' : 'id',
        ...(plan.descendingId && { descendingId: true }),
        size,
        ...(after === undefined ? {} : { after }),
        ...(compiled.matchEvidence ? { matchEvidence: compiled.matchEvidence } : {}),
        ...(compiled.creditEvidence ? { creditEvidence: true } : {}),
      });
      const measured = profile ? iteratorSteps(body) : response.measuredIteratorSteps;
      if (measured !== undefined) m.cost.engineIteratorSteps += measured;
      const exhausted = raw.length < size || (countWindow && exactSearchWindow(body.hits.total, raw.length));
      return { queried: current, raw, exhausted, total: undefined };
    }
    if ('purpose' in plan) {
      validatePublicSuggestionInput(plan);
      const { prefix, generation } = targetParts(q.consumer.physicalTarget);
      const sort = [{ _score: 'desc' }, { id: 'asc' }];
      const response = await m.native.request<unknown>(
        'POST',
        '/_search',
        {
          query: exactSubjects
            ? { bool: { must: compilePublicSuggestion(plan), filter: { ids: { values: exactSubjects } } } }
            : compilePublicSuggestion(plan),
          pit: { id: q.snapshot.pit },
          size,
          sort,
          profile: true,
          track_total_hits: false,
          ...(after === undefined ? {} : { search_after: after }),
          _source: ['partition', 'security_revision'],
        },
        { query: { allow_partial_search_results: false, search_type: 'dfs_query_then_fetch' } },
      );
      const body = response.body;
      if (record(body) && typeof body.pit_id === 'string') await retain(body.pit_id);
      assertCompleteSearch(body);
      if (
        response.status !== 200 ||
        !record(body) ||
        !record(body.hits) ||
        !Array.isArray(body.hits.hits) ||
        body.hits.hits.length > size
      )
        throw new ConsumerFailure('dependency_unavailable');
      admitHitPayload(body, { sort: 'relevance', size, generation, ...(after === undefined ? {} : { after }) }, prefix);
      if (typeof body.pit_id !== 'string' || !body.pit_id.length) throw new ConsumerFailure('observation_lost');
      if (body.hits.hits.some((hit) => !record(hit) || hit._index !== q.consumer.physicalTarget))
        throw new ConsumerFailure('incarnation_changed');
      const raw = body.hits.hits.map((hit) => ({
        id: hit._id as string,
        index: hit._index as string,
        partition: (hit._source as { partition: number }).partition,
        securityRevision: (hit._source as { security_revision: number }).security_revision,
        matched: Array.isArray(hit.matched_queries) ? ([...hit.matched_queries] as string[]) : [],
        sort: [...(hit.sort as (string | number | null)[])],
      }));
      m.cost.engineIteratorSteps += iteratorSteps(body);
      return { queried: current, raw, exhausted: raw.length < size, total: undefined };
    }
    if (plan.sort === 'rating') throw new ConsumerFailure('dependency_unavailable');
    const originalFilter =
      exactSubjects &&
      (plan.filter ??
        (plan.filterDocument && compileFilter(plan.filterDocument, { prefix: 'f', relationOverflow: true }).query));
    const executed = await queryPublicFilterConsumerPit(
      m.native,
      q,
      {
        ...plan,
        sort: plan.sort,
        size,
        ...(after === undefined ? {} : { after }),
        ...(exactSubjects && {
          filter: {
            bool: { filter: [{ ids: { values: exactSubjects } }, ...(originalFilter ? [originalFilter] : [])] },
          },
        }),
      },
      context,
      retain,
      servingPage,
      scorePrimaries,
    );
    if (executed.engineIteratorSteps !== undefined) m.cost.engineIteratorSteps += executed.engineIteratorSteps;
    return {
      queried: current,
      raw: executed.result.hits,
      exhausted: executed.result.hits.length < size,
      total: executed.result.total,
    };
  }
  const materializationPitLifetimeMs = 300_000;
  async function verifyDiscoveryBookWithdrawals(
    q: PublicFilterQueriedObservation,
    books: readonly string[],
    m: Meter,
    context: PublicFilterConsumerContext,
    page: Page,
  ) {
    const registry = config.registry;
    if (!registry || q.snapshot.kind !== 'pit' || books.length < 1 || books.length > 8)
      throw new ConsumerFailure('source_pending');
    const values = books.map((id) => {
      const route = routeOf(id);
      if (route === null) throw new ConsumerFailure('source_pending');
      return discoveryDocumentId(registry, { id, route, owner: 'semantic', kind: 'schema:Book' });
    });
    const pit = q.snapshot.pit;
    const acquired = await custody.acquire(q, context);
    try {
      m.take(acquired);
      if (acquired.status !== 'acquired') throw new ConsumerFailure('observation_lost');
      const { status, body } = await m.native.request<unknown>(
        'POST',
        '/_search',
        { pit: { id: pit }, query: { ids: { values } }, _source: false, size: 1, track_total_hits: false },
        { query: { allow_partial_search_results: false } },
      );
      if (record(body) && typeof body.pit_id === 'string' && body.pit_id !== pit) {
        // Retain a successor even if the search ultimately fails validation.
        const retained = m.take(await custody.retainPit({ use: acquired.use, queried: q, pit: body.pit_id }, context));
        if (retained.status !== 'retained') throw new ConsumerFailure('observation_lost');
        q = retained.queried;
        own(q, context, m);
      }
      assertCompleteSearch(body);
      if (!record(body) || !record(body._shards) || typeof body._shards.total !== 'number' || body._shards.total < 1)
        throw new ConsumerFailure('dependency_unavailable');
      m.cost.engineIteratorSteps += body._shards.total * values.length;
      if (status !== 200 || !record(body.hits) || !Array.isArray(body.hits.hits) || body.hits.hits.length !== 0)
        throw new ConsumerFailure('source_pending');
      if (page.ownsCapture) {
        page.use = acquired.use;
        if (acquired.bookRankCut) page.bookRankCut = acquired.bookRankCut;
      }
      return q;
    } finally {
      if (acquired.status === 'acquired' && page.use !== acquired.use) await releaseUse(acquired.use, context, m);
    }
  }

  function requiresBookRank(plan: PublicCanonicalCaptureInput): plan is DiscoveryConsumerCaptureInput {
    return (
      config.discoveryBookView === true &&
      config.discoveryPreparation === undefined &&
      config.registry !== undefined &&
      'representation' in plan &&
      hasLiteralBookRankKind(config.registry, meaning) &&
      isPublishedBookDiscovery(plan)
    );
  }

  /** Another worker can have scored the first prefix while this receiver proved incapable.
   * Wait out the shared registration fence, then look for its committed head in a fresh snapshot. */
  async function relinquishLiteral(
    work: ConsumerWork,
    encoded: string,
    m: Meter,
    context: PublicFilterConsumerContext,
  ) {
    const key = {
      home: work.registration.partition,
      registration: work.registration.id,
      build: work.bootstrap.id,
      work: encoded,
    };
    const next = { ...work };
    delete next.scoredLiteral;
    reservePageWork({ m }, { points: 3, keys: 6, writes: 1 });
    m.cost.resultWrites++;
    await withBoundedCommandConnection(
      config.pool,
      context.deadline,
      async (client) => {
        await m.sql('BEGIN ISOLATION LEVEL READ COMMITTED', [], true, client);
        const locked = await m.sql(lockLiteral.sql, nativeQueryValues(lockLiteral, key), false, client);
        const moved =
          locked.rowCount === 1 &&
          (await m.sql(
            fallbackLiteral.sql,
            nativeQueryValues(fallbackLiteral, { ...key, replacement: boundedWork(next) }),
            false,
            client,
          ));
        if (!moved || moved.rowCount !== 1) {
          await m.sql('ROLLBACK', [], true, client);
          throw new ConsumerFailure('observation_lost');
        }
        if ((await m.sql('COMMIT', [], true, client)).command !== 'COMMIT')
          throw new ConsumerFailure('observation_lost');
      },
      { isUncertainSettledQueryError: () => true },
    );
  }

  function canPrepareLiteral(work: ConsumerWork, plan: PublicCanonicalCaptureInput) {
    return (
      !config.discoveryTarget &&
      !work.independentPit &&
      work.bootstrap.snapshot === 'prepared' &&
      custody.openLiteralStep &&
      config.source.readPublicFilterSubjectIdentities &&
      subjectScoreOperand(plan)
    );
  }

  /** The bootstrap owns the PIT between turns. Only custody's physical frontier advances on append. */
  async function advanceLiteral(
    work: ConsumerWork,
    encoded: string,
    plan: PublicCanonicalCaptureInput,
    expires: number,
    m: Meter,
    context: PublicFilterConsumerContext,
  ) {
    const q = work.materializing;
    const operand = subjectScoreOperand(plan);
    if (!operand || !q) throw new ConsumerFailure('observation_lost');
    const turn = await advanceSubjectScore({
      queried: q,
      work: encoded,
      registration: work.registration,
      bootstrap: work.bootstrap,
      operand,
      expires,
      lifetime: materializationPitLifetimeMs,
      context,
      meter: m,
      source: config.source,
      meaning,
      custody,
      ...(config.subjectLiteralStep && { step: config.subjectLiteralStep }),
      engine: config.search,
      search: m.native,
      measure: iteratorSteps,
      release: (use) => releaseUse(use, context, m),
      async recover(queried) {
        work.queried = queried;
        await save(work, encoded, true, m);
      },
      async evidence(ids, use, primaries) {
        const result = await nativeBatch(
          q,
          plan,
          ids.length,
          undefined,
          use,
          m,
          context,
          false,
          false,
          undefined,
          false,
          ids,
          primaries,
        );
        if (!result.total || result.raw.some((hit) => 'key' in hit)) throw new ConsumerFailure('observation_lost');
        return { hits: result.raw as SearchResult['hits'], total: result.total };
      },
    });
    if (turn === 'unsorted') {
      // The only fallback is an older physical layout without either reader.
      // A competing committed first step still owns its original strategy.
      await relinquishLiteral(work, encoded, m, context);
    } else if (turn) m.enrollmentAdvanced = turn === 'appended';
  }

  async function advanceCapture(
    work: ConsumerWork,
    encoded: string,
    m: Meter,
    context: PublicFilterConsumerContext,
    page?: Page,
    publication?: Readonly<{ job: string; consumer: PublicFilterConsumer }>,
    inlinePublishedPreparation = false,
    bookPage?: boolean,
    freshPit?: Pick<
      NonNullable<Extract<NativePublicFilterPreparation, { status: 'begun' }>['freshPit']>,
      'adopt' | 'transfer' | 'bookAdoption' | 'withdrawnDiscoveryBooks'
    > & {
      bootstrap: PublicSourceBootstrap;
      admitPhysicalOpen?: () => Promise<(() => void) | undefined>;
      admitRankedOpen?: () => Promise<CustodyRankedPitGrant | undefined>;
      sealStockRank?: () => Promise<readonly StockBookRankMember[]>;
    },
  ): Promise<PublicFilterConsumerCapture & { bookFacet?: BookFacetProperty; settledPreparation?: true }> {
    if (!bootstrapBinding(binding)) return m.unavailable('source_pending');
    const consumer = work.bootstrap.consumer;
    const job = bootstrapRepair(work.registration.partition, consumer, work.bootstrap.id);
    if (work.scoredLiteral) {
      if (
        publication ||
        config.discoveryTarget ||
        work.bootstrap.snapshot !== 'prepared' ||
        work.independentPit ||
        work.prepared ||
        work.facetPopulation
      )
        return m.unavailable('observation_lost');
      // The host worker owns the full preparation allowance. A waiting visitor only wakes the same job.
      if (page) return { status: 'preparing', repair: job, cost: m.cost };
      if (!work.queried && work.materializing) reservePageWork({ m }, { points: 1, keys: 2, writes: 0 });
    }
    const readMaterializing = async (q: PublicFilterQueriedObservation) =>
      (
        await m.sql<{ state: string; queried: string; registration: string; expires_at: string }>(
          `SELECT state,queried,registration,expires_at::text FROM search.public_filter_observation
         WHERE (partition_no,observation)=($1,$2)`,
          [locatorHome(q.snapshot.observation), q.snapshot.observation],
        )
      ).rows[0];
    const resumedPit =
      !publication && !config.discoveryTarget && !work.adopted && !work.queried && work.materializing
        ? await readMaterializing(work.materializing)
        : undefined;
    // Stop the exact expired reader even if its old publication is no longer current. On the
    // following turn the closed-preparation fence excludes a competing committed EOF.
    let committedOrder = false;
    if (work.scoredLiteral && !work.queried) {
      const pit = work.materializing;
      if (
        !pit ||
        pit.snapshot.kind !== 'pit' ||
        !resumedPit ||
        resumedPit.registration !== work.registration.id ||
        !isDeepStrictEqual(pit.consumer, consumer) ||
        !isDeepStrictEqual(decodeNative(resumedPit.queried), pit) ||
        !Number.isSafeInteger(Number(resumedPit.expires_at))
      )
        return m.unavailable('observation_lost');
      // The EOF transaction owns a separate expiry route. Recover that order
      // even if the worker lost its append reply and the materializing PIT expired.
      if (resumedPit.state !== 'open' || Number(resumedPit.expires_at) <= Date.now()) {
        const saved = m.take(
          await custody.readPreparationFrontier(
            { registration: work.registration, build: work.bootstrap.id, generation: 1n },
            context,
          ),
        );
        if (saved.status !== 'found') return m.unavailable('observation_lost');
        committedOrder = saved.frontier.literal === true && saved.frontier.rawExhausted;
      }
      if (
        !committedOrder &&
        (resumedPit.state === 'closing' || (resumedPit.state === 'open' && Number(resumedPit.expires_at) <= Date.now()))
      ) {
        await closeExact(pit, context, false, undefined, m);
        return { status: 'preparing', repair: job, cost: m.cost };
      }
      if (!committedOrder && resumedPit.state !== 'open' && resumedPit.state !== 'closed')
        return m.unavailable('observation_lost');
    }
    const ordinaryExpired =
      !work.bootstrap.coveragePublication && resumedPit && Number(resumedPit.expires_at) <= Date.now();
    if (
      !committedOrder &&
      resumedPit &&
      work.materializing &&
      (work.bootstrap.coveragePublication ? resumedPit.state === 'closed' : ordinaryExpired)
    ) {
      if (
        resumedPit.registration !== work.registration.id ||
        !isDeepStrictEqual(work.materializing.consumer, work.bootstrap.consumer)
      )
        return m.unavailable('observation_lost');
      await physical(work.materializing, m, context);
      if (ordinaryExpired) {
        if (!binding.fenceExpiredRegistration) return m.unavailable('source_pending');
        const claim = { bootstrap: work.bootstrap.id, registration: work.registration.id, work: encoded };
        const fenced = m.takePreparation(await binding.fenceExpiredRegistration(claim, context));
        if (fenced.status !== 'fenced') return m.unavailable('observation_lost');
        if (resumedPit.state !== 'closed') {
          const closed = m.takePreparation(await custody.closeObservation(work.materializing, config.search, context));
          if (closed.status !== 'closed') return m.unavailable('observation_lost');
        }
      }
      const retired = m.takePreparation(
        await binding.abort(
          {
            bootstrap: work.bootstrap.id,
            closedPreparation: {
              registration: work.registration.id,
              observation: work.materializing.snapshot.observation,
              work: encoded,
            },
          },
          context,
        ),
      );
      if (retired.status === 'aborted') {
        owned.delete(work.materializing.snapshot.observation);
        if (ordinaryExpired) return m.unavailable('observation_lost');
        return {
          status: 'preparing',
          repair: job,
          cost: m.cost,
          ...(work.scoredLiteral && { settledPreparation: true as const }),
        };
      }
      if (work.scoredLiteral && retired.status === 'pending') {
        // Each abort erases at most sixteen witnesses. A committed EOF needs adoption instead.
        const found = m.take(
          await custody.readPreparationFrontier(
            { registration: work.registration, build: work.bootstrap.id, generation: 1n },
            context,
          ),
        );
        if (found.status !== 'found') return m.unavailable('observation_lost');
        if (!found.frontier.rawExhausted) return { status: 'preparing', repair: job, cost: m.cost };
      }
      if (ordinaryExpired)
        return retired.status === 'pending'
          ? { status: 'preparing', repair: job, cost: m.cost }
          : m.unavailable('source_pending');
      // A competing capture may already have retained the prepared observation.
      // Recover its original adoption before deciding whether this turn can serve.
      if ('reason' in retired && retired.reason !== 'binding_mismatch') return m.unavailable('source_pending');
    }
    // Publication resumes its exact Source cut and this registration's Search materialization.
    // Source adopts the prepared observation after the original execution has been retained.
    // A resumed capture has no candidates yet. Its native bootstrap lookups
    // consume preparation inputs just as they do when starting a fresh cut.
    let recovery = freshPit
      ? { status: 'begun' as const, bootstrap: freshPit.bootstrap, queried: null }
      : publication
        ? null
        : m.takePreparation(await binding.recover({ bootstrap: work.bootstrap.id }, context));
    if (recovery === null || recovery.status === 'pending') {
      const native = await advanceNativePublicFilterPreparation(
        binding,
        {
          bootstrap: work.bootstrap.id,
          ...(recovery ? { recovery } : {}),
          inputLimit: Math.max(0, m.inputLimit - m.cost.inputKeys - PUBLIC_FILTER_PREPARATION_INPUT_RESERVE),
        },
        context,
      );
      if (native === null) return m.unavailable('source_pending');
      const advanced = m.takePreparation(native);
      if (advanced.status !== 'begun' && advanced.status !== 'preparing') return m.unavailable('source_pending');
      if (!isDeepStrictEqual(retainedBootstrap(advanced.bootstrap), work.bootstrap))
        return m.unavailable('observation_lost');
      // Open the PIT in the next repair step after the last enrollment batch commits.
      if (advanced.status === 'preparing' || (!page && !publication && advanced.enrollmentAdvanced)) {
        m.enrollmentAdvanced = advanced.enrollmentAdvanced === true;
        // Only a verified enrollment can extend this same job. Opening a PIT,
        // transferring custody and serving a prefix still need their own checks.
        const capture = advanced.bootstrap.definition.capture;
        m.suggestionEnrollment =
          work.bootstrap.snapshot === 'pit' &&
          work.bootstrap.coveragePublication === undefined &&
          !work.independentPit &&
          'purpose' in capture &&
          capture.purpose === 'suggest';
        return { status: 'preparing', repair: job, cost: m.cost };
      }
      recovery = { ...advanced, queried: null };
    }
    if (recovery.status !== 'begun' && recovery.status !== 'adopted') return m.unavailable('source_pending');
    if (!isDeepStrictEqual(retainedBootstrap(recovery.bootstrap), work.bootstrap))
      return m.unavailable('observation_lost');
    if (work.scoredLiteral) {
      if (!subjectScoreOperand(recovery.bootstrap.definition.capture)) return m.unavailable('observation_lost');
      if (recovery.status === 'adopted') {
        const { snapshot, consumer } = recovery.queried;
        if (
          snapshot.kind !== 'prepared' ||
          snapshot.build !== work.bootstrap.id ||
          snapshot.generation !== 1n ||
          !isDeepStrictEqual(consumer, work.bootstrap.consumer)
        )
          return m.unavailable('observation_lost');
      } else if (work.queried || !work.materializing) return m.unavailable('observation_lost');
    }
    // Reconciliation may advance only the retained enrollment. The real physical
    // observation, adoption and repair still belong to the activation turn.
    if (m.enrollmentOnly) return { status: 'preparing', repair: job, cost: m.cost };
    const bookCut = bookPage && recovery.status === 'begun' ? recovery.bootstrap : undefined;
    const rankRequired =
      page !== undefined &&
      !publication &&
      work.bootstrap.snapshot === 'pit' &&
      work.bootstrap.coveragePublication !== undefined &&
      requiresBookRank(recovery.bootstrap.bookRequest?.capture ?? recovery.bootstrap.definition.capture);
    // Recover the original committed physical adoption, never open a replacement PIT.
    if (recovery.status === 'adopted') {
      if (work.queried !== null && !isDeepStrictEqual(work.queried, recovery.queried))
        return m.unavailable('observation_lost');
      work.queried = recovery.queried;
      work.adopted = true;
      encoded = await save(work, encoded, true, m);
      if (work.scoredLiteral) return { status: 'preparing', repair: job, cost: m.cost };
    }
    const input = recovery.bootstrap.definition.capture;
    // The native prepared page nominates identities only. The current predicate
    // is disclosed separately, between its own population START and FINAL.
    const attachedSubject =
      page !== undefined &&
      inlinePublishedPreparation &&
      !publication &&
      !config.discoveryTarget &&
      work.bootstrap.snapshot === 'prepared' &&
      work.bootstrap.coveragePublication !== undefined &&
      !('representation' in input || 'purpose' in input || 'facetPopulation' in input) &&
      hasNativePublicFilterRepair(binding) &&
      publicFilterSourceOrigin(config.source)?.pool === config.pool;
    const facet = 'facetPopulation' in input ? input.facetPopulation : undefined;
    if (facet !== undefined) {
      if (
        publication ||
        config.discoveryTarget ||
        work.bootstrap.snapshot !== 'prepared' ||
        work.materializing ||
        (work.facetPopulation !== undefined && work.facetPopulation !== facet)
      )
        return m.unavailable('registration_missing');
      if (!work.queried) {
        const retained = m.take(
          await custody.retainFacetPopulation(
            {
              registration: work.registration,
              covered: work.bootstrap.covered,
              build: work.bootstrap.id,
              property: facet,
              expiresAt: Date.now() + FACET_PREPARATION_LIFETIME_MS,
            },
            context,
          ),
        );
        if (retained.status !== 'retained') return m.unavailable('observation_lost');
        work.queried = retained.queried;
        work.facetPopulation = facet;
        encoded = await save(work, encoded, true, m);
      }
      if (work.facetPopulation !== facet || work.queried.snapshot.kind !== 'prepared')
        return m.unavailable('observation_lost');
    } else if (work.facetPopulation !== undefined) return m.unavailable('observation_lost');
    let openedRankedBookPit = false;
    if (work.queried === null && work.materializing === null) {
      // The original claim may have opened a physical PIT before losing its response.
      // Recovery can adopt that exact committed observation, but cannot issue another open.
      if (work.independentPit && !freshPit) return { status: 'preparing', repair: job, cost: m.cost };
      if (rankRequired && !work.independentPit) return m.unavailable('source_pending');
      const retainRankedPageUse =
        page?.ownsCapture && rankRequired && freshPit?.transfer && freshPit.withdrawnDiscoveryBooks === undefined;
      const rankedOpen = rankRequired && work.independentPit ? freshPit?.admitRankedOpen : undefined;
      const request = recovery.bootstrap.bookRequest;
      const bookAdoption = freshPit?.bookAdoption;
      let reservation: FirstBookReservation | undefined;
      let custodyCharge: CustodyCost | undefined;
      const firstWindow =
        page && bookAdoption && retainRankedPageUse && rankedOpen && request
          ? {
              adoption: bookAdoption.binding,
              async adopted(queried: PublicFilterQueriedObservation) {
                if (freshPit?.sealStockRank) {
                  const roster = stockRankRoster(await freshPit.sealStockRank());
                  if (
                    work.stockRankMembers?.some(
                      ({ id, deadline }, index) => roster[index]?.id !== id || roster[index]?.deadline !== deadline,
                    )
                  )
                    throw new ConsumerFailure('observation_lost');
                  if (roster.length > 0) work.stockRankMembers = roster;
                  m.check();
                }
                return boundedWork({ ...work, queried, adopted: true });
              },
              async reserve(
                client: PoolClient,
                queried: PublicFilterQueriedObservation,
                use: CustodyUse,
                adoptedWork: string,
                costThroughCommit: CustodyCost,
              ) {
                custodyCharge = costThroughCommit;
                m.take({ cost: costThroughCommit });
                const plan = request.capture;
                const pageSize = plan.pageSize ?? plan.size;
                if (
                  plan.after ||
                  !Number.isInteger(plan.size) ||
                  plan.size < 1 ||
                  plan.size > Math.min(200, 2 * pageSize + 1)
                )
                  throw new ConsumerFailure('observation_lost');
                const size = Math.min(101, plan.size);
                const execution = randomUUID();
                const adopted = { ...work, queried, adopted: true };
                const encoded = await startHandedOffPage(
                  page,
                  use,
                  queried,
                  Math.min(600, 6 * pageSize + 3),
                  { client, start: bookAdoption.start },
                  adoptedWork,
                  { execution, size, work: adopted },
                );
                if (!encoded) throw new ConsumerFailure('observation_lost');
                reservation = { execution, size, encoded, registration: work.registration.id };
              },
            }
          : undefined;
      const compareReader =
        page &&
        !publication &&
        !config.discoveryPreparation &&
        !config.discoveryBookView &&
        config.discoveryTarget &&
        'representation' in recovery.bootstrap.definition.capture &&
        !recovery.bootstrap.bookRequest &&
        !rankRequired &&
        config.search.discoveryReaderLease;
      const retained = await custody.openPit(
        {
          registration: work.registration,
          covered: work.bootstrap.covered,
          keepAliveMs: materializationPitLifetimeMs,
          ...(work.independentPit ? { claim: work.bootstrap.id } : {}),
          ...(rankRequired && { retainBookRankCopyCut: 'required' as const }),
          ...(retainRankedPageUse && { retainRankedPageUse: true as const }),
        },
        config.search,
        context,
        rankedOpen ? undefined : freshPit?.admitPhysicalOpen,
        work.independentPit && freshPit
          ? {
              previous: encoded,
              retained: (queried, fixedDiscoveryPit) => {
                if (fixedDiscoveryPit) work.fixedDiscoveryPit = true;
                return boundedWork({ ...work, queried });
              },
              ...(recovery.bootstrap.bookRequest && { bookRequestCapture: recovery.bootstrap.bookRequest.encoded }),
              ...(compareReader && { discoveryReader: true as const }),
              ...(rankedOpen && { rankedOpen }),
              ...(rankRequired && page?.observeRank && { observeRank: page.observeRank }),
              ...(firstWindow && { firstWindow }),
            }
          : undefined,
      );
      // The capture owns a returned token even if accounting refuses further work.
      if (page && retained.status === 'retained' && retained.rankedPageUse) {
        page.use = retained.rankedPageUse;
        if (retained.bookRankCut) page.bookRankCut = retained.bookRankCut;
      }
      if (custodyCharge) {
        const remaining = { ...retained.cost };
        for (const key of Object.keys(remaining) as (keyof CustodyCost)[])
          remaining[key] = Math.max(0, remaining[key] - custodyCharge[key]);
        m.take({ cost: remaining });
      } else m.take(retained);
      if (retained.status !== 'retained') return m.unavailable('observation_lost');
      if (work.bootstrap.snapshot === 'prepared') {
        work.materializing = retained.queried;
        if (!publication && canPrepareLiteral(work, input)) work.scoredLiteral = true;
      } else work.queried = retained.queried;
      openedRankedBookPit = rankRequired;
      own(retained.queried, context, m);
      try {
        if (retained.claimWork === undefined) {
          encoded = await save(work, encoded, true, m, bookCut ? page : undefined, 'savePit');
        } else {
          encoded = retained.claimWork;
          m.cost.frontierWrites++;
        }
      } catch (error) {
        // A lost reply leaves custody uncertain. Only an observed CAS loss proves this PIT is ours to close.
        if (!work.independentPit && error instanceof LostWorkUpdate) retireUndelivered(retained.queried, false);
        throw error;
      }
      if (page && reservation && request) {
        page.firstBookReservation = reservation;
        page.capturedCut = {
          definition: recovery.bootstrap.definition,
          covered: recovery.bootstrap.covered,
          bookRequest: request,
          queried: structuredClone(retained.queried),
        };
        markUnpublishedIndependentPit(retained.queried);
        return { status: 'captured', queried: retained.queried, repair: job, cost: m.cost };
      }
    }
    if (work.materializing && !work.queried) {
      if (work.scoredLiteral) {
        owned.delete(work.materializing.snapshot.observation);
        if (resumedPit?.state === 'open')
          await advanceLiteral(work, encoded, input, Number(resumedPit.expires_at), m, context);
        return { status: 'preparing', repair: job, cost: m.cost };
      }
      // Each funded capture can retain one small segment of the same attached
      // cut. The serving page starts only after the complete build is available.
      const direct = page && inlinePublishedPreparation && work.bootstrap.coveragePublication;
      if (page && !direct) return { status: 'preparing', repair: job, cost: m.cost };
      const plan = recovery.bootstrap.definition.capture;
      const legacy = Array.isArray(work.prepared) && Array.isArray(work.preparedRows);
      const catalogue =
        !legacy && !publication && work.bootstrap.coveragePublication && config.source.readPublicFilterSubjectIdentities
          ? preparedCataloguePlan(plan)
          : undefined;
      // Cap the single foreground append at the direct candidate allowance even
      // when a background step could absorb more. Serving still has its own 2s+2 cap.
      const batchSize =
        direct && 'pageSize' in plan && plan.pageSize !== undefined
          ? Math.min(PUBLIC_FILTER_PREPARATION_BATCH_SIZE, catalogue ? 6 * plan.pageSize + 3 : 2 * plan.pageSize + 2)
          : PUBLIC_FILTER_PREPARATION_BATCH_SIZE;
      if (!legacy && (work.prepared !== undefined || work.preparedRows !== undefined))
        throw new ConsumerFailure('observation_lost');
      if (legacy) {
        const q = work.materializing;
        const acquired = m.take(await custody.acquire(q, context));
        if (acquired.status !== 'acquired') return m.unavailable('observation_lost');
        try {
          const result = await nativeBatch(
            q,
            recovery.bootstrap.definition.capture,
            batchSize,
            work.after,
            acquired.use,
            m,
            context,
          );
          const raw = result.raw;
          m.cost.candidates += raw.length;
          m.cost.rows += raw.length;
          m.cost.bytes += treeByteLength(raw, 'value');
          let checked: Awaited<ReturnType<typeof ownRows>> | Awaited<ReturnType<typeof ownMixedRows>>;
          try {
            checked =
              'representation' in recovery.bootstrap.definition.capture
                ? await ownMixedRows(raw as readonly DiscoveryEngineHit[], m, context)
                : await ownRows(raw as readonly SearchResult['hits'][number][], m, context);
          } catch (error) {
            if (error instanceof MixedOwnerPending) {
              await save(work, encoded, true, m);
              return { status: 'preparing', repair: job, cost: m.cost };
            }
            throw error;
          }
          work.prepared!.push(
            ...('representation' in recovery.bootstrap.definition.capture
              ? raw
              : checked.accepted.map((position) => raw[position]!)),
          );
          work.preparedRows!.push(...checked.rows);
          work.materializing = result.queried;
          const after = raw.at(-1)?.sort ?? work.after;
          if (after === undefined) delete work.after;
          else work.after = after;
          if (work.prepared!.length > PUBLIC_FILTER_PREPARATION_RAW_LIMIT)
            return m.unavailable('dependency_unavailable');
          if (!result.exhausted) {
            await save(work, encoded, true, m);
            return { status: 'preparing', repair: job, cost: m.cost };
          }
          const prepared = m.take(
            await custody.retainPrepared(
              {
                registration: work.registration,
                covered: work.bootstrap.covered,
                build: work.bootstrap.id,
                generation: 1n,
                rows: work.preparedRows!,
                expiresAt: publication ? Number.MAX_SAFE_INTEGER : Date.now() + 300_000,
              },
              context,
            ),
          );
          if (prepared.status !== 'retained') return m.unavailable('observation_lost');
          work.queried = prepared.queried;
          encoded = await save(work, encoded, true, m);
          own(prepared.queried, context, m);
        } finally {
          await releaseUse(acquired.use, context, m);
        }
      } else {
        // A PIT renewal and the segment commit are separate owners. Re-read its
        // exact custody tuple before resuming so a lost consumer-work save can
        // still continue from the database frontier and current PIT locator.
        const saved = (
          await m.sql<{ queried: string; registration: string; state: string; expires_at: string }>(
            `SELECT queried,registration,state,expires_at::text FROM search.public_filter_observation
             WHERE (partition_no,observation)=($1,$2)`,
            [locatorHome(work.materializing.snapshot.observation), work.materializing.snapshot.observation],
          )
        ).rows[0];
        if (!saved || saved.registration !== work.registration.id) return m.unavailable('observation_lost');
        let q = decodeNative<PublicFilterQueriedObservation>(saved.queried);
        if (
          q.snapshot.kind !== 'pit' ||
          q.snapshot.observation !== work.materializing.snapshot.observation ||
          !isDeepStrictEqual(q.consumer, consumer)
        )
          return m.unavailable('observation_lost');
        if (saved.state !== 'open' || Number(saved.expires_at) <= Date.now()) {
          if (!work.adopted && (publication || (work.bootstrap.coveragePublication && !config.discoveryTarget))) {
            // No public observation was adopted. Require the exact physical PIT
            // to be closed before retiring the incomplete build and releasing the claim.
            if (saved.state !== 'closed') {
              const closed = m.take(await custody.closeObservation(q, config.search, context));
              if (closed.status !== 'closed') return m.unavailable('observation_lost');
            }
            const retired = m.takePreparation(
              await binding.abort(
                {
                  bootstrap: work.bootstrap.id,
                  closedPreparation: {
                    ...(publication ? { populationJob: publication.job } : {}),
                    registration: work.registration.id,
                    observation: q.snapshot.observation,
                    work: encoded,
                  },
                },
                context,
              ),
            );
            if (retired.status === 'pending') return { status: 'preparing', repair: job, cost: m.cost };
          }
          return m.unavailable('observation_lost');
        }
        // A population may span many physical PIT lifetimes. Extend only this still-live
        // observation and persist the exact locator returned by its original allocation.
        if (publication && Number(saved.expires_at) - Date.now() <= materializationPitLifetimeMs / 2) {
          const renewed = m.take(await custody.renewPit(q, materializationPitLifetimeMs, config.search, context));
          if (renewed.status !== 'retained') return m.unavailable('observation_lost');
          q = renewed.queried;
        }
        work.materializing = q;
        encoded = await save(work, encoded, true, m);
        const found = m.take(
          await custody.readPreparationFrontier(
            { registration: work.registration, build: work.bootstrap.id, generation: 1n },
            context,
          ),
        );
        if (found.status !== 'found') return m.unavailable('observation_lost');
        let rawCount = found.frontier.rawCount;
        let outputCount = found.frontier.outputCount;
        let exhausted = found.frontier.rawExhausted;
        if (!['missing', 'building', 'complete'].includes(found.frontier.state))
          return m.unavailable('observation_lost');
        if (!exhausted) {
          const acquired = m.take(await custody.acquire(q, context));
          if (acquired.status !== 'acquired') return m.unavailable('observation_lost');
          try {
            const privateSubject = publication && !('representation' in recovery.bootstrap.definition.capture);
            const prefixLength = privateSubject ? rawCount % batchSize : 0;
            let priorTerminals: string[] | undefined;
            if (privateSubject) {
              if (work.populationProjection && work.populationProjection.ordinal < rawCount)
                delete work.populationProjection;
              m.cost.inputKeys += prefixLength;
              m.check();
              const prior = await readPopulationTerminals(
                m.sql,
                {
                  partition: work.registration.partition,
                  registration: work.registration.id,
                  build: work.bootstrap.id,
                  generation: 1n,
                },
                rawCount - prefixLength,
                rawCount,
              );
              if (!prior) return m.unavailable('observation_lost');
              priorTerminals = prior;
            }
            const result = await nativeBatch(
              q,
              recovery.bootstrap.definition.capture,
              batchSize - prefixLength,
              found.frontier.after,
              acquired.use,
              m,
              context,
            );
            let raw = result.raw;
            m.cost.candidates += raw.length;
            m.cost.rows += raw.length;
            m.cost.bytes += treeByteLength(raw, 'value');
            let checked: Awaited<ReturnType<typeof ownRows>> | Awaited<ReturnType<typeof ownMixedRows>>;
            try {
              checked =
                'representation' in plan
                  ? await ownMixedRows(raw as readonly DiscoveryEngineHit[], m, context)
                  : await ownRows(
                      raw as readonly SearchResult['hits'][number][],
                      m,
                      context,
                      attachedSubject || catalogue !== undefined,
                      priorTerminals && { work, rawCount, priorTerminals },
                    );
            } catch (error) {
              if (error instanceof MixedOwnerPending) {
                await save(work, encoded, true, m);
                return { status: 'preparing', repair: job, cost: m.cost };
              }
              throw error;
            }
            if (privateSubject && raw.length && !checked.rows.length) {
              // The current Subject has another signed Source page. Persist its frontier
              // without consuming that hit or marking the native result exhausted.
              work.materializing = result.queried;
              encoded = await save(work, encoded, true, m);
              return { status: 'preparing', repair: job, cost: m.cost };
            }
            if (privateSubject && !raw.length && work.populationProjection) return m.unavailable('observation_lost');
            const fullyChecked = !privateSubject || checked.rows.length === raw.length;
            if (!fullyChecked) raw = raw.slice(0, checked.rows.length);
            const capture = recovery.bootstrap.definition.capture;
            let nextOutputOrdinal = outputCount;
            let entries: readonly PublicFilterPreparationSegmentEntry[];
            let nextRawCount: number;
            if ('representation' in capture) {
              const segment = await createPreparedDiscoveryOutputSegment({
                hits: raw as readonly DiscoveryEngineHit[],
                ownerRows: checked.rows,
                ownerPositions: checked.accepted,
                rawCount,
                outputCount,
                filter: capture.filterDocument,
                registry: config.registry!,
                release: meaning.release,
                meter: {
                  sourceRead(keys) {
                    m.cost.inputKeys += keys;
                    m.cost.rows += keys;
                    m.check();
                  },
                  relationBatch() {
                    m.cost.dependencyPoints++;
                    m.check();
                  },
                },
              });
              entries = segment.entries;
              nextRawCount = segment.rawCount;
              nextOutputOrdinal = segment.outputCount;
            } else {
              let positions: readonly number[] = checked.accepted;
              if (catalogue?.keyword && positions.length > 2 * catalogue.slots + 2) {
                const origin = publicFilterSourceOrigin(config.source);
                const keywords =
                  origin?.pool === config.pool
                    ? createRatedSubjectSource(m.pool, origin.routeKey, config.creditSearch).source.prepareBookKeywords
                    : undefined;
                if (keywords) {
                  // Charge the opening, match and closing probes on the same step.
                  // The metered pool also accounts for every native statement and reply.
                  m.cost.inputKeys += 3 * positions.length;
                  m.cost.dependencyPoints += positions.length;
                  m.check();
                  positions = await preparedBookPositions(
                    raw as SearchResult['hits'],
                    positions,
                    catalogue.keyword,
                    keywords,
                    context.deadline,
                  );
                }
              }
              const accepted = new Set(positions);
              entries = raw.map((hit, index) => {
                const outputOrdinal = accepted.has(index) ? nextOutputOrdinal++ : null;
                return {
                  rawOrdinal: rawCount + index,
                  outputOrdinal,
                  payload: { hit, owner: checked.rows[index]! },
                };
              });
              nextRawCount = rawCount + raw.length;
            }
            if (!publication && nextRawCount > PUBLIC_FILTER_PREPARATION_RAW_LIMIT)
              return m.unavailable('dependency_unavailable');
            const appended = m.take(
              await custody.appendPreparationSegment(
                {
                  ...(publication ? { populationJob: publication.job } : {}),
                  registration: work.registration,
                  consumer,
                  build: work.bootstrap.id,
                  generation: 1n,
                  expected: {
                    rawCount,
                    outputCount,
                    after: found.frontier.after,
                  },
                  entries,
                  after: raw.at(-1)?.sort ?? found.frontier.after,
                  rawExhausted: fullyChecked && result.exhausted,
                },
                context,
              ),
            );
            if (appended.status !== 'appended' && appended.status !== 'replayed')
              return m.unavailable('observation_lost');
            rawCount = nextRawCount;
            outputCount = nextOutputOrdinal;
            exhausted = fullyChecked && result.exhausted;
            work.materializing = result.queried;
            own(result.queried, context, m);
            if (appended.queried) work.queried = appended.queried;
            encoded = await save(work, encoded, true, m);
            if (appended.queried) own(appended.queried, context, m);
          } finally {
            await releaseUse(acquired.use, context, m);
          }
        }
        if (!exhausted) return { status: 'preparing', repair: job, cost: m.cost };
        const prepared = m.take(
          await custody.retainPreparedSegments(
            {
              ...(publication ? { populationJob: publication.job } : {}),
              registration: work.registration,
              covered: work.bootstrap.covered,
              build: work.bootstrap.id,
              generation: 1n,
              rawCount,
              outputCount,
              expiresAt: publication ? Number.MAX_SAFE_INTEGER : Date.now() + 300_000,
            },
            context,
          ),
        );
        if (prepared.status !== 'retained') return m.unavailable('observation_lost');
        work.queried = prepared.queried;
        encoded = await save(work, encoded, true, m);
        own(prepared.queried, context, m);
      }
    }
    if (publication && work.materializing && work.queried) {
      const materializing = work.materializing;
      const retired = m.take(
        await stepRetainedObservationErasure(
          config.pool,
          {
            partition: work.registration.partition,
            registration: work.registration.id,
            observation: materializing.snapshot.observation,
            incarnation: materializing.consumer.incarnation,
          },
          config.search,
          context,
        ),
      );
      if (retired.state !== 'removed') return { status: 'preparing', repair: job, cost: m.cost };
      owned.delete(materializing.snapshot.observation);
      work.materializing = null;
      encoded = await save(work, encoded, true, m);
    }
    let q = work.queried!;
    const plan = recovery.bootstrap.bookRequest?.capture ?? recovery.bootstrap.definition.capture;
    const preparedBook =
      page &&
      inlinePublishedPreparation &&
      work.bootstrap.coveragePublication &&
      q.snapshot.kind === 'prepared' &&
      isTextBookCapture(plan);
    const relevancePage =
      page && inlinePublishedPreparation && work.bootstrap.coveragePublication && isTextBookCapture(plan, 'relevance');
    const servingSubject =
      facet === undefined &&
      !publication &&
      !config.discoveryTarget &&
      work.bootstrap.coveragePublication !== undefined;
    // A repair delivery has no response owner. Keep its completed Subject build
    // on the registration until a reader claims it, even after worker restart.
    const awaitingReader =
      servingSubject &&
      !page &&
      m.maintenance &&
      !work.scoredLiteral &&
      q.snapshot.kind === 'prepared' &&
      !('representation' in plan || 'purpose' in plan);
    const servingDiscovery =
      page &&
      config.discoveryTarget &&
      !publication &&
      config.discoveryPreparation !== 'repair' &&
      q.snapshot.kind === 'pit';
    const freshTransfer =
      work.independentPit &&
      !work.adopted &&
      recovery.status === 'begun' &&
      (servingSubject || (servingDiscovery && work.bootstrap.coveragePublication !== undefined))
        ? freshPit?.transfer
        : undefined;
    const withdrawn = freshPit?.withdrawnDiscoveryBooks;
    // The new PIT is UUID-bracketed in custody. The inline page still checks
    // the canonical Book publication immediately before its first ranked query.
    const freshCleanRankedPage =
      page?.ownsCapture && openedRankedBookPit && freshTransfer !== undefined && withdrawn === undefined;
    if ((preparedBook || awaitingReader) && work.materializing) {
      // Segment retention and its registration CAS have committed the prepared tuple.
      // Its input PIT can drain independently of checking the serving incarnation.
      const pit = work.materializing;
      const [incarnation, closed] = await Promise.allSettled([
        physical(q, m, context),
        custody.closeObservation(pit, config.search, context),
      ]);
      if (closed.status === 'rejected') throw closed.reason;
      const retirement = m.take(closed.value);
      if (retirement.status !== 'closed') return m.unavailable('observation_lost');
      owned.delete(pit.snapshot.observation);
      work.materializing = null;
      if (incarnation.status === 'rejected') throw incarnation.reason;
    } else if (!freshCleanRankedPage) await physical(q, m, context, 'current', !!servingDiscovery);
    let transferred = false;
    // A mixed page transfers the adopted PIT directly from its original registration.
    // Both the first delivery and recovery use the same guarded handoff.
    const transferDiscoveryPit = servingDiscovery && !work.independentPit;
    if (!work.adopted && !publication) {
      // Native adopt joins the newly retained observation and performs the
      // Source CAS. The same invocation already recovered this exact cut.
      const recovered =
        bookCut || freshPit || attachedSubject
          ? recovery
          : m.takePreparation(await binding.recover({ bootstrap: work.bootstrap.id }, context));
      if (recovered.status === 'pending') return { status: 'preparing', repair: job, cost: m.cost };
      if (recovered.status !== 'begun' && recovered.status !== 'adopted') return m.unavailable('source_pending');
      if (!isDeepStrictEqual(retainedBootstrap(recovered.bootstrap), work.bootstrap))
        return m.unavailable('observation_lost');
      if (freshTransfer && page && recovered.status === 'begun') {
        if (withdrawn) {
          q = await verifyDiscoveryBookWithdrawals(q, withdrawn, m, context, page);
          work.queried = q;
        }
        // The transfer adopts the prepared Source cut before the first ranked candidate.
        const adoptedWork = boundedWork({ ...work, adopted: true });
        if (
          (withdrawn || freshCleanRankedPage) &&
          page.use &&
          config.discoveryBookView &&
          config.discoveryPreparation === undefined &&
          'representation' in plan &&
          publicFilterSourceOrigin(config.source)?.pool === config.pool
        ) {
          // Keep the retained claim reclaimable until this inline caller actually
          // requests ranking. START and the first dispatch reservation can then commit together.
          if (freshCleanRankedPage) page.firstBookHandoff = { transfer: freshTransfer, previous: encoded };
          else
            await startHandedOffPage(
              page,
              page.use,
              q,
              Math.min(600, 6 * (plan.pageSize ?? plan.size) + 3),
              { transfer: freshTransfer, previous: encoded },
              adoptedWork,
            );
        } else {
          const moved = m.takePreparation(await freshTransfer(q, encoded, adoptedWork));
          if (!('transferred' in moved) || !moved.transferred) return m.unavailable('source_pending');
          m.cost.frontierWrites += 2;
        }
        const cut = {
          definition: recovered.bootstrap.definition,
          covered: recovered.bootstrap.covered,
          ...(recovered.bootstrap.bookRequest && { bookRequest: recovered.bootstrap.bookRequest }),
        };
        if (servingSubject) page.bookCut = cut;
        else
          page.capturedCut = {
            ...cut,
            queried: structuredClone(q),
            ...(page.use && { adoptedWork }),
          };
        markUnpublishedIndependentPit(q);
        return { status: 'captured', queried: q, repair: job, cost: m.cost };
      }
      const adopted =
        recovered.status === 'adopted'
          ? recovered
          : m.take(
              freshPit
                ? await freshPit.adopt(q)
                : await binding.adopt({ bootstrap: work.bootstrap.id, queried: q }, context),
            );
      if (adopted.status !== 'adopted') return m.unavailable('source_pending');
      if (
        !isDeepStrictEqual(adopted.queried, q) ||
        !isDeepStrictEqual(retainedBootstrap(adopted.bootstrap), work.bootstrap) ||
        ((relevancePage || attachedSubject) &&
          (!isDeepStrictEqual(adopted.bootstrap.definition, recovery.bootstrap.definition) ||
            adopted.bootstrap.definition.readDefinition !== q.consumer.readDefinition ||
            adopted.bootstrap.definition.meaning.digest !== meaning.digest))
      )
        return m.unavailable('observation_lost');
      work.adopted = true;
      const transferValues = () => [
        work.registration.partition,
        work.registration.id,
        encoded,
        work.bootstrap.id,
        q.snapshot.observation,
        encodeWork(work),
      ];
      const grouped =
        bookCut &&
        page &&
        groupControl(page, 'transfer', q.snapshot.observation, work.registration.id, null, transferValues);
      const transfer =
        grouped ||
        ((preparedBook || relevancePage) &&
          m.sql(pageControls.transfer(1), transferValues()).then((result) => result.rows[0]));
      if (transfer) {
        if (!(await transfer)) return m.unavailable('source_pending');
        m.cost.frontierWrites += 2;
        transferred = true;
      } else if (!servingSubject && !transferDiscoveryPit) encoded = await save(work, encoded, true, m);
    }
    if (config.discoveryPreparation === 'repair' && !work.bootstrap.coveragePublication) {
      // Move the original work and release the registration together. A retry
      // finds either the enrollment or the same observation through its bootstrap.
      const moved = await m.sql(
        `WITH registration AS MATERIALIZED (
           SELECT partition_no,id FROM search.public_filter_registration
           WHERE (partition_no,id)=($1,$2) AND consumer_work=$3 AND consumer_bootstrap=$4 AND state='active'
           FOR UPDATE
         ), observation AS (
           UPDATE search.public_filter_observation o SET consumer_work=$3,consumer_bootstrap=$4
           FROM registration r WHERE (o.partition_no,o.registration,o.observation)=(r.partition_no,r.id,$5)
             AND o.state='open' AND o.consumer_work IS NULL
           RETURNING o.partition_no,o.registration
         )
         UPDATE search.public_filter_registration r SET consumer_work=NULL,consumer_bootstrap=NULL
         FROM observation o WHERE (r.partition_no,r.id)=(o.partition_no,o.registration) RETURNING r.id`,
        [work.registration.partition, work.registration.id, encoded, work.bootstrap.id, q.snapshot.observation],
      );
      if (moved.rowCount !== 1) return m.unavailable('source_pending');
      m.cost.frontierWrites += 2;
      return { status: 'preparing', repair: job, cost: m.cost };
    }
    if (awaitingReader) {
      // Clearing the registration here would strand this observation. A visitor
      // respecting Retry-After would then rebuild the first segment forever.
      await save(work, encoded, true, m);
      owned.delete(q.snapshot.observation);
      // Population disclosure needs the reader's transfer. Only the preparation job is done.
      return { status: 'preparing', repair: job, cost: m.cost, settledPreparation: true };
    }
    // Transfer work to this immutable observation before clearing the registration's bootstrap intent.
    if (!transferred && (servingSubject || transferDiscoveryPit)) {
      if (work.independentPit) {
        // Keep the reclaimable intent until the final immutable Source join succeeds.
        const joined = await join(q, undefined, m, context);
        if (!isDeepStrictEqual(joined.covered, work.bootstrap.covered)) return m.unavailable('observation_lost');
        // This page owns the original native registration, adoption and immutable definition.
        // Its real START and FINAL independently bind the physical observation, current
        // coverage and all original/terminal rows persisted by completePage.
        if (freshPit && page) page.bookCut = { definition: joined.definition, covered: joined.covered };
      }
      // Adoption can survive a lost reply. Move the exact work and release its registration together.
      const moved = await m.sql(work.independentPit ? transferServingPit : pageControls.transfer(1), [
        work.registration.partition,
        work.registration.id,
        encoded,
        work.bootstrap.id,
        q.snapshot.observation,
        transferDiscoveryPit ? boundedWork(work) : encodeWork(work),
        ...(work.independentPit
          ? [
              encodeNative(q),
              encodeNative(work.bootstrap.covered),
              Date.now(),
              q.consumer.incarnation,
              encodeNative(q.consumer),
            ]
          : []),
      ]);
      if (moved.rowCount !== 1) return m.unavailable('source_pending');
      m.cost.frontierWrites += 2;
      if (work.independentPit && page && freshPit) {
        markUnpublishedIndependentPit(q);
        return { status: 'captured', queried: q, repair: job, cost: m.cost };
      }
    } else if (
      !transferred &&
      !publication &&
      !config.discoveryTarget &&
      (q.snapshot.kind === 'prepared' || !work.bootstrap.coveragePublication)
    ) {
      if (!(await transferUnpublished(work, encoded, q, m))) return m.unavailable('source_pending');
      // The registration now owns the still-unpublished observation across
      // requests. Closing a request-local Suggest factory must not retire the
      // next repair's PIT. Only resumeUnpublishedPreparation can hand it back.
      owned.delete(q.snapshot.observation);
      if (!page && q.snapshot.kind === 'pit') return { status: 'preparing', repair: job, cost: m.cost };
      return (
        (await resumeUnpublishedPreparation(work.registration, q.snapshot.kind, m, context)) ??
        m.unavailable('observation_lost')
      );
    } else if (!transferred) {
      await save(work, null, false, m);
      await m.sql(
        'UPDATE search.public_filter_registration SET consumer_work=NULL,consumer_bootstrap=NULL WHERE (partition_no,id)=($1,$2) AND consumer_work=$3',
        [work.registration.partition, work.registration.id, encoded],
      );
    }

    if (publication) return { status: 'captured', queried: q, repair: job, cost: m.cost };
    if (page && attachedSubject) {
      // Transfer committed this observation's exact work before releasing the
      // registration. Keep the adopted cut local to this one page. A cursor
      // restoration rejoins the native owners and pays for that lookup.
      page.capturedCut = {
        definition: recovery.bootstrap.definition,
        covered: recovery.bootstrap.covered,
        queried: structuredClone(q),
      };
      return { status: 'captured', queried: q, repair: job, cost: m.cost };
    }
    if (page && bookCut) {
      // Native adoption has bound this exact cut and PIT. START checks the
      // live publication and immutable definition before the first search.
      page.bookCut = {
        definition: bookCut.definition,
        covered: bookCut.covered,
        ...(bookCut.bookPopulation ? { bookPopulation: bookCut.bookPopulation } : {}),
      };
      return { status: 'captured', queried: q, repair: job, cost: m.cost };
    }
    try {
      // On an adopted mixed page the native START and FINAL independently check its
      // publication. The join still verifies the exact registration, original cut and PIT.
      const mixedPage = Boolean(page && work.bootstrap.coveragePublication && 'representation' in plan);
      const joined = await join(q, undefined, m, context, undefined, mixedPage);
      if (!isDeepStrictEqual(joined.covered, work.bootstrap.covered)) return m.unavailable('observation_lost');
      if (page && (preparedBook || mixedPage))
        page.capturedCut = {
          definition: joined.definition,
          covered: joined.covered,
          ...(joined.bookRequest && { bookRequest: joined.bookRequest }),
          queried: structuredClone(q),
        };
      // An enclosing page starts once, after its complete native plan and cursor
      // boundary are closed. Baseline preparation cannot manufacture that start.
      if (!page) {
        const observation = await observe(q, null, undefined, m, context);
        if (!observationIsDisclosableFromUnknown(observation))
          return { status: 'preparing', repair: job, cost: m.cost };
        if ((await finishPreparationBuild(work, q, m, context)) !== 'complete')
          return { status: 'preparing', repair: job, cost: m.cost };
      }
      const bookFacet = m.maintenance && work.facetPopulation ? bookFacetOperand(joined.definition.capture) : undefined;
      return { status: 'captured', queried: q, repair: job, cost: m.cost, ...(bookFacet && { bookFacet }) };
    } catch (error) {
      if (error instanceof ConsumerFailure && ['source_pending', 'routing_incomplete'].includes(error.reason))
        return { status: 'preparing', repair: job, cost: m.cost };
      throw error;
    }
  }

  async function transferUnpublished(work: ConsumerWork, encoded: string, q: PublicFilterQueriedObservation, m: Meter) {
    // Keep the original locator until its receiver acknowledgements permit serving.
    // The sealed descriptor is a result. Only the registration advances the literal frontier.
    if (work.scoredLiteral) m.cost.resultWrites++;
    const moved = await pageSql(
      { m },
      { points: 4, keys: 8, writes: work.scoredLiteral ? 1 : 2 },
      `WITH owner AS MATERIALIZED (
         SELECT partition_no,id FROM search.public_filter_registration WHERE (partition_no,id)=($1,$2)
           AND consumer_bootstrap=$3 AND consumer_work=$4 AND state='active' FOR UPDATE
       ), moved AS (
         UPDATE search.public_filter_observation o SET consumer_work=$4,consumer_bootstrap=$3
         FROM owner r WHERE (o.partition_no,o.registration,o.observation)=(r.partition_no,r.id,$5)
           AND (CASE WHEN $6::boolean THEN o.prepared_build=$3
                     ELSE o.prepared_build IS NULL AND o.prepared_rows IS NULL END)
           AND o.state='open' AND o.consumer_work IS NULL RETURNING r.partition_no,r.id
       )
       UPDATE search.public_filter_registration r SET consumer_work=NULL FROM moved
       WHERE (r.partition_no,r.id)=(moved.partition_no,moved.id) RETURNING r.id`,
      () => [
        work.registration.partition,
        work.registration.id,
        work.bootstrap.id,
        encoded,
        q.snapshot.observation,
        q.snapshot.kind === 'prepared',
      ],
    );
    return moved.rowCount === 1;
  }

  async function resumeUnpublishedPreparation(
    registration: ConsumerWork['registration'],
    snapshot: 'pit' | 'prepared',
    m: Meter,
    context: PublicFilterConsumerContext,
    facetObservation?: FacetObservation,
    opening?: {
      page: Page;
      resolved: { definition: PublicFilterSourceDefinition; cost: PublicFilterCost };
      registered: { consumer: PublicFilterConsumer; cost: PublicFilterCost };
    },
  ): Promise<PublicFilterConsumerCapture | undefined> {
    if (!bootstrapBinding(binding)) return;
    const {
      rows: [saved],
    } = await pageSql<{
      bootstrap: string;
      observation: string;
      live: boolean;
      closing: boolean;
      kind: 'pit' | 'prepared';
      work: string | null;
    }>(
      { m },
      { points: 2, keys: 4, writes: 0 },
      `SELECT r.consumer_bootstrap AS bootstrap,o.observation,
         (o.state='open' AND o.expires_at>$3) AS live,o.state='closing' AS closing,o.consumer_work AS work,
         CASE WHEN o.prepared_build=r.consumer_bootstrap THEN 'prepared' ELSE 'pit' END AS kind
       FROM search.public_filter_registration r JOIN search.public_filter_observation o
         ON (o.partition_no,o.consumer_bootstrap,o.registration)=(r.partition_no,r.consumer_bootstrap,r.id)
       WHERE (r.partition_no,r.id)=($1,$2) AND r.state='active' AND r.consumer_work IS NULL
         AND (o.prepared_build=r.consumer_bootstrap OR (o.prepared_build IS NULL AND o.prepared_rows IS NULL))`,
      () => [registration.partition, registration.id, Date.now()],
    );
    // A previously disclosed statement cursor is bound to this one adopted
    // observation. A closed or replaced descriptor is a definite restart.
    const lost = () => ({ ...m.unavailable('observation_lost'), status: 'unready' as const });
    const resumeOnly = facetObservation && facetObservation.kind !== 'replacement';
    if (facetObservation && saved?.observation !== facetObservation.observation)
      return resumeOnly ? lost() : m.unavailable('source_pending');
    if (resumeOnly && !saved?.live) return lost();
    if (!saved) return;
    const release = () =>
      pageSql(
        { m },
        { points: 1, keys: 2, writes: 1 },
        `UPDATE search.public_filter_registration SET consumer_bootstrap=NULL
       WHERE (partition_no,id)=($1,$2) AND consumer_work IS NULL AND consumer_bootstrap=$3 RETURNING id`,
        () => [registration.partition, registration.id, saved.bootstrap],
      );
    // Expiry releases only the delivery pointer. Observation custody owns prior executions.
    if (
      !saved.live &&
      !(saved.closing && saved.kind === 'prepared' && saved.work && decodeWork(saved.work).facetPopulation)
    ) {
      await release();
      return;
    }
    if (!saved.work) return m.unavailable('observation_lost');
    const work = decodeWork(saved.work);
    const q = work.queried;
    if (
      !q ||
      q.snapshot.kind !== saved.kind ||
      work.bootstrap.snapshot !== q.snapshot.kind ||
      !isDeepStrictEqual(q.consumer, work.bootstrap.consumer) ||
      q.snapshot.observation !== saved.observation ||
      (q.snapshot.kind === 'prepared' && q.snapshot.build !== saved.bootstrap) ||
      work.bootstrap.id !== saved.bootstrap ||
      (work.bootstrap.coveragePublication && !work.facetPopulation && !work.scoredLiteral) ||
      (work.scoredLiteral &&
        (work.materializing !== null ||
          q.snapshot.kind !== 'prepared' ||
          q.snapshot.generation !== 1n ||
          work.execution !== null)) ||
      !work.adopted ||
      !isDeepStrictEqual(work.registration, registration)
    )
      return m.unavailable('observation_lost');
    // The worker still holds the bootstrap lease. Scheduling the adopted
    // observation separately would let a second worker claim the same repair.
    const pending = bootstrapRepair(registration.partition, q.consumer, saved.bootstrap);
    // A sealed result has no population job to run on behalf of a waiting visitor.
    const waiting = () =>
      work.scoredLiteral
        ? m.unavailable('source_pending')
        : { status: 'preparing' as const, repair: pending, cost: m.cost };
    if (q.snapshot.kind !== snapshot) return waiting();
    const retire = async () => {
      const retired = await closeExact(q, context, false, undefined, m);
      if (!retired) {
        // A pending abort has committed the Source barrier. A failed
        // operation leaves retirement unproved and cannot start a replacement.
        const result = m.takePreparation(await binding.abort({ bootstrap: saved.bootstrap }, context));
        if (result.status !== 'pending' && result.status !== 'aborted') return m.unavailable('observation_lost');
      }
      if (resumeOnly) return lost();
      // Release only this delivery after both owners have stopped new use.
      if ((await release()).rowCount !== 1) return m.unavailable('source_pending');
    };
    if (saved.closing || (facetObservation && facetObservation.kind !== 'continuation')) {
      if (!work.facetPopulation) return m.unavailable('source_pending');
      return retire();
    }
    // Only an already transferred literal can take this read-only path. Missing
    // native composition uses ordinary recovery. A refused sighting cannot retry
    // through recovery, which could itself perform an adoption.
    const delivery =
      opening &&
      work.scoredLiteral === true &&
      registration.partition === 0 &&
      publicFilterSourceOrigin(config.source)?.pool === config.pool &&
      isDeepStrictEqual(work, {
        ...initialCaptureWork(registration, work.bootstrap),
        queried: q,
        adopted: true,
        scoredLiteral: true,
      })
        ? await advanceNativePublicFilterPreparation(
            binding,
            { source: config.source, literalDelivery: q, registration: registration.id },
            context,
          )
        : null;
    const recovered = m.takePreparation(delivery ?? (await binding.recover({ bootstrap: saved.bootstrap }, context)));
    if (
      recovered.status !== 'adopted' ||
      !isDeepStrictEqual(recovered.queried, q) ||
      !isDeepStrictEqual(retainedBootstrap(recovered.bootstrap), work.bootstrap)
    )
      return m.unavailable('source_pending');
    if (delivery && opening) {
      if (
        !isDeepStrictEqual(q.consumer, opening.registered.consumer) ||
        !isDeepStrictEqual(recovered.bootstrap.definition, opening.resolved.definition)
      )
        return m.unavailable('observation_lost');
      m.matchLiteralInputs(opening.resolved.cost, opening.registered.cost);
    }
    try {
      await physical(q, m, context);
      // Native recovery has already joined the exact observation to its coverage cut.
      // The sealed worker checked completion before transfer and First rechecks it under use.
      const joined = work.scoredLiteral ? recovered.bootstrap : await join(q, undefined, m, context);
      if (!isDeepStrictEqual(joined.covered, work.bootstrap.covered)) return m.unavailable('observation_lost');
      if (work.scoredLiteral && !subjectScoreOperand(joined.definition.capture))
        return m.unavailable('observation_lost');
      if (work.facetPopulation !== undefined) {
        const capture = joined.definition.capture;
        if (!('facetPopulation' in capture) || capture.facetPopulation !== work.facetPopulation)
          return m.unavailable('observation_lost');
      }
      const current =
        work.facetPopulation === undefined
          ? await observe(q, null, undefined, m, context)
          : m.take(
              await config.source.readPrivacyReductionHeads({ kind: 'population', queried: q, start: null, context }),
            );
      if (
        work.facetPopulation &&
        current.status === 'unready' &&
        current.changedFacet?.observation === q.snapshot.observation &&
        current.changedFacet.property === work.facetPopulation
      )
        return retire();
      if (
        current.status !== 'observed' ||
        current.coverage !== 'all_native_homes' ||
        !current.routingComplete ||
        !observationIsDisclosableFromUnknown(current) ||
        (!work.scoredLiteral && (await finishPreparationBuild(work, q, m, context)) !== 'complete')
      )
        return waiting();
    } catch (error) {
      if (error instanceof ConsumerFailure && ['source_pending', 'routing_incomplete'].includes(error.reason))
        return waiting();
      throw error;
    }
    // Retain the population descriptor until retirement. It owns every
    // finite facet step, including continuations after process loss.
    if (work.facetPopulation === undefined) {
      if ((await release()).rowCount !== 1) return m.unavailable('source_pending');
      own(q, context, m);
      if (delivery && opening) {
        const { definition, covered } = recovered.bootstrap;
        opening.page.literalDelivery = {
          queried: recovered.queried,
          expectedWork: saved.work,
          cut: { definition, covered },
        };
      }
    }
    const repair = work.facetPopulation === undefined ? { consumer: q.consumer, job: q.snapshot.observation } : pending;
    return { status: 'captured', queried: q, repair, cost: m.cost };
  }

  async function capturePlan(
    plan: PublicCanonicalCaptureInput,
    snapshot: 'pit' | 'prepared',
    context: PublicFilterConsumerContext,
    page?: Page,
    publication?: Readonly<{ job: string; consumer: PublicFilterConsumer }>,
    preparationMeter?: { meter: Meter; scheduleFacet?: true; facetObservation?: FacetObservation },
    selectBookFirstWindow = false,
    waitForRank?: BookRankWait,
    stockRankMembers?: readonly StockBookRankMember[],
    sealStockRank?: () => Promise<readonly StockBookRankMember[]>,
  ): Promise<PublicFilterConsumerCapture> {
    let unpublished: { registration: string; bootstrap: string } | undefined;
    let undispatchedRank: typeof unpublished;
    let grantedOpen = false;
    const m = page?.m ?? preparationMeter?.meter ?? meter(context);
    if (snapshot !== 'pit' && snapshot !== 'prepared') throw new TypeError('Unknown immutable snapshot kind');
    if (
      'typeFacet' in plan &&
      (snapshot !== 'prepared' ||
        publication ||
        config.discoveryTarget ||
        'representation' in plan ||
        'purpose' in plan)
    )
      return m.unavailable('registration_missing');
    // All grammar, private-owner and optional DSL validation precedes the first native call.
    let canonical: PublicCanonicalCaptureInput;
    if ('representation' in plan) {
      if (plan.text !== undefined) validateText(plan.text);
      const compiled = compileDiscoveryConsumerCapture(plan, meaning, config.registry);
      canonical = freeze(structuredClone(compiled.capture));
    } else if ('purpose' in plan) {
      validatePublicSuggestionInput(plan);
      canonical = freeze(structuredClone(plan));
    } else canonical = compilePublicFilterConsumerCapture(plan, meaning).capture;
    if ('facetPopulation' in canonical && (snapshot !== 'prepared' || publication || config.discoveryTarget))
      return m.unavailable('registration_missing');
    const mixedPage = 'representation' in canonical ? page : undefined;
    try {
      m.check();
      if (
        mixedPage?.ownsCapture &&
        mixedPage.predecessor === undefined &&
        snapshot === 'pit' &&
        !publication &&
        config.discoveryTarget &&
        m.inputLimit - m.cost.inputKeys >= 80 &&
        requiresBookRank(canonical) &&
        publicFilterSourceOrigin(config.source)?.pool === config.pool &&
        binding.beginBookRequest
      ) {
        const rankRecheckDelayMs = 60;
        const terms = await requiredTerms?.(m.native, config.discoveryTarget, canonical);
        const scopedRankKeys = DISCOVERY_BOOK_RANK_CLAIM_KEYS + DISCOVERY_BOOK_RANK_SCOPED_KEYS;
        let opening: { work: ConsumerWork; encoded: string; remaining: number } | undefined;
        const named = await binding.beginBookRequest(
          {
            source: config.source,
            meaning,
            capture: canonical,
            target: config.discoveryTarget,
            prepareOpen(registration, bootstrap, attachedInputKeys) {
              const remaining = m.inputLimit - m.cost.inputKeys - attachedInputKeys;
              if (remaining < DISCOVERY_BOOK_RANK_CLAIM_KEYS) return { reason: 'source_pending' };
              const work = initialCaptureWork({ partition: 0, id: registration }, retainedBootstrap(bootstrap), true);
              if (stockRankMembers?.length) work.stockRankMembers = stockRankMembers;
              let encoded: string;
              try {
                encoded = boundedWork(work);
              } catch (error) {
                if (error instanceof ConsumerFailure) return { reason: error.reason };
                throw error;
              }
              // Retain the exact original even if PostgreSQL commits but the
              // acknowledgement is lost. No request can reach OpenSearch yet.
              unpublished = undispatchedRank = { registration, bootstrap: bootstrap.id };
              opening = { work, encoded, remaining };
              return {
                work: encoded,
                ...(terms && { terms }),
                scoped: remaining >= scopedRankKeys,
                ...(waitForRank && remaining >= 2 * scopedRankKeys && context.deadline > Date.now() + rankRecheckDelayMs
                  ? { retryPendingRank: true }
                  : {}),
              };
            },
          },
          context,
        );
        if (named.status === 'begun') {
          if (!opening) return m.unavailable('observation_lost');
          const admission = named.rankedOpen;
          m.takePreparation(named, admission.cost);
          const fresh = named.freshPit;
          if (!fresh?.transfer || !named.bootstrap.bookRequest || !fresh.independent)
            return m.unavailable('observation_lost');
          const { work, encoded } = opening;
          let rankInputs = opening.remaining;
          mixedPage.captureWitness = { stage: 'published-coverage' };
          let owner: RankedBookPitOwner;
          if ('retry' in admission) {
            mixedPage.observeRank?.('claim_pending');
            if (!waitForRank || context.deadline <= Date.now() + rankRecheckDelayMs)
              return m.unavailable('observation_lost');
            // The first transaction committed a new claim without authorizing engine dispatch.
            // A funded park gives the writer time to settle. Either way, resume only through
            // the native check of this same committed claim.
            await waitForRank(rankRecheckDelayMs);
            m.check();
            const retried = m.take(await admission.retry());
            if (!('unopened' in retried) || !retried.unopened || !retried.rankedOwner) {
              mixedPage.observeRank?.(
                'rankPending' in retried && retried.rankPending ? 'claim_retry_pending' : 'claim_retry_unavailable',
              );
              return m.unavailable('observation_lost');
            }
            mixedPage.observeRank?.('claim_retry_granted');
            owner = retried.rankedOwner;
            rankInputs -= admission.cost.inputKeys;
          } else {
            mixedPage.observeRank?.('claim_granted');
            owner = admission.rankedOwner;
          }
          m.cost.frontierWrites++;
          const historyHeadroom =
            DISCOVERY_BOOK_RANK_CLAIM_KEYS +
            DISCOVERY_BOOK_RANK_RETENTION_KEYS +
            2 * (DISCOVERY_BOOK_RANK_CUT_KEYS + DISCOVERY_BOOK_RANK_SCOPED_KEYS) +
            DISCOVERY_BOOK_RANK_OPEN_HISTORY_KEYS;
          const result = await advanceCapture(work, encoded, m, context, mixedPage, undefined, true, false, {
            bootstrap: named.bootstrap,
            adopt: fresh.adopt,
            transfer: fresh.transfer,
            ...(sealStockRank && { sealStockRank }),
            ...(selectBookFirstWindow &&
              config.discoveryBookView &&
              !config.discoveryPreparation &&
              canCommitPopulationRole(mixedPage) && { bookAdoption: fresh.bookAdoption }),
            admitRankedOpen: async () => {
              if (!undispatchedRank) return;
              undispatchedRank = undefined;
              grantedOpen = true;
              return {
                status: 'granted',
                owner,
                ...(rankInputs >= historyHeadroom && { allowRankHistory: true }),
                fund: m.check,
              };
            },
          });
          if (result.status === 'captured') unpublished = undefined;
          return result;
        }
        if (named.status === 'rank_unavailable') {
          mixedPage.observeRank?.('claim_unavailable');
          // Both writes rolled back before the rank refusal was returned.
          unpublished = undispatchedRank = undefined;
          mixedPage.captureWitness = { stage: 'published-coverage' };
          m.takePreparation(named);
          return m.unavailable(named.reason);
        }
        m.takePreparation(named);
        if (named.status !== 'not_covered') return m.unavailable('source_pending');
      }
      const resolved = m.take(await binding.resolve({ source: config.source, meaning, capture: canonical }, context));
      if (resolved.status !== 'resolved') {
        if (mixedPage) mixedPage.captureWitness = { stage: 'definition', reason: resolved.reason };
        return m.unavailable(resolved.reason === 'deadline' ? 'deadline' : 'source_pending');
      }
      if (mixedPage) mixedPage.captureWitness = { stage: 'definition' };
      if (
        !isDeepStrictEqual(resolved.definition.capture, canonical) ||
        !isDeepStrictEqual(resolved.definition.meaning, meaning)
      )
        return m.unavailable('registration_missing');
      let bookScope: Parameters<PublicFilterCustody['register']>[0]['bookScope'];
      let activeDiscovery = false;
      if ('representation' in canonical) {
        if (!config.registry) return m.unavailable('dependency_unavailable');
        const scope = config.discoveryTarget;
        if (config.discoveryBookView && scope && !config.discoveryPreparation) {
          if (target !== discoveryIndexName(scope.prefix, scope.generation))
            return m.unavailable('incarnation_changed');
          const { prefix, generation, uuid, incarnation } = scope;
          bookScope = {
            prefix,
            generation,
            uuid,
            incarnation,
            kinds: config.registry.entries.map((entry) => entry.kind),
          };
        } else activeDiscovery = (await mixedGeneration(m)) === 'active';
      }
      const assetEnrollment = config.discoveryPreparation === 'enrollment';
      const assetPlan =
        activeDiscovery &&
        mixedPage &&
        snapshot === 'pit' &&
        !publication &&
        config.discoveryTarget &&
        config.registry &&
        (assetEnrollment || !config.discoveryPreparation) &&
        'representation' in canonical
          ? assetCoveragePlan(canonical, config.registry, meaning.release, assetEnrollment)
          : undefined;
      // Keep the worker and eligible asset readers in the same consumer generation.
      // Unrelated Book, Home and type-only reads cannot borrow this broader proof.
      const configuration = resolved.definition.source.configuration;
      const consumerGeneration = assetPlan ? 'asset-numbers-v2:' + configuration : configuration;
      if (mixedPage) mixedPage.captureWitness = { stage: 'registration' };
      const registered = m.take(
        await custody.register(
          {
            definition: { ...resolved.definition, meaning },
            physicalTarget: target,
            consumerGeneration: publication?.consumer.consumerGeneration ?? consumerGeneration,
            projectionGeneration: resolved.definition.readDefinition,
            catalogue: null,
            ...(bookScope ? { bookScope } : {}),
          },
          config.search,
          context,
          bookScope ? m.native : undefined,
        ),
      );
      if (registered.status !== 'registered')
        return m.unavailable(
          registered.bookScopeFailure ??
            (bookScope && registered.reason === 'owner_unavailable'
              ? 'dependency_unavailable'
              : 'registration_missing'),
        );
      const previous = page?.predecessor;
      if (previous && !isDeepStrictEqual(previous, registered.consumer)) {
        const next = registered.consumer;
        if (
          !binding.readDefinition ||
          !previous.readDefinition ||
          previous.projectionGeneration !== previous.readDefinition ||
          next.projectionGeneration !== next.readDefinition ||
          !isDeepStrictEqual(
            { ...previous, readDefinition: next.readDefinition, projectionGeneration: next.projectionGeneration },
            next,
          )
        )
          return m.unavailable('incarnation_changed');
        const original = m.take(
          await binding.readDefinition({ source: config.source, id: previous.readDefinition }, context),
        );
        if (original.status !== 'resolved')
          return m.unavailable(original.reason === 'deadline' ? 'deadline' : 'source_pending');
        if (
          original.definition.readDefinition !== previous.readDefinition ||
          !sameKeysetScope(original.definition, resolved.definition)
        )
          return m.unavailable('incarnation_changed');
      }
      const registration = registered.registration;
      const facet = preparationMeter?.facetObservation;
      if (facet && facet.kind !== 'replacement' && 'facetPopulation' in canonical) {
        return (
          (await resumeUnpublishedPreparation(registration, snapshot, m, context, facet)) ??
          m.unavailable('source_pending')
        );
      }
      const preparation = {
        source: config.source,
        meaning,
        capture: canonical,
        consumer: registered.consumer,
        snapshot,
      };
      const discoveryBookPit =
        mixedPage !== undefined &&
        config.discoveryBookView &&
        snapshot === 'pit' &&
        !publication &&
        config.discoveryPreparation === undefined;
      const bookRegistrationReplay = discoveryBookPit ? registered.bookRegistrationReplay : undefined;
      const rankedOpening =
        discoveryBookPit && !m.enrollmentOnly && requiresBookRank(canonical)
          ? (claim: string) => rankedBookWorkParts(registration, registered.consumer, claim)
          : undefined;
      const availablePreparationInputs = () =>
        Math.max(0, m.inputLimit - m.cost.inputKeys - PUBLIC_FILTER_PREPARATION_INPUT_RESERVE);
      if (page && snapshot === 'pit' && !publication && 'bookTypeList' in canonical && canonical.bookTypeList)
        page.bookBinding = true;
      const old =
        registered.consumerWork !== undefined
          ? { consumer_work: registered.consumerWork }
          : (
              await m.sql<{ consumer_work: string | null }>(
                'SELECT consumer_work FROM search.public_filter_registration WHERE (partition_no,id)=($1,$2)',
                [registration.partition, registration.id],
              )
            ).rows[0];
      // An older private repair may remain independently recoverable while the
      // shared Book view can already certify a new serving cut.
      const exactAttachment =
        old?.consumer_work && discoveryBookPit
          ? await advanceNativePublicFilterPreparation(
              binding,
              {
                ...preparation,
                definition: resolved.definition,
                inputLimit: availablePreparationInputs(),
                usePublishedCoverage: 'discovery-book-attach-only',
                ...(bookRegistrationReplay && { bookRegistrationReplay }),
                ...(rankedOpening && { rankedBookWorkParts: rankedOpening }),
              },
              context,
            )
          : null;
      const attached = exactAttachment?.status === 'begun' ? exactAttachment : null;
      if (exactAttachment && !attached) {
        m.takePreparation(exactAttachment);
        if ('withdrawalGate' in exactAttachment && exactAttachment.withdrawalGate === 'discovery_book_copy_pending') {
          if (mixedPage) mixedPage.captureWitness = { stage: 'begin', reason: exactAttachment.reason };
          return m.unavailable('source_pending');
        }
      }
      if (old?.consumer_work && !attached) {
        let encoded = old.consumer_work;
        const retained = decodeWork(encoded);
        // Another reader can win the reservation while this sibling is resolving.
        // Wake that original instead of enrolling its next homes on the request.
        if (
          preparationMeter?.scheduleFacet &&
          'facetPopulation' in canonical &&
          retained.bootstrap.snapshot === 'prepared' &&
          !retained.bootstrap.coveragePublication &&
          isDeepStrictEqual(retained.bootstrap.consumer, registered.consumer) &&
          isDeepStrictEqual(retained, initialCaptureWork(registration, retained.bootstrap))
        )
          return {
            status: 'preparing',
            repair: bootstrapRepair(registration.partition, registered.consumer, retained.bootstrap.id),
            cost: m.cost,
          };
        if (
          !publication &&
          !config.discoveryTarget &&
          retained.bootstrap.coveragePublication &&
          retained.bootstrap.snapshot === 'pit' &&
          isDeepStrictEqual(retained.bootstrap.consumer, registered.consumer) &&
          isDeepStrictEqual(retained, initialCaptureWork(registration, retained.bootstrap))
        ) {
          // An interrupted opener can leave a retained PIT before its work CAS.
          // Recover only the original expired receipt. The normal Source fence
          // and physical close below still decide whether the claim can retire.
          reservePageWork({ m }, { points: 2, keys: 4, writes: 0 });
          const original = await interruptedOpenPit.run(m.pool, {
            partition_no: registration.partition,
            registration: registration.id,
            covered: encodeNative(retained.bootstrap.covered),
            now_ms: String(Date.now()),
          });
          if (original) {
            const q = decodeNative<PublicFilterQueriedObservation>(original.queried);
            if (
              q.snapshot.kind !== 'pit' ||
              q.snapshot.observation !== original.observation ||
              !isDeepStrictEqual(q.consumer, registered.consumer) ||
              encodeNative(q) !== original.queried
            )
              return m.unavailable('observation_lost');
            retained.queried = q;
            encoded = await save(retained, encoded, true, m);
          }
        }
        // A previous request may have ended between physical adoption and the Search handoff.
        const releaseAdopted = bootstrapBinding(binding) && binding.releaseAdoptedRegistration;
        const claim =
          !publication && !config.discoveryTarget && retained.bootstrap.coveragePublication && retained.queried
            ? {
                bootstrap: retained.bootstrap.id,
                registration: registration.id,
                observation: retained.queried.snapshot.observation,
                work: encoded,
              }
            : undefined;
        let handoff;
        if (claim && releaseAdopted) {
          handoff = m.takePreparation(await releaseAdopted(claim, context));
          if (handoff.status === 'closing') {
            for (const observation of handoff.observations) {
              const closed = m.takePreparation(await custody.closeObservation(observation, config.search, context));
              if (closed.status !== 'closed') return m.unavailable('source_pending');
            }
            handoff = m.takePreparation(await releaseAdopted(claim, context));
            if (handoff.status !== 'released') return m.unavailable('source_pending');
          }
        }
        let retired = false;
        if (
          handoff?.status === 'pending' &&
          !retained.adopted &&
          retained.queried &&
          bootstrapBinding(binding) &&
          binding.fenceExpiredRegistration
        ) {
          const claim = { bootstrap: retained.bootstrap.id, registration: registration.id, work: encoded };
          const fence = m.takePreparation(await binding.fenceExpiredRegistration(claim, context));
          if (fence.status === 'fenced') {
            const observations = retained.materializing
              ? [retained.queried, retained.materializing]
              : [retained.queried];
            for (const observation of observations) {
              const closed = m.takePreparation(await custody.closeObservation(observation, config.search, context));
              if (closed.status !== 'closed') return m.unavailable('source_pending');
            }
            const original = retained.materializing ?? retained.queried;
            const cleared = m.takePreparation(
              await binding.abort(
                {
                  bootstrap: claim.bootstrap,
                  closedPreparation: {
                    registration: claim.registration,
                    work: claim.work,
                    observation: original.snapshot.observation,
                  },
                },
                context,
              ),
            );
            if (cleared.status !== 'aborted') return m.unavailable('source_pending');
            retired = true;
          }
        }
        if (handoff?.status !== 'released' && !retired) {
          if (config.discoveryPreparation === 'enrollment' && retained.bootstrap.coveragePublication)
            return m.unavailable('source_pending');
          if (page)
            page.captureWitness = {
              stage: retained.bootstrap.coveragePublication ? 'published-coverage' : 'retained-population-bootstrap',
            };
          // Keep the original job addressable if another reader requested a different snapshot.
          if (
            retained.bootstrap.snapshot !== snapshot ||
            (page && config.discoveryTarget && !retained.bootstrap.coveragePublication)
          )
            return {
              status: 'preparing',
              repair: bootstrapRepair(registration.partition, retained.bootstrap.consumer, retained.bootstrap.id),
              cost: m.cost,
            };
          // A fresh Subject request can leave its original PIT and a partial
          // segment behind. Fund the same bounded progress when resuming that cut.
          const resumeSubjectPreparation =
            page !== undefined && !config.discoveryTarget && !publication && retained.bootstrap.snapshot === 'prepared';
          return await advanceCapture(retained, encoded, m, context, page, publication, resumeSubjectPreparation);
        }
      }
      if (config.discoveryPreparation === 'enrollment') {
        const parent = await m.sql(
          `SELECT 1 FROM search.public_filter_observation
           WHERE (partition_no,registration)=($1,$2) AND state='open' AND expires_at>$3
             AND consumer_work IS NULL LIMIT 1`,
          [registration.partition, registration.id, Date.now()],
        );
        if (parent.rows.length > 0) {
          if (mixedPage)
            mixedPage.captureWitness = {
              stage: 'open-registration-observation',
              reason: 'observation_without_consumer_work',
            };
          return m.unavailable('source_pending');
        }
      }
      if (!publication && !config.discoveryTarget && registered.consumerBootstrap !== null) {
        const opening =
          page && !previous && !facet && snapshot === 'prepared' && subjectScoreOperand(canonical)
            ? { page, resolved, registered }
            : undefined;
        const resumed = await resumeUnpublishedPreparation(registration, snapshot, m, context, facet, opening);
        if (resumed) return resumed;
      }
      if (!bootstrapBinding(binding)) return m.unavailable('source_pending');
      if (mixedPage) mixedPage.captureWitness = { stage: 'begin' };
      let assetRegistration: string | null | undefined;
      if (assetPlan && assetEnrollment) assetRegistration = registration.id;
      else if (assetPlan) {
        // Resolve only the worker's exact released definition. A visitor never creates it.
        const parent = m.takePreparation(
          await binding.resolve({ source: config.source, meaning, capture: assetPlan, readOnly: true }, context),
        );
        if (parent.status === 'resolved') {
          const definition = parent.definition;
          if (
            !isDeepStrictEqual(definition.source, resolved.definition.source) ||
            !isDeepStrictEqual(definition.capture, assetPlan) ||
            !isDeepStrictEqual(definition.meaning, meaning)
          )
            return m.unavailable('registration_missing');
          assetRegistration = publicFilterRegistrationIdentity(
            { definition, physicalTarget: target, consumerGeneration, projectionGeneration: definition.readDefinition },
            registered.consumer.incarnation,
          ).identity.id;
        } else if (parent.reason === 'definition_missing') assetRegistration = null;
        else return m.unavailable(parent.reason === 'deadline' ? 'deadline' : 'source_pending');
      }
      const inputLimit = availablePreparationInputs();
      const group =
        page && !publication && snapshot === 'pit' && 'bookTypeList' in canonical && canonical.bookTypeList
          ? composedBookCapture(
              binding,
              { ...preparation, definition: resolved.definition, inputLimit },
              context,
              m.takePreparation,
            )
          : undefined;
      const grouped = await group;
      const reserveFacet =
        preparationMeter?.scheduleFacet && 'facetPopulation' in canonical
          ? (client: PoolClient, bootstrap: PublicSourceBootstrap) => {
              if (registration.partition !== 0 || !isDeepStrictEqual(bootstrap.consumer, registered.consumer))
                throw new ConsumerFailure('registration_missing');
              const work = initialCaptureWork(registration, retainedBootstrap(bootstrap));
              return retainFacetRepair(
                client,
                targetParts(target).prefix,
                registration.id,
                bootstrap.id,
                registered.consumer,
                boundedWork(work),
              );
            }
          : undefined;
      const native =
        grouped ??
        attached ??
        (await advanceNativePublicFilterPreparation(
          binding,
          {
            ...preparation,
            definition: resolved.definition,
            ...(reserveFacet && { reserveFacet }),
            ...(bookRegistrationReplay && { bookRegistrationReplay }),
            ...(rankedOpening && { rankedBookWorkParts: rankedOpening }),
            ...(assetRegistration !== undefined && { assetRegistration }),
            // A statement facet keeps one durable generation across page sizes.
            // Its smallest support FINAL requires the independent home baseline.
            ...(!publication &&
            !('facetPopulation' in canonical) &&
            ('representation' in canonical
              ? Boolean(config.discoveryTarget)
              : 'purpose' in canonical || canonical.catalogueCoverage !== true)
              ? {
                  usePublishedCoverage:
                    config.discoveryPreparation === 'enrollment'
                      ? ('reconcile' as const)
                      : page &&
                          snapshot === 'pit' &&
                          ('representation' in canonical
                            ? config.discoveryTarget && config.discoveryPreparation !== 'repair'
                            : !config.discoveryTarget &&
                              ('purpose' in canonical ||
                                rankedBookCapture(canonical) ||
                                isNameOrderedCatalogueCapture(canonical) ||
                                canonical.bookCharacterIndex ||
                                preparedCataloguePlan(canonical)?.branching))
                        ? discoveryBookPit
                          ? ('discovery-book-pit' as const)
                          : ('independent-pit' as const)
                        : (true as const),
                }
              : {}),
            inputLimit,
          },
          context,
        ));
      const attachedRank = native?.status === 'begun' ? native.freshPit?.attachedRank : undefined;
      if (native?.status === 'begun' && attachedRank?.unopened) {
        undispatchedRank = { registration: registration.id, bootstrap: native.bootstrap.id };
        m.cost.frontierWrites++;
      }
      const begun =
        grouped ?? m.takePreparation(native ?? (await binding.begin(preparation, context)), attachedRank?.cost);
      if (begun.status === 'repairing') {
        if (mixedPage) mixedPage.captureWitness = { stage: 'population-repair' };
        return {
          status: 'preparing',
          repair: bootstrapRepair(registration.partition, registered.consumer, begun.bootstrapId),
          cost: m.cost,
        };
      }
      if (begun.status !== 'begun' && begun.status !== 'preparing') {
        if (mixedPage) mixedPage.captureWitness = { stage: 'begin', reason: begun.reason };
        if ('bookTypeList' in canonical && canonical.bookTypeList)
          return { ...m.unavailable('source_pending'), sourceReason: begun.withdrawalGate ?? begun.reason };
        return m.unavailable('source_pending');
      }
      if (config.discoveryPreparation === 'enrollment' && begun.bootstrap.coveragePublication)
        return m.unavailable('source_pending');
      if (page)
        page.captureWitness = {
          stage: begun.bootstrap.coveragePublication ? 'published-coverage' : 'population-bootstrap',
        };
      if (
        !isDeepStrictEqual(begun.bootstrap.definition, resolved.definition) ||
        !isDeepStrictEqual(begun.bootstrap.consumer, registered.consumer) ||
        begun.bootstrap.snapshot !== snapshot
      )
        return m.unavailable('registration_missing');
      const work = initialCaptureWork(
        registration,
        retainedBootstrap(begun.bootstrap),
        native?.status === 'begun' ? native.freshPit?.independent : undefined,
      );
      if (work.independentPit) unpublished = { registration: registration.id, bootstrap: work.bootstrap.id };
      const fresh =
        page && !publication && native?.status === 'begun' && (!config.discoveryTarget || native.freshPit?.independent)
          ? native.freshPit
          : undefined;
      // The persisted new claim proves no PIT was dispatched. Only the original opener
      // may install its first work and acquire physical dispatch in one transition.
      const initializeAtOpen = fresh?.independent === true && !m.enrollmentOnly;
      const encoded = initializeAtOpen
        ? boundedWork(work)
        : await save(work, null, true, m, page?.bookBinding ? page : undefined, 'claim');
      if (
        begun.status === 'preparing' ||
        m.enrollmentOnly ||
        // Registration spent this turn's frontier. Reopen the original cut before acquiring its PIT.
        (!publication && canPrepareLiteral(work, canonical)) ||
        (page && config.discoveryTarget && !work.bootstrap.coveragePublication)
      ) {
        m.enrollmentAdvanced = begun.status === 'preparing' && begun.enrollmentAdvanced;
        return {
          status: 'preparing',
          repair: bootstrapRepair(registration.partition, work.bootstrap.consumer, work.bootstrap.id),
          cost: m.cost,
        };
      }
      const bookPage =
        page !== undefined &&
        native?.status === 'begun' &&
        snapshot === 'pit' &&
        'bookTypeList' in canonical &&
        canonical.bookTypeList === true &&
        begun.bootstrap.coveragePublication !== undefined;
      const claim = fresh && !fresh.independent ? m.take(await fresh.unopened()) : undefined;
      if (claim && !('unopened' in claim)) return m.unavailable('source_pending');
      let deliveredAttachedRank = false;
      const admitOpen = async (ranked?: true) => {
        if (!fresh || (attachedRank && (!ranked || deliveredAttachedRank))) return;
        deliveredAttachedRank = attachedRank !== undefined;
        const remainingRankInputs = m.inputLimit - m.cost.inputKeys + (attachedRank?.cost.inputKeys ?? 0);
        const mode =
          ranked && remainingRankInputs >= DISCOVERY_BOOK_RANK_CLAIM_KEYS + DISCOVERY_BOOK_RANK_SCOPED_KEYS
            ? 'scoped'
            : ranked;
        const historyHeadroom =
          DISCOVERY_BOOK_RANK_CLAIM_KEYS +
          DISCOVERY_BOOK_RANK_RETENTION_KEYS +
          2 * (DISCOVERY_BOOK_RANK_CUT_KEYS + DISCOVERY_BOOK_RANK_SCOPED_KEYS) +
          DISCOVERY_BOOK_RANK_OPEN_HISTORY_KEYS;
        const allowRankHistory = mode === 'scoped' && remainingRankInputs >= historyHeadroom;
        const admission = attachedRank ?? (await fresh.unopened(initializeAtOpen ? encoded : undefined, mode));
        if (ranked && page?.observeRank)
          page.observeRank(
            'unopened' in admission && admission.unopened && admission.rankedOwner
              ? 'claim_granted'
              : 'rankPending' in admission && admission.rankPending
                ? 'claim_pending'
                : 'claim_unavailable',
          );
        if (!('unopened' in admission) || !admission.unopened) {
          if (!attachedRank) m.take(admission);
          if ('rankPending' in admission && admission.rankPending) return { status: 'rank_pending' as const };
          return;
        }
        if (initializeAtOpen && !attachedRank) m.cost.frontierWrites++;
        undispatchedRank = undefined;
        grantedOpen = true;
        return {
          status: 'granted' as const,
          owner: admission.rankedOwner,
          ...(allowRankHistory && { allowRankHistory: true as const }),
          fund: () => (attachedRank ? m.check() : m.take(admission)),
        };
      };
      const result = await advanceCapture(
        work,
        encoded,
        m,
        context,
        page,
        publication,
        true,
        bookPage,
        fresh && (fresh.independent || claim?.unopened)
          ? {
              bootstrap: begun.bootstrap,
              adopt: fresh.adopt,
              ...(fresh.transfer ? { transfer: fresh.transfer } : {}),
              ...(fresh.withdrawnDiscoveryBooks ? { withdrawnDiscoveryBooks: fresh.withdrawnDiscoveryBooks } : {}),
              ...(fresh.independent
                ? {
                    admitPhysicalOpen: async () => {
                      const admitted = await admitOpen();
                      if (admitted?.status === 'granted') return admitted.fund;
                    },
                    admitRankedOpen: async () => {
                      const admitted = await admitOpen(true);
                      if (!admitted || admitted.status === 'rank_pending') return admitted;
                      if (!admitted.owner) {
                        admitted.fund();
                        throw new ConsumerFailure('observation_lost');
                      }
                      return { ...admitted, owner: admitted.owner };
                    },
                  }
                : {}),
            }
          : undefined,
      );
      if (result.status === 'captured') {
        if (
          assetPlan &&
          initializeAtOpen &&
          page?.ownsCapture &&
          unpublishedPits.has(result.queried) &&
          unpublished?.bootstrap === result.queried.snapshot.observation
        )
          page.assetPit = unpublished.bootstrap;
        unpublished = undefined;
      }
      return result;
    } catch (error) {
      return failure(error, m);
    } finally {
      const cleanupDeadline = Date.now() + 5_000;
      if (unpublished && page?.use?.observation === unpublished.bootstrap) {
        const use = page.use;
        page.use = null;
        // Release the failed capture's reference before attempting claim retirement.
        await withRequestDeadline(cleanupDeadline, () => custody.release(use, { deadline: cleanupDeadline }))
          .then((released) => m.add(released.cost))
          .catch(() => {});
      }
      if (undispatchedRank) {
        await cancelUndispatchedServingPitClaim(config.pool, undispatchedRank, { deadline: cleanupDeadline })
          .then((cost) => m.add(cost))
          .catch(() => {});
      }
      if (unpublished && grantedOpen && !claimRetirement) {
        // No signed cursor has escaped this fresh invocation. Its persisted claim is
        // also the retry point if the cleanup reply or the original HTTP open was lost.
        const original = unpublished;
        const deadline = cleanupDeadline;
        const retirement = withRequestDeadline(deadline, () =>
          retireServingPitClaim(
            config.pool,
            config.search,
            target.replace(/(?:subjects|discovery)-g[1-9][0-9]*$/, ''),
            { deadline },
            original,
          ),
        ).then(
          (cost) => m.add(cost),
          () => {},
        );
        claimRetirement = retirement;
        pending.add(retirement);
        try {
          await retirement;
        } finally {
          pending.delete(retirement);
          claimRetirement = undefined;
        }
      }
    }
  }
  async function executeFacetPopulation(
    q: PublicFilterQueriedObservation,
    property: string,
    context: PublicFilterConsumerContext,
    support?: PublicFacetPopulationSupport,
  ): Promise<PublicFacetPopulationExecution> {
    // A facet has no hit result. This execution binds the original reduction
    // START to its actual prepared Source cut. Only the facet owner can turn
    // a complete, independently enumerated generation into a value page.
    const m = meter(context, true);
    if (q.snapshot.kind !== 'prepared' || config.discoveryTarget) return m.unavailable('registration_missing');
    try {
      const acquired = await custody.acquire(q, context, true);
      if (acquired.status !== 'acquired') {
        m.take(acquired);
        return m.unavailable('observation_lost');
      }
      try {
        m.take(acquired);
        if (!acquired.consumerWork) return m.unavailable('observation_lost');
        const work = decodeWork(acquired.consumerWork);
        if (!work.adopted || work.facetPopulation !== property || !isDeepStrictEqual(work.queried, q))
          return m.unavailable('observation_lost');
        // Support extends an execution whose START already verified the complete
        // native cut. The append grants no disclosure. FINAL must join the new
        // execution and all of its rows before the page can be returned.
        const prior = support
          ? m.take(await custody.read({ queried: q, execution: support.execution }, context))
          : undefined;
        if (prior && prior.status !== 'found') return m.unavailable('observation_lost');
        if (!support) await physical(q, m, context);
        const joined = prior ?? (await join(q, undefined, m, context));
        const capture = joined.definition.capture;
        if (
          !('facetPopulation' in capture) ||
          capture.facetPopulation !== property ||
          !isDeepStrictEqual(joined.queried, q) ||
          joined.definition.meaning.digest !== meaning.digest ||
          !isDeepStrictEqual(joined.covered, work.bootstrap.covered) ||
          (!support && (await finishPreparationBuild(work, q, m, context)) !== 'complete')
        )
          return m.unavailable('observation_lost');
        let start: PrivacyReductionStart;
        if (support) {
          const original = joined.execution;
          if (
            !original ||
            original.id !== support.execution ||
            original.facetPopulation !== property ||
            original.ownRows.length ||
            support.rows.length < 1 ||
            (capture.sort === 'name'
              ? support.rows.length > 42 || support.rows.length % 2 !== 0
              : support.rows.length > 21) ||
            support.rows.some(
              (row, index) => (capture.sort !== 'name' || index % 2 === 0) && row.original !== row.terminal,
            )
          )
            return m.unavailable('observation_lost');
          start = original.start;
        } else {
          const observed = await observe(q, null, undefined, m, context);
          if (!observationIsDisclosableFromUnknown(observed)) return { status: 'preparing', queried: q, cost: m.cost };
          start = observed.start;
        }
        const execution = { id: randomUUID(), start, facetPopulation: property, ownRows: support?.rows ?? [] };
        const stored = m.take(await custody.appendExecution({ use: acquired.use, execution }, context));
        if (stored.status !== 'appended') return m.unavailable('observation_lost');
        if (!support) {
          const current = await join(q, execution.id, m, context);
          if (!isDeepStrictEqual(current.execution, execution) || !isDeepStrictEqual(current.covered, joined.covered))
            return m.unavailable('observation_lost');
          return {
            status: 'queried',
            queried: q,
            execution: execution.id,
            start,
            preparedDefinition: current.definition,
            cost: m.cost,
          };
        }
        return { status: 'queried', queried: q, execution: execution.id, start, cost: m.cost };
      } finally {
        await releaseUse(acquired.use, context, m);
      }
    } catch (error) {
      return failure(error, m);
    }
  }
  async function queryPlan(
    input: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    refill: PublicFilterConsumerRefill | undefined,
    mixed: boolean,
    page?: Page,
    deferBookFirstWindow = false,
    shelf?: BookShelfFacet,
  ): Promise<PublicFilterConsumerQuery | DiscoveryConsumerQuery> {
    let q = structuredClone(input);
    let enrolledWork: string | null | undefined;
    let enrolledWindow: string | null | undefined;
    if (config.discoveryPreparation) throw new ConsumerFailure('source_pending');
    const prefix = refill === undefined ? undefined : structuredClone(refill);
    const m = page?.m ?? meter(context);
    const preparing = () => ({ status: 'preparing' as const, queried: q, cost: m.cost });
    let use: CustodyUse | undefined;
    const planWindow = async (restored?: Awaited<ReturnType<typeof join>>, client?: PoolClient) => {
      const delivery = page?.literalDelivery;
      if (page && delivery) {
        delete page.literalDelivery;
        if (mixed || prefix || page.id !== null || page.use || !isDeepStrictEqual(delivery.queried, q))
          return m.unavailable('observation_lost');
      }
      if (page?.use) {
        if (page.use.observation !== q.snapshot.observation) return m.unavailable('observation_lost');
        use = page.use;
      } else {
        const previousExecution =
          page?.id === null && mixed && config.discoveryBookView && q.snapshot.kind === 'pit'
            ? prefix?.execution
            : undefined;
        let continuation: { client: PoolClient; use: CustodyUse } | undefined;
        if (client && page && previousExecution !== undefined) {
          // Keep the exact token even when the first INSERT or COMMIT response is lost.
          use = { observation: q.snapshot.observation, token: randomUUID() };
          page.unconfirmedContinuation = page.use = use;
          continuation = { client, use };
        }
        const acquired = await custody.acquire(q, context, true, previousExecution, continuation);
        if (acquired.status !== 'acquired') {
          m.take(acquired);
          return m.unavailable('observation_lost');
        }
        // The reference needs cleanup even when the returned window exceeds the remaining budget.
        use = acquired.use;
        m.take(acquired);
        enrolledWork = acquired.consumerWork;
        if (delivery && enrolledWork !== delivery.expectedWork) return m.unavailable('observation_lost');
        enrolledWindow = acquired.previousWindow;
        if (page && acquired.bookRankCut) page.bookRankCut = acquired.bookRankCut;
      }
      const bookCut = page?.bookCut;
      if (bookCut && !isDeepStrictEqual(q, page?.queried)) return m.unavailable('observation_lost');
      // A standalone Subject query restores its original PIT or prepared
      // observation before any candidate work. A captured page already owns it.
      const restoring = page?.id === null && (prefix !== undefined || (!mixed && page.queried === null));
      const restoringMixed = mixed && restoring;
      const restorePage = restoring ? (mixed ? 'mixed' : 'subject') : undefined;
      const captured = mixed || q.snapshot.kind === 'prepared' ? page?.capturedCut : undefined;
      const retainedCut = captured && isDeepStrictEqual(captured.queried, q) ? captured : undefined;
      const firstBookHandoff = page?.firstBookHandoff;
      const firstBookReservation = page?.firstBookReservation;
      if (firstBookHandoff && (!retainedCut?.adoptedWork || prefix || page?.id !== null))
        return m.unavailable('observation_lost');
      if (firstBookReservation && (!deferBookFirstWindow || !retainedCut?.bookRequest || prefix || !page?.start))
        return m.unavailable('observation_lost');
      const completed = page?.completedBookWindow;
      const localRefill =
        completed && retainedCut && page?.tail === completed.execution && prefix?.execution === completed.execution
          ? completed
          : undefined;
      const cut =
        delivery?.cut ?? bookCut ?? retainedCut ?? restored ?? (await join(q, undefined, m, context, restorePage));
      const plan = cut.bookRequest?.capture ?? cut.definition.capture;
      if (
        page &&
        !bookCut &&
        cut.bookPopulation &&
        q.snapshot.kind === 'pit' &&
        'bookTypeList' in plan &&
        plan.bookTypeList
      ) {
        // A resumed page obtains its original immutable plan from native custody.
        // Each refill uses that plan and FINAL verifies every durable execution.
        page.bookCut = { definition: cut.definition, covered: cut.covered, bookPopulation: cut.bookPopulation };
      }
      if ('facetPopulation' in plan || 'representation' in plan !== mixed || ('purpose' in plan && mixed))
        return m.unavailable('registration_missing');
      if (page && cut.bookPopulation) page.bookPopulation = cut.bookPopulation;
      const loaded = localRefill
        ? { work: decodeWork(localRefill.work), encoded: localRefill.work }
        : await load(
            { consumer: q.consumer, job: q.snapshot.observation },
            m,
            page,
            firstBookReservation?.encoded ??
              (page?.rounds === 0 && prefix === undefined ? retainedCut?.adoptedWork : undefined) ??
              enrolledWork,
          );
      const { work } = loaded;
      if (
        !work.adopted ||
        !isDeepStrictEqual(work.bootstrap.covered, cut.covered) ||
        (cut.bookRequest && work.bootstrap.id !== q.snapshot.observation)
      )
        return m.unavailable('observation_lost');
      if (
        page &&
        q.snapshot.kind === 'pit' &&
        work.bootstrap.coveragePublication !== undefined &&
        requiresBookRank(plan)
      ) {
        if (!page.bookRankCut) return m.unavailable(restoringMixed ? 'observation_lost' : 'source_pending');
        page.bookRankPlan = plan;
        if (cut.bookRequest) page.bookRankRequestCapture = cut.bookRequest.encoded;
        if (restoringMixed) page.bookRankContinuation = true;
      }
      let previous: RetainedWindow | undefined;
      let previousEncoded: string | null = null;
      const pageSize = plan.pageSize ?? plan.size;
      const suggestionPage = 'purpose' in plan && plan.pageSize !== undefined;
      const preparedMixed = mixed && q.snapshot.kind === 'prepared';
      const literal = work.scoredLiteral === true;
      const scoreOperand = literal ? subjectScoreOperand(plan) : undefined;
      const catalogue =
        ('bookCharacterIndex' in plan && plan.bookCharacterIndex === true) ||
        ('bookTypeList' in plan && plan.bookTypeList === true);
      const parent = prefix?.finishedParent;
      const requiredParent =
        restoring && prefix
          ? literal
            ? 'literal'
            : catalogue
              ? 'catalogue'
              : suggestionPage
                ? 'suggestion'
                : undefined
          : undefined;
      if (
        parent?.kind !== requiredParent ||
        (parent !== undefined && !requiredParent) ||
        ((catalogue || suggestionPage) && page && !prefix && work.execution !== null) ||
        (suggestionPage && (!page || q.snapshot.kind !== 'pit')) ||
        (literal &&
          (!page ||
            q.snapshot.kind !== 'prepared' ||
            q.snapshot.build !== work.bootstrap.id ||
            !isDeepStrictEqual(work.queried, q) ||
            !scoreOperand ||
            'purpose' in plan ||
            plan.after !== undefined ||
            work.prepared !== undefined ||
            !config.source.readPublicFilterSubjectIdentities ||
            (!prefix && work.execution !== null)))
      )
        return m.unavailable('observation_lost');
      const shortPage = literal || (catalogue && q.snapshot.kind === 'prepared');
      const allowance = shortPage ? 2 * pageSize + 2 : preparedMixed ? 600 : Math.min(600, 6 * pageSize + 3);
      const maxWindow = preparedMixed ? Math.min(200, allowance) : Math.min(200, 2 * pageSize + 1);
      const requestedSize = prefix?.size ?? (preparedMixed ? Math.min(200, allowance) : plan.size);
      if (!Number.isInteger(requestedSize) || requestedSize < 1 || requestedSize > maxWindow)
        throw new TypeError('Invalid retained refill size');
      // The first direct window funds at most a full public page and its lookahead.
      // A sparse page can still refill under its original round and raw-candidate ceilings.
      const size =
        page && !preparedMixed && (page.rounds === 0 || firstBookReservation)
          ? Math.min(101, requestedSize)
          : requestedSize;
      if (firstBookReservation && (firstBookReservation.size !== size || work.rounds !== 1 || work.charged !== size))
        return m.unavailable('observation_lost');
      let after = 'purpose' in plan ? undefined : plan.after;
      let reused: RetainedWindow['raw'] = [];
      if (prefix) {
        // An older signed cursor can outlive its retained window. It has no right to
        // retire the latest page even if the old window has already been reclaimed.
        if ((restoringMixed || parent) && page && work.execution !== prefix.execution) {
          page.continuationNotClaimed = true;
          return m.unavailable('observation_lost');
        }
        if (localRefill) previousEncoded = localRefill.window;
        else if (enrolledWindow !== undefined) previousEncoded = enrolledWindow;
        else {
          const observation = q.snapshot.observation;
          const home = locatorHome(observation);
          const grouped =
            page &&
            groupControl(page, 'previousWindow', observation, observation, null, () => [
              home,
              observation,
              prefix.execution,
            ]);
          const row = grouped
            ? await grouped
            : (
                await m.sql<{ consumer_window: string | null }>(
                  'SELECT consumer_window FROM search.public_filter_execution WHERE (partition_no,observation,id)=($1,$2,$3)',
                  [home, observation, prefix.execution],
                )
              ).rows[0];
          previousEncoded = row?.consumer_window ?? null;
        }
        if (!previousEncoded) return m.unavailable('observation_lost');
        previous = decodeState<RetainedWindow>(previousEncoded);
        if (previous.continuation === false) return m.unavailable('observation_lost');
        if (
          parent &&
          (parent.candidates !== previous.charged ||
            parent.rounds !== previous.rounds ||
            work.charged !== previous.charged ||
            work.rounds !== previous.rounds ||
            prefix.consumed < 1 ||
            prefix.consumed > previous.raw.length ||
            (previous.exhausted && prefix.consumed === previous.raw.length))
        )
          return m.unavailable('observation_lost');
        if (prefix.consumed > previous.raw.length) throw new TypeError('Consumed prefix exceeds retained execution');
        // Only the actual latest execution may branch; a consumed prefix never admits caller keysets.
        if (work.execution !== prefix.execution) return m.unavailable('observation_lost');
        reused = previous.raw.slice(prefix.consumed);
        after = prefix.consumed === 0 ? previous.before : previous.raw[prefix.consumed - 1]!.sort;
      }
      if (
        !firstBookReservation &&
        ((page?.rounds ?? work.rounds) >= (shortPage ? 2 : 3) || size > allowance - (page?.charged ?? work.charged))
      )
        return preparing();
      const engine = q.snapshot.kind === 'pit' && reused.length < size && !previous?.exhausted;
      // Booking the engine window precedes the combined Book index admission.
      // Windows entirely covered by retained rows still check the physical cut.
      const rankedBook =
        engine && page && mixed && config.discoveryBookView && !config.discoveryPreparation
          ? config.discoveryTarget
          : undefined;
      // A retained PIT may narrow only its original unscoped shelf. A fresh
      // proof cannot change an unpruned cursor's candidate universe mid-page.
      const eligibleShelf =
        shelf &&
        page &&
        !rankedBook &&
        !config.discoveryBookView &&
        config.discoveryTarget &&
        !cut.bookRequest &&
        q.snapshot.kind === 'pit' &&
        'representation' in plan &&
        matchesBookShelf(plan, shelf) &&
        canCommitPopulationRole(page);
      if (previous?.shelfPruning) {
        const proof = previous.shelfPruning;
        if (
          !eligibleShelf ||
          previous.keywordPruning ||
          !proof.basis ||
          proof.property !== shelf.property ||
          proof.value !== shelf.value ||
          (page.shelfPruning?.basis !== proof.basis && (await bookTopicBasis(page, proof.value)) !== proof.basis)
        )
          throw new ProblemError('search_restart_required');
        page.shelfPruning = proof;
      } else if (eligibleShelf && engine && !prefix && after === undefined) {
        const basis = await bookTopicBasis(page, shelf.value);
        if (basis) page.shelfPruning = { ...shelf, basis };
      }
      let initialKeyword: string | undefined;
      if (previous?.keywordPruning) {
        const proof = previous.keywordPruning;
        const keyword = 'representation' in plan && singlePublishedBookKeyword(plan.filterDocument);
        if (!page || !cut.bookRequest || !keyword || keyword.value !== proof.keyword)
          throw new ConsumerFailure('observation_lost');
        // A resumed cursor must keep its original candidate universe. A new
        // identity basis could admit a Book before the stored search boundary.
        if (page.keywordPruning?.basis !== proof.basis && (await bookTopicBasis(page, proof.keyword)) !== proof.basis)
          throw new ProblemError('search_restart_required');
        page.keywordPruning = proof;
      } else if (
        page &&
        rankedBook &&
        cut.bookRequest &&
        !prefix &&
        after === undefined &&
        'representation' in plan &&
        requiresBookRank(plan) &&
        config.registry &&
        hasLiteralBookRankKind(config.registry, meaning)
      ) {
        const keyword = singlePublishedBookKeyword(plan.filterDocument)?.value;
        if (keyword && (firstBookHandoff || firstBookReservation)) initialKeyword = keyword;
        else if (keyword) {
          const basis = await bookTopicBasis(page, keyword);
          if (basis) page.keywordPruning = { keyword, basis };
        }
      }
      const reserveAtStart =
        rankedBook && page && restoringMixed && page.bookRankContinuation && canCommitPopulationRole(page);
      return {
        cut,
        sealedDelivery: delivery !== undefined,
        use,
        plan,
        pageSize,
        suggestionPage,
        previous,
        previousEncoded,
        after,
        reused,
        size,
        allowance,
        work,
        loaded,
        restoring,
        restoringMixed,
        rankedBook,
        engine,
        reserveAtStart,
        firstBookHandoff,
        firstBookReservation,
        initialKeyword,
        preparedMixed,
      };
    };
    const run = async (): Promise<PublicFilterConsumerQuery | DiscoveryConsumerQuery> => {
      m.check();
      if (prefix && (typeof prefix.execution !== 'string' || !Number.isInteger(prefix.consumed) || prefix.consumed < 0))
        throw new TypeError('Invalid retained consumed prefix');
      // This installed factory is the finite registry family. A retained
      // catalogue consumer needs its actual root-bound native resolver; it
      // cannot borrow this request's finite selected Type registrations.
      if (publicFilterCatalogue(q.consumer, mixed) !== null) throw new ConsumerFailure('registration_missing');
      // This is an immutable owner read. A refused speculative join still takes the
      // ordinary acquire path, which owns the expired/missing cursor outcome.
      const resumePage =
        page?.id === null &&
        page.use === null &&
        prefix &&
        mixed &&
        q.snapshot.kind === 'pit' &&
        config.discoveryBookView &&
        config.discoveryTarget &&
        canCommitPopulationRole(page)
          ? page
          : undefined;
      let restored: Awaited<ReturnType<typeof join>> | undefined;
      if (resumePage) {
        try {
          restored = await join(q, undefined, m, context, 'mixed');
        } catch (error) {
          if (!(error instanceof ConsumerFailure) || error.reason === 'deadline') throw error;
        }
      }

      let resumed:
        | {
            execution: string;
            encoded: string;
            rankedScope: typeof config.discoveryTarget;
            use: CustodyUse;
          }
        | undefined;
      const planned =
        resumePage &&
        restored?.bookRequest &&
        !restored.bookPopulation &&
        requiresBookRank(restored.bookRequest.capture)
          ? await commitPageTransaction(
              resumePage,
              'READ COMMITTED',
              async () => {
                const current = await planWindow(restored, resumePage.roleClient);
                if ('status' in current || (current.engine && !current.reserveAtStart)) return current;
                // A retained suffix needs the same commit-outcome custody as a
                // ranked window. It reserves a child without an engine dispatch.
                const execution = randomUUID();
                const encoded = await beginPage(
                  resumePage,
                  q,
                  current.use,
                  prefix,
                  current.previousEncoded,
                  current.allowance,
                  true,
                  current.loaded.encoded,
                  {
                    reserve: (client) =>
                      reservePage(
                        resumePage,
                        current.use,
                        execution,
                        prefix,
                        current.size,
                        current.work,
                        current.loaded.encoded,
                        current.engine,
                        client,
                      ),
                  },
                );
                if (!encoded) throw new ConsumerFailure('observation_lost');
                resumed = { execution, encoded, rankedScope: current.rankedBook, use: current.use };
                return current;
              },
              {
                async afterCommit(client) {
                  delete resumePage.unconfirmedContinuation;
                  if (resumed?.rankedScope)
                    await confirmBookFirstWindow(resumed.rankedScope, resumePage, q, resumed.use, resumed.execution, {
                      client,
                    });
                },
              },
            )
          : await planWindow(restored);
      if ('status' in planned) return planned;
      const {
        cut,
        sealedDelivery,
        use: activeUse,
        plan,
        pageSize,
        suggestionPage,
        previous,
        previousEncoded,
        after,
        reused,
        size,
        allowance,
        work,
        loaded,
        restoring,
        restoringMixed,
        rankedBook,
        engine,
        reserveAtStart,
        firstBookHandoff,
        firstBookReservation,
        initialKeyword,
      } = planned;
      if (page && !firstBookHandoff && !firstBookReservation && !reserveAtStart && !resumed) {
        await beginPage(
          page,
          q,
          activeUse,
          prefix,
          previousEncoded,
          allowance,
          restoring,
          restoringMixed || prefix?.finishedParent ? loaded.encoded : undefined,
        );
      }
      const observed = page ? undefined : await observe(q, null, undefined, m, context);
      if (observed && !observationIsDisclosableFromUnknown(observed)) return preparing();
      // Native delivery and literal continuation both prove a complete seal at admission.
      // Each seek checks it again with the reference, including same-page refills.
      if (
        !(work.scoredLiteral && (sealedDelivery || prefix)) &&
        (await finishPreparationBuild(work, q, m, context)) !== 'complete'
      )
        return preparing();
      if (!rankedBook) await physical(q, m, context, 'current', !!page);
      // Reserve this attempt before external dispatch. An uncertain engine result cannot regain allowance.
      const execution = resumed?.execution ?? firstBookReservation?.execution ?? randomUUID();
      let encoded: string;
      if (page) {
        const reserve = (client?: PoolClient) =>
          reservePage(page, activeUse, execution, prefix, size, work, loaded.encoded, engine, client);
        if (resumed) encoded = resumed.encoded;
        else if (firstBookReservation) {
          if (!rankedBook) return m.unavailable('observation_lost');
          await confirmBookFirstWindow(rankedBook, page, q, activeUse, execution, { initialKeyword });
          encoded = firstBookReservation.encoded;
        } else if (firstBookHandoff) {
          if (!rankedBook) return m.unavailable('observation_lost');
          const reserved = await startHandedOffPage(page, activeUse, q, allowance, firstBookHandoff, loaded.encoded, {
            execution,
            size,
            work,
          });
          if (!reserved) return m.unavailable('observation_lost');
          await confirmBookFirstWindow(rankedBook, page, q, activeUse, execution, { initialKeyword });
          encoded = reserved;
          delete page.firstBookHandoff;
        } else if (rankedBook && reserveAtStart) {
          const reserved = await beginPage(
            page,
            q,
            activeUse,
            prefix,
            previousEncoded,
            allowance,
            true,
            loaded.encoded,
            {
              reserve,
              confirm: (client) => confirmBookFirstWindow(rankedBook, page, q, activeUse, execution, { client }),
            },
          );
          if (!reserved) return m.unavailable('observation_lost');
          encoded = reserved;
        } else
          encoded = rankedBook
            ? await withBoundedCommandConnection(
                config.pool,
                context.deadline,
                async (client) => {
                  const reserved = await reserve(client);
                  // Reservation can wait on a lock. Observe the Book view only
                  // after commit, in a new snapshot on the same connection.
                  requirePhysicalBinding(q);
                  await readBookTargetBinding(
                    rankedBook,
                    m,
                    true,
                    client,
                    cut.bookRequest ? q.snapshot.observation : undefined,
                  );
                  return reserved;
                },
                { deadlineError: () => new ConsumerFailure('deadline'), isUncertainSettledQueryError: () => true },
              )
            : await reserve();
      } else {
        work.rounds++;
        work.charged += size;
        encoded = await save(work, loaded.encoded, false, m);
      }
      const start = page?.start ?? observed!.start;
      let raw: RetainedWindow['raw'];
      let exhausted: boolean;
      let total: SearchResult['total'] | undefined;
      if (q.snapshot.kind === 'prepared') {
        const offset = prefix ? previous!.consumed + prefix.consumed : 0;
        if (Array.isArray(work.prepared)) {
          // Legacy generations retain their original observation and reader.
          raw = work.prepared.slice(offset, offset + size);
          exhausted = offset + raw.length >= work.prepared.length;
          if (!mixed) total = { value: work.prepared.length, relation: 'exact' };
        } else {
          // Seek from the consumed raw tuple on the retained execution. The
          // remainder is unconsumed and must pass current disclosure again.
          const window = m.take(
            await custody.readPreparedWindow(
              {
                queried: q,
                use: activeUse,
                afterOutputOrdinal: offset,
                size,
                ...(work.scoredLiteral && { literalAfter: after ?? null }),
              },
              context,
            ),
          );
          if (window.status === 'preparing') return preparing();
          if (window.status !== 'ready') return m.unavailable('observation_lost');
          raw = window.hits as RetainedWindow['raw'];
          if (
            window.literalRank !== work.scoredLiteral ||
            (work.scoredLiteral && raw.length !== Math.min(size, window.outputCount - offset))
          )
            return m.unavailable('observation_lost');
          exhausted = offset + raw.length >= window.outputCount;
          if (!mixed) total = { value: window.outputCount, relation: 'exact' };
        }
      } else if (reused.length >= size || previous?.exhausted) {
        raw = reused.slice(0, size);
        exhausted = previous!.exhausted && reused.length <= size;
      } else {
        const tail = reused.at(-1)?.sort ?? after;
        const result = await nativeBatch(
          q,
          plan,
          size - reused.length,
          tail,
          activeUse,
          m,
          context,
          page !== undefined,
          rankedBook !== undefined,
          page?.keywordPruning ?? page?.shelfPruning,
          work.fixedDiscoveryPit,
        );
        q = result.queried;
        raw = [...reused, ...result.raw];
        exhausted = result.exhausted;
        total = result.total;
      }
      m.cost.candidates += raw.length;
      // Unused reservation is released ONLY after a complete native result; failed work retains its bound.
      work.charged -= size - raw.length;
      let rows: readonly { original: string; terminal: string }[];
      let positions: number[];
      let publishedBookWindow = false;
      let bookTerms: DiscoveryEngineResult['bookTerms'];
      if (mixed) {
        if (raw.some((hit) => !('key' in hit))) return m.unavailable('observation_lost');
        let checked: Awaited<ReturnType<typeof ownMixedRows>>;
        try {
          let mode: Parameters<typeof ownMixedRows>[3] = 'projection';
          if (config.discoveryTarget && q.snapshot.kind === 'pit' && 'representation' in plan) {
            if (
              page &&
              config.discoveryBookView &&
              config.source.readPublicFilterSubjectIdentities &&
              work.bootstrap.coveragePublication !== undefined &&
              isPublishedBookDiscovery(plan)
            ) {
              // The published population owns completeness. The serving reader still
              // proves the current predicate, hydrates and rechecks the whole window.
              mode = 'published-book';
            } else if (
              (plan.filterDocument === undefined || 'kind' in plan.filterDocument) &&
              (plan.text === undefined || (page !== undefined && plan.textField === undefined))
            ) {
              mode = 'identity';
            }
          }
          checked = await ownMixedRows(
            raw as readonly DiscoveryEngineHit[],
            m,
            context,
            mode,
            mode === 'published-book' && 'representation' in plan
              ? singlePublishedBookKeyword(plan.filterDocument)
              : undefined,
          );
          publishedBookWindow = mode === 'published-book';
        } catch (error) {
          if (error instanceof MixedOwnerPending) return preparing();
          throw error;
        }
        if (checked.finish && page) page.ownerFinals.push(checked.finish);
        rows = checked.rows;
        positions = checked.accepted;
        if (publishedBookWindow) bookTerms = checked.bookTerms;
      } else {
        if (raw.some((hit) => 'key' in hit)) return m.unavailable('observation_lost');
        // Serving type lists and ranked Books check the predicate independently after
        // this identity window. FINAL uses every examined original and terminal.
        const directPage =
          page !== undefined &&
          !('representation' in plan) &&
          !('purpose' in plan) &&
          (rankedBookCapture(plan) || isNameOrderedCatalogueCapture(plan) || plan.bookCharacterIndex === true);
        // Attached prefix and catalogue pages check the full current predicate
        // after nomination. Keep every original/terminal pair, including lookahead.
        const attachedPage =
          page !== undefined &&
          work.bootstrap.coveragePublication !== undefined &&
          ('purpose' in plan
            ? q.snapshot.kind === 'pit'
            : preparedCataloguePlan(plan) !== undefined ||
              (q.snapshot.kind === 'prepared' &&
                !config.discoveryTarget &&
                hasNativePublicFilterRepair(binding) &&
                publicFilterSourceOrigin(config.source)?.pool === config.pool));
        const scoreOperand = work.scoredLiteral ? subjectScoreOperand(plan) : undefined;
        if (work.scoredLiteral && !scoreOperand) return m.unavailable('observation_lost');
        const checked = scoreOperand
          ? await subjectScoreOwners({
              hits: raw as SearchResult['hits'],
              types: scoreOperand.types,
              phase: 'disclose',
              context,
              meter: m,
              source: config.source,
              meaning,
            })
          : await ownRows(
              raw as SearchResult['hits'],
              m,
              context,
              attachedPage ||
                (q.snapshot.kind === 'pit' && (directPage || ('bookTypeList' in plan && plan.bookTypeList === true))),
            );
        rows = checked.rows;
        positions = checked.accepted;
      }
      const window: RetainedWindow = {
        parent: prefix?.execution ?? null,
        consumed: prefix ? previous!.consumed + prefix.consumed : 0,
        before: after,
        raw,
        exhausted,
        ...(page?.keywordPruning && { keywordPruning: page.keywordPruning }),
        ...(page?.shelfPruning && { shelfPruning: page.shelfPruning }),
        rounds: work.rounds,
        charged: work.charged,
      };
      work.queried = q;
      work.execution = execution;
      work.frontier = null;
      const encodedWindow = encodeRetainedWindow(window);
      let completedWork: string | undefined;
      if (page) {
        page.queried = q;
        const completion: WindowCompletion = {
          execution,
          payload: encodeRetainedWindow({ id: execution, start, ownRows: rows }),
          window: encodedWindow,
          raw: raw.length,
          unused: size - raw.length,
          exhausted,
        };
        if (
          work.independentPit &&
          work.bootstrap.id === q.snapshot.observation &&
          work.registration.partition === locatorHome(q.snapshot.observation)
        ) {
          // The native child and consuming the first claim have no intervening external work.
          delete work.independentPit;
          const before = { ...m.cost };
          const fundedBefore = m.fundedStatements;
          try {
            const nextWork = boundedWork(work);
            const claim = {
              registration: work.registration.id,
              bootstrap: work.bootstrap.id,
              previous: encoded,
              encoded: nextWork,
            };
            if (
              deferBookFirstWindow &&
              publishedBookWindow &&
              cut.bookRequest &&
              !prefix &&
              engine &&
              page.rounds === 1
            )
              page.deferredBookWindow = { completion, claim };
            else await completePage(page, completion, claim);
            delete page.firstBookReservation;
            completedWork = nextWork;
          } catch (error) {
            // Keep the engine result if only the claim write failed. Even after a lost
            // commit reply, the pending child and its empty window can be completed only once.
            if (page.tail !== execution) {
              // Funding can refuse the larger statement before any checkout. Charge the
              // original completion against its prior budget only in that case.
              if (m.fundedStatements === fundedBefore) Object.assign(m.cost, before);
              await completePage(page, completion).catch(() => {});
            }
            throw error;
          }
        } else if (work.scoredLiteral) {
          // Persist the paid child and CAS the work before comparison and disclosure.
          completedWork = await completeBookContinuation(page, completion, work, encoded);
        } else if (page.bookRankContinuation && cut.bookRequest && publishedBookWindow) {
          // A retained child has no uncertain external dispatch if this process stops before FINAL.
          const defer = resumed !== undefined && !engine && page.rounds === 1;
          completedWork = await completeBookContinuation(page, completion, work, encoded, defer);
        } else {
          await completePage(page, completion);
        }
      } else {
        const appended = m.take(
          await custody.appendExecution(
            { use: activeUse, execution: { id: execution, start, ownRows: rows } },
            context,
          ),
        );
        if (appended.status !== 'appended') return m.unavailable('observation_lost');
        await m.sql(
          'UPDATE search.public_filter_execution SET consumer_window=$4 WHERE (partition_no,observation,id)=($1,$2,$3) AND consumer_window IS NULL',
          [locatorHome(q.snapshot.observation), q.snapshot.observation, execution, encodedWindow],
        );
      }
      completedWork ??= await save(work, encoded, false, m, page, 'saveWindow');
      // After exact completion, FINAL verifies the retained children, consumed
      // boundary, current coverage and own rows before either Book path discloses.
      if (!page?.bookCut && !publishedBookWindow) {
        const finalJoined = await join(
          q,
          execution,
          m,
          context,
          restoringMixed ? 'mixed' : undefined,
          Boolean(page && mixed),
        );
        if (
          !isDeepStrictEqual(finalJoined.execution, { id: execution, start, ownRows: rows }) ||
          !isDeepStrictEqual(finalJoined.covered, cut.covered)
        )
          return m.unavailable('observation_lost');
      }
      if (!page) {
        const final = await observe(q, start, execution, m, context);
        if (!observationIsDisclosableFromUnknown(final)) return preparing();
        await physical(q, m, context);
      }
      m.cost.outputSlots += positions.length;
      m.check();
      // This read borrows the current page's lease and meter. It never creates a child, changes
      // an ordinal or counts the probes as results. Every nomination still needs current disclosure.
      if (
        page &&
        (suggestionPage ||
          (!('purpose' in plan) &&
            plan.text &&
            plan.sort === 'relevance' &&
            (!plan.after || q.snapshot.kind === 'prepared')))
      ) {
        const readTitles = async (ids: readonly string[], maximum: number) => {
          if (ids.length < 1 || ids.length > maximum || new Set(ids).size !== ids.length)
            throw new ConsumerFailure('observation_lost');
          for (const id of ids) subjectPartition(id);
          const examined = new Set(
            raw.map((hit) => ('key' in hit ? (hit.key.owner === 'semantic' ? hit.key.id : undefined) : hit.id)),
          );
          const outside = ids.filter((id) => !examined.has(id));
          if (!outside.length) return [];
          const requested = new Set(outside);
          if (work.scoredLiteral || suggestionPage) {
            // These keyed probes have their own bounded work. They never move the ordinal frontier.
            m.cost.candidates += outside.length;
            m.check();
          }
          let candidates: RetainedWindow['raw'];
          if (q.snapshot.kind === 'pit') {
            const result = await nativeBatch(
              q,
              plan,
              outside.length,
              undefined,
              activeUse,
              m,
              context,
              true,
              false,
              undefined,
              work.fixedDiscoveryPit,
              outside,
            );
            candidates = result.raw;
          } else if (work.prepared) {
            candidates = work.prepared.filter((hit) =>
              'key' in hit ? hit.key.owner === 'semantic' && requested.has(hit.key.id) : requested.has(hit.id),
            );
          } else {
            const found = m.take(
              await custody.readPreparedWindow(
                {
                  queried: q,
                  use: activeUse,
                  afterOutputOrdinal: 0,
                  size: outside.length,
                  titleWorks: outside,
                  ...(work.scoredLiteral && { literalTitles: true as const }),
                },
                context,
              ),
            );
            if (found.status !== 'ready') throw new ConsumerFailure('observation_lost');
            candidates = found.hits as RetainedWindow['raw'];
          }
          for (const hit of candidates) {
            const discovery = 'key' in hit;
            if (
              hit.index !== target ||
              discovery !== mixed ||
              (discovery && hit.key.owner !== 'semantic') ||
              !requested.delete(discovery ? hit.key.id : hit.id)
            )
              throw new ConsumerFailure('observation_lost');
          }
          m.cost.rows += candidates.length;
          m.check();
          // Out-of-window parents do not occur in the ranked child's own rows. Require a current
          // terminal mapping for each nomination and check the accepted identities again at FINAL.
          if (work.scoredLiteral && candidates.length) {
            const score = subjectScoreOperand(plan);
            if (!score) throw new ConsumerFailure('observation_lost');
            const check = async () => {
              await subjectScoreOwners({
                hits: candidates as SearchResult['hits'],
                types: score.types,
                phase: 'disclose',
                context,
                meter: m,
                source: config.source,
                meaning,
              });
            };
            await check();
            page.ownerFinals.push(check);
            return candidates;
          }
          const identities = config.source.readPublicFilterSubjectIdentities;
          if (!identities || !candidates.length) return [];
          const current = async (rows: RetainedWindow['raw']) => {
            const subjects = rows.map((row) => ('key' in row ? row.key.id : row.id));
            const inputLimit = m.inputLimit - m.cost.inputKeys;
            if (inputLimit < subjects.length) return [];
            const anchors = m.take(
              await identities({ subjects, meaning, inputLimit, context, requireVisibleOriginals: true }),
            );
            if (anchors.status !== 'observed' || anchors.rows.length !== subjects.length) return [];
            const byId = new Map(anchors.rows.map((anchor) => [anchor.subject, anchor]));
            return rows.filter((row) => {
              const id = 'key' in row ? row.key.id : row.id;
              const revision = 'key' in row ? row.revision : String(row.securityRevision);
              const anchor = byId.get(id);
              return (
                anchor?.terminal === id &&
                anchor.securityRevision === revision &&
                anchor.partition === subjectPartition(id) &&
                anchor.currentRelease === meaning.digest
              );
            });
          };
          const accepted = await current(candidates);
          if (accepted.length)
            page.ownerFinals.push(async () => {
              if ((await current(accepted)).length !== accepted.length) throw new ConsumerFailure('observation_lost');
            });
          return accepted;
        };
        if (!suggestionPage) page.titleWorkCandidates = (ids) => readTitles(ids, positions.length);
        if (
          (work.scoredLiteral && prefix?.finishedParent?.kind === 'literal') ||
          (suggestionPage && prefix?.finishedParent?.kind === 'suggestion')
        )
          page.resumePageCandidates = (ids) => readTitles(ids, pageSize - 1);
      }
      const retainedWindow = {
        positions,
        examined: raw.length,
        exhausted,
        ...(work.scoredLiteral && { scoredLiteral: true as const }),
      };
      if (page && publishedBookWindow && !exhausted) {
        // The next reserve still compares these exact work bytes with the live
        // observation before dispatch. FINAL reopens every durable child.
        page.completedBookWindow = { execution, window: encodedWindow, work: completedWork };
        page.capturedCut = {
          definition: cut.definition,
          covered: cut.covered,
          ...(cut.bookRequest && { bookRequest: cut.bookRequest }),
          queried: structuredClone(q),
        };
      }
      if (mixed)
        return {
          status: 'queried',
          queried: q,
          execution,
          start,
          result: {
            ...(plan.generation === undefined ? {} : { generation: plan.generation }),
            hits: positions.map((position) => raw[position] as DiscoveryEngineHit),
            ...(bookTerms === undefined ? {} : { bookTerms }),
          },
          window: retainedWindow,
          cost: m.cost,
        };
      return {
        status: 'queried',
        queried: q,
        execution,
        start,
        result: {
          ...(plan.generation === undefined ? {} : { generation: plan.generation }),
          hits: positions.map((position) => raw[position] as SearchResult['hits'][number]),
          total: total ?? { value: 0, relation: 'lower_bound' },
        },
        window: retainedWindow,
        cost: m.cost,
      };
    };
    try {
      return await run().finally(async () => {
        if (use && page?.use !== use) await releaseUse(use, context, m);
      });
    } catch (error) {
      return failure(error, m);
    }
  }
  async function readStatus(
    request: Readonly<{ queried: PublicFilterQueriedObservation; execution?: string }>,
    context: PublicFilterConsumerContext,
  ): Promise<PublicFilterConsumerStatus> {
    const input = structuredClone(request);
    const m = meter(context);
    try {
      const joined = await join(input.queried, input.execution, m, context);
      await physical(input.queried, m, context);
      const observation = await observe(
        input.queried,
        joined.execution?.start ?? null,
        input.execution,
        m,
        context,
        undefined,
        true,
      );
      return {
        status: 'observed',
        queried: joined.queried,
        covered: joined.covered,
        pending: observation.unacknowledged,
        changed: observation.changed,
        blocking: observation.blocking,
        cost: m.cost,
      };
    } catch (error) {
      return failure(error, m);
    }
  }
  async function saveRepair(
    work: ConsumerWork,
    old: string,
    state: RetainedRepairSettlement,
    previous: string | null,
    m: Meter,
    emptyPage?: { ordinal: number; intent: string },
  ): Promise<string> {
    const next = encodeWork(work);
    if (Buffer.byteLength(next) > 1048576) throw new ConsumerFailure('source_pending');
    const q = work.queried!;
    if (emptyPage) {
      // The final UPDATE reports only its own row. Charge the page insert and execution lock before dispatch.
      m.cost.resultWrites++;
      m.cost.rows++;
      m.cost.inputKeys++;
      m.cost.dependencyPoints++;
    }
    const saved = await repairSave.run(m.pool, {
      partition_no: work.registration.partition,
      observation: q.snapshot.observation,
      old_work: old,
      next_work: next,
      execution: work.execution!,
      settlement: encodeNative(state),
      previous: previous ?? '',
      empty_page_ordinal: emptyPage?.ordinal ?? 0,
      empty_page_intent: emptyPage?.intent ?? '',
    });
    if (!saved) throw new ConsumerFailure('source_pending');
    m.cost.frontierWrites++;
    return next;
  }
  async function repairStep(
    input: PublicFilterConsumerJob,
    context: PublicFilterConsumerContext,
    // A retained repair spends its actual Source inputs, including empty home windows.
    m = meter(context, true),
    publication?: NativePublicFilterPublication,
  ) {
    const job = structuredClone(input);
    if (!bootstrapBinding(binding)) return m.unavailable('source_pending');
    let use: CustodyUse | undefined;
    const run = async (loaded: Awaited<ReturnType<typeof load>>) => {
      const { work } = loaded;
      let encoded = loaded.encoded;
      // The bootstrap lookup probes the observation, registration and pending claim, including misses.
      if (work.scoredLiteral) reservePageWork({ m }, { points: 3, keys: 6, writes: 0 });
      if (work.scoredLiteral && work.adopted && job.job.startsWith(`${work.registration.partition}:bootstrap:`)) {
        const q = work.queried;
        if (
          publication ||
          config.discoveryTarget ||
          q?.snapshot.kind !== 'prepared' ||
          q.snapshot.build !== work.bootstrap.id ||
          q.snapshot.generation !== 1n ||
          !isDeepStrictEqual(q.consumer, work.bootstrap.consumer)
        )
          return m.unavailable('observation_lost');
        // A delivery can be replayed after a successful transfer. Never open a repair execution
        // on a visitor's observation just because the scheduler missed the settlement response.
        if (!loaded.registration) return { status: 'settled' as const, job, cost: m.cost };
        const progress = () => ({ status: 'progress' as const, preparationAdvanced: true as const, job, cost: m.cost });
        if (work.materializing) {
          if (work.materializing.snapshot.kind !== 'pit' || !isDeepStrictEqual(work.materializing.consumer, q.consumer))
            return m.unavailable('observation_lost');
          await closeExact(work.materializing, context, false, undefined, m);
          work.materializing = null;
          await save(work, encoded, true, m);
          return progress();
        }
        const joined = await join(q, undefined, m, context);
        if (
          !isDeepStrictEqual(joined.covered, work.bootstrap.covered) ||
          !subjectScoreOperand(joined.definition.capture)
        )
          return m.unavailable('observation_lost');
        await physical(q, m, context);
        const observed = await observe(q, null, undefined, m, context);
        if (!observationIsDisclosableFromUnknown(observed)) return m.unavailable('source_pending');
        if ((await finishPreparationBuild(work, q, m, context)) !== 'complete' || m.cost.frontierWrites)
          return progress();
        // The registration keeps the exact bootstrap pointer until one matching First claims it.
        if (!(await transferUnpublished(work, encoded, q, m))) return m.unavailable('source_pending');
        return { status: 'settled' as const, job, cost: m.cost };
      }
      if (loaded.registration) {
        const result = await advanceCapture(work, encoded, m, context);
        if (result.settledPreparation) return { status: 'settled' as const, job, cost: m.cost };
        if (
          config.discoveryPreparation === 'repair' &&
          (result.status === 'preparing' || result.status === 'captured')
        ) {
          if (work.materializing) owned.delete(work.materializing.snapshot.observation);
          if (work.queried) owned.delete(work.queried.snapshot.observation);
          if (result.status === 'preparing' && !m.enrollmentAdvanced && m.cost.frontierWrites === 0)
            return m.unavailable('source_pending');
        }
        const { bookFacet } = result;
        return result.status === 'captured'
          ? { status: 'settled' as const, job: result.repair, cost: m.cost, ...(bookFacet && { bookFacet }) }
          : result.status === 'preparing'
            ? {
                status: 'progress' as const,
                job: result.repair,
                ...((work.bootstrap.snapshot === 'prepared' || m.suggestionEnrollment) &&
                  m.enrollmentAdvanced && { preparationAdvanced: true as const }),
                cost: m.cost,
              }
            : result;
      }
      if (m.enrollmentOnly) return m.unavailable('source_pending');
      if (!work.queried) return m.unavailable('observation_lost');
      const q = work.queried;
      if (
        publication &&
        (work.bootstrap.id !== publication.bootstrap ||
          work.execution !== publication.execution ||
          !isDeepStrictEqual(q, publication.queried))
      )
        return m.unavailable('observation_lost');
      const acquired = m.take(await custody.acquire(q, context));
      if (acquired.status !== 'acquired') return m.unavailable('observation_lost');
      use = acquired.use;
      await physical(q, m, context);
      // The Subject publication has already resolved its exact original observation.
      // Its page producer and independent verifier each reopen Source with the
      // exact execution. A third join without that execution adds no evidence.
      const originalSubject = publication !== undefined && config.discoveryTarget === undefined;
      const deferredSourceJoin =
        !originalSubject &&
        Boolean(work.execution) &&
        config.discoveryPreparation === 'repair' &&
        binding.settleMixed !== undefined &&
        hasNativePublicFilterRepair(binding);
      let joinedNative = false;
      const joinOriginal = async () => {
        const native = await joinNativePublicFilterRepair(binding, { queried: q }, context);
        joinedNative = native !== null;
        const joined = native ? m.take(native) : await join(q, undefined, m, context);
        if (joined.status !== 'joined') return m.unavailable('source_pending');
        if (!isDeepStrictEqual(joined.covered, work.bootstrap.covered)) return m.unavailable('observation_lost');
      };
      if (!originalSubject && !deferredSourceJoin) {
        const unavailable = await joinOriginal();
        if (unavailable) return unavailable;
      }
      if (!work.execution) {
        // Original native preparation must be repairable while its same-row
        // summary is behind. A served population start would require this ACK
        // before the very repair which establishes it. Other bindings preserve
        // their original start behavior; this private native port grants no query.
        const nativeStart = await readNativePublicFilterRepairStart(
          binding,
          {
            bootstrap: work.bootstrap.id,
            queried: q,
          },
          context,
        );
        const started = nativeStart ? m.take(nativeStart) : await observe(q, null, undefined, m, context);
        const execution = randomUUID();
        const appended = m.take(
          await custody.appendExecution(
            {
              use,
              execution: { id: execution, start: started.start, ownRows: [] },
            },
            context,
          ),
        );
        if (appended.status !== 'appended') return m.unavailable('observation_lost');
        work.execution = execution;
        encoded = await save(work, encoded, false, m);
      }
      const retained = m.take(await custody.read({ queried: q, execution: work.execution }, context));
      if (retained.status !== 'found' || !retained.execution) return m.unavailable('observation_lost');
      if (originalSubject && !isDeepStrictEqual(retained.covered, work.bootstrap.covered))
        return m.unavailable('observation_lost');
      const current = await repairCurrent.run(m.pool, {
        partition_no: work.registration.partition,
        observation: q.snapshot.observation,
        execution: work.execution,
      });
      if (!current) return m.unavailable('observation_lost');
      let previous = current.repair_settlement;
      const mixedPreparation =
        config.discoveryPreparation === 'repair' && 'representation' in retained.definition.capture;
      if (deferredSourceJoin) {
        if (!mixedPreparation || !previous) {
          const unavailable = await joinOriginal();
          if (unavailable) return unavailable;
        } else if (
          retained.execution.id !== work.execution ||
          !isDeepStrictEqual(retained.covered, work.bootstrap.covered)
        ) {
          return m.unavailable('observation_lost');
        }
        // A resumed native mixed page or settlement reopens this exact execution.
        // Starting a settlement still needs the original join before its write.
      }
      let state: RetainedRepairSettlement = previous
        ? decodeNative(previous)
        : {
            id: randomUUID(),
            bootstrap: work.bootstrap.id,
            covered: work.bootstrap.covered,
            execution: retained.execution.id,
            pages: 0,
            frontier: null,
            closed: false,
            fence: null,
          };
      if (
        state.execution !== retained.execution.id ||
        !isDeepStrictEqual(state.covered, retained.covered) ||
        state.bootstrap !== work.bootstrap.id
      )
        return m.unavailable('observation_lost');
      if (!previous) {
        encoded = await saveRepair(work, encoded, state, null, m);
        previous = encodeNative(state);
      }
      const subjectPublication = publication !== undefined && !('representation' in retained.definition.capture);
      const preparedSubject =
        work.bootstrap.snapshot === 'prepared' &&
        q.snapshot.kind === 'prepared' &&
        q.snapshot.build === work.bootstrap.id;
      const suggestion =
        work.bootstrap.snapshot === 'pit' &&
        !work.independentPit &&
        q.snapshot.kind === 'pit' &&
        'purpose' in retained.definition.capture &&
        retained.definition.capture.purpose === 'suggest';
      const adoptedSubject =
        (preparedSubject || suggestion) &&
        !publication &&
        !config.discoveryTarget &&
        work.adopted &&
        work.facetPopulation === undefined &&
        work.bootstrap.coveragePublication === undefined &&
        retained.execution.id === work.execution &&
        retained.execution.facetPopulation === undefined &&
        retained.definition.meaning.digest === q.consumer.meaningDigest &&
        retained.covered.observation === work.bootstrap.id &&
        state.frontier === work.frontier &&
        isDeepStrictEqual(retained.covered, work.bootstrap.covered) &&
        isDeepStrictEqual(retained.queried, q) &&
        isDeepStrictEqual(q.consumer, work.bootstrap.consumer);
      const typeFacet = preparedSubject && adoptedSubject && isPreparedTypeFacet(retained.definition, q);
      const nativeRepair =
        adoptedSubject &&
        joinedNative &&
        retained.definition.readDefinition === q.consumer.readDefinition &&
        (suggestion || hasStatementHitFilter(retained.definition.capture, retained.definition.dependencyKeys));
      const statementFacet =
        !publication &&
        q.snapshot.kind === 'prepared' &&
        work.facetPopulation !== undefined &&
        'facetPopulation' in retained.definition.capture &&
        retained.definition.capture.facetPopulation === work.facetPopulation &&
        retained.definition.dependencyKeys.some(
          (key) => key.kind === 'property' && key.property === work.facetPopulation,
        );
      const repairCoverage = { capture: retained.definition.capture, subjectPublication, mixedPreparation };
      // Only maintenance with the real original Source can prove that a
      // first-generation writer has already installed this entire page.
      const compare = async (intent: RetainedRepairPage) => {
        if (
          !(subjectPublication || mixedPreparation) ||
          !hasNativePublicFilterRepair(binding) ||
          work.repairPage ||
          work.repair ||
          work.dispatch ||
          work.projectionSource ||
          work.records.length
        )
          return;
        const source = originalBookPage(intent, q);
        const projection = intent.repairs[0]?.projection;
        if (
          !source ||
          projection?.status !== 'complete' ||
          !hasDispatchableRepairCoverage(projection.records, repairCoverage)
        )
          return;
        // Both native custody probes and the independent keyed projection.
        m.cost.inputKeys += 32;
        m.cost.dependencyPoints += 32;
        m.cost.accessPoints++;
        m.cost.candidates++;
        m.check();
        const physical = await readPublicFilterRepairPhysicalTarget(m.pool, m.native, target);
        return compareOriginalBook(m.pool, m.native, q, source, physical, async () =>
          subjectPublication
            ? readSearchWriterGenerationActions(
                await subjectRepairWriter(m),
                source.partition,
                [source.subject],
                source.position,
              )
            : (await mixedRepairProjection(q, m)).prepareRepair(source.subject, source.position),
        );
      };
      // Beyond adoption, progress follows a saved repair page or a verified settlement advance.
      const progress = (repairAdvanced = false) => ({
        status: 'progress' as const,
        job,
        ...((work.facetPopulation !== undefined || repairAdvanced) && { preparationAdvanced: true as const }),
        cost: m.cost,
      });
      let advanced = 0;
      let nextScan: Readonly<{ inputKeys: number; bytes: number }> | undefined;
      const offerScan = (allowance: NonNullable<typeof nextScan>) => {
        nextScan = allowance;
      };
      while (!state.closed) {
        const remainingInputs = m.inputLimit - m.cost.inputKeys;
        const scanOnly =
          advanced > 0 &&
          subjectPublication &&
          remainingInputs < PUBLIC_FILTER_REPAIR_INPUT_RESERVE &&
          nextScan !== undefined &&
          remainingInputs > nextScan.inputKeys &&
          // The checkpoint sends both the old and new encoded work.
          m.cost.bytes + nextScan.bytes + 4 * treeByteLength(encoded, 'value') <= PUBLIC_FILTER_PREPARATION_BYTE_LIMIT;
        if (
          advanced >= SUBJECT_PUBLICATION_REPAIR_PAGES_PER_TURN ||
          (advanced > 0 && remainingInputs < PUBLIC_FILTER_REPAIR_INPUT_RESERVE && !scanOnly)
        )
          return progress();
        nextScan = undefined;
        const request = {
          bootstrap: state.bootstrap,
          queried: q,
          execution: work.execution,
          predecessor: state.frontier,
          ...(scanOnly && { scanOnly: true as const }),
        };
        const keys = {
          partition_no: work.registration.partition,
          observation: q.snapshot.observation,
          execution: work.execution,
          ordinal: state.pages,
        };
        const page = await repairPageSql.run(m.pool, keys);
        let intent: RetainedRepairPage;
        let compared: ComparedBook | undefined;
        let emptyPage: { ordinal: number; intent: string } | undefined;
        const charge = (cost?: PublicFilterCost) => {
          if (cost) m.add(cost);
          m.check();
        };
        if (!page) {
          m.check();
          if (!scanOnly && m.inputLimit - m.cost.inputKeys < PUBLIC_FILTER_REPAIR_INPUT_RESERVE)
            return m.unavailable('source_pending');
          const sourcePage = m.take(
            await binding.repairPage(
              {
                bootstrap: work.bootstrap.id,
                queried: q,
                execution: work.execution,
                frontier: state.frontier,
                inputLimit: PUBLIC_FILTER_REPAIR_INPUT_LIMIT,
                ...(scanOnly && { scanOnly: true as const }),
                ...((subjectPublication || mixedPreparation || statementFacet) && {
                  homeLimit: PUBLIC_FILTER_REPAIR_HOME_LIMIT,
                }),
                ...(subjectPublication && { compactSubjectCuts: true as const }),
              },
              context,
            ),
          );
          if (sourcePage.status !== 'progress' && sourcePage.status !== 'complete')
            return scanOnly ? progress() : m.unavailable('source_pending');
          // An actual owner successor resolves both nonempty items and the empty final step.
          // Source callbacks/brands/frontier equality do not certify its original retained window.
          intent = await verifyPublicFilterRepairSourcePage(
            binding,
            request,
            {
              repairs: sourcePage.repairs,
              frontier: sourcePage.frontier,
              complete: sourcePage.status === 'complete',
            },
            context,
            charge,
            offerScan,
          );
          let body = encodeRepairIntent(intent);
          if (Buffer.byteLength(body) > 1048576) return m.unavailable('source_pending');
          if (Buffer.byteLength(body) <= 1048576 - 128) {
            compared = await compare(intent);
            if (compared) {
              intent = {
                ...intent,
                comparedBook: bookComparisonDigest(q, keys.execution, keys.ordinal, intent, compared),
              };
              body = encodeRepairIntent(intent);
              if (Buffer.byteLength(body) > 1048576) return m.unavailable('source_pending');
            }
          }
          const hasRepairs = intent.repairs.length > 0 || intent.account !== undefined || intent.subject !== undefined;
          // Only the original maintenance execution can couple an unparented Suggest intent.
          // Its closing custody and physical checks still precede the write.
          const quietSuggestion =
            suggestion &&
            nativeRepair &&
            m.maintenance &&
            config.discoveryPreparation === undefined &&
            retained.execution.ownRows.length === 0 &&
            isDeepStrictEqual(retained.execution.start, retained.covered) &&
            !work.materializing &&
            !work.repair &&
            !work.dispatch &&
            !work.projectionSource &&
            !work.records.length;
          // Coupling charges one extra key. Leave the ordinary reserve for final custody and release.
          const couplePage =
            (typeFacet || quietSuggestion) && m.inputLimit - m.cost.inputKeys > PUBLIC_FILTER_PREPARATION_INPUT_RESERVE;
          if (
            (subjectPublication || mixedPreparation || couplePage) &&
            !intent.complete &&
            !hasRepairs &&
            !work.repairPage
          ) {
            emptyPage = { ordinal: keys.ordinal, intent: body };
          } else {
            const saved = await repairPageSave.run(m.pool, {
              ...keys,
              has_repairs: hasRepairs,
              intent: body,
              comparison: compared ? encodeNative(compared) : '',
            });
            const retainedPage = saved ?? (await repairPageSql.run(m.pool, keys));
            if (retainedPage?.intent !== body) return m.unavailable('source_pending');
          }
        } else {
          const savedIntent = decodeNative<RetainedRepairPage>(page.intent);
          intent = await verifyPublicFilterRepairSourcePage(binding, request, savedIntent, context, charge, offerScan);
          if (savedIntent.comparedBook !== undefined) {
            const effect = await repairEffectSql.run(m.pool, { ...keys, page: keys.ordinal, item: 0 });
            if (!effect) return m.unavailable('source_pending');
            compared = decodeNative<ComparedBook>(effect.receipt);
            if (
              !(subjectPublication || mixedPreparation) ||
              !originalBookPage(intent, q) ||
              compared.kind !== 'compared-book' ||
              savedIntent.comparedBook !== bookComparisonDigest(q, keys.execution, keys.ordinal, intent, compared)
            )
              return m.unavailable('source_pending');
            intent = savedIntent;
          }
        }
        const emptyPreparationProgress =
          (subjectPublication || config.discoveryPreparation === 'repair') &&
          !intent.complete &&
          !intent.repairs.length &&
          !intent.account &&
          !intent.subject &&
          !work.repairPage;
        // An empty preparation page advances only the open observation and exact execution CAS.
        // Reopen native custody and the physical target before dispatch or terminal closure.
        if (!emptyPreparationProgress) {
          const finalCustody = m.take(await custody.read({ queried: q, execution: work.execution }, context));
          if (
            finalCustody.status !== 'found' ||
            !isDeepStrictEqual(finalCustody.definition, retained.definition) ||
            !isDeepStrictEqual(finalCustody.covered, retained.covered) ||
            !isDeepStrictEqual(finalCustody.execution, retained.execution)
          )
            return m.unavailable('observation_lost');
          await physical(q, m, context);
        }
        if (intent.predecessor !== state.frontier || (intent.complete ? intent.frontier !== null : !intent.frontier))
          return m.unavailable('source_pending');
        if (compared) {
          // A durable comparison is an observation. The independent winner
          // pass must still reopen it or obtain real replacement receipts.
          if (work.repairPage || work.repair || work.dispatch || work.projectionSource || work.records.length)
            return m.unavailable('source_pending');
        } else if (work.repairPage) {
          if (
            !isDeepStrictEqual(work.repairPage.repairs, intent.repairs) ||
            !isDeepStrictEqual(work.repairPage.account, intent.account)
          )
            return m.unavailable('source_pending');
        } else if (intent.repairs.length || intent.account) {
          work.repairPage = {
            repairs: intent.repairs,
            ...(intent.account ? { account: intent.account, accountDone: false } : {}),
            next: 0,
            frontier: intent.frontier,
            complete: intent.complete,
          };
          encoded = await save(work, encoded, false, m);
        }
        // An empty page has no dispatch to stage. Its verified intent and the
        // coupled observation/execution CAS also cover concurrent or lost replies.
        if (intent.account && work.repairPage && !work.repairPage.accountDone) {
          if (intent.repairs.length || work.repair || work.projectionSource || work.records.length)
            return m.unavailable('source_pending');
          const guard = await mixedRepairWriter(q, m);
          const locator = encodeNative({
            observation: q.snapshot.observation,
            execution: work.execution,
            page: state.pages,
            item: 0,
          });
          m.cost.candidates++;
          m.cost.inputKeys++;
          const receipt = await guard.repairAccount(intent.account.id, locator, context);
          if (
            !receipt.account ||
            receipt.owner !== 'accounts' ||
            receipt.epoch !== intent.account.head.epoch ||
            !isDeepStrictEqual({ ...receipt.account, position: intent.account.position }, intent.account) ||
            receipt.sourcePosition < intent.account.position ||
            receipt.incarnation !== q.consumer.incarnation
          )
            return m.unavailable('source_pending');
          await physical(q, m, context);
          const effect = { ...keys, page: state.pages, item: 0 };
          const body = encodeNative(receipt);
          await repairEffectSave.run(m.pool, { ...effect, receipt: body });
          const saved = await repairEffectSql.run(m.pool, effect);
          if (!saved || saved.receipt !== body) return m.unavailable('source_pending');
          work.repairPage.accountDone = true;
          encoded = await save(work, encoded, false, m);
        }
        if (intent.subject) {
          if (
            !subjectPublication ||
            work.repairPage ||
            work.repair ||
            work.dispatch ||
            work.records.length ||
            work.projectionSource
          )
            return m.unavailable('source_pending');
          await applyRepairWriter(
            intent.subject,
            q,
            work.execution,
            state.pages,
            0,
            m,
            context,
            work.registration.partition,
          );
        }
        while (work.repairPage && work.repairPage.next < work.repairPage.repairs.length) {
          const repair = work.repair ?? work.repairPage.repairs[work.repairPage.next]!;
          encoded = await applyRepair(repair, work, state.pages, encoded, m, context, repairCoverage);
        }
        const complete = intent.complete;
        if (complete && (work.projectionSource || work.records.length || work.repair || work.dispatch))
          return m.unavailable('source_pending');
        work.frontier = intent.frontier;
        work.repairPage = null;
        state = {
          ...state,
          pages: state.pages + 1,
          frontier: intent.frontier,
          closed: complete,
        };
        encoded = await saveRepair(work, encoded, state, previous, m, emptyPage);
        if (!subjectPublication && !complete && config.discoveryPreparation !== 'repair')
          return typeFacet ? { ...progress(), typeFacetPage: true as const } : progress(nativeRepair);
        previous = encodeNative(state);
        advanced++;
      }
      // Publication's completion path owns the terminal Search verification and Source ACK.
      // Once Search has closed its retained page chain, retry that path on a fresh turn.
      if (subjectPublication) return advanced > 0 ? progress() : m.unavailable('source_pending');
      // The canonical reader is the native guard. FAA's separate settle joins its own Source verifier.
      const spent = () => ({
        ...m.cost,
        inputKeys: PUBLIC_FILTER_PREPARATION_INPUT_LIMIT - m.inputLimit + m.cost.inputKeys,
      });
      if (config.discoveryPreparation === 'repair' && binding.settleMixed) {
        // Source reads Search settlement on this same allowance before each receiver ACK.
        if (advanced > 0) return progress();
        const intent = { bootstrap: work.bootstrap.id, queried: q, execution: work.execution };
        const settlement = await readWithPublicationWriterRepair(intent.execution, () =>
          binding.settleMixed!(intent, context, spent()),
        );
        const result = m.take(settlement.result);
        if (result.status !== 'joined' && settlement.comparison) {
          await replaceComparison(intent, settlement.comparison, m, context);
          return progress();
        }
        if (result.status !== 'joined')
          return 'advanced' in result && result.advanced ? progress() : m.unavailable('source_pending');
        if (!isDeepStrictEqual(result.covered, work.bootstrap.covered) || result.execution?.id !== work.execution)
          return m.unavailable('observation_lost');
        const capture = result.definition.capture;
        if (
          config.discoveryTarget &&
          config.registry &&
          'representation' in capture &&
          isBookFilterPopulationCapture(capture, config.registry, meaning.release)
        ) {
          const { prefix, generation, uuid, incarnation } = config.discoveryTarget;
          if (work.registration.partition !== 0 || !work.bootstrap.id.startsWith('0:'))
            return m.unavailable('observation_lost');
          return {
            status: 'settled' as const,
            job,
            cost: m.cost,
            bookView: {
              target: { prefix, generation, uuid, incarnation },
              settlement: {
                registration: work.registration.id,
                releaseDigest: result.definition.meaning.digest,
                bootstrap: work.bootstrap.id.slice(2),
              },
            },
          };
        }
        return { status: 'settled' as const, job, cost: m.cost };
      }
      const original = { bootstrap: work.bootstrap.id, queried: q, execution: work.execution };
      // The native Source brackets its own receiver settlement with current Source reads.
      // Other bindings still require Search's independent physical guard.
      if (!joinedNative) {
        const guarded = m.take(
          await withPublicFilterRepairAllowance(
            spent(),
            () => readPublicFilterRepairSettlement(config.pool, { queried: q, execution: original.execution }, context),
            m.maintenance,
          ),
        );
        if (guarded.status !== 'settled') return guarded.advanced ? progress() : m.unavailable('source_pending');
      } else if (advanced > 0) {
        return progress(nativeRepair);
      }
      // Reserve the final population read and original lease release before funding the receiver.
      const allowance = spent();
      if (joinedNative) {
        allowance.inputKeys += PUBLIC_FILTER_PREPARATION_INPUT_RESERVE;
        allowance.bytes += 32 * 1024;
      }
      let receiver: object | undefined;
      const settled = m.take(
        await withPublicFilterRepairAllowance(
          allowance,
          () => binding.settle(original, context, joinedNative ? allowance : undefined),
          m.maintenance,
          joinedNative
            ? (pool, proof) => {
                if (
                  pool === config.pool &&
                  proof.execution.id === original.execution &&
                  isDeepStrictEqual(proof.queried, q)
                )
                  receiver = proof.settlement;
              }
            : undefined,
        ),
      );
      if (settled.status !== 'joined')
        return settled.advanced
          ? progress(nativeRepair && settled.cost.frontierWrites > 0)
          : m.unavailable('source_pending');
      if (joinedNative && (!receiver || !('settlement' in settled) || settled.settlement !== receiver))
        return m.unavailable('observation_lost');
      if (!isDeepStrictEqual(settled.covered, work.bootstrap.covered) || settled.execution?.id !== work.execution)
        return m.unavailable('observation_lost');
      // settle verifies canonical Source receipts AND Search dispatch/copy/visibility, including FOREIGN work.
      // After native settlement a fresh population START checks current readiness.
      // A finished serving page has already returned its lease and cannot replay a public FINAL.
      const final = joinedNative
        ? await observe(q, null, undefined, m, context)
        : await observe(q, settled.execution.start, work.execution, m, context);
      if (final.blocking.length || final.unacknowledged.length) return m.unavailable('source_pending');
      // Changed-since-start remains a disclosure barrier for the old execution in query/readStatus.
      // It does not undo genuinely completed repair; settled is only a maintenance diagnostic.
      const bookFacet = statementFacet ? bookFacetOperand(retained.definition.capture) : undefined;
      return { status: 'settled' as const, job, cost: m.cost, ...(bookFacet && { bookFacet }) };
    };
    try {
      const loaded = await load(job, m).catch(async (error: unknown) => {
        const match = /^(0|[1-9][0-9]{0,3}):bootstrap:(.+)$/.exec(job.job);
        if (
          publication ||
          config.discoveryTarget ||
          !match ||
          !(error instanceof ConsumerFailure) ||
          error.reason !== 'observation_lost'
        )
          throw error;
        // Only a repair delivery can consume the terminal marker. The original
        // observation remains closed for page reads and signed continuations.
        const row = (
          await m.sql<{ queried: string }>(
            `SELECT queried FROM search.public_filter_observation
           WHERE partition_no=$1 AND consumer_bootstrap=$2 AND state='closed'
             AND consumer_work IS NULL AND prepared_build IS NULL`,
            [Number(match[1]), decodeURIComponent(match[2]!)],
          )
        ).rows[0];
        if (!row) throw error;
        const pit = decodeNative<PublicFilterQueriedObservation>(row.queried);
        if (pit.snapshot.kind !== 'pit' || !isDeepStrictEqual(pit.consumer, job.consumer))
          throw new ConsumerFailure('registration_missing');
        await physical(pit, m, context);
        return null;
      });
      if (!loaded) return { status: 'settled' as const, job, cost: m.cost };
      const execute = () =>
        run(loaded).finally(async () => {
          if (use) await releaseUse(use, context, m);
        });
      const { work } = loaded;
      return await (config.discoveryPreparation === 'repair' &&
      !loaded.registration &&
      work.adopted &&
      work.queried &&
      !work.bootstrap.coveragePublication
        ? withDiscoveryRepairCustody(work.queried, work.bootstrap.id, execute)
        : execute());
    } catch (error) {
      return failure(error, m);
    }
  }
  async function mixedRepairProjection(q: PublicFilterQueriedObservation, m: Meter) {
    const origin = publicFilterSourceOrigin(config.source);
    const mixedTarget = /^(.*)discovery-g([1-9][0-9]*)$/.exec(target);
    if (!origin || !mixedTarget) throw new ConsumerFailure('source_pending');
    if (!config.registry) throw new ConsumerFailure('dependency_unavailable');
    await mixedGeneration(m);
    const generation = Number(mixedTarget[2]);
    const prefix = mixedTarget[1]!;
    const row = (
      await m.sql<{ uuid: string; incarnation: string }>(
        `SELECT index_uuid AS uuid,incarnation::text FROM search.discovery_generation
         WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND
           (state IN ('ready','active') OR ($3 AND (state IN ('populating','replaying','reconciling') OR
             (state='retiring' AND search.discovery_book_view_bound(prefix,generation,index_uuid,incarnation)))))`,
        [prefix, generation, config.discoveryPreparation === 'repair'],
      )
    ).rows[0];
    if (!row?.uuid || row.uuid !== q.consumer.incarnation) throw new ConsumerFailure('incarnation_changed');
    const registry = await nativeDiscoveryRegistry(
      m.pool,
      origin.routeKey,
      createRatedSubjectSource(m.pool, origin.routeKey, config.creditSearch).source,
      { release: config.meaning.release },
    );
    return createDiscoveryProjection({
      pool: m.pool,
      search: m.native,
      registry,
      listing: subjectListingSource(m.pool),
      target: { prefix, generation, uuid: row.uuid, incarnation: row.incarnation },
    });
  }
  async function mixedRepairWriter(q: PublicFilterQueriedObservation, m: Meter) {
    const projection = await mixedRepairProjection(q, m);
    return createDiscoveryRepairWriter({
      pool: m.pool,
      search: m.native,
      consumer: discoveryConsumer(projection.target.prefix, projection.target.generation),
      projection,
    });
  }
  async function subjectRepairWriter(m: Meter) {
    const origin = publicFilterSourceOrigin(config.source);
    const subjectTarget = /^(.*)subjects-g([1-9][0-9]*)$/.exec(target);
    if (!origin || !subjectTarget) throw new ConsumerFailure('source_pending');
    await readSubjectCreditMappingFormatForIndex(m.native, target);
    return createSearchWriterGuard({
      pool: m.pool,
      search: m.native,
      index: target,
      consumer: subjectConsumer(subjectTarget[1]!, Number(subjectTarget[2])),
      source: createRatedSubjectSource(m.pool, origin.routeKey, config.creditSearch).source,
      listing: subjectListingSource(m.pool),
    });
  }
  async function replaceComparison(
    original: { bootstrap: string; queried: PublicFilterQueriedObservation; execution: string },
    replacement: ComparedBookRepair,
    m: Meter,
    context: PublicFilterConsumerContext,
  ) {
    const { queried: q, execution } = original;
    const { ordinal, item, digest } = replacement;
    const keys = { partition_no: locatorHome(q.snapshot.observation), observation: q.snapshot.observation, execution };
    const retained = await repairPageSql.run(m.pool, { ...keys, ordinal });
    const comparison = await repairEffectSql.run(m.pool, { ...keys, page: ordinal, item: 0 });
    if (!retained || !comparison || !hasNativePublicFilterRepair(binding)) throw new ConsumerFailure('source_pending');
    const page = decodeNative<RetainedRepairPage>(retained.intent);
    const proof = decodeNative<ComparedBook>(comparison.receipt);
    const source = originalBookPage(page, q);
    if (
      page.comparedBook !== digest ||
      !source ||
      proof.kind !== 'compared-book' ||
      bookComparisonDigest(q, execution, ordinal, page, proof) !== digest ||
      item < 1 ||
      item > page.repairs.length ||
      !isDeepStrictEqual(proof.physical, await readPublicFilterRepairPhysicalTarget(m.pool, m.native, target)) ||
      (await repairEffectSql.run(m.pool, { ...keys, page: ordinal, item }))
    )
      throw new ConsumerFailure('source_pending');
    await verifyPublicFilterRepairSourcePage(
      binding,
      { ...original, predecessor: page.predecessor },
      page,
      context,
      (cost) => {
        if (cost) m.add(cost);
        m.check();
      },
    );
    // The standard writer owns enrollment, version selection, dispatch,
    // uncertain-commit recovery and visible completion for this exact item.
    await applyRepairWriter(source, q, execution, ordinal, item, m, context, keys.partition_no);
  }
  async function applyRepairWriter(
    source: NonNullable<RetainedRepairPage['subject']>,
    q: PublicFilterQueriedObservation,
    execution: string,
    page: number,
    item: number,
    m: Meter,
    context: PublicFilterConsumerContext,
    registration: number,
  ): Promise<void> {
    const guard = /discovery-g[1-9][0-9]*$/.test(target) ? await mixedRepairWriter(q, m) : await subjectRepairWriter(m);
    const locator = encodeNative({
      observation: q.snapshot.observation,
      execution,
      page,
      item,
    });
    m.cost.inputKeys++;
    m.cost.candidates++;
    m.cost.accessPoints++;
    m.cost.dependencyPoints++;
    let receipt: PublicFilterRepairWriterReceipt;
    try {
      receipt = await guard.repair(source.subject, source.position, locator, context);
    } catch (error) {
      if (error instanceof TypeError || error instanceof RangeError) throw error;
      throw new ConsumerFailure('source_pending');
    }
    if (
      receipt.epoch !== source.epoch ||
      receipt.incarnation !== q.consumer.incarnation ||
      repairWriterPosition(receipt) < source.position
    )
      throw new ConsumerFailure('source_pending');
    await physical(q, m, context);
    const body = encodeNative(receipt);
    const keys = {
      partition_no: registration,
      observation: q.snapshot.observation,
      execution,
      page,
      item,
    };
    await repairEffectSave.run(m.pool, { ...keys, receipt: body });
    const retained = await repairEffectSql.run(m.pool, keys);
    if (!retained || retained.receipt !== body) throw new ConsumerFailure('source_pending');
  }
  async function applyRepair(
    repair: RetainedSourceRepair,
    work: ConsumerWork,
    page: number,
    encoded: string,
    m: Meter,
    context: PublicFilterConsumerContext,
    coverage: RepairCoverageScope,
  ): Promise<string> {
    const q = work.queried!;
    const projection = repair.projection;
    if (
      (projection.status !== 'complete' && projection.status !== 'progress') ||
      !isDeepStrictEqual(projection.source, repair.source) ||
      repair.source.subject !== repair.locator.subject ||
      repair.source.partition !== subjectPartition(repair.source.subject) ||
      (work.projectionSource && !isDeepStrictEqual(work.projectionSource, repair.source))
    )
      throw new ConsumerFailure('source_pending');
    const recovering = work.repair !== null;
    work.projectionSource = repair.source;
    work.repair = structuredClone(repair);
    if (!recovering) work.records.push(...projection.records);
    encoded = await save(work, encoded, false, m);
    if (projection.status === 'progress') {
      work.repair = null;
      work.repairPage!.next++;
      return save(work, encoded, false, m);
    }
    if (!hasDispatchableRepairCoverage(work.records, coverage)) throw new ConsumerFailure('source_pending');
    await applyRepairWriter(
      repair.source,
      q,
      work.execution!,
      page,
      work.repairPage!.next,
      m,
      context,
      work.registration.partition,
    );
    work.repair = null;
    work.dispatch = null;
    work.records = [];
    work.projectionSource = null;
    work.repairPage!.next++;
    return save(work, encoded, false, m);
  }
  async function captureForPage(
    request: Parameters<PublicFilterConsumerOperations['capture']>[0],
    incoming: PublicFilterConsumerContext,
  ): Promise<PublicFilterConsumerCapture> {
    const context = Object.freeze({ deadline: incoming.deadline });
    const page = newPage(context);
    const { plan, snapshot, predecessor } = request;
    if ('typeFacet' in plan && (request.scheduleFacet || request.facetObservation))
      return page.m.unavailable('registration_missing');
    if (predecessor) {
      if (snapshot !== 'prepared' || 'purpose' in plan || 'representation' in plan || !plan.after)
        return page.m.unavailable('incarnation_changed');
      page.predecessor = predecessor;
    }
    // Population-only preparations have their own bounded input allowance.
    // They cannot be resumed through the ordered hit-page capability.
    if ('facetPopulation' in plan)
      return capturePlan(plan, snapshot, context, undefined, undefined, {
        meter: meter(context, true),
        ...(request.scheduleFacet && { scheduleFacet: true }),
        ...(request.facetObservation && { facetObservation: request.facetObservation }),
      });
    const result = await capturePlan(plan, snapshot, context, page);
    // The public report must not alias the private meter that will fund query,
    // own rows, all refills and finalization. Recognition is one-shot and native.
    const reported = {
      ...result,
      ...(result.status === 'captured' && predecessor && { predecessor }),
      cost: Object.freeze({ ...result.cost }),
    };
    if (reported.status === 'captured') {
      page.queried = structuredClone(reported.queried);
      captures.set(reported, page);
    }
    return reported;
  }
  const operations: PublicDiscoveryConsumerOperations = {
    capture(request, context) {
      const copied = structuredClone(request);
      return track(context, () => captureForPage(copied, context));
    },
    captureDiscovery(request, context) {
      const copied = structuredClone(request);
      return track(context, () => captureForPage(copied, context));
    },
    query(q, context, refill) {
      return standalone(q, context, refill, false) as Promise<PublicFilterConsumerQuery>;
    },
    executeFacetPopulation(q, property, context, support) {
      const input = structuredClone({ q, support });
      return track(context, () =>
        executeFacetPopulation(input.q, property, { deadline: context.deadline }, input.support),
      );
    },
    queryDiscovery(q, context, refill) {
      return standalone(q, context, refill, true) as Promise<DiscoveryConsumerQuery>;
    },
    repairStep(job, context) {
      return track(context, () => repairStep(job, { deadline: context.deadline }));
    },
    readStatus(request, context) {
      return track(context, () => readStatus(request, { deadline: context.deadline }));
    },
    closeObservation(input, context) {
      const q = structuredClone(input);
      return track(context, async () => {
        await closeExact(q, context, true);
      });
    },
    close(disposal) {
      if (closing) return closing;
      closed = true;
      const retirement = disposal && Object.freeze({ deadline: disposal.deadline });
      return (closing = (async () => {
        await Promise.allSettled([...pending]);
        const results = await settleObservationCloses(
          config.pool,
          [...owned.values()],
          async ({ queried, context, m }) => {
            // An explicit factory retirement owns cleanup after the serving request ends.
            // This deadline funds only exact native close, never a read or PIT renewal.
            const result = await custody.closeObservation(queried, config.search, retirement ?? context);
            m.add(result.cost);
            if (result.status === 'closed') owned.delete(queried.snapshot.observation);
            return result;
          },
        );
        await custody.close();
        for (const result of results) {
          if (result.status === 'rejected') throw result.reason;
          if (result.value.status !== 'closed')
            throw new Error(`Search observation close returned ${result.value.status} (${result.value.reason})`, {
              cause: result.value,
            });
        }
      })());
    },
  };
  generationSources.set(operations, async (input, context) => {
    const m = meter(context, true, input.inputLimit, input.enrollmentOnly);
    const spent = () => ({
      inputKeys: PUBLIC_FILTER_PREPARATION_INPUT_LIMIT - m.inputLimit + m.cost.inputKeys,
      bytes: m.cost.bytes,
    });
    try {
      if (!m.enrollmentOnly) {
        const {
          result: original,
          writer,
          comparison,
        } = await readWithPublicationWriterRepair(input.job, () =>
          readNativePublicFilterPublicationCompletion(binding, { job: input.job }, context, spent()),
        );
        m.add(original.cost);
        if ('publication' in original) {
          if (original.status === 'pending') {
            if (comparison) {
              await replaceComparison(original.publication, comparison, m, context);
              return { ...original, advanced: true, cost: m.cost };
            }
            if (writer) {
              m.cost.inputKeys++;
              m.cost.candidates++;
              m.cost.accessPoints++;
              m.cost.dependencyPoints++;
              m.check();
              await (await subjectRepairWriter(m)).renewPublicationRepair(writer, context);
              m.cost.resultWrites++;
              m.check();
              return { ...original, advanced: true, cost: m.cost };
            }
            if (original.advanced || original.ackAttempted) {
              m.check();
              return { ...original, cost: m.cost };
            }
            const repair = await repairStep(
              { consumer: input.consumer, job: original.publication.queried.snapshot.observation },
              context,
              m,
              original.publication,
            );
            return { ...original, advanced: repair.status === 'progress' || repair.status === 'settled', cost: m.cost };
          } else if (original.publication.queried.snapshot.kind === 'prepared') {
            const q = original.publication.queried;
            const loaded = await load({ consumer: input.consumer, job: q.snapshot.observation }, m);
            return await finishPublicationBuild(original, loaded.work, m, context, true);
          }
          return { ...original, cost: m.cost };
        }
      }
      const { readGenerationPublicationCustody } = await import('./public-filter-custody.ts');
      const retained = m.take(
        await readGenerationPublicationCustody(
          config.pool,
          input.consumer,
          0,
          context,
          input.observation,
          'population',
        ),
      );
      if (!('definition' in retained)) return m.unavailable('registration_missing');
      let q = retained.queried;
      const encoded = retained.registrationWork;
      if (!q || q.snapshot.kind !== 'prepared' || encoded) {
        let capture: PublicFilterConsumerCapture;
        if (encoded) {
          const work = decodeWork(encoded);
          if (
            !isDeepStrictEqual(retained.definition.capture, input.capture) ||
            !isDeepStrictEqual(work.registration, retained.registration) ||
            !isDeepStrictEqual(work.bootstrap.consumer, input.consumer) ||
            work.bootstrap.snapshot !== 'prepared'
          )
            return m.unavailable('registration_missing');
          if ('representation' in input.capture) await mixedGeneration(m);
          capture = await advanceCapture(work, encoded, m, context, undefined, input);
        } else {
          capture = await capturePlan(input.capture, 'prepared', context, undefined, input, { meter: m });
        }
        if (capture.status !== 'captured')
          return {
            ...m.unavailable('source_pending'),
            advanced: capture.status === 'preparing',
            enrollmentAdvanced: m.enrollmentAdvanced,
          };
        q = capture.queried;
      }
      if (m.enrollmentOnly) return m.unavailable('source_pending');
      const job = { consumer: input.consumer, job: q.snapshot.observation };
      const loaded = await load(job, m);
      const work = loaded.work;
      if (!work.execution) {
        // The job UUID is the stable execution locator even if append/save loses its reply.
        const existing = await m.sql(
          'SELECT id FROM search.public_filter_execution WHERE partition_no=$1 AND observation=$2 AND id=$3',
          [work.registration.partition, q.snapshot.observation, input.job],
        );
        if (!existing.rowCount) {
          const acquired = m.take(await custody.acquire(q, context));
          if (acquired.status !== 'acquired') return m.unavailable('observation_lost');
          try {
            const started = await readNativePublicFilterRepairStart(
              binding,
              {
                bootstrap: work.bootstrap.id,
                queried: q,
                publicationJob: input.job,
              },
              context,
            );
            if (!started) return m.unavailable('source_pending');
            m.add(started.cost);
            const appended = m.take(
              await custody.appendExecution(
                {
                  use: acquired.use,
                  execution: { id: input.job, start: started.start, ownRows: [] },
                },
                context,
              ),
            );
            if (appended.status !== 'appended') return m.unavailable('observation_lost');
          } finally {
            await releaseUse(acquired.use, context, m);
          }
        }
        work.execution = input.job;
        await save(work, loaded.encoded, false, m);
      }
      // Source commits the immutable tuple before any repair dispatch or adoption.
      const completion = await readNativePublicFilterPublicationCompletion(
        binding,
        {
          job: input.job,
          bootstrap: work.bootstrap.id,
          queried: q,
          execution: work.execution,
        },
        context,
        spent(),
      );
      m.add(completion.cost);
      if (completion.status === 'pending') {
        if (completion.advanced || completion.ackAttempted) {
          m.check();
          return { ...completion, cost: m.cost };
        }
        const repair = await repairStep(job, context, m, completion.publication);
        return { ...completion, advanced: repair.status === 'progress' || repair.status === 'settled', cost: m.cost };
      }
      if (completion.status === 'complete') return await finishPublicationBuild(completion, work, m, context);
      return { ...completion, cost: m.cost };
    } catch (error) {
      return failure(error, m);
    } finally {
      // The persisted publication/preparation owns these observations across factory restarts.
      owned.clear();
    }
  });
  function openPage(
    incoming: PublicFilterConsumerContext,
    capture?: Extract<PublicFilterConsumerCapture, { status: 'captured' }>,
    observeRank?: ObserveBookRank,
  ) {
    const retained = capture === undefined ? undefined : captures.get(capture);
    if (capture !== undefined) {
      if (!retained || retained.context.deadline !== incoming.deadline) throw new ConsumerFailure('observation_lost');
      captures.delete(capture);
    }
    const page = retained ?? newPage(Object.freeze({ deadline: incoming.deadline }), true);
    if (observeRank) page.observeRank = observeRank;
    const context = page.context;
    let disposal: Promise<void> | undefined;
    let exhaustion: Promise<void> | undefined;
    async function run<T>(body: () => Promise<T>): Promise<T> {
      if (page.busy || page.failed || page.finished || page.disposed) throw new ConsumerFailure('observation_lost');
      page.busy = true;
      try {
        return await track(context, body);
      } catch (error) {
        page.failed = true;
        throw error;
      } finally {
        page.busy = false;
      }
    }
    async function query(
      q: PublicFilterQueriedObservation,
      refill: PublicFilterConsumerRefill | undefined,
      mixed: boolean,
      deferBookFirstWindow = false,
      shelf?: BookShelfFacet,
    ) {
      return run(async () => {
        if (page.finalPrefix || page.deferredBookWindow) throw new ConsumerFailure('observation_lost');
        delete page.titleWorkCandidates;
        delete page.resumePageCandidates;
        const result = await queryPlan(q, context, refill, mixed, page, deferBookFirstWindow, shelf);
        if (result.status !== 'queried') page.failed = true;
        return result;
      });
    }
    function capturePage(
      plan: PublicCanonicalCaptureInput,
      snapshot: 'pit' | 'prepared',
      selectBookFirstWindow = false,
      waitForRank?: BookRankWait,
      members?: readonly StockBookRankMember[],
      sealStockRank?: () => Promise<readonly StockBookRankMember[]>,
    ) {
      return run(async () => {
        if (page.id !== null || page.queried !== null) throw new ConsumerFailure('observation_lost');
        const stockRankMembers = members && stockRankRoster(members);
        const result = await capturePlan(
          plan,
          snapshot,
          context,
          page,
          undefined,
          undefined,
          selectBookFirstWindow,
          waitForRank,
          stockRankMembers,
          sealStockRank,
        );
        if (result.status === 'captured') page.queried = result.queried;
        else page.failed = true;
        return result;
      });
    }
    async function failPage(measured = page.m) {
      if (page.finished || !page.id || !page.queried) return;
      const home = locatorHome(page.queried.snapshot.observation);
      // Keep the child and its charge even if the engine reply was lost.
      await pageSql(
        { m: measured },
        { points: 1, keys: 2, writes: 1 },
        `UPDATE search.public_filter_coverage_page SET state='failed',revision=revision+1,work=$3
         WHERE (partition_no,id)=($1,$2) AND state IN ('planned','open','sealed') RETURNING id`,
        () => [home, page.id, encodePageWork(page.m.cost)],
      );
    }
    return {
      failure: (error: unknown) => failure(error, page.m),
      mayCloseObservationOnFailure: () =>
        !page.continuationNotClaimed && !page.observationClosedOnFailure && page.bookCloseLease === undefined,
      captureWitness: () => page.captureWitness,
      resumePageCandidates: (ids: readonly string[]) =>
        run(async () => {
          const read = page.resumePageCandidates;
          delete page.resumePageCandidates;
          if (!read) throw new ConsumerFailure('observation_lost');
          return read([...ids]);
        }),
      titleWorkCandidates: (ids: readonly string[]) =>
        run(async () => {
          const read = page.titleWorkCandidates;
          delete page.titleWorkCandidates;
          return read ? read([...ids]) : [];
        }),
      capture: capturePage,
      captureBookFirstWindow: (
        plan: PublicCanonicalCaptureInput,
        waitForRank?: BookRankWait,
        members?: readonly StockBookRankMember[],
        sealStockRank?: () => Promise<readonly StockBookRankMember[]>,
      ) => capturePage(plan, 'pit', true, waitForRank, members, sealStockRank),
      query: (q: PublicFilterQueriedObservation, refill?: PublicFilterConsumerRefill) =>
        query(q, refill, false) as Promise<PublicFilterConsumerQuery>,
      queryDiscovery: (
        q: PublicFilterQueriedObservation,
        refill?: PublicFilterConsumerRefill,
        shelf?: BookShelfFacet,
      ) => query(q, refill, true, false, shelf) as Promise<DiscoveryConsumerQuery>,
      queryBookFirstWindow: (q: PublicFilterQueriedObservation) =>
        query(q, undefined, true, true) as Promise<DiscoveryConsumerQuery>,
      retainStockRank(execution: string, consumed: number) {
        const plan = page.bookRankPlan;
        const deferred = page.deferredBookWindow;
        const window = deferred?.completion;
        if (
          !page.queried ||
          page.queried.snapshot.kind !== 'pit' ||
          !page.bookRankRequestCapture ||
          !plan ||
          !singlePublishedBookKeyword(plan.filterDocument) ||
          !config.registry ||
          !hasLiteralBookRankKind(config.registry, meaning) ||
          !deferred ||
          !('claim' in deferred) ||
          !window?.exhausted ||
          execution !== window.execution ||
          window.raw > BOOK_RANK_WINDOW_LIMIT ||
          !Number.isSafeInteger(consumed) ||
          consumed < 1 ||
          consumed >= window.raw ||
          page.finalPrefix?.consumed !== consumed ||
          page.finalPrefix.execution !== execution
        )
          return;
        return (page.stockRank = { queried: page.queried, execution, consumed });
      },
      consume: (execution: string, consumed: number, finalWindow = false) =>
        run(async () => {
          const deferred = page.deferredBookWindow?.completion;
          if (
            !page.id ||
            !page.queried ||
            (deferred?.execution ?? page.tail) !== execution ||
            page.finalPrefix ||
            !Number.isSafeInteger(consumed) ||
            consumed < 0 ||
            consumed > (deferred?.raw ?? 200)
          )
            throw new ConsumerFailure('observation_lost');
          if (finalWindow && !page.bookPopulation) {
            page.finalPrefix = { execution, consumed };
            return;
          }
          await completeDeferredBookWindow(page);
          await pageControl(
            page,
            'consume',
            page.queried.snapshot.observation,
            page.id,
            { points: 3, keys: 6, writes: 1 },
            () => [
              locatorHome(page.queried!.snapshot.observation),
              page.id,
              execution,
              consumed,
              encodePageWork(page.m.cost),
            ],
          );
        }),
      finish: (
        checkBookDisclosure?: BookPageDisclosureCheck,
        bookDisposition?: BookPageDisposition,
        prepareBookPresentation?: BookPagePresentationClose,
        bookGroup?: import('./stock-book-rank-window.ts').StockBookPageFinal,
        pendingPage?: SubjectPageSettlement,
      ) =>
        run(async () => {
          const execution = page.deferredBookWindow?.completion.execution ?? page.tail;
          if (!page.queried || !page.id || !page.start || !execution || page.rounds < 1)
            throw new ConsumerFailure('observation_lost');
          if (prepareBookPresentation && !checkBookDisclosure) throw new ConsumerFailure('observation_lost');
          for (const finish of page.ownerFinals) await finish();
          // The last physical/copy check precedes the CURRENT Source role.
          // An exhausted page may fence its observation for cleanup after that proof.
          const bookScope =
            config.discoveryBookView && !config.discoveryPreparation && page.queried.snapshot.kind === 'pit'
              ? config.discoveryTarget
              : undefined;
          const fenceUse =
            bookDisposition === 'close-exhausted' && checkBookDisclosure && bookScope && page.finalPrefix
              ? page.use
              : null;
          const cursorUse =
            bookDisposition === 'keep-cursor' && checkBookDisclosure && bookScope && page.finalPrefix ? page.use : null;
          let cursorRelease:
            | Extract<Awaited<ReturnType<typeof custody.releaseBookReference>>, { status: 'released' }>
            | undefined;
          let cursorReleasedInSource = false;
          let closeFenceCost: CustodyCost | undefined;
          let closeFenced = false;
          let closeLease: Page['bookCloseLease'];
          let closeLeaseCost: CustodyCost | undefined;
          const readRank = async (retryWithRegisteredCut = false) => {
            const rank =
              page.bookRankPlan && bookScope && config.registry
                ? await readDiscoveryBookRankDelta({
                    queried: page.queried!,
                    target: bookScope,
                    registry: config.registry,
                    capture: page.bookRankPlan,
                    ...(page.bookRankRequestCapture !== undefined && { requestCapture: page.bookRankRequestCapture }),
                    meaning,
                    remainingInputs: page.m.inputLimit - page.m.cost.inputKeys,
                    scoped: retryWithRegisteredCut || page.bookRankCut === 'scoped',
                    ...(observeRank && { observeRank }),
                    reserve: (keys) => reservePageWork(page, { points: keys, keys, writes: 0 }),
                    read: (statement, values) => page.m.sql(statement, values, true),
                    search: page.m.native,
                  })
                : undefined;
            if (rank) observeRank?.(`delta_${rank.status}`);
            if (rank?.status === 'changed' && page.bookRankContinuation)
              throw new ProblemError('search_restart_required');
            if (rank?.status === 'changed' || rank?.status === 'unproven') throw new ConsumerFailure('source_pending');
            return rank;
          };
          const checkPhysical = () => physical(page.queried!, page.m, context, bookScope ? 'seal' : 'current', true);
          const shared = page.stockRank && bookGroup;
          const checkDisclosure = async () => {
            if (!checkBookDisclosure) return;
            // Fixed checks: Global ownership, two platform openings, the Global
            // Context floor and the current mounted Access decision.
            const points = 5 * (1 + (shared ? shared.members.length : 0));
            page.m.cost.accessPoints += points;
            page.m.cost.inputKeys += points;
            page.m.check();
            await (shared ? shared.check : checkBookDisclosure)(page.m.observeClient(page.roleClient!));
          };
          const sealAndObserve = async (
            rank?: BookRankDelta,
            requireStableRank = false,
            checkBookPresentation?: BookPageDisclosureCheck,
            writeContinuation?: () => Promise<boolean>,
          ) => {
            // The former qualification read also charged its allocation row.
            if (bookScope) page.m.cost.rows++;
            if (requireStableRank) {
              // Access is allowed to query this transaction. Finish it before
              // taking the rank proof that FINAL will reuse without another read.
              await checkDisclosure();
              const scopeKeys = page.bookRankCut === 'scoped' ? DISCOVERY_BOOK_RANK_SCOPED_KEYS + 1 : 0;
              reservePageWork(page, {
                points: DISCOVERY_BOOK_RANK_CUT_KEYS + 2 + scopeKeys,
                keys: DISCOVERY_BOOK_RANK_CUT_KEYS + 3 + scopeKeys,
                writes: 0,
              });
            }
            const deferred = requireStableRank && page.finalPrefix ? page.deferredBookWindow : undefined;
            const firstWindow = deferred && 'claim' in deferred ? deferred : undefined;
            const deferWork = Boolean(
              fenceUse &&
              firstWindow?.completion.exhausted &&
              page.finalPrefix?.consumed === firstWindow.completion.raw,
            );
            const stock = page.stockRank;
            if (stock && !page.roleClient) throw new ConsumerFailure('observation_lost');
            const lockWithWindow =
              stock !== undefined &&
              stock.queried === page.queried &&
              firstWindow?.claim.bootstrap === stock.queried.snapshot.observation &&
              !deferWork;
            if (stock && !lockWithWindow) {
              const locked = await pageSql(
                page,
                { points: 1, keys: 2, writes: 0 },
                `SELECT 1 FROM search.public_filter_observation WHERE (partition_no,observation)=(0,$1)
                 AND queried=$2 AND state='open' AND stock_rank_execution IS NULL FOR NO KEY UPDATE`,
                () => [stock.queried.snapshot.observation, encodeNative(stock.queried)],
                page.roleClient,
              );
              if (locked.rowCount !== 1) throw new ConsumerFailure('observation_lost');
            }
            if (writeContinuation && !(await writeContinuation())) return 'first-window-unsealed';
            const completeWindow = lockWithWindow
              ? completeStableRetainedBookFirstWindow
              : deferWork
                ? sealExhaustedBookFirstWindow
                : completeStableBookFirstWindow;
            // A fully consumed First has no cursor to retain. Fund a proof of
            // unrelated movement only if its own close and keyword check still fit.
            const mayExclude = lockWithWindow || deferWork;
            const sealKeys = lockWithWindow ? 23 : 21;
            const afterSealKeys = lockWithWindow
              ? 17 + (shared ? shared.members.length : 0)
              : 12 + (page.keywordPruning ? stockKeywordPoint.keys : 0);
            const historyKeys =
              mayExclude &&
              page.bookRankCut === 'scoped' &&
              page.m.inputLimit - page.m.cost.inputKeys >=
                sealKeys + DISCOVERY_BOOK_RANK_OPEN_HISTORY_KEYS + afterSealKeys
                ? DISCOVERY_BOOK_RANK_OPEN_HISTORY_KEYS
                : 0;
            const sealed = firstWindow
              ? (
                  await pageSql<ControlRow>(
                    page,
                    {
                      points: (lockWithWindow ? 11 : 10) + historyKeys,
                      keys: sealKeys + historyKeys,
                      writes: deferWork ? 2 : 4,
                    },
                    completeWindow,
                    () => [
                      ...completionValues(
                        page,
                        firstWindow.completion,
                        encodePageWork(page.m.cost),
                        firstWindow.claim,
                        deferWork,
                      ),
                      context.deadline,
                      page.finalPrefix!.consumed,
                      bookScope!.prefix,
                      bookScope!.generation,
                      bookScope!.uuid,
                      bookScope!.incarnation,
                      meaning.digest,
                      encodeNative(page.queried!),
                      page.queried!.consumer.physicalTarget,
                      page.bookRankCut === 'scoped',
                      ...(mayExclude ? [historyKeys > 0] : []),
                    ],
                  )
                ).rows[0]
              : await pageControl(
                  page,
                  bookScope ? (requireStableRank ? 'sealStableBook' : 'sealBook') : 'seal',
                  page.queried!.snapshot.observation,
                  page.id!,
                  page.finalPrefix ? { points: 3, keys: 6, writes: 1 } : { points: 1, keys: 2, writes: 1 },
                  () => [
                    locatorHome(page.queried!.snapshot.observation),
                    page.id!,
                    page.finalPrefix?.execution ?? execution,
                    context.deadline,
                    encodePageWork(page.m.cost),
                    page.finalPrefix?.consumed ?? null,
                    ...(bookScope
                      ? [bookScope.prefix, bookScope.generation, bookScope.uuid, bookScope.incarnation, meaning.digest]
                      : []),
                    ...(requireStableRank
                      ? [
                          page.queried!.snapshot.observation,
                          encodeNative(page.queried!),
                          page.queried!.consumer.physicalTarget,
                          page.bookRankCut === 'scoped',
                        ]
                      : []),
                  ],
                  page.roleClient,
                );
            if (sealed?.stock_rank_lock_lost) throw new ConsumerFailure('observation_lost');
            if (!sealed) return 'first-window-unsealed';
            if (firstWindow && (sealed.id !== page.id || (deferWork ? !sealed.observation_xmin : !sealed.saved)))
              throw new ConsumerFailure('observation_lost');
            if (firstWindow && sealed.book_window_unsealed)
              return sealed.book_rank_moved ? 'first-window-rank-moved' : 'first-window-paid';
            if (bookScope && sealed.book_bound !== true) {
              if (page.bookRankContinuation && sealed.book_replaced === true)
                throw new ProblemError('search_restart_required');
              throw new ConsumerFailure('incarnation_changed');
            }
            if (sealed.book_rank_moved)
              return sealed.book_rank_strict_unavailable ? 'strict-cut-unavailable' : 'rank-moved';
            if (!requireStableRank) await checkDisclosure();
            const pruning = page.keywordPruning;
            if (pruning && (!bookScope || !page.roleClient)) throw new ProblemError('search_restart_required');
            let keywordChecked = false;
            const confirmKeyword = (basis: string | undefined, expected: string) => {
              keywordChecked = true;
              if (basis !== expected) throw new ProblemError('search_restart_required');
            };
            const identityClose = pruning && {
              keyword: pruning.keyword,
              reserve() {
                if (keywordChecked) return false;
                reservePageWork(page, stockKeywordPoint);
                return true;
              },
              confirm(basis: string | undefined, row: unknown) {
                page.m.cost.bytes += treeByteLength(row, 'value');
                page.m.check();
                confirmKeyword(basis, pruning.basis);
              },
            };
            const verifyKeyword = async () => {
              if (pruning && !keywordChecked)
                confirmKeyword(await bookTopicBasis(page, pruning.keyword), pruning.basis);
            };
            if (
              requireStableRank &&
              (!page.roleClient ||
                !sealed.rank_seal_transaction ||
                !sealed.rank_seal_cut ||
                sealed.rank_seal_execution !== execution)
            )
              throw new ConsumerFailure('observation_lost');
            // The read-only card owners share the successful closing snapshot. A moved
            // attempt leaves them unread until the native rank interval is proven.
            // The card and Rating readers retain their own input bounds. The Source
            // page meter continues to price its claim, rank and disclosure evidence.
            if (checkBookPresentation) {
              // The Book seal joined this digest and activation head on the same snapshot.
              const activation =
                sealed.book_bound === true && sealed.book_release_head != null
                  ? { digest: meaning.digest, head: sealed.book_release_head }
                  : undefined;
              try {
                await checkBookPresentation(page.roleClient!, undefined, activation, identityClose);
              } catch (error) {
                // A pruning mismatch keeps precedence if the packet did not reach its identity check.
                if (
                  error instanceof ProblemError ||
                  error instanceof SearchOperationError ||
                  error instanceof BookCardPresentationStale
                )
                  await verifyKeyword();
                throw error;
              }
            }
            await verifyKeyword();
            let stockRank: StockBookRankRetention | undefined;
            if (page.stockRank) {
              if (!bookScope || !cursorUse || !page.roleClient || !page.bookRankRequestCapture)
                throw new ConsumerFailure('observation_lost');
              reservePageWork(page, { points: 8, keys: 17 + (shared ? shared.members.length : 0), writes: 1 });
              stockRank = {
                prefix: bookScope.prefix,
                cursor: page.stockRank,
                capture: page.bookRankRequestCapture,
                ...(shared ? { members: shared.members } : {}),
              };
            }
            const inlineRetention =
              requireStableRank && stockRank && cursorUse
                ? stockBookRankFinalRetention(stockRank, cursorUse)
                : undefined;
            const readFinal = () => observe(page.queried!, page.start, execution, page.m, context, page);
            const scopedFinal =
              rank?.status === 'disjoint' ? rank.cuts.current.scope === true : page.bookRankCut === 'scoped';
            if (scopedFinal && !requireStableRank)
              reservePageWork(page, {
                points: DISCOVERY_BOOK_RANK_SCOPED_KEYS,
                keys: DISCOVERY_BOOK_RANK_SCOPED_KEYS,
                writes: 0,
              });
            const final = requireStableRank
              ? await withBookRankStableSeal(
                  context,
                  config.pool,
                  page.roleClient!,
                  page.queried!,
                  execution,
                  {
                    page: sealed.id,
                    transaction: sealed.rank_seal_transaction!,
                    cut: sealed.rank_seal_cut!,
                    ...(inlineRetention ? { retention: inlineRetention } : {}),
                  },
                  readFinal,
                )
              : rank?.status === 'disjoint'
                ? await withBookRankFinalCuts(context, page.queried!, execution, rank.cuts, readFinal)
                : await readFinal();
            if (!observationIsDisclosableFromUnknown(final)) {
              observeRank?.('source_final_pending');
              throw new ConsumerFailure('source_pending');
            }
            // Bracket the entire unranked nomination, including the last
            // disclosure and native FINAL, with the same singleton identity.
            if (
              page.shelfPruning &&
              (!page.roleClient || (await bookTopicBasis(page, page.shelfPruning.value)) !== page.shelfPruning.basis)
            )
              throw new ProblemError('search_restart_required');
            page.m.check();
            if (cursorUse && page.roleClient) {
              if (inlineRetention?.retained) cursorReleasedInSource = true;
              else {
                const released = await custody.releaseBookReference(cursorUse, page.roleClient, context, stockRank);
                if (released.status !== 'released') throw new ConsumerFailure('observation_lost');
                cursorRelease = released;
              }
            } else if (fenceUse && page.roleClient) {
              // The application proved exhaustion and exposed no hit cursor.
              // Keep native deletion behind commit and the outer capability check.
              if (deferWork && firstWindow) {
                const closed = await pageSql<ControlRow>(
                  page,
                  { points: 5, keys: 12, writes: 3 },
                  closeExhaustedBookFirstWindow,
                  () => [
                    locatorHome(fenceUse.observation),
                    sealed.id,
                    execution,
                    fenceUse.observation,
                    firstWindow.claim.registration,
                    encodeNative(page.queried!),
                    fenceUse.token,
                    sealed.rank_seal_transaction,
                    sealed.observation_xmin,
                    firstWindow.claim.encoded,
                  ],
                );
                if (closed.rows[0]?.id !== sealed.id) throw new ConsumerFailure('observation_lost');
              } else {
                const fenced = await custody.fenceExhaustedBook(page.queried!, fenceUse, page.roleClient, context);
                if (fenced.status !== 'fenced') throw new ConsumerFailure('observation_lost');
                closeFenceCost = fenced.cost;
              }
              closeFenced = true;
              if (bookScope && config.scheduleBookClose) {
                const leaseMeter = meter(context, true);
                reservePageWork({ m: leaseMeter }, { points: 6, keys: 16, writes: 1 });
                const lease = await retainPublicClose(
                  config.pool,
                  bookScope.prefix,
                  page.queried!,
                  context.deadline,
                  leaseMeter.observeClient(page.roleClient),
                );
                closeLeaseCost = leaseMeter.cost;
                if (lease.status !== 'changed') closeLease = lease;
              }
            }
            return 'sealed';
          };
          if (checkBookDisclosure) {
            if (
              !bookScope ||
              !page.bookRankPlan ||
              page.bookPopulation ||
              publicFilterSourceOrigin(config.source)?.pool !== config.pool
            )
              throw new ConsumerFailure('source_pending');
            let recoveredPresentation = false;
            const preparePresentation = async () => prepareBookPresentation?.();
            const prepareFinal = async (checkTarget?: typeof checkPhysical) => {
              if (!checkTarget) return preparePresentation();
              // Both reads must settle before recovery or disposal, with physical failure taking precedence.
              const [physical, presentation] = await Promise.allSettled([checkTarget(), preparePresentation()]);
              if (physical.status === 'rejected') throw physical.reason;
              if (presentation.status === 'rejected') throw presentation.reason;
              return presentation.value;
            };
            const attempt = async (
              rank: BookRankDelta | undefined,
              requireStableRank: boolean,
              checkTarget?: typeof checkPhysical,
            ) => {
              const checkBookPresentation = await prepareFinal(checkTarget);
              try {
                const deferred = requireStableRank && page.finalPrefix ? page.deferredBookWindow : undefined;
                const continuation = deferred && 'continuation' in deferred ? deferred : undefined;
                let written = false;
                const write =
                  continuation &&
                  (async () => {
                    const result = await writeBookContinuation(page, continuation);
                    if (result.owner_busy) return false;
                    if (!result.saved) throw new LostWorkUpdate();
                    written = true;
                    return true;
                  });
                const genericPlans =
                  requireStableRank &&
                  cleanBookPopulationStart(config.pool, encodeNative(page.queried!), page.start) !== undefined;
                const result = await commitPageTransaction(
                  page,
                  'REPEATABLE READ',
                  () => sealAndObserve(rank, requireStableRank, checkBookPresentation, write),
                  { genericPlans },
                );
                if (written && continuation) completedPage(page, continuation.completion);
                return result;
              } catch (error) {
                if (error instanceof BookAnchorSelectionPending) return error.repair();
                throw error;
              }
            };
            const complete = async (
              rank: BookRankDelta | undefined,
              requireStableRank: boolean,
              checkTarget?: typeof checkPhysical,
            ) => {
              try {
                return await attempt(rank, requireStableRank, checkTarget);
              } catch (error) {
                if (
                  !(error instanceof RolledBackBookPresentation) ||
                  recoveredPresentation ||
                  !prepareBookPresentation?.recover
                )
                  throw error;
                recoveredPresentation = true;
                await prepareBookPresentation.recover();
                return attempt(rank, requireStableRank, checkPhysical);
              }
            };
            const hasFinalPrefix = page.finalPrefix !== undefined;
            if (!hasFinalPrefix) {
              await checkPhysical();
              await completeDeferredBookWindow(page);
            }
            let stable = await complete(undefined, true, hasFinalPrefix ? checkPhysical : undefined);
            const paidFirstWindow = stable === 'first-window-paid' || stable === 'first-window-rank-moved';
            if ((stable === 'sealed' || paidFirstWindow) && page.deferredBookWindow)
              completedPage(page, page.deferredBookWindow.completion);
            if (stable === 'first-window-unsealed') await completeDeferredBookWindow(page);
            if (stable === 'first-window-unsealed' || stable === 'first-window-paid')
              stable = await complete(undefined, true);
            if (stable !== 'sealed') {
              observeRank?.(stable === 'strict-cut-unavailable' ? 'seal_strict_unavailable' : 'seal_moved');
              // A moved or currently unavailable cut leaves the page open. Price its
              // bounded interval outside the transaction before trying FINAL again.
              // The seal only chooses the resolver. This read must still prove the current interval.
              const rank = await readRank(stable === 'strict-cut-unavailable');
              await complete(rank, false, checkPhysical);
            }
          } else {
            await completeDeferredBookWindow(page);
            const rank = await readRank();
            await checkPhysical();
            await commitPopulationRole(page, async () => {
              await sealAndObserve(rank);
              if (pendingPage) {
                if (
                  !page.roleClient ||
                  !page.queried ||
                  page.queried.snapshot.kind !== (pendingPage.suggestion ? 'pit' : 'prepared')
                )
                  throw new ConsumerFailure('observation_lost');
                await settleSubjectPage(
                  page.roleClient,
                  pendingPage,
                  locatorHome(page.queried.snapshot.observation),
                  page.queried.snapshot.observation,
                  page.id!,
                  execution,
                  (statement, values) => pageSql(page, { points: 3, keys: 7, writes: 1 }, statement, () => values),
                );
              }
            });
          }
          if (cursorUse && (cursorRelease || cursorReleasedInSource)) {
            // A lost commit acknowledgement keeps the request reference in local custody for disposal.
            page.use = null;
            if (cursorRelease) page.m.add(cursorRelease.cost);
            const notified = page.m.take(await custody.notifyBookReferenceReleased(cursorUse, context));
            if (notified.status !== 'released')
              throw new ConsumerFailure(notified.reason === 'deadline' ? 'deadline' : 'source_pending');
          }
          if (closeFenced && fenceUse) {
            if (closeFenceCost) page.m.add(closeFenceCost);
            page.bookCloseFence = fenceUse;
            page.use = null;
            if (closeLease) page.bookCloseLease = closeLease;
            if (closeLeaseCost) page.m.add(closeLeaseCost);
          }
          // An unpublished suggestion now belongs to the exact durable window expiry owner.
          // A request handle or a retiring runtime must not close a different reader's next use.
          if (page.stockRank || (pendingPage?.suggestion && pendingPage.progress))
            owned.delete(page.queried.snapshot.observation);
          else if (config.discoveryBookView && page.queried.snapshot.kind === 'pit') own(page.queried, context, page.m);
          page.finished = true;
        }),
      ownsAssetPit(q: PublicFilterQueriedObservation) {
        return (
          page.finished &&
          !page.failed &&
          !page.disposed &&
          !page.busy &&
          page.finalPrefix !== undefined &&
          page.assetPit !== undefined &&
          owned.has(page.assetPit) &&
          page.use?.observation === page.assetPit &&
          q.snapshot.kind === 'pit' &&
          q.snapshot.observation === page.assetPit &&
          isDeepStrictEqual(q, page.queried)
        );
      },
      closeExhausted(observe?: (stage: AssetCloseStage) => void) {
        if (page.busy || !page.finished || !page.queried)
          return Promise.reject(new ConsumerFailure('observation_lost'));
        if (exhaustion) return exhaustion;
        const q = page.queried;
        const lease = page.bookCloseLease;
        if (disposal)
          return (exhaustion = lease
            ? disposal
            : disposal.then(async () => {
                await closeExact(q, context, true);
              }));
        page.disposed = true;
        const use = page.bookCloseFence ?? page.use;
        let released = false;
        const assetClose: AssetClose | undefined =
          page.assetPit === undefined
            ? undefined
            : {
                released(cost) {
                  released = true;
                  observe?.('meter');
                  // The release is page work. Inventory, deletion and Source retirement
                  // keep their own custody budgets as on the separate close path.
                  page.m.take({ cost });
                },
                ...(observe && { stage: observe }),
              };
        page.use = null;
        const scheduled =
          lease?.status === 'claimed' &&
          config.scheduleBookClose?.(() => {
            const close = withRequestDeadline(lease.deadline, async () => {
              try {
                await closeFencedBookLease(custody, q, config.search, { deadline: lease.deadline });
                await lease.complete();
              } catch {
                // The worker will reclaim the exact durable lease after expiry.
              }
            });
            pending.add(close);
            void close.finally(() => pending.delete(close)).catch(() => {});
            return close;
          });
        if (lease?.status === 'retained' || scheduled) {
          owned.delete(q.snapshot.observation);
          return (exhaustion = disposal = Promise.resolve());
        }
        const close = async () => {
          await closeExact(
            q,
            context,
            true,
            use ?? undefined,
            assetClose ? undefined : page.m,
            config.discoveryBookView,
            page.bookCloseFence ? true : undefined,
            assetClose,
          );
        };
        return (exhaustion = disposal =
          (assetClose ? track(context, close) : close()).catch(async (error) => {
            if (use && !page.bookCloseFence && !released) await releaseUse(use, context, page.m);
            throw error;
          }));
      },
      dispose() {
        if (page.busy) return Promise.reject(new ConsumerFailure('observation_lost'));
        if (disposal) return disposal;
        page.disposed = true;
        if (page.bookCloseLease && page.queried) {
          // Outer capability verification can fail after the exact fence and
          // close receipt committed. The worker owns that cleanup.
          owned.delete(page.queried.snapshot.observation);
          return (disposal = Promise.resolve());
        }
        return (disposal = (async () => {
          if (page.unconfirmedContinuation) {
            const reference = page.unconfirmedContinuation;
            const cleanup = { deadline: Date.now() + 5_000 };
            const measured = meter(cleanup, true);
            try {
              await withRequestDeadline(cleanup.deadline, async () => {
                // Wait for an in-flight START commit on the existing owner row.
                // A later statement can then see either both new rows or neither.
                await measured.sql(
                  {
                    name: 'search_wait_book_resume_owner_v1',
                    text: 'SELECT 1 FROM search.public_filter_observation WHERE (partition_no,observation)=($1,$2) FOR UPDATE',
                  },
                  [locatorHome(reference.observation), reference.observation],
                );
                try {
                  await failPage(measured);
                } finally {
                  await releaseUse(reference, cleanup, measured);
                }
              });
            } catch {
              // An undrained paid child and the expiring reference remain native recovery inputs.
            } finally {
              page.m.add(measured.cost);
              page.use = null;
              delete page.unconfirmedContinuation;
            }
            return;
          }
          if (page.firstBookReservation && page.queried) {
            const original = {
              registration: page.firstBookReservation.registration,
              bootstrap: page.queried.snapshot.observation,
            };
            const cleanup = { deadline: Date.now() + 5_000 };
            const measured = meter(cleanup);
            try {
              await failPage(measured);
            } finally {
              page.m.add(measured.cost);
              try {
                if (page.use) {
                  page.m.add((await custody.release(page.use, cleanup)).cost);
                  page.use = null;
                }
              } finally {
                delete page.firstBookReservation;
                page.m.add(
                  await retireServingPitClaim(
                    config.pool,
                    config.search,
                    target.replace(/discovery-g[1-9][0-9]*$/, ''),
                    cleanup,
                    original,
                  ),
                );
              }
            }
            return;
          }
          if (page.deferredBookWindow) {
            await abandonDeferredBookWindow(page, page.deferredBookWindow);
            return;
          }
          try {
            await failPage();
          } finally {
            if (page.use) {
              await releaseUse(page.use, context, page.m);
              page.use = null;
            }
          }
        })());
      },
    };
  }
  async function standalone(
    q: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    refill: PublicFilterConsumerRefill | undefined,
    mixed: boolean,
  ) {
    const page = openPage(Object.freeze({ deadline: context.deadline }));
    try {
      try {
        const result = mixed ? await page.queryDiscovery(q, refill) : await page.query(q, refill);
        if (result.status === 'queried') {
          await page.consume(result.execution, result.window.examined);
          await page.finish();
        }
        return result;
      } finally {
        await page.dispose();
      }
    } catch (error) {
      return page.failure(error);
    }
  }
  installPublicFilterCoveragePage(operations, openPage);
  installHomeCustodyHandoff(operations, (capture) => {
    const page = captures.get(capture);
    const { queried } = capture;
    if (
      !page ||
      page.use ||
      queried.snapshot.kind !== 'pit' ||
      !unpublishedPits.has(queried) ||
      !owned.has(queried.snapshot.observation)
    )
      return false;
    // A durable independent claim already owns this exact PIT. It must survive
    // this factory closing even when the publisher loses the commit response.
    finishPublicFilterPit(queried, true);
    owned.delete(queried.snapshot.observation);
    captures.delete(capture);
    return true;
  });
  return operations;
};
