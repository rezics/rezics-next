import {
  measurePublicFilterIteratorSteps as iteratorSteps,
  profiledSearchResultFields,
  searchResultFields,
} from './public-filter-query-profile.ts';
import { publicCloseSettlement } from './public-preparation-store.ts';
import { createPreparedCaptureTurns } from './prepared-capture-turns.ts';
import { encodeRetainedWindow, treeByteLength } from './public-filter-codec.ts';
import { hasExactPublicFilterMeaning, nativePublicFilterMeaning } from './public-filter-meaning.ts';
import { publicFilterCaptureDependencies, validateCatalogueCoverage } from './public-filter-capture-dependencies.ts';
import { publicFilterCatalogue } from './discovery-catalogue.ts';
import {
  hasDispatchableRepairCoverage,
  permitsIncompleteMixedRepair,
  type RepairCoverageScope,
} from './public-filter-repair-coverage.ts';
import { intrinsicDiscoveryDependencies, intrinsicDiscoveryPopulation } from './discovery-population-capture.ts';
import { verifyPublicFilterRepairSourcePage, PublicFilterRepairSourceError } from './public-filter-custody-source.ts';
import { encodeRepairIntent, encodeStagedRepairWork } from './public-filter-repair-encoding.ts';
import type {
  PublicFilterSourceDefinition,
  NativePublicFilterPublication,
  NativePublicFilterPublicationCompletion,
} from '../semantic/public-filter-source-binding.ts';
import {
  ownsNativePopulationPage,
  joinNativePublicFilterRepair,
  readNativePublicFilterPublicationCompletion,
  readNativePublicFilterRepairStart,
} from './native-bindings.ts';
import repairSave from './public-filter-custody-repair-save.sql';
import repairCurrent from './public-filter-custody-repair-current.sql';
import repairEffectSave from './public-filter-custody-repair-effect-save.sql';
import repairEffectSql from './public-filter-custody-repair-effect.sql';
import repairPageSave from './public-filter-custody-repair-page-save.sql';
import repairPageSql from './public-filter-custody-repair-page.sql';
import { pageControls, singlePageControls, type ControlPhase, type ControlRow } from './book-page-controls.ts';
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
  installPublicFilterCoveragePage,
  withPublicFilterCoverageStart,
  withPublicFilterRoleClient,
  type PublicFilterCaptureWitness,
} from './public-filter-coverage-page.ts';
import { admitFilter, parseFilter, walkFilter } from '@rezics/filter';
import { routeOf } from '../route/route.ts';
import type {
  PublicFilterConsumer,
  PublicFilterDependencyKey,
  PublicFilterProjectionMeaning,
} from '../semantic/index.ts';
import {
  PUBLIC_FILTER_PREPARATION_BATCH_SIZE,
  PUBLIC_FILTER_PREPARATION_RAW_LIMIT,
  type PublicFilterConsumerCaptureInput,
} from './public-filter-consumer-contract.ts';
import { compileFilter } from './filter.ts';
import { hasPublicBookSearchShape, isBasicSearchText } from './request.ts';
import { compileText, TEXT_LIMITS, type TextNode } from './text.ts';
import { assertCompleteSearch } from './complete-search.ts';
import {
  subjectIndexName,
  discoveryIndexName,
  readSubjectCreditMappingFormatForIndex,
  supportsSubjectIndexOrder,
} from './indices.ts';
import { DISCOVERY_FORMAT_IDENTITY_QUERY, matchesDiscoveryFormatIdentity } from './discovery-format-identity.ts';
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
import { writeIndexActions } from './write-actions.ts';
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

/** A retained Subject query may start a new immutable capture at its signed keyset.
 * The two definitions still have to identify the same source, meaning, predicate and order. */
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

// Source receipts bind this request size. Keep it stable across Search replay,
// with enough remaining input allowance for producer and independent replay reads.
const PUBLIC_FILTER_REPAIR_INPUT_LIMIT = 64;
const PUBLIC_FILTER_REPAIR_INPUT_RESERVE = 768;
const PUBLIC_FILTER_REPAIR_HOME_LIMIT = 128;
const SUBJECT_PUBLICATION_REPAIR_PAGES_PER_TURN = 4;
const PUBLIC_FILTER_PREPARATION_BYTE_LIMIT = 4 * 1024 * 1024;
export const PUBLIC_FILTER_PREPARATION_INPUT_LIMIT = 1000;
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
  validateCatalogueCoverage(copied);

  let filterDocument;
  if (copied.filterDocument !== undefined) {
    const parsed = parseFilter(copied.filterDocument);
    for (const node of walkFilter(parsed)) {
      if ('owner' in node) throw new TypeError('Public capture cannot contain owner predicates');
      if ('saved' in node) throw new TypeError('Public capture requires expanded saved filters');
    }
    filterDocument = admitFilter(parsed, meaning.release, { inverse: true });
  }
  if (copied.text !== undefined) validateText(copied.text);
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
    ...(copied.catalogueNameSort === true ? { catalogueNameSort: true } : {}),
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

export { measurePublicFilterIteratorSteps } from './public-filter-query-profile.ts';

type OrdinaryPlan = SearchPlan & { sort: 'relevance' | 'name' | 'id' | 'collections' };
type OrdinaryCapture = OrdinaryPlan &
  Pick<Partial<PublicFilterConsumerCaptureInput>, 'bookTypeList' | 'filterDocument' | 'text'>;

type NativePitPayload = {
  pit_id: string;
  hits: {
    total: { value: number; relation: 'eq' | 'gte' };
    hits: {
      _id: string;
      _index: string;
      _source: { partition: number; security_revision: number };
      matched_queries?: string[];
      highlight?: unknown;
      inner_hits?: unknown;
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
): Promise<Readonly<{ result: SearchResult; successorPit: string; engineIteratorSteps: number | undefined }>> {
  const queried = structuredClone(retainedQueried);
  const plan = structuredClone(retainedPlan);
  if (queried.snapshot.kind !== 'pit') throw new TypeError('PIT execution requires a retained PIT');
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
  const hasOverflow = (plan.overflowProperties?.length ?? 0) > 0;
  const book = plan.bookTypeList === true;
  const boundedPage = book || supportsSubjectIndexOrder(plan);
  const profile = !boundedPage || !servingPage;
  const filter =
    plan.filter ??
    (plan.filterDocument && compileFilter(plan.filterDocument, { prefix: 'f', relationOverflow: true }).query);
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
      pit: { id: queried.snapshot.pit },
      size: plan.size,
      sort,
      ...(plan.after === undefined ? {} : { search_after: plan.after }),
      // Ordered pages publish no total. A native threshold of one retains the internal
      // exact/lower-bound contract and lets the sorted collector stop at the page boundary.
      track_total_hits: boundedPage ? 1 : 10_000,
      ...(profile && { profile: true }),
      _source: ['partition', 'security_revision'],
      ...(evidencePlan ? { highlight: evidencePlan.highlight } : {}),
      ...(hasOverflow
        ? { aggs: { overflow: { filter: { terms: { relation_facet_overflow: plan.overflowProperties } } } } }
        : {}),
    },
    {
      timeoutMs: remaining(context),
      query: {
        allow_partial_search_results: false,
        filter_path: profile ? profiledSearchResultFields : searchResultFields,
      },
    },
  );
  const { status, body } = response;
  if (record(body) && typeof body.pit_id === 'string' && retainPit) await retainPit(body.pit_id);
  if (status !== 200) throw new SearchUnavailableError('Native consumer PIT query did not complete');
  admitPitPayload(body, plan, queried.consumer.physicalTarget);
  const evidence = evidencePlan ? readSubjectMatchEvidencePage(body.hits.hits, evidencePlan) : undefined;
  const result: SearchResult = {
    ...(plan.generation === undefined ? {} : { generation: plan.generation }),
    hits: body.hits.hits.map((hit, index) => ({
      id: hit._id,
      index: hit._index,
      partition: hit._source.partition,
      securityRevision: hit._source.security_revision,
      matched: hit.matched_queries ?? [],
      ...(evidence ? { engineEvidence: evidence[index]! } : {}),
      sort: hit.sort,
    })),
    total: {
      value: body.hits.total.value,
      relation: body.hits.total.relation === 'eq' ? 'exact' : 'lower_bound',
    },
    ...(hasOverflow ? { overflow: requireSearchOverflow(body) } : {}),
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
    {
      timeoutMs: remaining(context),
      query: { allow_partial_search_results: false, filter_path: profiledSearchResultFields },
    },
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
  supportsCombinedTransactionSetup,
  withBoundedCommandConnection,
  withConnection,
} from '../database/pool.ts';
import { withBoundedReadLifetime, type NativeReadQueryConfig } from '../database/bounded-read-lifetime.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import type {
  PublicFilterCost,
  PrivacyReductionStart,
  PublicFilterProjectionRecord,
} from '../semantic/public-filter-source-contract.ts';
import { advanceNativePublicFilterPreparation } from './native-bindings.ts';
import type {
  NativePublicFilterPreparation,
  PublicFilterSourceBinding,
  PublicFilterSourceBootstrapBinding,
  PublicSourceBootstrap,
  PublicSourceRepair,
} from '../semantic/index.ts';
import type {
  PublicCanonicalCaptureInput,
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
  CustodyRegistration,
  CustodyUse,
  CustodyCost,
  CustodyPitPreflight,
  CustodyExecution,
} from './public-filter-custody-contract.ts';
import {
  readPopulationProjection,
  readPopulationTerminals,
  type SubjectPopulationProjection,
  type PublicFilterPreparationSegmentEntry,
} from './public-filter-preparation-segment.ts';
import {
  createPublicFilterCustody,
  stepRetainedObservationErasure,
  retireServingPitClaim,
  encodePublicFilterNativeState as encodeNative,
  decodePublicFilterNativeState as decodeNative,
  readPublicFilterRepairSettlement,
  readWithPublicationWriterRepair,
  withDiscoveryRepairCustody,
  withPublicFilterRepairAllowance,
} from './public-filter-custody.ts';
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
import { discoveryAliasMatches, discoveryConsumer } from './generations.ts';
import { subjectConsumer } from './runner.ts';
import { validatePublicSuggestionInput } from './public-suggestion-input.ts';
import { compilePublicSuggestion } from './public-suggestion-input.ts';
import {
  type DiscoveryConsumerCaptureInput,
  type DiscoveryConsumerQuery,
  type DiscoveryEngineHit,
  type DiscoveryReadContext,
} from './discovery.ts';
import { compileDiscoveryConsumerCapture } from './discovery-filter.ts';
import { compileDiscoveryCapture } from './discovery-filter.ts';
import { readDiscoveryEngineResult } from './discovery-query.ts';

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

type ConsumerWork = {
  independentPit?: true;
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
/** The standalone v2 prefix template has no continuation. Its first claimed window
 * may discharge only the original handoff, after the raw response is retained. */
export function standaloneSuggestionWork(
  previous: string | null | undefined,
  queried: PublicFilterQueriedObservation,
  execution: string,
) {
  if (!previous) return;
  const work = decodeWork(previous);
  if (!work.independentPit) return;
  if (!work.adopted || work.bootstrap.id !== queried.snapshot.observation || !isDeepStrictEqual(work.queried, queried))
    return null;
  work.execution = execution;
  delete work.independentPit;
  return { registration: work.registration.id, previous, next: boundedWork(work) };
}
function initialConsumerWork(
  registration: ConsumerWork['registration'],
  bootstrap: PublicSourceBootstrap,
  independent: boolean,
): ConsumerWork {
  return {
    registration,
    bootstrap: retainedBootstrap(bootstrap),
    ...(independent ? { independentPit: true as const } : {}),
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
function retainedBootstrap(bootstrap: PublicSourceBootstrap): Omit<PublicSourceBootstrap, 'definition'> {
  return {
    id: bootstrap.id,
    consumer: bootstrap.consumer,
    snapshot: bootstrap.snapshot,
    covered: bootstrap.covered,
    ...(bootstrap.coveragePublication ? { coveragePublication: bootstrap.coveragePublication } : {}),
  };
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
  const preparedCaptures = createPreparedCaptureTurns();
  const custody = createPublicFilterCustody(config.pool, binding);
  const pending = new Set<Promise<unknown>>();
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
      if (
        cost.inputKeys > inputLimit ||
        cost.accessPoints + cost.dependencyPoints > 16 + 8 * Math.max(inputs, 1) ||
        cost.bytes > PUBLIC_FILTER_PREPARATION_BYTE_LIMIT ||
        cost.rows > 64 + 16 * Math.max(inputs, 1)
      )
        throw new ConsumerFailure('source_pending');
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
    const accountReply = (result: import('pg').QueryResult, countedRows: boolean, writes = false) => {
      // A native snapshot can submit BEGIN and SET LOCAL together. The driver returns
      // one result per command in the original simple-query message.
      for (const reply of Array.isArray(result) ? result : [result]) {
        if (!countedRows) cost.rows += reply.rows.length;
        cost.bytes += treeByteLength(reply.rows, 'value');
        if (writes) cost.resultWrites += reply.rowCount ?? 0;
      }
    };
    const submitFunded = async <T extends import('pg').QueryResultRow>(
      query: string | Readonly<{ name: string; text: string }>,
      parameters: unknown[],
      countedRows: boolean,
      roleClient?: PoolClient,
    ) => {
      check();
      const text = typeof query === 'string' ? query : query.text;
      const request: import('pg').QueryConfig & { query_timeout: number } = {
        ...(typeof query === 'string' ? {} : { name: query.name }),
        text,
        values: parameters,
        query_timeout: remaining(context),
      };
      const receive = (result: import('pg').QueryResult) => {
        accountReply(result, countedRows);
        check();
      };
      if (roleClient) {
        const result = await roleClient.query<T>(request);
        receive(result);
        return result;
      }
      const client = await connect((db) => async (query, values) => {
        const result = await db.query(query, values);
        receive(result);
        return result;
      });
      try {
        return await client.query<T>(request);
      } finally {
        client.release();
      }
    };
    const sql = <T extends import('pg').QueryResultRow>(
      query: string | Readonly<{ name: string; text: string }>,
      values: unknown[] | (() => unknown[]) = [],
      countedRows = false,
      roleClient?: PoolClient,
    ) =>
      submitFunded<T>(query, fundSql(typeof query === 'string' ? query : query.text, values), countedRows, roleClient);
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
    const takePreparation = <T extends { cost: PublicFilterCost }>(result: T): T => {
      add(result.cost);
      preparationInputKeys += result.cost.inputKeys;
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
        accountReply(result, false, /\b(INSERT|UPDATE|DELETE)\b/.test(request.text));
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
                } else if (
                  (Array.isArray(result) ? result : [result]).some((reply) =>
                    ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(reply.command),
                  )
                ) {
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
    return {
      cost,
      add,
      check,
      fundSql,
      submitFunded,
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
      unavailable,
      take,
      takePreparation,
      admitPreparation(next: PublicFilterCost) {
        const prior = { ...cost };
        const keys = preparationInputKeys;
        try {
          takePreparation({ cost: next });
        } finally {
          Object.assign(cost, prior);
          preparationInputKeys = keys;
        }
      },
      native,
      pool,
      inputLimit,
      maintenance,
      enrollmentOnly,
      enrollmentAdvanced: false,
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
  ) {
    const lease =
      abortSource && bootstrapBinding(binding) && binding.abortClosedOn
        ? publicCloseSettlement(config.pool, context, q)
        : undefined;
    const settle =
      lease && bootstrapBinding(binding) && binding.abortClosedOn
        ? async (client: PoolClient, work: string | null) => {
            if (work) {
              const source = await binding.abortClosedOn!(
                config.pool,
                client,
                decodeWork(work).bootstrap.id,
                q,
                context,
              );
              m?.add(source.cost);
              if (source.status === 'separate') return false;
              if (source.status !== 'marked') throw new ConsumerFailure('source_pending');
            }
            await lease.apply(client);
            return true;
          }
        : undefined;
    const result = await custody.closeObservation(q, config.search, { deadline: context.deadline }, release, settle);
    m?.add(result.cost);
    if (result.status !== 'closed') throw new ConsumerFailure('observation_lost');
    owned.delete(q.snapshot.observation);
    if (result.settled) lease!.committed();
    else if (abortSource && bootstrapBinding(binding) && result.consumerWork) {
      const source = await binding.abort({ bootstrap: decodeWork(result.consumerWork).bootstrap.id }, context);
      if (lease && source.status !== 'pending' && source.status !== 'aborted')
        throw new ConsumerFailure('source_pending');
    }
  }

  async function retireTerminal(
    q: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    use?: CustodyUse,
    m?: Meter,
  ) {
    if (
      q.snapshot.kind === 'pit' &&
      config.handoffExhausted &&
      (await config.handoffExhausted(q, context, use, (cleanup) => closeExact(q, cleanup, true)))
    ) {
      owned.delete(q.snapshot.observation);
      return;
    }
    await closeExact(q, context, true, use, m);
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

  async function releaseUse(
    use: CustodyUse,
    context: PublicFilterConsumerContext,
    m: Meter,
    role?: Parameters<typeof custody.release>[2],
  ) {
    const released = m.take(await custody.release(use, context, role));
    if (released.status !== 'released')
      throw new ConsumerFailure(released.reason === 'deadline' ? 'deadline' : 'source_pending');
  }
  type Page = {
    predecessor?: PublicFilterConsumer;
    roleClient?: PoolClient;
    transferredWork?: string;
    reserveFirstWindow?: true;
    armedWindow?: { execution: string; size: number; encoded: string } | { error: unknown };
    finalPrefix?: { execution: string; consumed: number };
    // Privately encoded result of one real, durably dispatched execution. Never accepted from a cursor.
    pendingWindow?: { execution: string; unused: number; settle(): Promise<void> };
    context: PublicFilterConsumerContext;
    bookBinding?: boolean;
    capturedCut?: Pick<PublicSourceBootstrap, 'definition' | 'covered' | 'bookPopulation'> & {
      queried: PublicFilterQueriedObservation;
    };
    captureWitness?: PublicFilterCaptureWitness;
    bookPopulation?: string;
    bookCut?: Pick<PublicSourceBootstrap, 'definition' | 'covered' | 'bookPopulation'>;
    m: Meter;
    id: string | null;
    queried: PublicFilterQueriedObservation | null;
    start: PrivacyReductionStart | null;
    tail: string | null;
    rounds: number;
    charged: number;
    ownerFinals: (() => Promise<void>)[];
    failed: boolean;
    finished: boolean;
    disposed: boolean;
    busy: boolean;
    use: CustodyUse | null;
  };
  const captures = new WeakMap<Extract<PublicFilterConsumerCapture, { status: 'captured' }>, Page>();
  function newPage(context: PublicFilterConsumerContext): Page {
    return {
      context,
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
  ) {
    reservePageWork(page, footprint);
    // The returned row is the same keyed control already reserved above.
    // Keep this true even at the result-side budget check and on lost receipts.
    return page.m.sql<T>(statement, values, true, page.roleClient);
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
  ) {
    const grouped = groupControl(page, phase, observation, id, footprint, values);
    const row = grouped
      ? await grouped
      : (await pageSql<ControlRow>(page, footprint, singlePageControls[phase], values)).rows[0];
    if (row?.id !== id) throw new ConsumerFailure('observation_lost');
    return row;
  }
  function canCommitRole(page: Page) {
    return (
      !page.bookPopulation && !hasBookBindingSteps() && publicFilterSourceOrigin(config.source)?.pool === config.pool
    );
  }
  async function commitRole<T>(page: Page, run: () => Promise<T>): Promise<T> {
    if (!canCommitRole(page)) return run();
    return withBoundedCommandConnection(
      config.pool,
      page.context.deadline,
      async (client) => {
        const begin = 'BEGIN ISOLATION LEVEL READ COMMITTED';
        const planning = 'SET LOCAL plan_cache_mode = force_generic_plan';
        if (supportsCombinedTransactionSetup(config.pool)) {
          // Fund both commands before the simple-query message. The physical connection
          // owns cleanup even if PostgreSQL starts the transaction and rejects the SET.
          page.m.fundSql(begin + '; ');
          const started = await page.m.submitFunded(begin + '; ' + planning, page.m.fundSql(planning), true, client);
          if (
            !Array.isArray(started) ||
            started.length !== 2 ||
            started[0].command !== 'BEGIN' ||
            started[1].command !== 'SET'
          )
            throw new ConsumerFailure('source_pending');
        } else {
          await page.m.sql(begin, [], true, client);
          await page.m.sql(planning, [], true, client);
        }
        // Reserve the transaction boundary before charging candidate work. A later
        // budget refusal must still commit a native reservation that already ran.
        page.m.fundSql('COMMIT', []);
        page.roleClient = client;
        try {
          const result = await withPublicFilterRoleClient(page.context, config.pool, client, run);
          const committed = await client.query('COMMIT');
          if (committed.command !== 'COMMIT') throw new ConsumerFailure('source_pending');
          page.m.cost.bytes += treeByteLength(committed.rows, 'value');
          page.m.check();
          return result;
        } finally {
          delete page.roleClient;
        }
      },
      { isUncertainSettledQueryError: () => true },
    );
  }
  async function beginPage(
    page: Page,
    q: PublicFilterQueriedObservation,
    use: CustodyUse,
    prefix: PublicFilterConsumerRefill | undefined,
    previous: string | null,
    ceiling: number,
    restoredCursor: boolean,
  ) {
    if (
      page.queried &&
      (page.queried.snapshot.observation !== q.snapshot.observation ||
        !isDeepStrictEqual(page.queried.consumer, q.consumer))
    )
      throw new ConsumerFailure('observation_lost');
    if (page.id !== null) {
      if (page.queried?.snapshot.observation !== q.snapshot.observation || page.tail !== prefix?.execution)
        throw new ConsumerFailure('observation_lost');
      return;
    }
    const id = randomUUID();
    await pageControl(page, 'plan', q.snapshot.observation, id, { points: 8, keys: 18, writes: 1 }, () => [
      locatorHome(q.snapshot.observation),
      q.snapshot.observation,
      id,
      use.token,
      Date.now(),
      page.context.deadline,
      prefix?.execution ?? null,
      prefix?.consumed ?? 0,
      previous,
      ceiling,
      encodeState(page.m.cost),
    ]);
    page.id = id;
    page.queried = q;
    page.use = use;
    const observed = await observe(q, null, undefined, page.m, page.context, page, restoredCursor);
    if (!observationIsDisclosableFromUnknown(observed)) throw new ConsumerFailure('source_pending');
    page.start = observed.start;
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
        encodeState(page.m.cost),
        previous,
        encoded,
        work.bootstrap.id,
        work.rounds,
        work.charged,
        engine,
      ],
    );
    if (reserved.rounds === undefined || reserved.charged === undefined) throw new ConsumerFailure('observation_lost');
    page.rounds = reserved.rounds;
    page.charged = reserved.charged;
    return encoded;
  }
  function pageWindowBounds(
    plan: PublicCanonicalCaptureInput,
    preparedMixed: boolean,
    requested: number | undefined,
    first: boolean,
  ) {
    const pageSize = 'purpose' in plan ? plan.size : (plan.pageSize ?? plan.size);
    const allowance = preparedMixed ? 600 : Math.min(600, 6 * pageSize + 3);
    const maxWindow = preparedMixed ? Math.min(200, allowance) : Math.min(200, 2 * pageSize + 1);
    const requestedSize = requested ?? (preparedMixed ? Math.min(200, allowance) : plan.size);
    if (!Number.isInteger(requestedSize) || requestedSize < 1 || requestedSize > maxWindow)
      throw new TypeError('Invalid retained refill size');
    return { allowance, size: first && !preparedMixed ? Math.min(pageSize + 1, requestedSize) : requestedSize };
  }
  async function armCapturedWindow(
    page: Page,
    client: PoolClient,
    queried: PublicFilterQueriedObservation,
    adopted: string,
    plan: PublicCanonicalCaptureInput,
  ) {
    // Publish this private page state only after the parent transaction confirms its commit.
    const staged = { ...page, roleClient: client };
    const { allowance, size } = pageWindowBounds(plan, false, undefined, true);
    const execution = randomUUID();
    await withPublicFilterRoleClient(page.context, config.pool, client, async () => {
      const acquired = page.m.take(await custody.acquire(queried, page.context, true, client));
      if (acquired.status !== 'acquired' || acquired.consumerWork !== adopted)
        throw new ConsumerFailure('observation_lost');
      staged.use = acquired.use;
      await beginPage(staged, queried, acquired.use, undefined, null, allowance, false);
      try {
        const encoded = await reservePage(
          staged,
          acquired.use,
          execution,
          undefined,
          size,
          decodeWork(adopted),
          adopted,
          true,
        );
        staged.armedWindow = { execution, size, encoded };
      } catch (error) {
        // A lost work comparison can still leave a paid child. Commit that charge before
        // reporting the failed admission. The actual engine is called only by queryPlan.
        staged.armedWindow = { error };
      }
    });
    return {
      id: staged.id,
      use: staged.use,
      start: staged.start,
      rounds: staged.rounds,
      queried,
      charged: staged.charged,
      armedWindow: staged.armedWindow,
    };
  }
  async function completePage(
    page: Page,
    execution: string,
    rows: CustodyExecution['ownRows'],
    window: RetainedWindow,
    reserved: number,
    savedWindow?: {
      phase: 'completeFirstWindow' | 'completeWindow';
      registration: string;
      bootstrap: string;
      previous: string;
      encoded: string;
      covered: PrivacyReductionStart;
    },
    stage = false,
  ) {
    const phase = savedWindow?.phase ?? 'complete';
    const footprint =
      phase === 'completeFirstWindow'
        ? { points: 7, keys: 17, writes: 4 }
        : savedWindow
          ? { points: 6, keys: 16, writes: 3 }
          : { points: 4, keys: 8, writes: 2 };
    const values = () => [
      locatorHome(page.queried!.snapshot.observation),
      page.id,
      execution,
      encodeRetainedWindow({ id: execution, start: page.start!, ownRows: rows }),
      encodeRetainedWindow(window),
      reserved - window.raw.length,
      encodeState(page.m.cost),
      window.raw.length,
      ...(savedWindow
        ? [
            savedWindow.registration,
            savedWindow.bootstrap,
            savedWindow.previous,
            savedWindow.encoded,
            Date.now(),
            encodeNative(page.queried!),
            encodeNative(savedWindow.covered),
          ]
        : []),
    ];
    if (stage && savedWindow) {
      if (page.pendingWindow || !page.use || !page.id) throw new ConsumerFailure('observation_lost');
      // Validate this exact paid dispatch before tentative candidates reach internal hydration.
      // FINAL and every refill must still persist and compare the complete native result first.
      const admitted = await pageSql(
        page,
        { points: 3, keys: 9, writes: 0 },
        {
          name: 'search_page_dispatched_window_v1',
          text: `SELECT p.id FROM search.public_filter_coverage_page p
          JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(p.partition_no,p.observation,p.pending)
          JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(p.partition_no,p.observation)
          WHERE (p.partition_no,p.id,p.observation,p.pending,p.reference_token)=($1,$2,$3,$4,$5)
            AND p.state='open' AND p.deadline=$6 AND e.page_id=p.id AND e.page_status='dispatched'
            AND e.page_size=$7 AND e.execution=$8 AND e.consumer_window IS NULL AND o.state='open'
            AND o.queried=$9 AND o.covered=$10 AND o.consumer_work=$11`,
        },
        () => [
          locatorHome(page.queried!.snapshot.observation),
          page.id,
          page.queried!.snapshot.observation,
          execution,
          page.use!.token,
          page.context.deadline,
          reserved,
          encodeNative({ id: execution, start: page.start!, ownRows: [] }),
          encodeNative(page.queried!),
          encodeNative(savedWindow.covered),
          savedWindow.previous,
        ],
      );
      if (admitted.rowCount !== 1) throw new ConsumerFailure('observation_lost');
      reservePageWork(page, footprint);
      const statement = singlePageControls[phase];
      // All immutable inputs, including the examined originals and rejected hits, are encoded now.
      const parameters = page.m.fundSql(statement.text, values);
      const unused = reserved - window.raw.length;
      let submitted = false;
      page.pendingWindow = {
        execution,
        unused,
        async settle() {
          if (!page.roleClient) throw new ConsumerFailure('observation_lost');
          if (submitted) {
            // A prior FINAL may have rolled back or lost its acknowledgement. Charge any retry
            // separately. The dispatched-to-complete CAS can never publish the execution twice.
            reservePageWork(page, footprint);
            page.m.fundSql(statement.text, parameters);
          }
          submitted = true;
          const result = await page.m.submitFunded<ControlRow>(statement, parameters, true, page.roleClient);
          const confirmed = result.rows[0];
          if (confirmed?.id !== page.id || !confirmed?.saved || confirmed.confirmed !== true)
            throw new ConsumerFailure('observation_lost');
        },
      };
      return false;
    }
    const completed = await pageControl(page, phase, page.queried!.snapshot.observation, page.id!, footprint, values);
    page.tail = execution;
    page.charged -= reserved - window.raw.length;
    // A missing claim or stale work cannot undo the completed, paid execution or grant a continuation.
    if (savedWindow && !completed.saved) {
      if (savedWindow.phase === 'completeFirstWindow') throw new ConsumerFailure('source_pending');
      throw new LostWorkUpdate();
    }
    return completed.confirmed === true;
  }
  async function mixedGenerationScope(m: Meter) {
    if (!config.registry) throw new ConsumerFailure('dependency_unavailable');
    const match = /^(.*)discovery-g([1-9][0-9]*)$/.exec(target);
    if (!match) throw new ConsumerFailure('dependency_unavailable');
    const row = (
      await m.sql<{ kinds: string[]; index_uuid: string | null; incarnation: string }>(
        `SELECT kinds,index_uuid,incarnation::text FROM search.discovery_generation
       WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND
         (state IN ('ready','active','retiring') OR ($3 AND state IN ('populating','replaying','reconciling')))`,
        [match[1], match[2], Boolean(config.discoveryPreparation)],
      )
    ).rows[0];
    if (
      !row?.index_uuid ||
      !isDeepStrictEqual([...row.kinds].sort(), config.registry.entries.map((entry) => entry.kind).sort())
    )
      throw new ConsumerFailure('dependency_unavailable');
    return { uuid: row.index_uuid, incarnation: row.incarnation };
  }
  async function mixedGeneration(m: Meter): Promise<void> {
    const generation = await mixedGenerationScope(m);
    const physical = await m.native.request<unknown>('GET', `/${target}`, undefined, {
      query: DISCOVERY_FORMAT_IDENTITY_QUERY,
    });
    if (physical.status !== 200 || !matchesDiscoveryFormatIdentity(physical.body, target, generation))
      throw new ConsumerFailure('incarnation_changed');
  }
  async function physical(q: PublicFilterQueriedObservation, m: Meter, context: PublicFilterConsumerContext) {
    if (q.consumer.physicalTarget !== target || q.consumer.meaningDigest !== meaning.digest)
      throw new ConsumerFailure('incarnation_changed');
    if (config.discoveryTarget) {
      const scope = config.discoveryTarget;
      if (target !== discoveryIndexName(scope.prefix, scope.generation) || q.consumer.incarnation !== scope.uuid)
        throw new ConsumerFailure('incarnation_changed');
      if (config.discoveryPreparation === 'repair') {
        const writer = await readDiscoveryWriterPhysicalTarget(m.pool, m.native, target);
        if (writer.allocation !== scope.incarnation || writer.incarnation !== scope.uuid)
          throw new ConsumerFailure('incarnation_changed');
      } else if (!(await discoveryAliasMatches(m.native, scope))) throw new ConsumerFailure('incarnation_changed');
      m.check();
      return;
    }
    const response = await m.native.request<Record<string, { settings?: { index?: { uuid?: string } } }>>(
      'GET',
      `/${target}/_settings`,
      undefined,
      { query: INDEX_UUID_QUERY },
    );
    if (
      response.status !== 200 ||
      Object.keys(response.body).length !== 1 ||
      response.body[target]?.settings?.index?.uuid !== q.consumer.incarnation
    )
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
          name: 'search_complete_first_pit_window_v1',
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
         ) DELETE FROM search.public_filter_pit_claim c USING complete w
           WHERE (c.partition_no,c.bootstrap)=(w.partition_no,w.bootstrap) RETURNING c.bootstrap`,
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
    restorePage?: 'subject' | 'mixed' | 'standalone',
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
    const joined =
      restorePage === 'standalone' || (restorePage && execution === undefined)
        ? m.takePreparation(result)
        : m.take(result);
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
    restoredCursor = false,
  ) {
    const request =
      start === null
        ? { kind: 'population' as const, queried: q, start, context }
        : { kind: 'population' as const, queried: q, start, execution: execution!, context };
    // A cursor restores its cut without running capture. The native START
    // supplies that page's preparation inputs before any engine candidates.
    const charge = restoredCursor ? m.takePreparation : m.take;
    const pageObservation = page?.id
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
    roleClient?: PoolClient,
  ): Promise<'complete' | 'pending' | 'verifying'> {
    if (q.snapshot.kind !== 'prepared') return 'complete';
    if (q.snapshot.build !== work.bootstrap.id) throw new ConsumerFailure('observation_lost');
    const found = m.take(
      await custody.readPreparationFrontier(
        { registration: work.registration, build: q.snapshot.build, generation: q.snapshot.generation },
        context,
        roleClient,
      ),
    );
    if (found.status !== 'found') throw new ConsumerFailure('observation_lost');
    const frontier = found.frontier;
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
        roleClient,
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
  function usesNativeIdentityWindow(definition: PublicSourceBootstrap['definition']): boolean {
    // Only the intrinsic read closure is completely revalidated by the current page's disclosure and
    // population FINAL. Property, function and realm dependencies keep their complete Source projection.
    return (
      !('purpose' in definition.capture) &&
      ownsNativePopulationPage?.(binding, config.source) === true &&
      definition.dependencyKeys.every(
        (key) =>
          key.kind === 'type' ||
          key.kind === 'field' ||
          (key.kind === 'order' && (key.order === 'id' || key.order === 'name' || key.order === 'relevance')),
      )
    );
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
    if (readIdentities && subjects.length) {
      const request = { subjects, meaning, inputLimit: remaining, context };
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
    identitiesOnly = false,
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
    const nativeIdentities = config.source.readPublicFilterSubjectIdentities;
    // Reserve the other owner points before offering the remainder to the
    // independent Source read, including a possible second metadata chunk.
    const anchorAllowance = m.inputLimit - m.cost.inputKeys - hits.length + subjects.length;
    const [metadataRead, accountRead, anchorRead] = await Promise.allSettled([
      proveMetadataRows(hits, m, context),
      readAccounts(),
      identitiesOnly && nativeIdentities && subjects.length
        ? nativeIdentities({ subjects, meaning, inputLimit: anchorAllowance, context })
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
    return { rows, accepted, finish: metadata.finish };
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
  ) {
    if (q.snapshot.kind !== 'pit') throw new ConsumerFailure('observation_lost');
    let current = q;
    const retain = async (pit: string) => {
      // The existing use already owns this exact locator. Only a successor changes durable custody.
      if (current.snapshot.kind === 'pit' && current.snapshot.pit === pit) return;
      const retained = m.take(await custody.retainPit({ use, queried: current, pit }, context));
      if (retained.status !== 'retained') throw new ConsumerFailure('observation_lost');
      current = retained.queried;
      own(current, context, m);
    };
    if ('representation' in plan) {
      if (!config.registry) throw new ConsumerFailure('dependency_unavailable');
      await mixedGeneration(m);
      const compiled = compileDiscoveryConsumerCapture(plan, meaning, config.registry);
      const sort =
        plan.sort === 'relevance'
          ? [{ _score: 'desc' }, { id: 'asc' }, { kind: 'asc' }, { identity: 'asc' }]
          : plan.sort === 'name'
            ? [{ name_sort: { order: 'asc', missing: '_last' } }, { id: 'asc' }, { kind: 'asc' }, { identity: 'asc' }]
            : [{ id: 'asc' }, { kind: 'asc' }, { identity: 'asc' }];
      const response = await m.native.request<unknown>(
        'POST',
        '/_search',
        {
          query: compiled.query,
          ...(compiled.matchEvidence ? { highlight: compiled.matchEvidence.highlight } : {}),
          pit: { id: q.snapshot.pit },
          size,
          sort,
          profile: true,
          track_total_hits: false,
          ...(after === undefined ? {} : { search_after: after }),
        },
        {
          query: {
            allow_partial_search_results: false,
            search_type: 'dfs_query_then_fetch',
            filter_path: profiledSearchResultFields,
          },
        },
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
      const raw = readDiscoveryEngineResult(body, config.registry, target, {
        sort: plan.sort === 'name' ? 'name' : plan.sort === 'relevance' ? 'relevance' : 'id',
        size,
        filter: {},
        ...(after === undefined ? {} : { after }),
        ...(compiled.matchEvidence ? { matchEvidence: compiled.matchEvidence } : {}),
        ...(compiled.creditEvidence ? { creditEvidence: true } : {}),
      }).hits;
      m.cost.engineIteratorSteps += iteratorSteps(body);
      return { queried: current, raw, exhausted: raw.length < size, total: undefined };
    }
    if ('purpose' in plan) {
      validatePublicSuggestionInput(plan);
      const { prefix, generation } = targetParts(q.consumer.physicalTarget);
      const sort = [{ _score: 'desc' }, { id: 'asc' }];
      const response = await m.native.request<unknown>(
        'POST',
        '/_search',
        {
          query: compilePublicSuggestion(plan),
          pit: { id: q.snapshot.pit },
          size,
          sort,
          profile: true,
          track_total_hits: false,
          ...(after === undefined ? {} : { search_after: after }),
          _source: ['partition', 'security_revision'],
        },
        {
          query: {
            allow_partial_search_results: false,
            search_type: 'dfs_query_then_fetch',
            filter_path: profiledSearchResultFields,
          },
        },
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
      return { queried: q, raw, exhausted: raw.length < size, total: undefined };
    }
    if (plan.sort === 'rating') throw new ConsumerFailure('dependency_unavailable');
    const executed = await queryPublicFilterConsumerPit(
      m.native,
      q,
      { ...plan, sort: plan.sort, size, ...(after === undefined ? {} : { after }) },
      context,
      retain,
      servingPage,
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
      'adopt' | 'transfer'
    > & {
      bootstrap: PublicSourceBootstrap;
      admitPhysicalOpen?: (client?: PoolClient) => Promise<(() => void) | undefined>;
      preflight?: CustodyPitPreflight;
    },
    freshPrepared?: PublicSourceBootstrap,
    originalReader?: { use?: CustodyUse },
  ): Promise<PublicFilterConsumerCapture> {
    if (!bootstrapBinding(binding)) return m.unavailable('source_pending');
    const consumer = work.bootstrap.consumer;
    const job: PublicFilterConsumerJob = {
      consumer,
      job: `${work.registration.partition}:bootstrap:${encodeURIComponent(work.bootstrap.id)}`,
    };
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
    const ordinaryExpired =
      !work.bootstrap.coveragePublication && resumedPit && Number(resumedPit.expires_at) <= Date.now();
    if (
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
        return { status: 'preparing', repair: job, cost: m.cost };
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
    const freshBootstrap = freshPit?.bootstrap ?? freshPrepared;
    let recovery = freshBootstrap
      ? { status: 'begun' as const, bootstrap: freshBootstrap, queried: null }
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
        return { status: 'preparing', repair: job, cost: m.cost };
      }
      recovery = { ...advanced, queried: null };
    }
    if (recovery.status !== 'begun' && recovery.status !== 'adopted') return m.unavailable('source_pending');
    if (!isDeepStrictEqual(retainedBootstrap(recovery.bootstrap), work.bootstrap))
      return m.unavailable('observation_lost');
    // Reconciliation may advance only the retained enrollment. The real physical
    // observation, adoption and repair still belong to the activation turn.
    if (m.enrollmentOnly) return { status: 'preparing', repair: job, cost: m.cost };
    const bookCut = bookPage && recovery.status === 'begun' ? recovery.bootstrap : undefined;
    const transferFreshPit = freshPit?.transfer;
    const adoptRetained = async (queried: PublicFilterQueriedObservation, previous: string, client?: PoolClient) => {
      const adopted = boundedWork({ ...work, queried, adopted: true });
      const moved = m.takePreparation(await transferFreshPit!(queried, previous, adopted, client));
      if (!('transferred' in moved) || !moved.transferred) throw new ConsumerFailure('source_pending');
      return adopted;
    };
    let adoptedAtRetention: string | undefined;
    let materialized: { use: CustodyUse; expiresAt: number } | undefined;
    // Recover the original committed physical adoption, never open a replacement PIT.
    if (recovery.status === 'adopted') {
      if (work.queried !== null && !isDeepStrictEqual(work.queried, recovery.queried))
        return m.unavailable('observation_lost');
      work.queried = recovery.queried;
      work.adopted = true;
      encoded = await save(work, encoded, true, m);
    }
    if (work.queried === null && work.materializing === null) {
      // The original claim may have opened a physical PIT before losing its response.
      // Recovery can adopt that exact committed observation, but cannot issue another open.
      if (work.independentPit && !freshPit) return { status: 'preparing', repair: job, cost: m.cost };
      let charged: CustodyCost | undefined;
      let armed: Awaited<ReturnType<typeof armCapturedWindow>> | undefined;
      const firstPlan = recovery.bootstrap.definition.capture;
      const fundThrough = (cost: CustodyCost) => {
        const delta = { ...cost };
        if (charged) for (const key of Object.keys(delta) as (keyof CustodyCost)[]) delta[key] -= charged[key];
        charged = { ...cost };
        m.take({ cost: delta });
      };
      const retained = await custody.openPit(
        {
          registration: work.registration,
          covered: work.bootstrap.covered,
          keepAliveMs: materializationPitLifetimeMs,
          ...(work.independentPit ? { claim: work.bootstrap.id } : {}),
        },
        config.search,
        context,
        freshPit?.admitPhysicalOpen,
        work.independentPit && freshPit
          ? {
              previous: encoded,
              retained: (queried) => boundedWork({ ...work, queried }),
              ...(transferFreshPit &&
              page &&
              !publication &&
              recovery.status === 'begun' &&
              work.bootstrap.snapshot === 'pit' &&
              work.bootstrap.coveragePublication &&
              canCommitRole(page) &&
              ownsNativePopulationPage?.(binding, config.source)
                ? {
                    handoff: {
                      checkTarget(queried, cost) {
                        fundThrough(cost);
                        return physical(queried, m, context);
                      },
                      ...(page.reserveFirstWindow && { genericPlans: true as const }),
                      async adopt(client, queried, retained, cost) {
                        fundThrough(cost);
                        adoptedAtRetention = await adoptRetained(queried, retained, client);
                        if (page.reserveFirstWindow)
                          armed = await armCapturedWindow(page, client, queried, adoptedAtRetention, firstPlan);
                      },
                    },
                  }
                : {}),
            }
          : undefined,
        freshPit?.preflight,
        originalReader &&
          page &&
          inlinePublishedPreparation &&
          work.bootstrap.coveragePublication &&
          work.bootstrap.snapshot === 'prepared' &&
          !work.independentPit &&
          !work.prepared &&
          !work.preparedRows
          ? {
              bootstrap: work.bootstrap.id,
              previous: encoded,
              retained: (queried) => boundedWork({ ...work, materializing: queried }),
            }
          : undefined,
      );
      if (retained.status === 'retained' && retained.materializing && originalReader) {
        materialized = retained.materializing;
        originalReader.use = materialized.use;
      }
      fundThrough(retained.cost);
      if (retained.status !== 'retained') return m.unavailable('observation_lost');
      if (armed && page) Object.assign(page, armed);
      if (work.bootstrap.snapshot === 'prepared') work.materializing = retained.queried;
      else work.queried = retained.queried;
      own(retained.queried, context, m);
      try {
        if (retained.materializing) {
          encoded = retained.materializing.work;
          m.cost.frontierWrites++;
        } else if (retained.claimWork === undefined) {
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
    }
    if (work.materializing && !work.queried) {
      // Each funded capture can retain one small segment of the same attached
      // cut. The serving page starts only after the complete build is available.
      const direct = page && inlinePublishedPreparation && work.bootstrap.coveragePublication;
      if (page && !direct) return { status: 'preparing', repair: job, cost: m.cost };
      const plan = recovery.bootstrap.definition.capture;
      const batchSize =
        direct && 'pageSize' in plan && plan.pageSize !== undefined
          ? Math.min(PUBLIC_FILTER_PREPARATION_BATCH_SIZE, 2 * plan.pageSize + 2)
          : PUBLIC_FILTER_PREPARATION_BATCH_SIZE;
      const legacy = Array.isArray(work.prepared) && Array.isArray(work.preparedRows);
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
        const foreground = page && !publication && !work.independentPit;
        const saved = materialized
          ? {
              queried: encodeNative(work.materializing),
              registration: work.registration.id,
              state: 'open',
              expires_at: materialized.expiresAt,
            }
          : (
              await m.sql<{ queried: string; registration: string; state: string; expires_at: string }>(
                foreground
                  ? {
                      name: 'search_owned_materializing_pit_v1',
                      text: `SELECT o.queried,o.registration,o.state,o.expires_at::text
                    FROM search.public_filter_observation o JOIN search.public_filter_registration r
                      ON (r.partition_no,r.id)=(o.partition_no,o.registration)
                    WHERE (o.partition_no,o.observation)=($1,$2)
                      AND r.consumer_work=$3 AND r.consumer_bootstrap=$4 AND r.state='active' FOR SHARE OF r`,
                    }
                  : `SELECT queried,registration,state,expires_at::text FROM search.public_filter_observation
                 WHERE (partition_no,observation)=($1,$2)`,
                [
                  locatorHome(work.materializing.snapshot.observation),
                  work.materializing.snapshot.observation,
                  ...(foreground ? [encoded, work.bootstrap.id] : []),
                ],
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
        // The locked enrollment above already attests the original work. Renewed PIT locators still need their CAS.
        if (!foreground || boundedWork(work) !== encoded) encoded = await save(work, encoded, true, m);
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
          const acquired = materialized
            ? { status: 'acquired' as const, use: materialized.use }
            : m.take(await custody.acquire(q, context));
          if (acquired.status !== 'acquired') return m.unavailable('observation_lost');
          if (materialized && originalReader) delete originalReader.use;
          let referenceReleased = false;
          try {
            const identityWindow = Boolean(
              direct && !publication && usesNativeIdentityWindow(recovery.bootstrap.definition),
            );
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
                  ? await ownMixedRows(raw as readonly DiscoveryEngineHit[], m, context, identityWindow)
                  : await ownRows(
                      raw as readonly SearchResult['hits'][number][],
                      m,
                      context,
                      identityWindow,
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
              const accepted = new Set(checked.accepted);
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
            const terminal = !!page && !publication && fullyChecked && result.exhausted;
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
                  ...(terminal ? { retain: { covered: work.bootstrap.covered, expiresAt: Date.now() + 300_000 } } : {}),
                },
                context,
                terminal && !work.independentPit
                  ? {
                      materializing: result.queried,
                      ...(freshPrepared || (direct && isTextBookCapture(capture))
                        ? { closeMaterializer: true as const }
                        : {}),
                      use: acquired.use,
                      previous: encoded,
                      retained: (queried) => boundedWork({ ...work, materializing: result.queried, queried }),
                    }
                  : undefined,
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
            if (appended.retainedWork !== undefined) {
              encoded = appended.retainedWork;
              referenceReleased = true;
              m.cost.frontierWrites++;
            } else encoded = await save(work, encoded, true, m);
            if (appended.queried) own(appended.queried, context, m);
          } finally {
            if (!referenceReleased) await releaseUse(acquired.use, context, m);
          }
        }
        if (!exhausted) return { status: 'preparing', repair: job, cost: m.cost };
        if (!work.queried) {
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
    const q = work.queried!;
    const plan = recovery.bootstrap.definition.capture;
    const preparedBook =
      page &&
      inlinePublishedPreparation &&
      work.bootstrap.coveragePublication &&
      q.snapshot.kind === 'prepared' &&
      isTextBookCapture(plan);
    const relevancePage =
      page && inlinePublishedPreparation && work.bootstrap.coveragePublication && isTextBookCapture(plan, 'relevance');
    if ((preparedBook || freshPrepared) && work.materializing) {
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
    } else if (adoptedAtRetention === undefined) await physical(q, m, context);
    let transferred = false;
    let preparedCut: Page['capturedCut'];
    const servingAttached =
      !publication &&
      (!config.discoveryTarget || work.independentPit) &&
      work.bootstrap.coveragePublication !== undefined;
    // A mixed page transfers the adopted PIT directly from its original registration.
    // Both the first delivery and recovery use the same guarded handoff.
    const transferDiscoveryPit =
      page &&
      config.discoveryTarget &&
      !publication &&
      config.discoveryPreparation !== 'repair' &&
      !work.independentPit &&
      q.snapshot.kind === 'pit';
    if (!work.adopted && !publication) {
      // Native adopt joins the exact PIT and performs the Source CAS. The
      // Book capture has already recovered the cut before opening that PIT.
      const recovered =
        bookCut || freshBootstrap
          ? recovery
          : m.takePreparation(await binding.recover({ bootstrap: work.bootstrap.id }, context));
      if (recovered.status === 'pending') return { status: 'preparing', repair: job, cost: m.cost };
      if (recovered.status !== 'begun' && recovered.status !== 'adopted') return m.unavailable('source_pending');
      if (!isDeepStrictEqual(retainedBootstrap(recovered.bootstrap), work.bootstrap))
        return m.unavailable('observation_lost');
      if (transferFreshPit && work.independentPit && servingAttached && recovered.status === 'begun') {
        // This handoff resolves the native preparation and its original input keys in one statement.
        const transferredWork = adoptedAtRetention ?? (await adoptRetained(q, encoded));
        m.cost.frontierWrites += 2;
        if (!page) return { status: 'captured', queried: q, repair: job, cost: m.cost };
        if (!page.armedWindow) page.transferredWork = transferredWork;
        const cut = { definition: recovered.bootstrap.definition, covered: recovered.bootstrap.covered };
        if (config.discoveryTarget) page.capturedCut = { ...cut, queried: structuredClone(q) };
        else {
          page.bookCut = cut;
          markUnpublishedIndependentPit(q);
        }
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
        (relevancePage &&
          (!isDeepStrictEqual(adopted.bootstrap.definition, recovery.bootstrap.definition) ||
            adopted.bootstrap.definition.readDefinition !== q.consumer.readDefinition ||
            adopted.bootstrap.definition.meaning.digest !== meaning.digest))
      )
        return m.unavailable('observation_lost');
      if (freshPrepared && page && q.snapshot.kind === 'prepared') {
        // Native adoption checked the actual Search observation, live published coverage and this
        // original Source cut. START and FINAL independently validate it when the page runs.
        if (!isDeepStrictEqual(adopted.bootstrap.definition, freshPrepared.definition))
          return m.unavailable('observation_lost');
        preparedCut = {
          definition: adopted.bootstrap.definition,
          covered: adopted.bootstrap.covered,
          queried: structuredClone(q),
        };
      }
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
      } else if (!servingAttached && !transferDiscoveryPit) encoded = await save(work, encoded, true, m);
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
    // Transfer work to THIS immutable observation before clearing the registration's bootstrap intent.
    if (!transferred && (servingAttached || transferDiscoveryPit)) {
      if (work.independentPit) {
        // Keep the reclaimable intent until the final immutable Source join succeeds.
        const joined = await join(q, undefined, m, context);
        if (!isDeepStrictEqual(joined.covered, work.bootstrap.covered)) return m.unavailable('observation_lost');
        // This page owns the original native registration, adoption and immutable definition.
        // Its real START and FINAL independently bind the physical observation, current
        // coverage and all original/terminal rows persisted by completePage.
        if (freshPit && page) {
          const cut = { definition: joined.definition, covered: joined.covered };
          if (config.discoveryTarget) page.capturedCut = { ...cut, queried: structuredClone(q) };
          else page.bookCut = cut;
        }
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
      // Keep the original locator while an unpublished observation waits for its receiver acknowledgements.
      const moved = await pageSql(
        { m },
        { points: 4, keys: 8, writes: 2 },
        `WITH owner AS MATERIALIZED (
           SELECT partition_no,id FROM search.public_filter_registration WHERE (partition_no,id)=($1,$2)
             AND consumer_bootstrap=$3 AND consumer_work=$4 AND state='active' FOR UPDATE
         ), moved AS (
           UPDATE search.public_filter_observation o SET consumer_work=$4,consumer_bootstrap=$3
           FROM owner r WHERE (o.partition_no,o.registration,o.observation)=(r.partition_no,r.id,$5)
             AND (CASE WHEN $6::boolean THEN o.prepared_build=$3 ELSE o.prepared_build IS NULL AND o.prepared_rows IS NULL END)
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
      if (moved.rowCount !== 1) return m.unavailable('source_pending');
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
    if (page && preparedCut) {
      page.capturedCut = preparedCut;
      page.transferredWork = boundedWork(work);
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
        page.capturedCut = { definition: joined.definition, covered: joined.covered, queried: structuredClone(q) };
      // An enclosing page starts once, after its complete native plan and cursor
      // boundary are closed. Baseline preparation cannot manufacture that start.
      if (!page) {
        const observation = await observe(q, null, undefined, m, context);
        if (!observationIsDisclosableFromUnknown(observation))
          return { status: 'preparing', repair: job, cost: m.cost };
        if ((await finishPreparationBuild(work, q, m, context)) !== 'complete')
          return { status: 'preparing', repair: job, cost: m.cost };
      }
      return { status: 'captured', queried: q, repair: job, cost: m.cost };
    } catch (error) {
      if (error instanceof ConsumerFailure && ['source_pending', 'routing_incomplete'].includes(error.reason))
        return { status: 'preparing', repair: job, cost: m.cost };
      throw error;
    }
  }

  async function resumeUnpublishedPreparation(
    registration: ConsumerWork['registration'],
    snapshot: 'prepared' | 'pit',
    m: Meter,
    context: PublicFilterConsumerContext,
  ): Promise<PublicFilterConsumerCapture | undefined> {
    if (!bootstrapBinding(binding)) return;
    const {
      rows: [saved],
    } = await pageSql<{
      bootstrap: string;
      observation: string | null;
      live: boolean | null;
      kind: 'pit' | 'prepared' | null;
      work: string | null;
    }>(
      { m },
      { points: 2, keys: 4, writes: 0 },
      `SELECT r.consumer_bootstrap AS bootstrap,o.observation,
         (o.state='open' AND o.expires_at>$3) AS live,o.consumer_work AS work,
         CASE WHEN o.prepared_build=r.consumer_bootstrap THEN 'prepared'
              WHEN o.prepared_build IS NULL AND o.prepared_rows IS NULL THEN 'pit' END AS kind
       FROM search.public_filter_registration r LEFT JOIN search.public_filter_observation o
         ON (o.partition_no,o.consumer_bootstrap,o.registration)=(r.partition_no,r.consumer_bootstrap,r.id)
       WHERE (r.partition_no,r.id)=($1,$2) AND r.state='active'
         AND r.consumer_work IS NULL AND r.consumer_bootstrap IS NOT NULL`,
      () => [registration.partition, registration.id, Date.now()],
    );
    if (!saved) return;
    const release = () =>
      pageSql(
        { m },
        { points: 1, keys: 2, writes: 1 },
        `UPDATE search.public_filter_registration SET consumer_bootstrap=NULL
       WHERE (partition_no,id)=($1,$2) AND consumer_work IS NULL AND consumer_bootstrap=$3 RETURNING id`,
        () => [registration.partition, registration.id, saved.bootstrap],
      );
    // Expiry or completed collection releases only this delivery pointer. Custody owns prior executions.
    if (!saved.live) {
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
      work.bootstrap.coveragePublication ||
      !work.adopted ||
      !isDeepStrictEqual(work.registration, registration)
    )
      return m.unavailable('observation_lost');
    const repaired = { consumer: q.consumer, job: q.snapshot.observation };
    if (q.snapshot.kind !== snapshot) return { status: 'preparing', repair: repaired, cost: m.cost };
    const recovered = m.takePreparation(await binding.recover({ bootstrap: saved.bootstrap }, context));
    if (
      recovered.status !== 'adopted' ||
      !isDeepStrictEqual(recovered.queried, q) ||
      !isDeepStrictEqual(retainedBootstrap(recovered.bootstrap), work.bootstrap)
    )
      return m.unavailable('source_pending');
    await physical(q, m, context);
    const joined = await join(q, undefined, m, context);
    if (!isDeepStrictEqual(joined.covered, work.bootstrap.covered)) return m.unavailable('observation_lost');
    try {
      const current = await observe(q, null, undefined, m, context);
      if (
        !observationIsDisclosableFromUnknown(current) ||
        (await finishPreparationBuild(work, q, m, context)) !== 'complete'
      )
        return { status: 'preparing', repair: repaired, cost: m.cost };
    } catch (error) {
      if (error instanceof ConsumerFailure && ['source_pending', 'routing_incomplete'].includes(error.reason))
        return { status: 'preparing', repair: repaired, cost: m.cost };
      throw error;
    }
    if ((await release()).rowCount !== 1) return m.unavailable('source_pending');
    own(q, context, m);
    return { status: 'captured', queried: q, repair: repaired, cost: m.cost };
  }

  async function capturePlan(
    plan: PublicCanonicalCaptureInput,
    snapshot: 'pit' | 'prepared',
    context: PublicFilterConsumerContext,
    page?: Page,
    publication?: Readonly<{ job: string; consumer: PublicFilterConsumer }>,
    preparationMeter?: Meter,
    generationPreparation = false,
  ): Promise<PublicFilterConsumerCapture> {
    let unpublished: { registration: string; bootstrap: string } | undefined;
    let grantedOpen = false;
    const originalReader: { use?: CustodyUse } = {};
    let preflight: CustodyPitPreflight | undefined;
    let openingSubmitted = false;
    let releasePrepared: (() => void) | undefined;
    const m = page?.m ?? preparationMeter ?? meter(context);
    const enrolling = config.discoveryPreparation === 'enrollment' || generationPreparation;
    if (snapshot !== 'pit' && snapshot !== 'prepared') throw new TypeError('Unknown immutable snapshot kind');
    // All grammar, private-owner and optional DSL validation precedes the first native call.
    let canonical: PublicCanonicalCaptureInput;
    if ('representation' in plan) {
      if (plan.text !== undefined) validateText(plan.text);
      compileDiscoveryConsumerCapture(plan, meaning, config.registry);
      canonical = freeze(
        structuredClone(config.registry ? compileDiscoveryCapture(plan, config.registry, meaning.release) : plan),
      );
    } else if ('purpose' in plan) {
      validatePublicSuggestionInput(plan);
      canonical = freeze(structuredClone(plan));
    } else canonical = compilePublicFilterConsumerCapture(plan, meaning).capture;
    const mixedPage = 'representation' in canonical ? page : undefined;
    try {
      m.check();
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
      if ('representation' in canonical && !config.registry) return m.unavailable('dependency_unavailable');
      const discoveryGeneration = 'representation' in canonical ? await mixedGenerationScope(m) : undefined;
      if (mixedPage) mixedPage.captureWitness = { stage: 'registration' };
      if (page && snapshot === 'prepared' && !publication)
        releasePrepared = await preparedCaptures(
          resolved.definition.readDefinition,
          context.deadline,
          () => new ConsumerFailure('deadline'),
        );
      const registered = m.take(
        await custody.register(
          {
            definition: { ...resolved.definition, meaning },
            physicalTarget: target,
            ...(discoveryGeneration && { discoveryGeneration }),
            consumerGeneration: publication?.consumer.consumerGeneration ?? resolved.definition.source.configuration,
            projectionGeneration: resolved.definition.readDefinition,
            catalogue: null,
          },
          config.search,
          context,
        ),
      );
      if (registered.status !== 'registered')
        return m.unavailable(registered.physicalChanged ? 'incarnation_changed' : 'registration_missing');
      const previous = page?.predecessor;
      if (previous && !isDeepStrictEqual(previous, registered.consumer)) {
        // A keyset belongs to its immutable read definition. A new start may change
        // that definition only when both native records prove identical query scope.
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
        const old = m.take(await binding.readDefinition({ source: config.source, id: previous.readDefinition }, context));
        if (old.status !== 'resolved') return m.unavailable(old.reason === 'deadline' ? 'deadline' : 'source_pending');
        if (old.definition.readDefinition !== previous.readDefinition || !sameKeysetScope(old.definition, resolved.definition))
          return m.unavailable('incarnation_changed');
      }
      const registration = registered.registration;
      if (page && snapshot === 'pit' && !publication && 'bookTypeList' in canonical && canonical.bookTypeList)
        page.bookBinding = true;
      const old =
        registered.consumerWork !== undefined
          ? { consumer_work: registered.consumerWork, consumer_bootstrap: registered.consumerBootstrap }
          : (
              await m.sql<{ consumer_work: string | null; consumer_bootstrap: string | null }>(
                'SELECT consumer_work,consumer_bootstrap FROM search.public_filter_registration WHERE (partition_no,id)=($1,$2)',
                [registration.partition, registration.id],
              )
            ).rows[0];
      const independent =
        !enrolling &&
        !publication &&
        snapshot === 'pit' &&
        !config.discoveryPreparation &&
        ('purpose' in canonical ||
          (page !== undefined &&
            ('representation' in canonical ||
              rankedBookCapture(canonical) ||
              (supportsSubjectIndexOrder(canonical) && !canonical.bookTypeList))));
      const preparation = {
        source: config.source,
        meaning,
        capture: canonical,
        consumer: registered.consumer,
        snapshot,
      };
      let published: Extract<NativePublicFilterPreparation, { status: 'begun' }> | undefined;
      if (old?.consumer_work && independent) {
        // Prior enrollment remains recoverable under its own registration. An independently
        // funded child needs its actual published donor and never edits that original work.
        const attempt = await advanceNativePublicFilterPreparation(
          binding,
          {
            ...preparation,
            definition: resolved.definition,
            usePublishedCoverage: 'published-only-pit',
            inputLimit: Math.max(0, m.inputLimit - m.cost.inputKeys - PUBLIC_FILTER_PREPARATION_INPUT_RESERVE),
          },
          context,
        );
        if (attempt?.status === 'begun' && attempt.freshPit?.independent) published = attempt;
        else if (attempt) m.takePreparation(attempt);
      }
      if (old?.consumer_work && !published) {
        const retained = decodeWork(old.consumer_work);
        if (
          !isDeepStrictEqual(retained.registration, registration) ||
          !isDeepStrictEqual(retained.bootstrap.consumer, registered.consumer) ||
          (old.consumer_bootstrap !== undefined && old.consumer_bootstrap !== retained.bootstrap.id)
        )
          return m.unavailable('observation_lost');
        // A previous request may have ended between physical adoption and the Search handoff.
        const releaseAdopted = bootstrapBinding(binding) && binding.releaseAdoptedRegistration;
        const claim =
          !publication && !config.discoveryTarget && retained.bootstrap.coveragePublication && retained.queried
            ? {
                bootstrap: retained.bootstrap.id,
                registration: registration.id,
                observation: retained.queried.snapshot.observation,
                work: old.consumer_work,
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
          const claim = { bootstrap: retained.bootstrap.id, registration: registration.id, work: old.consumer_work };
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
          if (enrolling && retained.bootstrap.coveragePublication) return m.unavailable('source_pending');
          if (mixedPage)
            mixedPage.captureWitness = {
              stage: retained.bootstrap.coveragePublication ? 'published-coverage' : 'retained-population-bootstrap',
            };
          // Keep the original job addressable while another reader requests a different snapshot.
          if (
            retained.bootstrap.snapshot !== snapshot ||
            (page && config.discoveryTarget && !retained.bootstrap.coveragePublication)
          )
            return {
              status: 'preparing',
              repair: {
                consumer: retained.bootstrap.consumer,
                job: `${registration.partition}:bootstrap:${encodeURIComponent(retained.bootstrap.id)}`,
              },
              cost: m.cost,
            };
          // A fresh Subject request can leave its original PIT and a partial
          // segment behind. Fund the same bounded progress when resuming that cut.
          const resumeSubjectPreparation =
            page !== undefined && !config.discoveryTarget && !publication && retained.bootstrap.snapshot === 'prepared';
          return await advanceCapture(
            retained,
            old.consumer_work,
            m,
            context,
            page,
            publication,
            resumeSubjectPreparation,
          );
        }
      }
      if (enrolling) {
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
      if (!publication && !config.discoveryTarget && old?.consumer_bootstrap !== null) {
        const resumed = await resumeUnpublishedPreparation(registration, snapshot, m, context);
        if (resumed) return resumed;
      }
      if (!bootstrapBinding(binding)) return m.unavailable('source_pending');
      if (mixedPage) mixedPage.captureWitness = { stage: 'begin' };
      if (
        !published &&
        independent &&
        page &&
        canCommitRole(page) &&
        ownsNativePopulationPage?.(binding, config.source) &&
        custody.preflightPit
      ) {
        const planned = await custody.preflightPit(registration, materializationPitLifetimeMs, config.search, context);
        if (planned.status === 'planned') preflight = planned.preflight;
        m.take(planned);
        if (planned.status !== 'planned') return m.unavailable('observation_lost');
      }
      const inputLimit = Math.max(0, m.inputLimit - m.cost.inputKeys - PUBLIC_FILTER_PREPARATION_INPUT_RESERVE);
      const usesGeneration =
        mixedPage !== undefined &&
        !config.discoveryPreparation &&
        !publication &&
        snapshot === 'pit' &&
        config.discoveryTarget !== undefined &&
        config.registry !== undefined &&
        'representation' in canonical &&
        canonical.populationCoverage === undefined &&
        permitsIncompleteMixedRepair(canonical) &&
        resolved.definition.dependencyKeys.every((key) =>
          intrinsicDiscoveryDependencies.some((enrolled) => isDeepStrictEqual(key, enrolled)),
        );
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
      const native =
        published ??
        grouped ??
        (await advanceNativePublicFilterPreparation(
          binding,
          {
            ...preparation,
            definition: resolved.definition,
            ...(preflight?.hasCandidate && !enrolling && !m.enrollmentOnly && { captureForBorrow: true as const }),
            ...(preflight?.original && {
              originalOpening: {
                original: preflight.original.claim,
                work(bootstrap: PublicSourceBootstrap) {
                  if (
                    !isDeepStrictEqual(bootstrap.definition, resolved.definition) ||
                    !isDeepStrictEqual(bootstrap.consumer, registered.consumer) ||
                    bootstrap.snapshot !== snapshot
                  )
                    throw new ConsumerFailure('registration_missing');
                  openingSubmitted = true;
                  return boundedWork(initialConsumerWork(registration, bootstrap, true));
                },
                admit: m.admitPreparation,
              },
            }),
            ...(page &&
              !old?.consumer_work &&
              !publication &&
              !enrolling &&
              snapshot === 'prepared' && {
                preparedCapture: {
                  work(bootstrap: PublicSourceBootstrap) {
                    if (
                      !isDeepStrictEqual(bootstrap.definition, resolved.definition) ||
                      !isDeepStrictEqual(bootstrap.consumer, registered.consumer) ||
                      bootstrap.snapshot !== snapshot
                    )
                      throw new ConsumerFailure('registration_missing');
                    return boundedWork(initialConsumerWork(registration, bootstrap, false));
                  },
                  admit: m.admitPreparation,
                },
              }),
            ...(!publication && ('representation' in canonical ? Boolean(config.discoveryTarget)
              : !('catalogueCoverage' in canonical) || canonical.catalogueCoverage !== true)
              ? {
                  usePublishedCoverage: enrolling
                    ? ('reconcile' as const)
                    : usesGeneration
                      ? ('intrinsic-pit' as const)
                      : independent ? ('independent-pit' as const) : (true as const),
                }
              : {}),
            inputLimit,
          },
          context,
        ));
      const begun = grouped ?? m.takePreparation(native ?? (await binding.begin(preparation, context)));
      if (begun.status === 'generation-preparation') {
        if (!usesGeneration || !config.registry || enrolling) return m.unavailable('source_pending');
        // Share the original request budget. Only the native producer's repair locator
        // can leave this branch; the child will attach to its own query on a subsequent read.
        const generation = await capturePlan(
          intrinsicDiscoveryPopulation(config.registry),
          snapshot,
          context,
          undefined,
          undefined,
          m,
          true,
        );
        if (generation.status === 'preparing') return generation;
        if (generation.status === 'captured') await closeExact(generation.queried, context, true);
        return m.unavailable('source_pending');
      }
      if (begun.status === 'repairing') {
        if (mixedPage) mixedPage.captureWitness = { stage: 'population-repair' };
        if (begun.repairCapture && !isDeepStrictEqual(begun.repairCapture, canonical))
          await capturePlan(begun.repairCapture, snapshot, context, undefined, undefined, m);
        return {
          status: 'preparing',
          repair: {
            consumer: begun.repairConsumer ?? registered.consumer,
            job: `${registration.partition}:bootstrap:${encodeURIComponent(begun.bootstrapId)}`,
          },
          cost: m.cost,
        };
      }
      if (begun.status !== 'begun' && begun.status !== 'preparing') {
        if (mixedPage) mixedPage.captureWitness = { stage: 'begin', reason: begun.reason };
        return m.unavailable('source_pending');
      }
      if (enrolling && begun.bootstrap.coveragePublication) return m.unavailable('source_pending');
      if (mixedPage)
        mixedPage.captureWitness = {
          stage: begun.bootstrap.coveragePublication ? 'published-coverage' : 'population-bootstrap',
        };
      if (
        !isDeepStrictEqual(begun.bootstrap.definition, resolved.definition) ||
        !isDeepStrictEqual(begun.bootstrap.consumer, registered.consumer) ||
        begun.bootstrap.snapshot !== snapshot
      )
        return m.unavailable('registration_missing');
      const work = initialConsumerWork(
        registration,
        begun.bootstrap,
        native?.status === 'begun' && native.freshPit?.independent === true,
      );
      if (work.independentPit) unpublished = { registration: registration.id, bootstrap: work.bootstrap.id };
      const fresh = !publication && native?.status === 'begun' && (page || native.freshPit?.independent) ? native.freshPit : undefined;
      // The persisted new claim proves no PIT was dispatched. Only the original opener
      // may install its first work and acquire physical dispatch in one transition.
      const initializeAtOpen = fresh?.independent === true && !m.enrollmentOnly;
      const initial = native?.status === 'begun' ? native.preparedWork : undefined;
      const encoded =
        initial !== undefined || initializeAtOpen
          ? boundedWork(work)
          : await save(work, null, true, m, page?.bookBinding ? page : undefined, 'claim');
      if (initial !== undefined) {
        if (encoded !== initial || native?.status !== 'begun' || !native.freshPrepared)
          return m.unavailable('registration_missing');
        m.cost.frontierWrites++;
      }
      if (
        begun.status === 'preparing' ||
        m.enrollmentOnly ||
        (page && config.discoveryTarget && !work.bootstrap.coveragePublication)
      ) {
        m.enrollmentAdvanced = begun.status === 'preparing' && begun.enrollmentAdvanced;
        return {
          status: 'preparing',
          repair: {
            consumer: work.bootstrap.consumer,
            job: `${registration.partition}:bootstrap:${encodeURIComponent(work.bootstrap.id)}`,
          },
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
              ...(preflight && { preflight }),
              adopt: fresh.adopt,
              ...(fresh.transfer ? { transfer: fresh.transfer } : {}),
              ...(fresh.independent
                ? {
                    admitPhysicalOpen: async (client?: PoolClient) => {
                      if (fresh.openedWork !== undefined) {
                        if (client || !preflight?.original || !initializeAtOpen || fresh.openedWork !== encoded)
                          throw new ConsumerFailure('registration_missing');
                        grantedOpen = true;
                        m.cost.frontierWrites++;
                        return m.check;
                      }
                      const admission = await fresh.unopened(initializeAtOpen ? encoded : undefined, client);
                      if (!('unopened' in admission) || !admission.unopened) {
                        m.take(admission);
                        return;
                      }
                      if (initializeAtOpen) m.cost.frontierWrites++;
                      grantedOpen = true;
                      return () => {
                        m.take(admission);
                      };
                    },
                  }
                : {}),
            }
          : undefined,
        page && !publication && native?.status === 'begun' && native.freshPrepared ? begun.bootstrap : undefined,
        page && !publication ? originalReader : undefined,
      );
      if (result.status === 'captured') unpublished = undefined;
      return result;
    } catch (error) {
      return failure(error, m);
    } finally {
      if (preflight) {
        preflight.release();
        if (openingSubmitted && preflight.original) {
          const settled = await preflight.original.cancelUndispatched().catch(() => undefined);
          if (settled) m.add(settled);
        }
      }
      releasePrepared?.();
      if (unpublished && grantedOpen && !claimRetirement) {
        // No signed cursor has escaped this fresh invocation. Its persisted claim is
        // also the retry point if the cleanup reply or the original HTTP open was lost.
        const original = unpublished;
        const deadline = Date.now() + 5_000;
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
      if (originalReader.use) await releaseUse(originalReader.use, context, m);
    }
  }
  async function queryPlan(
    input: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    refill: PublicFilterConsumerRefill | undefined,
    mixed: boolean,
    page?: Page,
    settlement?: 'before-disclosure',
  ): Promise<PublicFilterConsumerQuery | DiscoveryConsumerQuery> {
    let q = structuredClone(input);
    let enrolledWork: string | null | undefined;
    if (config.discoveryPreparation) throw new ConsumerFailure('source_pending');
    const prefix = refill === undefined ? undefined : structuredClone(refill);
    const m = page?.m ?? meter(context);
    const preparing = () => ({ status: 'preparing' as const, queried: q, cost: m.cost });
    let use: CustodyUse | undefined;
    const run = async (): Promise<PublicFilterConsumerQuery | DiscoveryConsumerQuery> => {
      m.check();
      // This installed factory is the finite registry family. A retained
      // catalogue consumer needs its actual root-bound native resolver; it
      // cannot borrow this request's finite selected Type registrations.
      if (publicFilterCatalogue(q.consumer, mixed) !== null) throw new ConsumerFailure('registration_missing');
      const armed = page?.armedWindow;
      const deferredLease = page?.id === null && page.transferredWork !== undefined && canCommitRole(page);
      if (armed && page) {
        delete page.armedWindow;
        if (prefix || !page.use || !isDeepStrictEqual(q, page.queried)) return m.unavailable('observation_lost');
        if ('error' in armed) throw armed.error;
        use = page.use;
        enrolledWork = armed.encoded;
      } else if (deferredLease) enrolledWork = page.transferredWork;
      else if (page?.use) use = page.use;
      else {
        const acquired = m.take(await custody.acquire(q, context, true));
        if (acquired.status !== 'acquired') return m.unavailable('observation_lost');
        use = acquired.use;
        enrolledWork = acquired.consumerWork;
      }
      const bookCut = page?.bookCut;
      if (bookCut && !isDeepStrictEqual(q, page?.queried)) return m.unavailable('observation_lost');
      // A separately opened prepared observation also restores its cut before any candidate work.
      const restoring =
        page?.id === null &&
        (prefix !== undefined || (!mixed && page.queried === null && q.snapshot.kind === 'prepared'));
      const restoringMixed = mixed && restoring;
      const restorePage = restoring
        ? mixed ? 'mixed' : 'subject'
        : page?.id === null && page.queried === null ? 'standalone' : undefined;
      const captured = page?.capturedCut;
      const cut =
        bookCut ??
        (captured && isDeepStrictEqual(captured.queried, q)
          ? captured
          : await join(q, undefined, m, context, restorePage));
      const plan = cut.definition.capture;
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
      if ('representation' in plan !== mixed || ('purpose' in plan && mixed))
        return m.unavailable('registration_missing');
      if (page && cut.bookPopulation) page.bookPopulation = cut.bookPopulation;
      const loaded = await load({ consumer: q.consumer, job: q.snapshot.observation }, m, page, enrolledWork);
      const { work } = loaded;
      if (!work.adopted || !isDeepStrictEqual(work.bootstrap.covered, cut.covered))
        return m.unavailable('observation_lost');
      let previous: RetainedWindow | undefined;
      let previousEncoded: string | null = null;
      const preparedMixed = mixed && q.snapshot.kind === 'prepared';
      // The first direct window funds at most a full public page and its lookahead.
      // A sparse page can still refill under its original round and raw-candidate ceilings.
      const { allowance, size } = pageWindowBounds(
        plan,
        preparedMixed,
        prefix?.size,
        Boolean(armed) || page?.rounds === 0,
      );
      let after = 'purpose' in plan ? undefined : plan.after;
      let reused: RetainedWindow['raw'] = [];
      if (prefix) {
        if (typeof prefix.execution !== 'string' || !Number.isInteger(prefix.consumed) || prefix.consumed < 0)
          throw new TypeError('Invalid retained consumed prefix');
        const observation = q.snapshot.observation;
        const grouped =
          page &&
          groupControl(page, 'previousWindow', observation, observation, null, () => [
            locatorHome(observation),
            observation,
            prefix.execution,
          ]);
        const row = grouped
          ? await grouped
          : (
              await m.sql<{ consumer_window: string | null }>(
                'SELECT consumer_window FROM search.public_filter_execution WHERE (partition_no,observation,id)=($1,$2,$3)',
                [locatorHome(q.snapshot.observation), q.snapshot.observation, prefix.execution],
              )
            ).rows[0];
        if (!row?.consumer_window) return m.unavailable('observation_lost');
        previousEncoded = row.consumer_window;
        previous = decodeState<RetainedWindow>(row.consumer_window);
        if (previous.continuation === false) return m.unavailable('observation_lost');
        if (prefix.consumed > previous.raw.length) throw new TypeError('Consumed prefix exceeds retained execution');
        // Only the actual latest execution may branch; a consumed prefix never admits caller keysets.
        if (work.execution !== prefix.execution) return m.unavailable('observation_lost');
        reused = previous.raw.slice(prefix.consumed);
        after = prefix.consumed === 0 ? previous.before : previous.raw[prefix.consumed - 1]!.sort;
      }
      if (!armed && ((page?.rounds ?? work.rounds) >= 3 || size > allowance - (page?.charged ?? work.charged)))
        return preparing();
      const execution = armed && 'execution' in armed ? armed.execution : randomUUID();
      let started: { start: PrivacyReductionStart };
      let encoded: string;
      if (armed) {
        if ('error' in armed || !page?.start || armed.size !== size) return m.unavailable('observation_lost');
        encoded = armed.encoded;
        started = { start: page.start };
      } else if (page) {
        const begin = () => beginPage(page, q, use!, prefix, previousEncoded, allowance, restoring);
        const engine = q.snapshot.kind === 'pit' && reused.length < size && !previous?.exhausted;
        const reserve = () => reservePage(page, use!, execution, prefix, size, work, loaded.encoded, engine);
        if (page.id === null && canCommitRole(page)) {
          // Check the physical owner before locking the observation. Enroll the reference,
          // read the current START and durably arm the first execution before engine I/O.
          await physical(q, m, context);
          const reserved = await commitRole(page, async () => {
            if (deferredLease) {
              const acquired = m.take(await custody.acquire(q, context, true, page.roleClient));
              if (acquired.status !== 'acquired') throw new ConsumerFailure('observation_lost');
              use = acquired.use;
              if (acquired.consumerWork !== loaded.encoded) throw new ConsumerFailure('observation_lost');
              delete page.transferredWork;
            }
            await begin();
            if (
              q.snapshot.kind === 'prepared' &&
              (await finishPreparationBuild(work, q, m, context, undefined, page.roleClient)) !== 'complete'
            )
              return { preparing: true as const };
            // A lost CAS can leave a paid child without authorizing a dispatch.
            // Retain the SQL outcome before reporting its admission failure.
            return reserve().then(
              (encoded) => ({ encoded }),
              (error: unknown) => ({ error }),
            );
          });
          if ('preparing' in reserved) return preparing();
          if ('error' in reserved) throw reserved.error;
          encoded = reserved.encoded;
        } else {
          if (!use) return m.unavailable('observation_lost');
          if (page.id === null) await commitRole(page, begin);
          else await begin();
          if ((await finishPreparationBuild(work, q, m, context)) !== 'complete') return preparing();
          await physical(q, m, context);
          encoded = await reserve();
        }
        started = { start: page.start! };
      } else {
        const observed = await observe(q, null, undefined, m, context);
        if (!observationIsDisclosableFromUnknown(observed)) return preparing();
        started = observed;
        if ((await finishPreparationBuild(work, q, m, context)) !== 'complete') return preparing();
        await physical(q, m, context);
        work.rounds++;
        work.charged += size;
        encoded = await save(work, loaded.encoded, false, m);
      }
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
          const window = m.take(
            await custody.readPreparedWindow({ queried: q, use: use!, afterOutputOrdinal: offset, size }, context),
          );
          if (window.status === 'preparing') return preparing();
          if (window.status !== 'ready') return m.unavailable('observation_lost');
          raw = window.hits as RetainedWindow['raw'];
          exhausted = offset + raw.length >= window.outputCount;
          if (!mixed) total = { value: window.outputCount, relation: 'exact' };
        }
      } else if (reused.length >= size || previous?.exhausted) {
        raw = reused.slice(0, size);
        exhausted = previous!.exhausted && reused.length <= size;
      } else {
        const tail = reused.at(-1)?.sort ?? after;
        const result = await nativeBatch(q, plan, size - reused.length, tail, use!, m, context, page !== undefined);
        q = result.queried;
        raw = [...reused, ...result.raw];
        exhausted = result.exhausted;
        total = result.total;
      }
      m.cost.candidates += raw.length;
      // Unused reservation is released ONLY after a complete native result; failed work retains its bound.
      work.charged -= size - raw.length;
      const nativeIdentities = Boolean(
        page && work.bootstrap.coveragePublication && usesNativeIdentityWindow(cut.definition),
      );
      let rows: readonly { original: string; terminal: string }[];
      let positions: number[];
      if (mixed) {
        if (raw.some((hit) => !('key' in hit))) return m.unavailable('observation_lost');
        let checked: Awaited<ReturnType<typeof ownMixedRows>>;
        try {
          // Own rows need only the current original/terminal and revision. A serving Discovery
          // page proves ordinary text on current public values and rechecks the hydrated anchors.
          checked = await ownMixedRows(
            raw as readonly DiscoveryEngineHit[],
            m,
            context,
            nativeIdentities ||
              (Boolean(config.discoveryTarget) &&
                q.snapshot.kind === 'pit' &&
                'representation' in plan &&
                (plan.filterDocument === undefined || 'kind' in plan.filterDocument) &&
                (plan.text === undefined || (page !== undefined && plan.textField === undefined))),
          );
        } catch (error) {
          if (error instanceof MixedOwnerPending) return preparing();
          throw error;
        }
        if (checked.finish && page) page.ownerFinals.push(checked.finish);
        rows = checked.rows;
        positions = checked.accepted;
      } else {
        if (raw.some((hit) => 'key' in hit)) return m.unavailable('observation_lost');
        // Serving indexed pages check their complete current predicate independently after
        // this identity window. FINAL uses every examined original and terminal.
        const directPage =
          page !== undefined &&
          !('representation' in plan) &&
          !('purpose' in plan) &&
          (rankedBookCapture(plan) || supportsSubjectIndexOrder(plan));
        const checked = await ownRows(
          raw as SearchResult['hits'],
          m,
          context,
          nativeIdentities ||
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
        rounds: work.rounds,
        charged: work.charged,
      };
      work.queried = q;
      work.execution = execution;
      work.frontier = null;
      const nativePageReceipt =
        page?.id &&
        !page.bookCut &&
        started.start.observation === `population:${page.id}` &&
        ownsNativePopulationPage?.(binding, config.source) &&
        canCommitRole(page);
      let completedWindow = false;
      let confirmedWindow = false;
      if (page) {
        page.queried = q;
        const originalClaim =
          work.independentPit &&
          work.bootstrap.id === q.snapshot.observation &&
          work.registration.partition === locatorHome(q.snapshot.observation);
        if (originalClaim || (!work.independentPit && canCommitRole(page))) {
          // Both transitions retain the complete paid child even when its work CAS loses.
          // Only the original opening claim can be consumed on the first window.
          if (originalClaim) delete work.independentPit;
          const before = { ...m.cost };
          const fundedBefore = m.fundedStatements;
          try {
            confirmedWindow = await completePage(
              page,
              execution,
              rows,
              window,
              size,
              {
                phase: originalClaim ? 'completeFirstWindow' : 'completeWindow',
                registration: work.registration.id,
                bootstrap: work.bootstrap.id,
                previous: encoded,
                encoded: boundedWork(work),
                covered: cut.covered,
              },
              Boolean(nativePageReceipt && settlement === 'before-disclosure'),
            );
            completedWindow = true;
          } catch (error) {
            // Keep the engine result if only the claim write failed. Even after a lost
            // commit reply, the pending child and its empty window can be completed only once.
            if (page.tail !== execution) {
              // Funding can refuse the larger statement before any checkout. Charge the
              // original completion against its prior budget only in that case.
              if (m.fundedStatements === fundedBefore) Object.assign(m.cost, before);
              await completePage(page, execution, rows, window, size).catch(() => {});
            }
            throw error;
          }
        } else {
          await completePage(page, execution, rows, window, size);
        }
      } else {
        const appended = m.take(
          await custody.appendExecution(
            { use: use!, execution: { id: execution, start: started.start, ownRows: rows } },
            context,
          ),
        );
        if (appended.status !== 'appended') return m.unavailable('observation_lost');
        await m.sql(
          'UPDATE search.public_filter_execution SET consumer_window=$4 WHERE (partition_no,observation,id)=($1,$2,$3) AND consumer_window IS NULL',
          [locatorHome(q.snapshot.observation), q.snapshot.observation, execution, encodeRetainedWindow(window)],
        );
      }
      if (!completedWindow) await save(work, encoded, false, m, page, 'saveWindow');
      // The native population FINAL joins the retained definition, original cut, start and all
      // durable children. Confirm this exact paid child before handing candidates to that page.
      if (nativePageReceipt && !confirmedWindow && !page?.pendingWindow) {
        const receipt = await pageSql(
          page,
          { points: 3, keys: 7, writes: 0 },
          {
            name: 'search_population_page_execution_receipt_v1',
            text: `SELECT p.id FROM search.public_filter_coverage_page p
              JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(p.partition_no,p.observation)
              JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(p.partition_no,p.observation,p.tail)
              WHERE (p.partition_no,p.id,p.observation,p.tail)=($1,$2,$3,$4) AND p.state='open' AND p.pending IS NULL
                AND o.state='open' AND o.queried=$5 AND o.covered=$6 AND e.page_id=p.id
                AND e.page_status='complete' AND e.execution=$7`,
          },
          () => [
            locatorHome(q.snapshot.observation),
            page.id,
            q.snapshot.observation,
            execution,
            encodeNative(q),
            encodeNative(cut.covered),
            encodeRetainedWindow({ id: execution, start: started.start, ownRows: rows }),
          ],
        );
        if (receipt.rowCount !== 1) return m.unavailable('observation_lost');
      } else if (!nativePageReceipt && !page?.bookCut) {
        const finalJoined = await join(
          q,
          execution,
          m,
          context,
          restoringMixed ? 'mixed' : undefined,
          Boolean(page && mixed),
        );
        if (
          !isDeepStrictEqual(finalJoined.execution, { id: execution, start: started.start, ownRows: rows }) ||
          !isDeepStrictEqual(finalJoined.covered, cut.covered)
        )
          return m.unavailable('observation_lost');
      }
      if (!page) {
        const final = await observe(q, started.start, execution, m, context);
        if (!observationIsDisclosableFromUnknown(final)) return preparing();
        await physical(q, m, context);
      }
      m.cost.outputSlots += positions.length;
      m.check();
      const retainedWindow = { positions, examined: raw.length, exhausted };
      if (mixed)
        return {
          status: 'queried',
          queried: q,
          execution,
          start: started.start,
          result: {
            ...(plan.generation === undefined ? {} : { generation: plan.generation }),
            hits: positions.map((position) => raw[position] as DiscoveryEngineHit),
          },
          window: retainedWindow,
          cost: m.cost,
        };
      return {
        status: 'queried',
        queried: q,
        execution,
        start: started.start,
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
      // A standalone FINAL reconstructs its persisted cut and execution before examining it.
      const joined = await join(input.queried, input.execution, m, context, 'standalone');
      await physical(input.queried, m, context);
      const observation = await observe(input.queried, joined.execution?.start ?? null, input.execution, m, context);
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
    emptyIntent?: string,
    writerReceipt?: string,
  ): Promise<string> {
    const next = encodeWork(work);
    if (Buffer.byteLength(next) > 1048576) throw new ConsumerFailure('source_pending');
    const q = work.queried!;
    const saved = await repairSave.run(m.pool, {
      partition_no: work.registration.partition,
      observation: q.snapshot.observation,
      old_work: old,
      next_work: next,
      execution: work.execution!,
      settlement: encodeNative(state),
      previous: previous ?? '',
      ordinal: state.pages - 1,
      empty_intent: emptyIntent ?? '',
      writer_receipt: writerReceipt ?? '',
    });
    if (saved.length !== 1) throw new ConsumerFailure('source_pending');
    if (emptyIntent !== undefined || writerReceipt !== undefined) m.cost.resultWrites++;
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
      if (loaded.registration) {
        const result = await advanceCapture(work, encoded, m, context);
        if (
          config.discoveryPreparation === 'repair' &&
          (result.status === 'preparing' || result.status === 'captured')
        ) {
          if (work.materializing) owned.delete(work.materializing.snapshot.observation);
          if (work.queried) owned.delete(work.queried.snapshot.observation);
          if (result.status === 'preparing' && !m.enrollmentAdvanced && m.cost.frontierWrites === 0)
            return m.unavailable('source_pending');
        }
        return result.status === 'captured'
          ? { status: 'settled' as const, job: result.repair, cost: m.cost }
          : result.status === 'preparing'
            ? {
                status: 'progress' as const,
                job: result.repair,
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
      // Native page production and verification both reopen the original cut and
      // exact execution. Their initial repair-start and terminal settlement own
      // their respective joins too. A third join without an execution adds no evidence.
      const originalSubject = publication !== undefined && config.discoveryTarget === undefined;
      const nativePreparation =
        originalSubject ||
        (config.discoveryPreparation === 'repair' &&
          !!binding.settleMixed &&
          config.discoveryTarget !== undefined &&
          ownsNativePopulationPage?.(binding, config.source) === true);
      const nativeJoin = nativePreparation
        ? null
        : await joinNativePublicFilterRepair(binding, { queried: q }, context);
      if (!nativePreparation) {
        const joined = nativeJoin ? m.take(nativeJoin) : await join(q, undefined, m, context);
        if (joined.status !== 'joined') return m.unavailable('source_pending');
        if (!isDeepStrictEqual(joined.covered, work.bootstrap.covered)) return m.unavailable('observation_lost');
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
      if (nativePreparation && !isDeepStrictEqual(retained.covered, work.bootstrap.covered))
        return m.unavailable('observation_lost');
      const current = await repairCurrent.run(m.pool, {
        partition_no: work.registration.partition,
        observation: q.snapshot.observation,
        execution: work.execution,
      });
      if (!current) return m.unavailable('observation_lost');
      let previous = current.repair_settlement;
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
      const mixedPreparation =
        config.discoveryPreparation === 'repair' && 'representation' in retained.definition.capture;
      const repairCoverage = { capture: retained.definition.capture, subjectPublication, mixedPreparation };
      const progress = () => ({ status: 'progress' as const, job, cost: m.cost });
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
          remainingInputs >= nextScan.inputKeys &&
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
        let page = await repairPageSql.run(m.pool, keys);
        let verifiedIntent: RetainedRepairPage | undefined;
        let emptyIntent: string | undefined;
        let writerReceipt: string | undefined;
        const emptyPreparationProgress = (intent: RetainedRepairPage) =>
          (subjectPublication || config.discoveryPreparation === 'repair') &&
          !intent.complete &&
          !intent.repairs.length &&
          !intent.account &&
          !intent.subject &&
          !work.repairPage;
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
                ...((subjectPublication || mixedPreparation) && { homeLimit: PUBLIC_FILTER_REPAIR_HOME_LIMIT }),
                ...(subjectPublication && { compactSubjectCuts: true as const }),
              },
              context,
            ),
          );
          if (sourcePage.status !== 'progress' && sourcePage.status !== 'complete')
            return scanOnly ? progress() : m.unavailable('source_pending');
          // An actual owner successor resolves both nonempty items and the empty final step.
          // Source callbacks/brands/frontier equality do not certify its original retained window.
          const intent = await verifyPublicFilterRepairSourcePage(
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
          const body = encodeRepairIntent(intent);
          if (Buffer.byteLength(body) > 1048576) return m.unavailable('source_pending');
          if (emptyPreparationProgress(intent)) {
            // No physical dispatch occurs before the checkpoint. Persist its
            // exact verified input in the same commit as the observation CAS.
            emptyIntent = body;
            page = { intent: body };
          } else {
            const saved = await repairPageSave.run(m.pool, {
              ...keys,
              has_repairs: intent.repairs.length > 0 || intent.account !== undefined || intent.subject !== undefined,
              intent: body,
            });
            page = saved ?? (await repairPageSql.run(m.pool, keys));
            if (!page || page.intent !== body) return m.unavailable('source_pending');
          }
          verifiedIntent = intent;
        }
        const intent =
          verifiedIntent ??
          (await verifyPublicFilterRepairSourcePage(
            binding,
            request,
            decodeNative<RetainedRepairPage>(page.intent),
            context,
            charge,
            offerScan,
          ));
        // An empty preparation page advances only the open observation and exact execution CAS.
        // Reopen native custody and the physical target before dispatch or terminal closure.
        if (!emptyPreparationProgress(intent)) {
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
        // The retained page already names its complete projection. Stage that page and the
        // exact repair together before the writer. Its immutable receipt and the coupled
        // settlement CAS can then retire the last item, including on lost-response replay.
        const singleWriterPage = nativePreparation && !intent.account && !intent.subject &&
          intent.repairs.length === 1 && intent.repairs[0]!.projection.status === 'complete';
        if (work.repairPage) {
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
          if (!singleWriterPage) encoded = await save(work, encoded, false, m);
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
          writerReceipt = await applyRepairWriter(
            intent.subject,
            q,
            work.execution,
            state.pages,
            0,
            m,
            context,
            work.registration.partition,
            true,
          );
        }
        while (work.repairPage && work.repairPage.next < work.repairPage.repairs.length) {
          const repair = work.repair ?? work.repairPage.repairs[work.repairPage.next]!;
          const applied = await applyRepair(repair, work, state.pages, encoded, m, context, repairCoverage, singleWriterPage);
          encoded = applied.encoded;
          if (applied.receipt !== undefined) writerReceipt = applied.receipt;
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
        encoded = await saveRepair(work, encoded, state, previous, m, emptyIntent, writerReceipt);
        if (!subjectPublication && !complete && config.discoveryPreparation !== 'repair') return progress();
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
        const result = m.take(
          await binding.settleMixed(
            { bootstrap: work.bootstrap.id, queried: q, execution: work.execution },
            context,
            spent(),
          ),
        );
        if (result.status !== 'joined')
          return 'advanced' in result && result.advanced ? progress() : m.unavailable('source_pending');
        if (!isDeepStrictEqual(result.covered, work.bootstrap.covered) || result.execution?.id !== work.execution)
          return m.unavailable('observation_lost');
        return { status: 'settled' as const, job, cost: m.cost };
      }
      const original = { bootstrap: work.bootstrap.id, queried: q, execution: work.execution };
      // The native Source brackets its own receiver settlement with current Source reads.
      // Other bindings still require Search's independent physical guard.
      if (!nativeJoin) {
        const guarded = m.take(
          await withPublicFilterRepairAllowance(
            spent(),
            () => readPublicFilterRepairSettlement(config.pool, { queried: q, execution: original.execution }, context),
            m.maintenance,
          ),
        );
        if (guarded.status !== 'settled') return guarded.advanced ? progress() : m.unavailable('source_pending');
      } else if (advanced > 0) {
        return progress();
      }
      // Reserve the final population read and original lease release before funding the receiver.
      const allowance = spent();
      if (nativeJoin) {
        allowance.inputKeys += PUBLIC_FILTER_PREPARATION_INPUT_RESERVE;
        allowance.bytes += 32 * 1024;
      }
      let receiver: object | undefined;
      const settled = m.take(
        await withPublicFilterRepairAllowance(
          allowance,
          () => binding.settle(original, context, nativeJoin ? allowance : undefined),
          m.maintenance,
          nativeJoin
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
      if (settled.status !== 'joined') return settled.advanced ? progress() : m.unavailable('source_pending');
      if (nativeJoin && (!receiver || !('settlement' in settled) || settled.settlement !== receiver))
        return m.unavailable('observation_lost');
      if (!isDeepStrictEqual(settled.covered, work.bootstrap.covered) || settled.execution?.id !== work.execution)
        return m.unavailable('observation_lost');
      // settle verifies canonical Source receipts AND Search dispatch/copy/visibility, including FOREIGN work.
      // After native settlement a fresh population START checks current readiness.
      // A finished serving page has already returned its lease and cannot replay a public FINAL.
      const final = nativeJoin
        ? await observe(q, null, undefined, m, context)
        : await observe(q, settled.execution.start, work.execution, m, context);
      if (final.blocking.length || final.unacknowledged.length) return m.unavailable('source_pending');
      // Changed-since-start remains a disclosure barrier for the old execution in query/readStatus.
      // It does not undo genuinely completed repair; settled is only a maintenance diagnostic.
      return { status: 'settled' as const, job, cost: m.cost };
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
  async function mixedRepairWriter(q: PublicFilterQueriedObservation, m: Meter) {
    const origin = publicFilterSourceOrigin(config.source);
    const mixedTarget = /^(.*)discovery-g([1-9][0-9]*)$/.exec(target);
    if (!origin || !mixedTarget) throw new ConsumerFailure('source_pending');
    if (!config.registry) throw new ConsumerFailure('dependency_unavailable');
    // The repair guard opens and checks the physical mapping, UUID, allocation and write alias both
    // before dispatch and after the write. Bind its registry to the same native row here.
    const generation = Number(mixedTarget[2]);
    const prefix = mixedTarget[1]!;
    const row = (
      await m.sql<{ kinds: string[]; uuid: string; incarnation: string }>(
        `SELECT kinds,index_uuid AS uuid,incarnation::text FROM search.discovery_generation
         WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND
           (state IN ('ready','active') OR ($3 AND state IN ('populating','replaying','reconciling')))`,
        [prefix, generation, config.discoveryPreparation === 'repair'],
      )
    ).rows[0];
    if (!row?.uuid || row.uuid !== q.consumer.incarnation) throw new ConsumerFailure('incarnation_changed');
    if (!isDeepStrictEqual([...row.kinds].sort(), config.registry.entries.map((entry) => entry.kind).sort()))
      throw new ConsumerFailure('dependency_unavailable');
    const registry = await nativeDiscoveryRegistry(
      m.pool,
      origin.routeKey,
      createRatedSubjectSource(m.pool, origin.routeKey, config.creditSearch).source,
      { release: config.meaning.release },
    );
    return createDiscoveryRepairWriter({
      pool: m.pool,
      search: m.native,
      consumer: discoveryConsumer(prefix, generation),
      projection: createDiscoveryProjection({
        pool: m.pool,
        search: m.native,
        registry,
        listing: subjectListingSource(m.pool),
        target: { prefix, generation, uuid: row.uuid, incarnation: row.incarnation },
      }),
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
  async function applyRepairWriter(
    source: NonNullable<RetainedRepairPage['subject']>,
    q: PublicFilterQueriedObservation,
    execution: string,
    page: number,
    item: number,
    m: Meter,
    context: PublicFilterConsumerContext,
    registration: number,
    settleWithPage: boolean,
  ): Promise<string | undefined> {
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
    if (settleWithPage) return body;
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
    settleWithPage: boolean,
  ): Promise<{ encoded: string; receipt?: string }> {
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
    const staged = recovering && work.projectionSource !== null;
    if (!recovering) work.records.push(...projection.records);
    const dispatchable = projection.status === 'progress' || hasDispatchableRepairCoverage(work.records, coverage);
    // An incomplete matcher grant cannot dispatch a writer. A retry already has this exact
    // blocked projection and its original intent, so it does not need to rewrite the checkpoint.
    if (staged && !dispatchable) throw new ConsumerFailure('source_pending');
    work.projectionSource = repair.source;
    work.repair = structuredClone(repair);
    encoded = await save(work, encoded, false, m);
    if (projection.status === 'progress') {
      work.repair = null;
      work.repairPage!.next++;
      return { encoded: await save(work, encoded, false, m) };
    }
    if (!dispatchable) throw new ConsumerFailure('source_pending');
    const receipt = await applyRepairWriter(
      repair.source,
      q,
      work.execution!,
      page,
      work.repairPage!.next,
      m,
      context,
      work.registration.partition,
      settleWithPage,
    );
    work.repair = null;
    work.dispatch = null;
    work.records = [];
    work.projectionSource = null;
    work.repairPage!.next++;
    return receipt === undefined ? { encoded: await save(work, encoded, false, m) } : { encoded, receipt };
  }
  async function captureForPage(
    request: Readonly<{
      plan: PublicCanonicalCaptureInput;
      snapshot: 'pit' | 'prepared';
      predecessor?: PublicFilterConsumer;
    }>,
    incoming: PublicFilterConsumerContext,
  ): Promise<PublicFilterConsumerCapture> {
    const context = Object.freeze({ deadline: incoming.deadline });
    const page = newPage(context);
    if (request.predecessor) {
      if (
        request.snapshot !== 'prepared' ||
        'purpose' in request.plan ||
        'representation' in request.plan ||
        !request.plan.after
      )
        return page.m.unavailable('incarnation_changed');
      page.predecessor = request.predecessor;
    }
    const result = await capturePlan(request.plan, request.snapshot, context, page);
    // The public report must not alias the private meter that will fund query,
    // own rows, all refills and finalization. Recognition is one-shot and native.
    const reported = {
      ...result,
      ...(result.status === 'captured' && page.predecessor && { predecessor: page.predecessor }),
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
    queryDiscovery(q, context, refill) {
      return standalone(q, context, refill, true) as Promise<DiscoveryConsumerQuery>;
    },
    repairStep(job, context) {
      return track(context, () => repairStep(job, { deadline: context.deadline }));
    },
    readStatus(request, context) {
      return track(context, () => readStatus(request, { deadline: context.deadline }));
    },
    retireObservation(input, context, use) {
      const q = structuredClone(input);
      const lease = use && { ...use };
      return track(context, () => retireTerminal(q, context, lease));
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
        const results = await Promise.allSettled(
          [...owned.values()].map(async ({ queried, context, m }) => {
            // An explicit factory retirement owns cleanup after the serving request ends.
            // This deadline funds only exact native close, never a read or PIT renewal.
            const result = await custody.closeObservation(queried, config.search, retirement ?? context);
            m.add(result.cost);
            if (result.status === 'closed') owned.delete(queried.snapshot.observation);
            return result;
          }),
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
        const { result: original, writer } = await readWithPublicationWriterRepair(input.job, () =>
          readNativePublicFilterPublicationCompletion(binding, { job: input.job }, context, spent()),
        );
        m.add(original.cost);
        if ('publication' in original) {
          if (original.status === 'pending') {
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
          capture = await capturePlan(input.capture, 'prepared', context, undefined, input, m);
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
  ) {
    const retained = capture === undefined ? undefined : captures.get(capture);
    if (capture !== undefined) {
      if (!retained || retained.context.deadline !== incoming.deadline) throw new ConsumerFailure('observation_lost');
      captures.delete(capture);
    }
    const page = retained ?? newPage(Object.freeze({ deadline: incoming.deadline }));
    const context = page.context;
    let disposal: Promise<void> | undefined;
    let exhaustion: Promise<void> | undefined;
    let exhaustedTransferred = false;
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
    async function commitWindow<T>(body: () => Promise<T>) {
      const pending = page.pendingWindow;
      const result = await commitRole(page, async () => {
        await pending?.settle();
        return body();
      });
      if (pending) {
        page.tail = pending.execution;
        page.charged -= pending.unused;
        delete page.pendingWindow;
      }
      return result;
    }
    async function consumePrefix(execution: string, consumed: number) {
      await pageControl(
        page,
        'consume',
        page.queried!.snapshot.observation,
        page.id!,
        { points: 3, keys: 6, writes: 1 },
        () => [locatorHome(page.queried!.snapshot.observation), page.id, execution, consumed, encodeState(page.m.cost)],
      );
    }
    async function query(
      q: PublicFilterQueriedObservation,
      refill: PublicFilterConsumerRefill | undefined,
      mixed: boolean,
      settlement?: 'before-disclosure',
    ) {
      return run(async () => {
        if (page.finalPrefix || page.pendingWindow) throw new ConsumerFailure('observation_lost');
        const result = await queryPlan(q, context, refill, mixed, page, settlement);
        if (result.status !== 'queried') page.failed = true;
        return result;
      });
    }
    return {
      failure: (error: unknown) => failure(error, page.m),
      captureWitness: () => page.captureWitness,
      capture: (plan: PublicCanonicalCaptureInput, snapshot: 'pit' | 'prepared', reserveFirstWindow?: true) =>
        run(async () => {
          if (page.id !== null || page.queried !== null) throw new ConsumerFailure('observation_lost');
          if (reserveFirstWindow) page.reserveFirstWindow = true;
          const result = await capturePlan(plan, snapshot, context, page);
          if (result.status === 'captured') page.queried = result.queried;
          else page.failed = true;
          return result;
        }),
      query: (
        q: PublicFilterQueriedObservation,
        refill?: PublicFilterConsumerRefill,
        settlement?: 'before-disclosure',
      ) => query(q, refill, false, settlement) as Promise<PublicFilterConsumerQuery>,
      queryDiscovery: (
        q: PublicFilterQueriedObservation,
        refill?: PublicFilterConsumerRefill,
        settlement?: 'before-disclosure',
      ) => query(q, refill, true, settlement) as Promise<DiscoveryConsumerQuery>,
      consume: (execution: string, consumed: number, finalWindow = false) =>
        run(async () => {
          if (
            !page.id ||
            !page.queried ||
            (page.pendingWindow?.execution ?? page.tail) !== execution ||
            !Number.isSafeInteger(consumed) ||
            consumed < 0 ||
            consumed > 200
          )
            throw new ConsumerFailure('observation_lost');
          if (page.finalPrefix) throw new ConsumerFailure('observation_lost');
          if (finalWindow && canCommitRole(page)) page.finalPrefix = { execution, consumed };
          else if (page.pendingWindow) await commitWindow(() => consumePrefix(execution, consumed));
          else await consumePrefix(execution, consumed);
        }),
      finish: (releaseContinued = false, exhausted = false) =>
        run(async () => {
          const tail = page.pendingWindow?.execution ?? page.tail;
          if (!page.queried || !page.id || !page.start || !tail || page.rounds < 1)
            throw new ConsumerFailure('observation_lost');
          for (const finish of page.ownerFinals) await finish();
          // Last physical/copy check belongs before the CURRENT Source role. No
          // dependent native/owner work is allowed after that role succeeds.
          await physical(page.queried, page.m, context);
          let released = false;
          let notify: (() => void) | undefined;
          let closeTransfer: ((committed: boolean) => void) | undefined;
          try {
            await commitWindow(async () => {
              await pageControl(
                page,
                'seal',
                page.queried!.snapshot.observation,
                page.id!,
                page.finalPrefix ? { points: 3, keys: 6, writes: 1 } : { points: 1, keys: 2, writes: 1 },
                () => [
                  locatorHome(page.queried!.snapshot.observation),
                  page.id!,
                  page.finalPrefix?.execution ?? tail,
                  context.deadline,
                  encodeState(page.m.cost),
                  page.finalPrefix?.consumed ?? null,
                ],
              );
              const final = await observe(page.queried!, page.start, tail, page.m, context, page);
              if (!observationIsDisclosableFromUnknown(final)) throw new ConsumerFailure('source_pending');
              if (
                exhausted &&
                !releaseContinued &&
                page.queried!.snapshot.kind === 'pit' &&
                page.roleClient &&
                page.use &&
                config.prepareExhausted
              ) {
                const q = page.queried!;
                const before = { ...page.m.cost };
                const funded = page.m.fundedStatements;
                try {
                  closeTransfer = await config.prepareExhausted(
                    q,
                    context,
                    page.use,
                    (cleanup) => closeExact(q, cleanup, true),
                    (text, values) =>
                      pageSql<{ id: string; deferred: boolean }>(
                        page,
                        { points: 10, keys: 23, writes: 4 },
                        text,
                        () => values,
                      ),
                  );
                } catch (error) {
                  // A page with no remaining allowance still uses normal post-FINAL cleanup.
                  // Once submitted, a failed close statement must roll back the whole transaction.
                  if (
                    !(error instanceof ConsumerFailure && error.reason === 'source_pending') ||
                    page.m.fundedStatements !== funded
                  )
                    throw error;
                  Object.assign(page.m.cost, before);
                }
              } else if (releaseContinued && page.roleClient && page.use) {
                // The signed continuation and response were constructed before FINAL.
                // Release only this reader. The immutable observation belongs to its cursor.
                await releaseUse(page.use, context, page.m, {
                  client: page.roleClient,
                  afterCommit: (wake) => {
                    notify = wake;
                  },
                });
                released = true;
              }
              page.m.check();
            });
          } catch (error) {
            closeTransfer?.(false);
            throw error;
          }
          if (closeTransfer) {
            exhaustedTransferred = true;
            page.use = null;
            owned.delete(page.queried.snapshot.observation);
            closeTransfer(true);
          }
          if (released) {
            page.use = null;
            notify?.();
          }
          page.finished = true;
        }),
      closeExhausted() {
        if (page.busy || !page.finished || !page.queried)
          return Promise.reject(new ConsumerFailure('observation_lost'));
        if (exhaustion) return exhaustion;
        if (exhaustedTransferred) {
          page.disposed = true;
          return (exhaustion = disposal = Promise.resolve());
        }
        const q = page.queried;
        if (disposal) return (exhaustion = disposal.then(() => closeExact(q, context, true)));
        page.disposed = true;
        const use = page.use;
        page.use = null;
        return (exhaustion = disposal =
          (async () => {
            try {
              await retireTerminal(q, context, use ?? undefined, page.m);
            } catch (error) {
              if (use) await releaseUse(use, context, page.m);
              throw error;
            }
          })());
      },
      dispose() {
        if (page.busy) return Promise.reject(new ConsumerFailure('observation_lost'));
        if (disposal) return disposal;
        page.disposed = true;
        return (disposal = (async () => {
          try {
            if (!page.finished && page.id) {
              // Preserve the paid original whenever a known result is abandoned before FINAL,
              // including a rolled-back final transaction. An uncertain dispatch is never refunded.
              if (page.pendingWindow) await commitWindow(async () => {}).catch(() => {});
              // A lost result retains pending and every attempted child. Cleanup
              // never clears an uncertain dispatch, extends time or grants coverage.
              await pageSql(
                page,
                { points: 1, keys: 2, writes: 1 },
                `UPDATE search.public_filter_coverage_page SET state='failed',revision=revision+1,work=$3
             WHERE (partition_no,id)=($1,$2) AND state IN ('planned','open','sealed') RETURNING id`,
                () => [locatorHome(page.queried!.snapshot.observation), page.id, encodeState(page.m.cost)],
              );
            }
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
  return operations;
};
