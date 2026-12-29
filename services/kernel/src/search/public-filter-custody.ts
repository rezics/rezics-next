import { digest, publicFilterRegistrationIdentity } from './public-filter-registration.ts';
import { routeOf } from '../route/route.ts';
import { FACET_PREPARATION_LIFETIME_MS } from './facet-discovery-native.ts';
import {
  hasStatementHitFilter,
  isPreparedTypeFacet,
  isTypeFacetCapture,
} from './public-filter-capture-dependencies.ts';
import { bookBindingStep, bookCostShare, type BindingStep } from '../request/book-binding-steps.ts';
import {
  DISCOVERY_BOOK_RANK_CUT_KEYS,
  DISCOVERY_BOOK_RANK_OPEN_HISTORY_KEYS,
  DISCOVERY_BOOK_RANK_SCOPED_KEYS,
  type RankedBookPitOwner,
} from '../semantic/contract/book-rank.ts';
import { lockPublicationAdmission, readPublicationFence } from './publication-admission.ts';
import {
  encode,
  decode,
  copyCustodyInput,
  encodeRetainedWindow,
  requireValue,
  tree,
  treeByteLength,
} from './public-filter-codec.ts';
import { encodeGenerationPublicationQueried } from './generation-publication-pin.ts';
import { hasExactPublicFilterMeaning, nativePublicFilterMeaning } from './public-filter-meaning.ts';
import { canonicalDiscoveryCatalogue, publicFilterCatalogue } from './discovery-catalogue.ts';
import { verifyPublicFilterRepairSourcePage, PublicFilterRepairSourceError } from './public-filter-custody-source.ts';
import {
  BOOK_COMPARISON_BYTES,
  BOOK_COMPARISON_LIMIT,
  bookComparisonDigest,
  originalBookPage,
  originalBookTarget,
  reopenOriginalBook,
  reopenOriginalBooks,
  type ComparedBook,
} from './existing-book-repair.ts';
import { readRepairWinnerCheckpointDigest } from './public-filter-repair-checkpoint.ts';
import { hasNativePublicFilterRepair, withNativePublicFilterRepairReadBatch } from './native-bindings.ts';
import repairTransaction from './public-filter-custody-repair-transaction.sql';
import repairFinish from './public-filter-custody-repair-finish.sql';
import repairWriters from './public-filter-custody-repair-writers.sql';
import repairGate from './public-filter-custody-repair-gate.sql';
import repairOwner from './public-filter-custody-repair-owner.sql';
import repairTarget from './public-filter-custody-repair-target.sql';
import repairRegistration from './public-filter-custody-repair-registration.sql';
import repairEffects from './public-filter-custody-repair-effects.sql';
import repairPage from './public-filter-custody-repair-page.sql';
import repairEffect from './public-filter-custody-repair-effect.sql';
import repairPages from './public-filter-custody-repair-pages.sql';
import repairState from './public-filter-custody-repair-state.sql';
import facetMarker from './public-filter-facet-marker.sql';
import facetReceipt from './public-filter-facet-receipt.sql';
import openLiteral from './public-filter-literal-open.sql';
import appendLiteral from './public-filter-literal-append.sql';
import readLiteral from './public-filter-literal-read.sql';
import literalDelivery from './subject-literal-delivery.sql';
import dueLiterals from './public-filter-literal-due.sql';
import fenceLiteral from './public-filter-literal-fence.sql';
import removeLiteral from './public-filter-literal-remove.sql';
import { literalAdvance, literalBinding, literalHits, literalPosition, literalSeek } from './public-filter-scored.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import {
  readSearchRepairWinner,
  retainedSubjectRepairWriterWinner,
  retainedRepairWriterWinner,
  verifyDiscoveryRepairWinners,
  readPublicFilterRepairPhysicalTarget,
  repairWriterPosition,
  validatePublicFilterRepairWriterEvidence,
  isDiscoveryRepairWriterReceipt,
  type PublicFilterRepairWriterReceipt,
  inspectSearchRepairWriter,
  type SupersededSearchRepair,
} from './writer-guard.ts';
import { subjectPartition } from './source.ts';
import { validateRefreshResponse } from './write-actions.ts';
import { admitFilter, walkFilter } from '@rezics/filter';
import releaseExists from '../semantic/definitions-exists.sql';
import compositeReference from '../semantic/composite-read.sql';
import { discardConnection, withConnection, withoutQueryAccounting } from '../database/pool.ts';
import { withBoundedReadLifetime, type NativeReadQueryConfig } from '../database/bounded-read-lifetime.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import dueDiscoveryWindows from './discovery-window-due.sql';
import removeDiscoveryWindow from './discovery-window-remove.sql';
import { transactionQueries } from '../database/transaction-queries.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { compileDiscoveryConsumerCapture } from './discovery-filter.ts';
import { compileFilter } from './filter.ts';
import { compileText } from './text.ts';
import { validatePublicSuggestionInput } from './public-suggestion-input.ts';
import { bookTargetBinding } from './book-page-controls.ts';
import { stockBookRankReferenceClose } from './stock-book-rank-window.ts';
import { publicFilterRoleClient } from './public-filter-coverage-page.ts';
import { discoveryIndexName, discoveryPhysicalTargetMatches } from './indices.ts';
import {
  INDEX_UUID_QUERY,
  createOpenSearch,
  OpenSearchError,
  SearchUnavailableError,
  type OpenSearch,
} from './opensearch.ts';
import { completePhysicalShards, type PhysicalPitStats } from './physical-pit.ts';
import type { PublicFilterCost, SourceBindingRepairSettlementRequest } from '../semantic/index.ts';
import { assertRetainedPitDeletions } from './erasure-pit.ts';
import { drainHomeOrderReads, homeOrderObservation, homeOrderTaskInventoryDrained } from './home-order-lock.ts';
import type { PublicFilterConsumer, PublicFilterDependencyKey } from '../semantic/index.ts';
import type {
  PublicCanonicalCaptureInput,
  PublicFilterConsumerContext,
  PublicFilterQueriedObservation,
} from './public-filter-consumer-contract.ts';
import type {
  PublicFilterRepairSettlementResult,
  NativePublicFilterRepairSettlement,
  RetainedRepairSettlement,
  RetainedRepairPage,
  PublicFilterRepairSourceBinding,
  AssetClose,
  CustodyCost,
  CustodyPreparationFrontier,
  CustodyDefinition,
  CustodyExecution,
  CustodyFailure,
  CustodyFound,
  CustodyRead,
  CustodyRetainedDefinition,
  CustodyReleaseReference,
  CustodyRegistration,
  CustodyUse,
  PublicFilterCustody,
} from './public-filter-custody-contract.ts';
import {
  insertSegmentRows,
  readSegmentReplay,
  readSegmentWindow,
  retireSegmentRows,
  type PublicFilterPreparationSegmentKey,
} from './public-filter-preparation-segment.ts';

import {
  enrollDiscoveryReader,
  lockDiscoveryReader,
  reserveDiscoveryReader,
  stopDiscoveryReader,
  transferDiscoveryReader,
} from './discovery-reader-lease.ts';

const retainServing = {
  name: 'search_retain_serving_pit_v7',
  text: 'SELECT * FROM search.retain_serving_filter_pits($1,$2,$3)',
};
const readSql = readFileSync(new URL('./public-filter-custody-read.sql', import.meta.url), 'utf8');
const bookRankCutColumn = ',search.discovery_book_rank_copy_cut(t.physical_target,t.incarnation) AS book_rank_copy_cut';
// Four revision lanes, two pending indexes, generation, restore and store identity.
// Process-local hints span factories (and wrapped pools). No hint can establish durable drain.
const drainWaiters = new Map<string, Set<() => void>>();
function drainSignal(observation: string) {
  let signalled = false;
  let resume: (() => void) | undefined;
  const wake = () => {
    signalled = true;
    resume?.();
  };
  const waiters = drainWaiters.get(observation) ?? new Set<() => void>();
  waiters.add(wake);
  drainWaiters.set(observation, waiters);
  return {
    async wait(until: number) {
      if (signalled) {
        signalled = false;
        return;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          new Promise<void>((resolve) => {
            resume = resolve;
          }),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, Math.max(0, until - Date.now()));
          }),
        ]);
      } finally {
        clearTimeout(timer);
        resume = undefined;
        signalled = false;
      }
    },
    dispose() {
      waiters.delete(wake);
      if (!waiters.size) drainWaiters.delete(observation);
    },
  };
}
/** Internal durable native encoding; never constructs a settlement or Source proof. */
export {
  encode as encodePublicFilterNativeState,
  decode as decodePublicFilterNativeState,
} from './public-filter-codec.ts';

function validText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 65536 && !value.includes('\0');
}
function text(value: unknown): asserts value is string {
  requireValue(validText(value));
}
function home(value: number) {
  requireValue(Number.isInteger(value) && value >= 0 && value < 4096);
  return value;
}
function partition(observation: string) {
  text(observation);
  requireValue(/^(0|[1-9][0-9]{0,3}):[0-9a-f-]{36}$/.test(observation));
  return home(Number(observation.split(':')[0]));
}
function registration(value: CustodyRegistration) {
  home(value.partition);
  requireValue(/^[0-9a-f]{64}$/.test(value.id));
}
function lifetime(value: number) {
  requireValue(Number.isInteger(value) && value >= 1 && value <= 300_000);
}
function rows(value: CustodyExecution['ownRows']) {
  requireValue(Array.isArray(value) && value.length <= 1000);
  for (const row of value) {
    text(row.original);
    text(row.terminal);
  }
}
function queried(value: PublicFilterQueriedObservation) {
  publicFilterCatalogue(value.consumer);
  partition(value.snapshot.observation);
  for (const key of ['physicalTarget', 'incarnation', 'consumerGeneration', 'projectionGeneration'] as const)
    text(value.consumer[key]);
  if (value.snapshot.kind === 'pit') text(value.snapshot.pit);
  else {
    requireValue(
      value.snapshot.kind === 'prepared' &&
        typeof value.snapshot.generation === 'bigint' &&
        value.snapshot.generation > 0n,
    );
    text(value.snapshot.build);
  }
}
function cost(): CustodyCost {
  return {
    statements: 0,
    rows: 0,
    bytes: 0,
    engineRequests: 0,
    inputKeys: 0,
    candidates: 0,
    accessPoints: 0,
    dependencyPoints: 0,
    engineSearches: 0,
    engineIteratorSteps: 0,
    outputSlots: 0,
    resultWrites: 0,
    frontierWrites: 0,
  };
}
type Meter = { -readonly [K in keyof CustodyCost]: CustodyCost[K] };
type Queryable = Pick<Pool, 'query'>;
const lifetimes = new WeakMap<Meter, Readonly<{ pool: Pool; context: PublicFilterConsumerContext }>>();
const queryCompletion = new AsyncLocalStorage<(result: QueryResult) => void>();

function requestContext(context: PublicFilterConsumerContext): PublicFilterConsumerContext {
  requireValue(Number.isFinite(context.deadline));
  return Object.freeze({
    deadline: Math.min(context.deadline, deadlineFor(Math.max(1, context.deadline - Date.now()))),
  });
}

function operationCost(pool: Pool, context: PublicFilterConsumerContext): Meter {
  const meter = cost();
  lifetimes.set(meter, { pool, context });
  return meter;
}

/** Keep the original Pool's checkout/release custody, including a checkout arriving after expiry. */
function connection<T>(meter: Meter, work: (client: PoolClient) => Promise<T>, unfinished?: () => boolean): Promise<T> {
  const { pool, context } = lifetimes.get(meter)!;
  let physical: PoolClient | undefined;
  return withBoundedReadLifetime(
    (bounded) =>
      withoutQueryAccounting(() =>
        withConnection(pool, async (raw) => {
          physical = raw;
          const observed = Object.create(raw) as PoolClient;
          observed.query = ((query: NativeReadQueryConfig) => {
            const complete = queryCompletion.getStore();
            // Observe the physical reply even when its caller has already expired.
            return raw.query(query).then((result) => {
              complete?.(result);
              return result;
            });
          }) as PoolClient['query'];
          try {
            return await bounded(observed);
          } finally {
            if (unfinished?.()) discardConnection(raw, new Failure('owner_unavailable'));
          }
        }),
      ),
    (_client, error) => discardConnection(physical!, error),
    context.deadline,
    work,
    {
      deadlineError: () => new Failure('deadline'),
      mapError: (error) => (Date.now() >= context.deadline ? new Failure('deadline') : error),
      isUncertainSettledQueryError: () => true,
    },
  );
}

async function transaction<T>(
  meter: Meter,
  work: (client: PoolClient) => Promise<T>,
  begin = 'BEGIN',
  admit?: () => void,
): Promise<T> {
  const { context } = lifetimes.get(meter)!;
  let unfinished = false;
  let client: PoolClient | undefined;
  let cleanup: Promise<void> | undefined;
  const rollback = () =>
    (cleanup ??= sql(client!, meter, 'ROLLBACK').then((result) => {
      if (result.command !== 'ROLLBACK') throw new Failure('owner_unavailable');
      unfinished = false;
    }));
  try {
    return await connection(
      meter,
      async (bounded) => {
        client = bounded;
        try {
          admit?.();
          unfinished = true;
          const started = await sql(client, meter, begin);
          if (started.command !== 'BEGIN') throw new Failure('owner_unavailable');
          admit?.();
          const value = await work(client);
          admit?.();
          const committed = await sql(client, meter, 'COMMIT');
          if (committed.command !== 'COMMIT') throw new Failure('owner_unavailable');
          unfinished = false;
          admit?.();
          return value;
        } catch (error) {
          // Cleanup spends the same meter and deadline, even after allowance exhaustion.
          if (unfinished && Date.now() < context.deadline) await rollback().catch(() => {});
          throw error;
        }
      },
      () => unfinished,
    );
  } catch (error) {
    // Expiry can precede the callback's catch. Only join cleanup already started
    // within the request; physical retirement never waits for a late owner callback.
    if (cleanup) await cleanup.catch(() => {});
    throw error;
  }
}

class Failure extends Error {
  constructor(readonly reason: CustodyFailure['reason']) {
    super(reason);
  }
}
function check(context: PublicFilterConsumerContext) {
  requireValue(Number.isFinite(context.deadline));
  if (context.deadline <= Date.now()) throw new Failure('deadline');
}
function failure(error: unknown, meter: CustodyCost): CustodyFailure {
  if (error instanceof TypeError) throw error;
  const reason =
    error instanceof Failure || error instanceof PublicFilterRepairSourceError
      ? error.reason
      : error instanceof OpenSearchError && error.status === 404
        ? 'observation_lost'
        : 'owner_unavailable';
  return {
    status: reason === 'deadline' || reason === 'owner_unavailable' ? 'unavailable' : 'unready',
    reason,
    cost: meter,
  };
}
async function sql(
  db: Queryable,
  meter: Meter,
  statement: string | NativeReadQueryConfig,
  values: unknown[] = typeof statement === 'string' ? [] : (statement.values ?? []),
  native?: Readonly<{ points: number; keys: number; writes: number }>,
): Promise<QueryResult> {
  const query = typeof statement === 'string' ? statement : statement.text;
  meter.statements++;
  meter.inputKeys += native?.keys ?? values.length;
  if (native) {
    meter.dependencyPoints += native.points;
    meter.rows += native.points;
    meter.resultWrites += native.writes;
  }
  meter.bytes += Buffer.byteLength(query) + treeByteLength(values);
  const complete = (result: QueryResult) => {
    if (!native) meter.rows += result.rowCount ?? 0;
    meter.bytes += treeByteLength(result.rows);
    if (!native && /\b(INSERT|UPDATE|DELETE)\b/.test(query)) meter.resultWrites += result.rowCount ?? 0;
  };
  const dispatch = (client: Queryable) =>
    queryCompletion.run(complete, () =>
      typeof statement === 'string' ? client.query(query, values) : client.query({ ...statement, values }),
    );
  return db === lifetimes.get(meter)!.pool ? connection(meter, dispatch) : dispatch(db);
}
function isReleaseReference(
  release: CustodyRetainedDefinition['meaning']['release'],
): release is CustodyReleaseReference {
  return 'authority' in release && release.authority === 'semantic.readRelease';
}
function meteredQueries(connection: Queryable, meter: Meter): Queryable {
  // Preserve the text-row codec on the metered pool and its transaction clients.
  return {
    query: ((query: NativeReadQueryConfig) => sql(connection, meter, query)) as PoolClient['query'],
  };
}
async function hasReleaseAuthority(pool: Queryable, meter: Meter, digest: string) {
  const db = meteredQueries(pool, meter);
  return Boolean(
    (await nativeSourceQuery(db, releaseExists, { route: 0, digest })) ||
    (await nativeSourceQuery(db, compositeReference, { digest })),
  );
}
async function requireReleaseAuthority(pool: Queryable, meter: Meter, digest: string) {
  if (!(await hasReleaseAuthority(pool, meter, digest))) throw new Failure('definition_missing');
}
function encodeEmbeddedDefinition(definition: CustodyDefinition<PublicCanonicalCaptureInput>) {
  const embedded = encode({ digest: digest(definition), data: definition });
  return Buffer.byteLength(embedded) <= 1_048_576 ? embedded : null;
}
function storedDefinition(definition: CustodyDefinition<PublicCanonicalCaptureInput>, installed: boolean) {
  if (installed) return encodeInstalledDefinition(definition);
  const embedded = encodeEmbeddedDefinition(definition);
  if (!embedded) throw new Failure('definition_missing');
  return embedded;
}
function encodeInstalledDefinition(definition: CustodyDefinition<PublicCanonicalCaptureInput>) {
  // Installed releases share the same immutable owner reference at every size.
  const retained: CustodyRetainedDefinition = {
    ...definition,
    meaning: {
      digest: definition.meaning.digest,
      release: { authority: 'semantic.readRelease', digest: definition.meaning.digest },
    },
  };
  const encoded = encode({ digest: digest(retained), data: retained });
  requireValue(Buffer.byteLength(encoded) <= 1_048_576);
  return encoded;
}
function bookWithdrawalPlacementHint(target: string, incarnation: string, release: string): string {
  return `CASE WHEN EXISTS (
    SELECT 1 FROM search.discovery_book_view b
    JOIN search.public_filter_registration parent ON (parent.partition_no,parent.id)=(0,b.registration)
      AND parent.state='active' AND parent.physical_target=${target}
      AND parent.coverage_generation=b.withdrawal_generation
    WHERE b.prefix=regexp_replace(${target},'discovery-g[1-9][0-9]*$','')
      AND b.prefix||'discovery-g'||b.generation::text=${target} AND b.index_uuid=${incarnation}
      AND b.release_digest=${release} AND b.settled_withdrawal IS NOT NULL
  ) THEN (SELECT ready FROM core.partition_coverage WHERE singleton) END`;
}
async function engine<T>(
  search: OpenSearch,
  meter: Meter,
  context: PublicFilterConsumerContext,
  method: Parameters<OpenSearch['request']>[0],
  path: string,
  body?: unknown,
  options?: { onDispatch?: () => void; query?: Record<string, string>; requireOk?: true },
) {
  check(context);
  meter.engineRequests++;
  meter.bytes += Buffer.byteLength(path) + treeByteLength(body);
  if (options?.query) meter.bytes += 1 + Buffer.byteLength(new URLSearchParams(options.query).toString());
  if (path.endsWith('/_search')) meter.engineSearches++;
  options?.onDispatch?.();
  const response = await search.request<T>(method, path, body, {
    ...(options?.query && { query: options.query }),
    timeoutMs: Math.max(1, context.deadline - Date.now()),
  });
  meter.bytes += treeByteLength(response.body);
  if (options?.requireOk && response.status !== 200) throw new SearchUnavailableError();
  if (path.endsWith('/_search'))
    meter.engineIteratorSteps += (response.body as { _shards: { total: number } })._shards.total;
  return response.body;
}
async function native(
  search: OpenSearch,
  meter: Meter,
  context: PublicFilterConsumerContext,
  target: string,
): Promise<string> {
  requireValue(/^[a-z0-9][a-z0-9_-]{0,254}$/.test(target));
  const metadata = await engine<Record<string, { settings?: { index?: { uuid?: unknown } } }> | null>(
    search,
    meter,
    context,
    'GET',
    `/${target}/_settings`,
    undefined,
    { query: INDEX_UUID_QUERY },
  );
  const uuid = metadata?.[target]?.settings?.index?.uuid;
  if (!metadata || Object.keys(metadata).length !== 1 || typeof uuid !== 'string' || !uuid)
    throw new Failure('binding_mismatch');
  return uuid;
}
function validateDefinition(definition: CustodyDefinition<PublicCanonicalCaptureInput>) {
  home(definition.source.partition);
  requireValue(Number.isInteger(definition.source.epoch) && definition.source.epoch > 0);
  text(definition.source.id);
  text(definition.source.configuration);
  text(definition.readDefinition);
  requireValue(hasExactPublicFilterMeaning(definition.meaning));
  const input = definition.capture;
  requireValue(Object.hasOwn(input, 'filterDocument') && Object.hasOwn(input, 'text'));
  if ('typeFacet' in input)
    requireValue(isTypeFacetCapture(input) && definition.dependencyKeys.some((key) => key.kind === 'type'));
  if ('purpose' in input) {
    validatePublicSuggestionInput(input);
    // Source resolves complete prefix/order/name dependencies; custody does not invent callback keys.
    return;
  }
  if ('representation' in input) {
    const compiled = compileDiscoveryConsumerCapture(input, definition.meaning, undefined);
    for (const key of compiled.dependencyKeys)
      requireValue(definition.dependencyKeys.some((entry) => encode(entry) === encode(key)));
    return;
  }
  requireValue(Number.isInteger(input.size) && input.size >= 1 && input.size <= 200);
  requireValue(['id', 'name', 'relevance', 'collections', 'rating'].includes(input.sort));
  if (input.filterDocument) {
    for (const node of walkFilter(input.filterDocument)) requireValue(!('owner' in node) && !('saved' in node));
    admitFilter(input.filterDocument, definition.meaning.release);
  }
  const filter = input.filterDocument
    ? compileFilter(input.filterDocument, { prefix: 'f', relationOverflow: true })
    : undefined;
  const compiledText = input.text ? compileText(input.text, { field: 'search_text', prefix: 't' }) : undefined;
  const properties = [
    ...new Set(
      filter?.leaves.flatMap((leaf) =>
        leaf.facet === 'statement' ? [leaf.property, ...(leaf.qualifiers?.map((q) => q.property) ?? [])] : [],
      ),
    ),
  ];
  const keys: PublicFilterDependencyKey[] = [{ kind: 'order', order: input.sort }];
  if (filter?.leaves.some((leaf) => leaf.facet === 'type')) keys.push({ kind: 'type' });
  keys.push(...properties.map((property) => ({ kind: 'property' as const, property })));
  // Source owns additional implicit text/order keys. Every compiler leaf must be retained, including NOT.
  for (const key of keys) requireValue(definition.dependencyKeys.some((entry) => encode(entry) === encode(key)));
  for (const [key, derived] of Object.entries({
    filter: filter?.query,
    query: compiledText?.query,
    boost: compiledText?.leaves
      .filter((leaf) => !leaf.negated)
      .map((leaf) => leaf.value)
      .join(' '),
  })) {
    if (Object.hasOwn(input, key)) requireValue(encode(input[key as keyof typeof input]) === encode(derived));
  }
  if (Object.hasOwn(input, 'overflowProperties')) {
    const actual = input.overflowProperties;
    const required = filter
      ? [...new Set(filter.leaves.flatMap((leaf) => (leaf.facet === 'statement' ? [leaf.property] : [])))]
      : [];
    requireValue(
      Array.isArray(actual) &&
        actual.every((property) => typeof property === 'string') &&
        required.every((property) => actual.includes(property)),
    );
  }
}
async function read(
  pool: Queryable,
  request: CustodyRead,
  context: PublicFilterConsumerContext,
  meter: Meter,
  verifiedDefinition?: CustodyRetainedDefinition,
): Promise<CustodyFound> {
  check(context);
  queried(request.queried);
  const execution = request.execution;
  if (execution !== undefined) text(execution);
  const q = request.queried;
  const result = await sql(pool, meter, readSql, [
    partition(q.snapshot.observation),
    q.snapshot.observation,
    encode(q),
    q.consumer.incarnation,
    Date.now(),
    execution ?? null,
    repairBootstrap(q),
  ]);
  const row = result.rows[0];
  check(context);
  if (!row) throw new Failure('observation_lost');
  if (row.failure) throw new Failure(row.failure);
  return {
    status: 'found',
    definition: await retainedDefinition(pool, context, meter, row.definition, verifiedDefinition),
    queried: decode(row.queried),
    covered: decode(row.covered),
    execution: execution === undefined ? null : decode(row.execution),
    cost: meter,
  };
}

async function retainedDefinition(
  pool: Queryable,
  context: PublicFilterConsumerContext,
  meter: Meter,
  encoded: string,
  verifiedDefinition?: CustodyRetainedDefinition,
) {
  const definition = decode<{ digest: string; data: CustodyRetainedDefinition }>(encoded);
  requireValue(definition.digest === digest(definition.data));
  if (isReleaseReference(definition.data.meaning.release)) {
    requireValue(definition.data.meaning.release.digest === definition.data.meaning.digest);
    if (verifiedDefinition !== undefined && !isDeepStrictEqual(verifiedDefinition, definition.data))
      throw new Failure('binding_mismatch');
    if (verifiedDefinition === undefined) await requireReleaseAuthority(pool, meter, definition.data.meaning.digest);
    check(context);
  }
  return definition.data;
}

export async function readLiteralDelivery(
  pool: Pool,
  request: Readonly<{ queried: PublicFilterQueriedObservation; registration: string }>,
  context: PublicFilterConsumerContext,
): Promise<CustodyFound | CustodyFailure> {
  context = requestContext(context);
  const meter = operationCost(pool, context);
  try {
    check(context);
    const q = request.queried;
    queried(q);
    const { snapshot, consumer } = q;
    if (snapshot.kind !== 'prepared' || snapshot.generation !== 1n || partition(snapshot.observation) !== 0)
      throw new Failure('binding_mismatch');
    registration({ partition: 0, id: request.registration });
    const values = nativeQueryValues(literalDelivery, {
      observation: snapshot.observation,
      queried: encode(q),
      covered: encode({ observation: snapshot.build }),
      build: snapshot.build,
      registration: request.registration,
      target: consumer.physicalTarget,
      consumer: encode(consumer),
      incarnation: consumer.incarnation,
    });
    const result = await sql(pool, meter, literalDelivery.sql, values, { points: 4, keys: 10, writes: 0 });
    check(context);
    const row = result.rows[0];
    if (!row || result.rows.length !== 1 || !(Number(row.expires_at) > Date.now()))
      throw new Failure('observation_lost');
    literalPosition(row.source_cursor);
    return {
      status: 'found',
      definition: await retainedDefinition(pool, context, meter, row.definition),
      queried: decode(row.queried),
      covered: decode(row.covered),
      execution: null,
      cost: meter,
    };
  } catch (error) {
    if (error instanceof TypeError) return failure(new Failure('binding_mismatch'), meter);
    return failure(error, meter);
  }
}

function preparationKey(
  registration: CustodyRegistration,
  build: string,
  generation: bigint,
): PublicFilterPreparationSegmentKey {
  return { partition: registration.partition, registration: registration.id, build, generation };
}

function preparationFrontier(
  row:
    | {
        segment_state: CustodyPreparationFrontier['state'];
        raw_count: number;
        output_count: number;
        source_cursor: string | null;
        raw_exhausted: boolean;
        literal_rank?: boolean;
        population_job?: string | null;
        population_verified?: boolean;
      }
    | undefined,
): CustodyPreparationFrontier {
  if (!row) return { state: 'missing', rawCount: 0, outputCount: 0, after: undefined, rawExhausted: false };
  return {
    state: row.segment_state,
    rawCount: row.raw_count,
    outputCount: row.output_count,
    after:
      row.source_cursor === null
        ? undefined
        : row.literal_rank
          ? literalPosition(row.source_cursor)
          : decode(row.source_cursor),
    rawExhausted: row.raw_exhausted,
    ...(row.literal_rank ? { literal: true as const } : {}),
    ...(row.population_job ? { populationVerified: row.population_verified === true } : {}),
  };
}

function preparationCursor(value: readonly (string | number | null)[] | undefined) {
  return value === undefined ? null : encode(value);
}

export async function readPublicFilterConsumerCustody(
  pool: Pool,
  request: CustodyRead,
  context: PublicFilterConsumerContext,
): Promise<CustodyFound | CustodyFailure> {
  context = requestContext(context);
  const meter = operationCost(pool, context);
  try {
    return await read(pool, request, context, meter);
  } catch (error) {
    return failure(error, meter);
  }
}

// Constructor routing only, analogous to publicFilterSourceOrigin. No receipt, positive result,
// settlement or retained state is cached here. Recovery must install the real owner binding again.
const repairSources = new WeakMap<Pool, PublicFilterRepairSourceBinding>();
type ReceiverSettlement = (
  pool: Pool,
  result: Extract<PublicFilterRepairSettlementResult, { status: 'settled' }>,
) => void;
const repairAllowance = new AsyncLocalStorage<
  Readonly<{ spent: CustodyCost; maintenance: boolean; receiver: ReceiverSettlement | undefined }>
>();
const discoveryRepair = new AsyncLocalStorage<{ observation: string; target: string; bootstrap: string }>();

/** Background repair retains an adopted cut as evidence after its serving PIT expires. */
export function withDiscoveryRepairCustody<T>(q: PublicFilterQueriedObservation, bootstrap: string, work: () => T): T {
  return discoveryRepair.run(
    { observation: q.snapshot.observation, target: q.consumer.physicalTarget, bootstrap },
    work,
  );
}

function repairBootstrap(q: PublicFilterQueriedObservation): string | null {
  const repair = discoveryRepair.getStore();
  return q.snapshot.kind === 'pit' &&
    repair?.observation === q.snapshot.observation &&
    repair.target === q.consumer.physicalTarget &&
    /discovery-g[1-9][0-9]*$/.test(repair.target)
    ? repair.bootstrap
    : null;
}

/** Keep all reader phases within the calling consumer's already-spent allowance. */
export function withPublicFilterRepairAllowance<T>(
  spent: CustodyCost,
  work: () => Promise<T>,
  maintenance = false,
  receiver = repairAllowance.getStore()?.receiver,
): Promise<T> {
  return repairAllowance.run({ spent: { ...spent }, maintenance, receiver }, work);
}

// Only the generation's maintenance call can receive a repair candidate from this read.
// The candidate is invocation-local and never a successful settlement.
export type ComparedBookRepair = Readonly<{ ordinal: number; item: number; digest: string }>;
type PublicationRepair = { job: string; writer?: SupersededSearchRepair; comparison?: ComparedBookRepair };
const publicationRepair = new AsyncLocalStorage<PublicationRepair>();
export async function readWithPublicationWriterRepair<T>(job: string, read: () => Promise<T>) {
  const attempt: PublicationRepair = { job };
  const result = await publicationRepair.run(attempt, read);
  return { result, writer: attempt.writer, comparison: attempt.comparison };
}

// Match search.public_filter_repair_lanes. Charge the whole native range
// before each query. A truncated or differently shaped vector cannot close.
export const SUBJECT_REPAIR_LANES = 16;
function repairLanes(target: string) {
  return /subjects-g[1-9][0-9]*$/.test(target) ? SUBJECT_REPAIR_LANES : 4;
}

/** The sole native guard: owner verification runs between released and freshly reopened local homes. */
type VerificationRow = { revision: string; evidence_revision: string; progress: string | null };
type RepairVerificationProgress = {
  chain: string;
  identity: string;
  linked: number;
  linkFrontier: string | null;
  after: number;
  page: number | null;
  item: number;
  winners: {
    basis: string;
    own: number;
    home: number;
    subject: string | null;
    done: boolean;
    superseded?: RepairWinnerCoordinate;
  } | null;
};
type RepairWinnerCoordinate = { subject: string; page: number | null; item: number | null };
type RepairSubjectVerification = RepairWinnerCoordinate & {
  home: number;
  pending_source: string | null;
  position: string | null;
  completion: string | null;
};

export async function readPublicFilterRepairSettlement(
  pool: Pool,
  request: SourceBindingRepairSettlementRequest,
  context: PublicFilterConsumerContext,
): Promise<PublicFilterRepairSettlementResult> {
  context = requestContext(context);
  const meter = operationCost(pool, context);
  const allowance = repairAllowance.getStore();
  const spent = allowance?.spent ?? cost();
  const inputLimit = 1000;
  const { retainedSourceTerminal, ...locator } = request;
  const input = structuredClone(locator);
  try {
    check(context);
    queried(input.queried);
    text(input.execution);
    const binding = repairSources.get(pool);
    const url = process.env.OPENSEARCH_URL;
    if (!url || typeof binding?.readRepairStep !== 'function' || typeof binding.readRepairReceipt !== 'function')
      throw new Failure('owner_unavailable');
    const transport = createOpenSearch(url);
    const capacity = () => {
      const inputs = spent.inputKeys + meter.inputKeys;
      // The owning publication meter charges maintenance by native inputs.
      const width = Math.max(allowance?.maintenance ? inputs : spent.candidates + meter.candidates, 1);
      return {
        keys: inputLimit - inputs,
        bytes: 4 * 1024 * 1024 - spent.bytes - meter.bytes,
        rows: 64 + 16 * width - spent.rows - meter.rows,
        points:
          16 + 8 * width - spent.accessPoints - meter.accessPoints - spent.dependencyPoints - meter.dependencyPoints,
      };
    };
    const admit = () => {
      check(context);
      if (Object.values(capacity()).some((remaining) => remaining < 0)) throw new Failure('owner_unavailable');
    };
    const charge = (next?: PublicFilterCost) => {
      if (next)
        for (const key of Object.keys(meter) as (keyof CustodyCost)[]) {
          const value = Reflect.get(next, key) ?? 0;
          if (!Number.isSafeInteger(value) || value < 0) throw new Failure('owner_unavailable');
          meter[key] += value;
        }
      admit();
    };
    const search: OpenSearch = {
      async request(method, path, body, options) {
        admit();
        meter.engineRequests++;
        meter.bytes += Buffer.byteLength(path) + treeByteLength(body) + treeByteLength(options?.query);
        if (path.endsWith('/_search')) meter.engineSearches++;
        const result = await transport.request(method, path, body, {
          ...options,
          timeoutMs: Math.max(1, context.deadline - Date.now()),
        });
        meter.bytes += treeByteLength(result.body);
        if (path.endsWith('/_search')) {
          const shards = (result.body as { _shards?: { total?: number } })._shards?.total;
          if (Number.isSafeInteger(shards) && shards! > 0) meter.engineIteratorSteps += shards!;
        }
        admit();
        return result as never;
      },
      bulk() {
        throw new TypeError('Settlement reader never dispatches writes');
      },
    };
    const joinedCustody = retainedSourceTerminal?.initialCustody;
    const sourceInitial =
      allowance?.maintenance &&
      !input.commitReceiverManifest &&
      joinedCustody?.execution?.id === input.execution &&
      joinedCustody.covered.observation === retainedSourceTerminal?.bootstrap &&
      'representation' in joinedCustody.definition.capture &&
      isDeepStrictEqual(joinedCustody.queried, input.queried)
        ? joinedCustody
        : undefined;
    // The same invocation already opened Search for Source's exact native join.
    // Reopen that receipt under the retained execution lock before using it.
    const initial = sourceInitial ?? (await read(pool, input, context, meter));
    admit();
    const subjectPublication =
      publicationRepair.getStore()?.job === input.execution && !('representation' in initial.definition.capture);
    const q = input.queried;
    const typeFacet = isPreparedTypeFacet(initial.definition, q);
    if ('typeFacet' in initial.definition.capture && (!typeFacet || subjectPublication))
      throw new Failure('binding_mismatch');
    const statementFacet =
      !subjectPublication && q.snapshot.kind === 'prepared' && 'facetPopulation' in initial.definition.capture
        ? initial.definition.capture.facetPopulation
        : undefined;
    const statementHit =
      !subjectPublication &&
      q.snapshot.kind === 'prepared' &&
      q.snapshot.build === initial.covered.observation &&
      initial.definition.readDefinition === q.consumer.readDefinition &&
      /subjects-g[1-9][0-9]*$/.test(q.consumer.physicalTarget) &&
      hasNativePublicFilterRepair?.(binding) &&
      hasStatementHitFilter(initial.definition.capture, initial.definition.dependencyKeys);
    const home = partition(q.snapshot.observation);
    const targetLanes = repairLanes(q.consumer.physicalTarget);
    // Initialization plus both observations can be due in the same turn.
    const winnerReserve = 160 + 3 * (targetLanes - 4);
    const keys = {
      partition_no: home,
      observation: q.snapshot.observation,
      execution: input.execution,
    };
    const keyValues = [keys.partition_no, keys.observation, keys.execution];
    const local = async <T>(work: (db: Queryable, raw: Queryable) => Promise<T>): Promise<T> =>
      transaction(
        meter,
        async (client) => {
          const db = {
            ...transactionQueries(client),
            query: (async (statement: string | NativeReadQueryConfig, values?: unknown[]) => {
              admit();
              const result = await sql(client, meter, statement, values);
              admit();
              return result;
            }) as PoolClient['query'],
          };
          return work(db, client);
        },
        'BEGIN ISOLATION LEVEL REPEATABLE READ',
        admit,
      );
    const authority = async (db: Queryable, targets: string[], lock = false) => {
      const points = targets.reduce((sum, target) => sum + repairLanes(target), 0);
      // Each target is one bounded range probe over all its native revision rows.
      meter.inputKeys += points - 1;
      meter.dependencyPoints += targets.length;
      meter.rows += points - 1;
      const result = await db.query<{ revisions: string[] }>(
        `SELECT array_agg(revision::text ORDER BY physical_target,lane) AS revisions
         FROM (
           SELECT physical_target,lane,revision FROM search.public_filter_repair_authority
           WHERE physical_target=ANY($1::text[]) ORDER BY physical_target,lane ${lock ? 'FOR SHARE' : ''}
         ) authority`,
        [targets],
      );
      if (result.rows[0]?.revisions?.length !== points) throw new Failure('owner_unavailable');
      return digest(result.rows[0].revisions);
    };
    const load = async (db: Queryable, raw: Queryable) => {
      const stateRow = await repairState.run(db, keys);
      if (!stateRow?.repair_settlement || !stateRow.consumer_work) throw new Failure('execution_missing');
      const state = decode<RetainedRepairSettlement>(stateRow.repair_settlement);
      const retained = await read(raw, input, context, meter, initial.definition);
      admit();
      if (
        !retained.execution ||
        !state.closed ||
        !Number.isSafeInteger(state.pages) ||
        state.pages < 1 ||
        state.frontier !== null
      )
        throw new Failure('owner_unavailable');
      if (
        state.execution !== retained.execution.id ||
        !isDeepStrictEqual(state.covered, retained.covered) ||
        state.bootstrap !== retained.covered.observation ||
        stateRow.consumer_bootstrap !== state.bootstrap ||
        !isDeepStrictEqual(retained.definition, initial.definition) ||
        !isDeepStrictEqual(retained.execution, initial.execution) ||
        (sourceInitial &&
          (!isDeepStrictEqual(retained.queried, sourceInitial.queried) ||
            !isDeepStrictEqual(retained.covered, sourceInitial.covered)))
      )
        throw new Failure('binding_mismatch');
      if (sourceInitial && isReleaseReference(retained.definition.meaning.release))
        await requireReleaseAuthority(raw, meter, retained.definition.meaning.digest);
      const work = decode<{
        bootstrap: { id: string; covered: unknown };
        facetPopulation?: string;
        execution: string;
        queried: PublicFilterQueriedObservation;
        repairPage: unknown;
        records: unknown[];
        projectionSource: unknown;
        repair: unknown;
        dispatch: unknown;
      }>(stateRow.consumer_work);
      if (
        work.bootstrap.id !== state.bootstrap ||
        (typeFacet && work.facetPopulation !== undefined) ||
        (statementFacet && work.facetPopulation !== statementFacet) ||
        !isDeepStrictEqual(work.bootstrap.covered, retained.covered) ||
        !isDeepStrictEqual(work.queried, q)
      )
        throw new Failure('binding_mismatch');
      if (work.execution !== input.execution) {
        // A finished page may move the current work to its own execution. Only
        // an already fenced original can be verified alongside that distinct window.
        if (
          !state.fence ||
          state.fence.incarnation !== q.consumer.incarnation ||
          state.fence.sourceEpoch !== retained.definition.source.epoch ||
          typeof work.execution !== 'string'
        )
          throw new Failure('binding_mismatch');
        const other = await db.query(
          `SELECT 1 FROM search.public_filter_execution
           WHERE (partition_no,observation,id)=($1,$2,$3) AND consumer_window IS NOT NULL
             AND (page_id IS NULL OR page_status='complete')`,
          [home, q.snapshot.observation, work.execution],
        );
        if (other.rowCount !== 1) throw new Failure('binding_mismatch');
      }
      if (work.repairPage || work.records.length || work.projectionSource || work.repair || work.dispatch)
        throw new Failure('owner_unavailable');
      const target = await repairTarget.run(db, {
        partition_no: home,
        physical_target: q.consumer.physicalTarget,
      });
      const registration = await repairRegistration.run(db, {
        partition_no: home,
        registration: stateRow.registration,
      });
      if (
        !registration ||
        !isDeepStrictEqual(decode(registration.consumer), q.consumer) ||
        target?.incarnation !== q.consumer.incarnation
      )
        throw new Failure('binding_mismatch');
      const sourceTargets = ['', '@source', ...('representation' in retained.definition.capture ? ['@accounts'] : [])];
      const sourceVersion = await authority(db, sourceTargets);
      const chain = digest({
        ...state,
        fence: null,
        definition: retained.definition,
        execution: retained.execution,
        queried: retained.queried,
        // Current work may record a subsequent query on the same immutable observation.
        // The original is bound above by its own closed execution, cut and native fence.
        registration: stateRow.registration,
      });
      const identity = digest({ chain, sourceVersion });
      let row = (
        await db.query<VerificationRow>(
          `SELECT revision::text,evidence_revision::text,progress FROM search.public_filter_repair_verification
           WHERE (partition_no,observation,execution)=($1,$2,$3) FOR UPDATE`,
          keyValues,
        )
      ).rows[0];
      if (!row) {
        row = (
          await db.query<VerificationRow>(
            `INSERT INTO search.public_filter_repair_verification(partition_no,observation,execution)
             VALUES ($1,$2,$3) RETURNING revision::text,evidence_revision::text,progress`,
            keyValues,
          )
        ).rows[0]!;
      }
      const fresh: RepairVerificationProgress = {
        chain,
        identity,
        linked: -1,
        linkFrontier: null,
        after: -1,
        page: null,
        item: 0,
        winners: null,
      };
      let progress = row.progress ? decode<RepairVerificationProgress>(row.progress) : fresh;
      if (progress.identity !== identity) {
        // linkPages depends solely on the retained page sequence. Every
        // page/effect mutation invalidates this row in the same transaction.
        // A moving Source must still restart all foreign reads and winners.
        progress =
          progress.chain === chain ? { ...fresh, linked: progress.linked, linkFrontier: progress.linkFrontier } : fresh;
        row = (
          await db.query<VerificationRow>(
            `UPDATE search.public_filter_repair_verification SET revision=revision+1,progress=$4
             WHERE (partition_no,observation,execution)=($1,$2,$3) RETURNING revision::text,evidence_revision::text,progress`,
            [...keyValues, encode(progress)],
          )
        ).rows[0]!;
      }
      return {
        state,
        stateRow,
        retained,
        identity,
        sourceVersion,
        sourceTargets,
        revision: row.revision,
        evidenceRevision: row.evidence_revision,
        rowProgress: row.progress,
        progress,
      };
    };
    const verifySource = async (state: RetainedRepairSettlement, pages: readonly RetainedRepairPage[]) => {
      const execution = {
        bootstrap: state.bootstrap,
        queried: q,
        execution: input.execution,
      };
      const verify = async () => {
        let verified = 0;
        for (const page of pages) {
          // Only the original native join can be shared. Every locator and
          // predecessor still belongs to a fresh owner call, outside our locks.
          if (verified > 0 && (!room() || capacity().keys < 320)) break;
          await withRequestDeadline(context.deadline, () =>
            verifyPublicFilterRepairSourcePage(
              binding,
              { ...execution, predecessor: page.predecessor },
              page,
              context,
              charge,
            ),
          );
          verified++;
        }
        return verified;
      };
      const account = pages[0]!.account;
      return (
        withNativePublicFilterRepairReadBatch?.(binding, execution, context, verify, {
          ids: account ? [account.id] : [],
          charge,
        }) ?? verify()
      );
    };
    const save = async (
      db: Queryable,
      current: Awaited<ReturnType<typeof load>>,
      progress: RepairVerificationProgress,
    ) => {
      const result = await db.query(
        `UPDATE search.public_filter_repair_verification SET progress=$5
         WHERE (partition_no,observation,execution)=($1,$2,$3) AND revision=$4
           AND progress IS NOT DISTINCT FROM $6::text`,
        [...keyValues, current.revision, encode(progress), current.rowProgress],
      );
      if (result.rowCount !== 1) throw new Failure('binding_mismatch');
      meter.frontierWrites++;
    };
    const linkPages = async (db: Queryable, current: Awaited<ReturnType<typeof load>>) => {
      const { progress, state } = current;
      const width = Math.min(32, state.pages - 1 - progress.linked);
      meter.inputKeys += width;
      meter.dependencyPoints++;
      const rows = (
        await db.query<{
          ordinal: number;
          has_repairs: boolean;
          source_step: string;
          predecessor: string | null;
          frontier: string | null;
          complete: boolean;
          nonempty: boolean;
        }>(
          `WITH next AS MATERIALIZED (
             SELECT ordinal,has_repairs,intent::jsonb AS tree FROM search.public_filter_repair_page
             WHERE (partition_no,observation,execution)=($1,$2,$3) AND ordinal>$4 ORDER BY ordinal LIMIT $5
           )
           SELECT ordinal,has_repairs,body->'sourceStep'->>1 AS source_step,body->'predecessor'->>1 AS predecessor,
             body->'frontier'->>1 AS frontier,body->'complete'->1 AS complete,
             (jsonb_array_length(body->'repairs'->1)>0 OR body ? 'account' OR body ? 'subject') AS nonempty
           FROM next CROSS JOIN LATERAL (
             SELECT jsonb_object_agg(entry->>0,entry->1) AS body FROM jsonb_array_elements(
               CASE WHEN tree->>0='references' THEN tree#>'{1,1,1}' ELSE tree->1 END
             ) entry
           ) page ORDER BY ordinal`,
          [...keyValues, progress.linked, width],
        )
      ).rows;
      if (rows.length !== width) throw new Failure('owner_unavailable');
      let { linked, linkFrontier } = progress;
      for (const row of rows) {
        const terminal = row.ordinal === state.pages - 1;
        if (
          row.ordinal !== linked + 1 ||
          !row.source_step ||
          row.predecessor !== linkFrontier ||
          row.complete !== terminal ||
          row.frontier !== (terminal ? null : row.source_step) ||
          row.nonempty !== row.has_repairs
        )
          throw new Failure('binding_mismatch');
        linked = row.ordinal;
        linkFrontier = row.frontier;
      }
      await save(db, current, { ...progress, linked, linkFrontier });
    };
    const remainingBytes = () => capacity().bytes;
    const coordinates = (page: RetainedRepairPage) => (page.account || page.subject ? 1 : page.repairs.length);
    // A refusal can route one ordinary writer back to the original worker.
    // Never call Source or dispatch under the receiver's verification locks.
    const requireReplacement = (ordinal: number, page: RetainedRepairPage, item: number): never => {
      const attempt = publicationRepair.getStore();
      if (
        attempt?.job === keys.execution &&
        page.comparedBook &&
        (subjectPublication || repairBootstrap(q) === initial.covered.observation) &&
        item >= 1 &&
        item <= page.repairs.length
      )
        attempt.comparison = { ordinal, item, digest: page.comparedBook };
      throw new Failure('identity_pending');
    };
    const comparisonSource = (page: RetainedRepairPage, ordinal: number, proof: ComparedBook) => {
      const source = originalBookPage(page, q);
      if (
        !source ||
        proof.kind !== 'compared-book' ||
        page.comparedBook !== bookComparisonDigest(q, keys.execution, ordinal, page, proof) ||
        'representation' in initial.definition.capture !== (q.snapshot.kind === 'pit')
      )
        throw new Failure('binding_mismatch');
      return source;
    };
    const validatePage = (page: RetainedRepairPage, ordinal: number, terminal: number) => {
      if (
        ordinal < 0 ||
        ordinal > terminal ||
        !page.sourceStep ||
        page.repairs.length > 256 ||
        ((page.account || page.subject) && (page.repairs.length || page.complete || (page.account && page.subject))) ||
        page.complete !== (ordinal === terminal) ||
        page.frontier !== (page.complete ? null : page.sourceStep)
      )
        throw new Failure('binding_mismatch');
    };
    type Compared = {
      page: RetainedRepairPage;
      ordinal: number;
      proof: ComparedBook;
      source: ReturnType<typeof comparisonSource>;
    };
    const maintenance =
      allowance?.maintenance &&
      originalBookTarget(q) &&
      hasNativePublicFilterRepair?.(binding) &&
      (subjectPublication || repairBootstrap(q) === initial.covered.observation);
    // Both scans take a prefix of the original order. A replacement, ordinary
    // receipt, terminal, oversized row or repeated Subject ends the prefix.
    // Never skip an effect to fill a batch. The scalar path owns all exceptions.
    const comparedPrefix = async (
      db: Queryable,
      current: Awaited<ReturnType<typeof load>>,
      cursor?: NonNullable<RepairVerificationProgress['winners']>,
    ): Promise<Compared[]> => {
      const remaining = capacity();
      const limit = Math.min(
        BOOK_COMPARISON_LIMIT,
        Math.floor((remaining.keys - winnerReserve) / 48),
        Math.floor((remaining.bytes - 1_500_000) / (256 * 1024)),
      );
      if (!maintenance || limit < 2 || !room()) return [];
      const wanted = cursor
        ? `SELECT s.page AS ordinal,s.subject::text,s.home,s.item
        FROM search.public_filter_repair_subject s
        WHERE (s.partition_no,s.observation,s.execution,s.revision)=($1,$2,$3,$4)
          AND s.page IS NOT NULL AND (s.home,s.subject)>($5,COALESCE($6::uuid,'00000000-0000-0000-0000-000000000000'))
        ORDER BY s.home,s.subject LIMIT $7`
        : `SELECT p.ordinal,NULL::text AS subject,NULL::integer AS home,0 AS item
        FROM search.public_filter_repair_page p
        WHERE (p.partition_no,p.observation,p.execution)=($1,$2,$3) AND p.has_repairs AND p.ordinal>$4
        ORDER BY p.ordinal LIMIT $5`;
      const { rows } = await db.query<{
        ordinal: number;
        subject: string | null;
        home: number | null;
        intent: string | null;
        receipt: string | null;
      }>(
        `WITH wanted AS MATERIALIZED (${wanted})
        SELECT w.ordinal,w.subject,w.home,
          CASE WHEN octet_length(e.receipt)<=4096 AND octet_length(p.intent)<=65536 THEN p.intent END AS intent,
          CASE WHEN octet_length(e.receipt)<=4096 THEN e.receipt END AS receipt
        FROM wanted w
        LEFT JOIN LATERAL (
          SELECT ordinal,intent FROM search.public_filter_repair_page
          WHERE (partition_no,observation,execution,ordinal)=($1,$2,$3,w.ordinal) AND w.item=0 AND has_repairs
          LIMIT 1
        ) p ON true
        LEFT JOIN LATERAL (
          SELECT receipt FROM search.public_filter_repair_effect
          WHERE (partition_no,observation,execution,page,item)=($1,$2,$3,p.ordinal,0)
            AND NOT EXISTS (
              SELECT FROM search.public_filter_repair_effect other
              WHERE (other.partition_no,other.observation,other.execution,other.page)=($1,$2,$3,p.ordinal)
                AND other.item>0)
          LIMIT 1
        ) e ON true
        ORDER BY w.home,w.subject::uuid,w.ordinal`,
        cursor
          ? [...keyValues, current.revision, cursor.home, cursor.subject, limit]
          : [...keyValues, current.progress.after, limit],
      );
      meter.inputKeys += 4 * rows.length;
      meter.rows += 3 * rows.length;
      meter.dependencyPoints += 4 * rows.length;
      admit();
      const seen = new Set<string>();
      const batch: Compared[] = [];
      for (const { ordinal, subject, home, intent, receipt } of rows) {
        if (!receipt || !intent) break;
        const page = decode<RetainedRepairPage>(intent);
        if (!page.comparedBook) break;
        validatePage(page, ordinal, current.state.pages - 1);
        const proof = decode<ComparedBook>(receipt);
        const source = comparisonSource(page, ordinal, proof);
        if (
          source.partition !== subjectPartition(source.subject) ||
          (cursor && (source.subject !== subject || source.partition !== home))
        )
          throw new Failure('binding_mismatch');
        if (
          seen.has(source.subject) ||
          !Number.isSafeInteger(proof.bytes) ||
          proof.bytes < 1 ||
          proof.bytes > BOOK_COMPARISON_BYTES
        )
          break;
        seen.add(source.subject);
        batch.push({ ordinal, page, proof, source });
      }
      return batch;
    };
    // The trigger on every page and effect change resets the verification
    // revision. Only the exact independently reverified prefix can be folded.
    const foldCompared = async (
      db: Queryable,
      current: Awaited<ReturnType<typeof load>>,
      batch: readonly Compared[],
    ) => {
      const { progress, revision } = current;
      const rows = batch.map(({ ordinal, source }) => ({
        subject: source.subject,
        home: source.partition,
        page: ordinal,
        position: String(source.position),
      }));
      meter.candidates += rows.length;
      meter.accessPoints += rows.length;
      meter.inputKeys += rows.length * 2;
      meter.dependencyPoints += rows.length * 2;
      meter.rows += rows.length;
      const result = await db.query(
        `INSERT INTO search.public_filter_repair_subject AS prior
           (partition_no,observation,execution,revision,subject,home,pending_source,page,item,position,completion)
        SELECT $1,$2,$3,$4,s.subject,s.home,NULL,s.page,0,s.position,NULL FROM jsonb_to_recordset($5::jsonb)
          s(subject uuid,home integer,page integer,position bigint)
        ON CONFLICT (partition_no,observation,execution,subject) DO UPDATE
        SET (revision,home,pending_source,page,item,position,completion)=
          (EXCLUDED.revision,EXCLUDED.home,NULL,EXCLUDED.page,0,EXCLUDED.position,NULL)
        WHERE prior.revision<>EXCLUDED.revision OR (prior.pending_source IS NULL AND prior.completion IS NULL
          AND (prior.position IS NULL OR prior.position<=EXCLUDED.position))`,
        [...keyValues, revision, JSON.stringify(rows)],
      );
      if (!rows.length || result.rowCount !== rows.length) throw new Failure('binding_mismatch');
      await save(db, current, { ...progress, after: rows.at(-1)!.page });
    };
    const foldEffects = async (db: Queryable, current: Awaited<ReturnType<typeof load>>) => {
      const { progress, revision, state } = current;
      const ordinal = progress.page!;
      const retained = await repairPage.run(db, { ...keys, ordinal });
      if (!retained) throw new Failure('owner_unavailable');
      const page = decode<RetainedRepairPage>(retained.intent);
      validatePage(page, ordinal, state.pages - 1);
      const end = Math.min(progress.item + 8, coordinates(page));
      // A compared page reserves zero for immutable comparison evidence.
      // Subsequent physical replacement uses every original locator in order.
      const offset = page.comparedBook !== undefined ? 1 : 0;
      const items: number[] = offset ? [0] : [];
      for (let item = progress.item; item < end; item++)
        if (page.account || page.subject || page.repairs[item]!.projection.status === 'complete')
          items.push(item + offset);
      meter.inputKeys += items.length;
      meter.dependencyPoints += items.length;
      const effects = items.length
        ? await repairEffects.run(db, {
            ...keys,
            page: ordinal,
            items,
            bytes: Math.max(0, remainingBytes() - 128 * 1024),
          })
        : [];
      if (offset) {
        if (effects[0]?.item !== 0) throw new Failure('owner_unavailable');
        comparisonSource(page, ordinal, decode<ComparedBook>(effects[0].receipt));
      }
      const replacing = offset && (progress.item > 0 || effects.length > 1);
      const values = new Map<string, RepairSubjectVerification>();
      let item = progress.item;
      for (; item < end; item++) {
        const repair = page.repairs[item];
        const account = page.account;
        const subjectSource = page.subject ?? repair?.source;
        const subject = account?.id ?? subjectSource!.subject;
        const partition_no = subjectPartition(subject);
        const source = subjectSource ? encode(subjectSource) : null;
        const slot = replacing ? item + 1 : item;
        const receipt = effects.find((effect) => effect.item === slot);
        const complete = !!account || !!page.subject || repair!.projection.status === 'complete';
        if (replacing && complete && !receipt && item === progress.item && item > 0)
          requireReplacement(ordinal, page, slot);
        if (complete && !receipt) break;
        meter.candidates++;
        meter.inputKeys++;
        meter.accessPoints++;
        meter.dependencyPoints++;
        admit();
        if (
          repair &&
          ((repair.projection.status !== 'progress' && repair.projection.status !== 'complete') ||
            !isDeepStrictEqual(repair.source, repair.projection.source) ||
            repair.source.partition !== partition_no ||
            subject !== repair.locator.subject)
        )
          throw new Failure('binding_mismatch');
        const previous = values.get(subject) ??
          (
            await db.query<RepairSubjectVerification>(
              `SELECT subject::text,home,pending_source,page,item,position::text,completion::text
             FROM search.public_filter_repair_subject
             WHERE (partition_no,observation,execution,subject)=($1,$2,$3,$4) AND revision=$5`,
              [...keyValues, subject, revision],
            )
          ).rows[0] ?? {
            subject,
            home: partition_no,
            pending_source: null,
            page: null,
            item: null,
            position: null,
            completion: null,
          };
        if (!account && previous.pending_source && (page.subject || previous.pending_source !== source))
          throw new Failure('binding_mismatch');
        if (!complete) {
          values.set(subject, { ...previous, pending_source: source });
          continue;
        }
        const writer = decode<PublicFilterRepairWriterReceipt | ComparedBook>(receipt!.receipt);
        if ('kind' in writer) {
          const original = comparisonSource(page, ordinal, writer);
          if (
            replacing ||
            item !== 0 ||
            effects.length !== 1 ||
            end !== coordinates(page) ||
            previous.pending_source !== null ||
            previous.completion !== null ||
            (previous.position !== null && original.position < BigInt(previous.position))
          )
            throw new Failure('binding_mismatch');
          // Source verified every locator before this fold. A comparison is
          // not a command. Any subsequent enrollment must follow this cut.
          values.set(subject, {
            ...previous,
            page: ordinal,
            item,
            position: String(original.position),
            completion: null,
          });
          item = end;
          break;
        }
        if (
          (offset && !replacing) ||
          writer.locator !==
            encode({
              observation: keys.observation,
              execution: keys.execution,
              page: ordinal,
              item: slot,
            }) ||
          writer.subject !== subject ||
          writer.partition !== (account?.head.partition ?? subjectSource!.partition) ||
          writer.epoch !== (account?.head.epoch ?? subjectSource!.epoch) ||
          repairWriterPosition(writer) < (account?.position ?? subjectSource!.position) ||
          (page.subject && (page.subject.partition !== partition_no || isDiscoveryRepairWriterReceipt(writer))) ||
          writer.incarnation !== q.consumer.incarnation ||
          (account &&
            (!isDiscoveryRepairWriterReceipt(writer) ||
              writer.owner !== 'accounts' ||
              !writer.account ||
              !isDeepStrictEqual({ ...writer.account, position: account.position }, account))) ||
          (previous.position !== null &&
            (repairWriterPosition(writer) < BigInt(previous.position) ||
              writer.enrollment.position <= BigInt(previous.completion ?? previous.position)))
        )
          throw new Failure('binding_mismatch');
        validatePublicFilterRepairWriterEvidence(q.consumer.physicalTarget, writer);
        values.set(subject, {
          ...previous,
          pending_source: account ? previous.pending_source : null,
          page: ordinal,
          item: slot,
          position: String(repairWriterPosition(writer)),
          completion: String(writer.completion.position),
        });
      }
      if (item === progress.item) throw new Failure('owner_unavailable');
      meter.inputKeys += values.size;
      meter.dependencyPoints += values.size;
      await db.query(
        `INSERT INTO search.public_filter_repair_subject
           (partition_no,observation,execution,revision,subject,home,pending_source,page,item,position,completion)
         SELECT $1,$2,$3,$4,s.* FROM jsonb_to_recordset($5::jsonb)
           s(subject uuid,home integer,pending_source text,page integer,item integer,position bigint,completion bigint)
         ON CONFLICT (partition_no,observation,execution,subject) DO UPDATE
         SET (revision,home,pending_source,page,item,position,completion)=
           (EXCLUDED.revision,EXCLUDED.home,EXCLUDED.pending_source,EXCLUDED.page,EXCLUDED.item,EXCLUDED.position,EXCLUDED.completion)`,
        [...keyValues, revision, JSON.stringify([...values.values()])],
      );
      await save(
        db,
        current,
        item === coordinates(page) ? { ...progress, after: ordinal, page: null, item: 0 } : { ...progress, item },
      );
    };
    const refreshed = async () => {
      const result = await search.request('POST', `/${q.consumer.physicalTarget}/_refresh`);
      validateRefreshResponse(result.status, result.body);
      return result.body;
    };
    const physical_target = q.consumer.physicalTarget;
    const physicalFor = async (db: Queryable) => {
      const physical = await readPublicFilterRepairPhysicalTarget(db, search, physical_target);
      if (physical.incarnation !== q.consumer.incarnation) throw new Failure('binding_mismatch');
      return physical;
    };
    const lockedWinners = async (
      db: Queryable,
      physical: Awaited<ReturnType<typeof physicalFor>>,
      subjects: readonly string[],
    ) => {
      const points = subjects.map((original_id) => ({ partition_no: subjectPartition(original_id), original_id }));
      const homes = [...new Set(points.map(({ partition_no }) => partition_no))].sort((a, b) => a - b);
      meter.candidates += points.length;
      meter.inputKeys += 6 * points.length;
      admit();
      const gates = await repairGate.run(db, { homes, physical_target });
      const owners = await repairOwner.run(db, { homes });
      const writers = await repairWriters.run(db, { subjects: points, physical_target });
      return (subject: string, coordinate?: Pick<RepairSubjectVerification, 'page' | 'item'>) => {
        const home = subjectPartition(subject);
        const gate = gates.find((row) => row.partition_no === home);
        const owner = owners.find((row) => row.partition_no === home);
        const writer = writers.find((row) => row.original_id === subject);
        if (owner?.write_state !== 'active') throw new Failure('owner_unavailable');
        const replacing =
          coordinate?.item === 0 &&
          writer?.repair_locator ===
            encode({ observation: keys.observation, execution: keys.execution, page: coordinate.page, item: 1 });
        if (
          (gate &&
            (gate.incarnation !== physical.incarnation ||
              gate.write_alias !== physical.writeAlias ||
              gate.closed_token ||
              gate.owner_epoch !== owner.epoch)) ||
          (writer &&
            ((!replacing && (writer.writer_token || writer.dispatch_state !== 'settled')) ||
              writer.closed_job ||
              writer.incarnation !== physical.incarnation ||
              writer.owner_epoch !== owner.epoch))
        )
          throw new Failure('identity_pending');
        return { owner, gate, writer, replacing };
      };
    };
    const comparedWinners = async (
      db: Queryable,
      batch: readonly Compared[],
      physical: Awaited<ReturnType<typeof physicalFor>>,
    ) => {
      const check = await lockedWinners(
        db,
        physical,
        batch.map(({ source }) => source.subject),
      );
      meter.inputKeys += 16 * batch.length;
      meter.dependencyPoints += 16 * batch.length;
      meter.accessPoints += batch.length;
      admit();
      const books = batch.map(({ source, page, proof, ordinal }) => {
        const { replacing } = check(source.subject, { page: ordinal, item: 0 });
        if (!isDeepStrictEqual(physical, proof.physical)) throw new Failure('binding_mismatch');
        const superseded = () => requireReplacement(ordinal, page, 1);
        if (replacing) superseded();
        return { source, proof, superseded };
      });
      if (!(await reopenOriginalBooks(db, search, q, physical, books))) throw new Failure('identity_pending');
    };
    const winner = async (
      db: Queryable,
      current: Awaited<ReturnType<typeof load>>,
      physical: Awaited<ReturnType<typeof physicalFor>>,
      subject: string,
      coordinate?: Pick<RepairSubjectVerification, 'page' | 'item'>,
    ): Promise<SupersededSearchRepair | undefined> => {
      const check = await lockedWinners(db, physical, [subject]);
      const { gate, owner, writer, replacing } = check(subject, coordinate);
      if (!coordinate) return;
      const stored = await repairEffect.run(db, {
        ...keys,
        page: coordinate.page!,
        item: coordinate.item!,
      });
      if (!stored) throw new Failure('owner_unavailable');
      const proof = decode<PublicFilterRepairWriterReceipt | ComparedBook>(stored.receipt);
      if ('kind' in proof) {
        meter.inputKeys += 16;
        meter.dependencyPoints += 16;
        meter.accessPoints++;
        admit();
        const ordinal = coordinate.page!;
        const retained = await repairPage.run(db, { ...keys, ordinal });
        if (!retained || coordinate.item !== 0) throw new Failure('binding_mismatch');
        const page = decode<RetainedRepairPage>(retained.intent);
        const source = comparisonSource(page, ordinal, proof);
        if (subject !== source.subject || !isDeepStrictEqual(physical, proof.physical))
          throw new Failure('binding_mismatch');
        const replace = () => requireReplacement(ordinal, page, 1);
        if (replacing) replace();
        if (!(await reopenOriginalBook(db, search, q, source, physical, proof, replace)))
          throw new Failure('identity_pending');
        return;
      }
      if (replacing) throw new Failure('identity_pending');
      let receipt = proof;
      // Independent hits and facets may repair the same Subject. Keep each original
      // Source proof and verify the later write before reading its exact live version.
      if (
        (statementFacet || typeFacet || statementHit) &&
        !isDiscoveryRepairWriterReceipt(receipt) &&
        writer &&
        writer.repair_locator !== receipt.locator
      )
        receipt = retainedSubjectRepairWriterWinner(physical_target, receipt, gate, writer, owner);
      if (
        q.snapshot.kind === 'prepared' &&
        !isDiscoveryRepairWriterReceipt(receipt) &&
        writer &&
        writer.writer_transaction_id !== receipt.enrollment.transactionId
      ) {
        const inspected = inspectSearchRepairWriter(physical_target, receipt, writer);
        if (!inspected) throw new Failure('identity_pending');
        const publication = (
          await db.query<{ phase: string; fence: string | null }>(
            `SELECT phase,fence FROM search.generation_publication
             WHERE (partition_no,job)=(0,$1::uuid) AND family='subjects' AND source_home=0
               AND physical_target=$2 AND native_incarnation=$3 AND consumer=$4::jsonb
               AND bootstrap=$5 AND queried=$6 AND observation=$7 AND execution=$1::text`,
            [
              input.execution,
              physical_target,
              q.consumer.incarnation,
              q.consumer,
              current.state.bootstrap,
              encodeGenerationPublicationQueried(q),
              keys.observation,
            ],
          )
        ).rows[0];
        if (publication) {
          if ('current' in inspected) receipt = inspected.current;
          else {
            if (publication.phase !== 'reconciled' || publication.fence !== null) throw new Failure('identity_pending');
            return inspected.superseded;
          }
        }
      }
      receipt = retainedRepairWriterWinner(physical_target, receipt, gate, writer, owner);
      if (isDiscoveryRepairWriterReceipt(receipt)) {
        if (!('allocation' in physical) || typeof physical.allocation !== 'string')
          throw new Failure('binding_mismatch');
        await verifyDiscoveryRepairWinners(
          db,
          search,
          physical_target,
          { ...physical, allocation: physical.allocation },
          [receipt],
        );
      } else {
        if (physical.writeAlias !== receipt.writeAlias) throw new Failure('binding_mismatch');
        await readSearchRepairWinner(search, physical_target, receipt.action);
      }
    };
    const reopen = async (
      db: Queryable,
      raw: Queryable,
      current: Awaited<ReturnType<typeof load>>,
      confirmSourceTerminal?: () => Promise<void>,
    ) => {
      const { progress, revision, retained, state } = current;
      const owners = [...new Set([home, retained.definition.source.partition])];
      const ownerRows = await repairOwner.run(db, { homes: owners });
      if (
        ownerRows.length !== owners.length ||
        ownerRows.some(
          (owner) =>
            owner.write_state !== 'active' ||
            (owner.partition_no === retained.definition.source.partition &&
              owner.epoch !== retained.definition.source.epoch),
        )
      )
        throw new Failure('owner_unavailable');

      if (!progress.winners) {
        const pending = await db.query(
          `SELECT 1 FROM search.public_filter_repair_subject WHERE
           (partition_no,observation,execution,revision)=($1,$2,$3,$4) AND pending_source IS NOT NULL LIMIT 1`,
          [...keyValues, revision],
        );
        if (pending.rowCount) throw new Failure('owner_unavailable');
        meter.inputKeys += targetLanes;
        await db.query(
          `INSERT INTO search.public_filter_repair_authority(physical_target,lane)
           SELECT $1,lane FROM generate_series(0,search.public_filter_repair_lanes($1)-1) lane ON CONFLICT DO NOTHING`,
          [physical_target],
        );
      }
      const physical = await physicalFor(db);
      const authorityVersion = await authority(db, [physical_target]);
      const checkpoint = () => readRepairWinnerCheckpointDigest(search, physical_target, physical.incarnation);
      const engineVersion = await checkpoint();
      const basis = digest({ authorityVersion, engineVersion, physical });
      const previous = progress.winners;
      const cursor: NonNullable<RepairVerificationProgress['winners']> =
        previous?.basis === basis ? { ...previous } : { basis, own: 0, home: -1, subject: null, done: false };
      if (previous?.basis !== basis) await refreshed();

      const own = [...new Set(retained.execution!.ownRows.flatMap((row) => [row.original, row.terminal]))].sort();
      // Bound both owner/writer work and exact engine bodies in this transaction.
      let checked = 0;
      if (!cursor.done && cursor.own === own.length) {
        const batch = await comparedPrefix(db, current, cursor);
        if (batch.length) {
          await comparedWinners(db, batch, physical);
          const last = batch.at(-1)!.source;
          cursor.home = last.partition;
          cursor.subject = last.subject;
          checked = batch.length;
        }
      }

      while (!cursor.done && checked < BOOK_COMPARISON_LIMIT && (checked === 0 || room())) {
        if (cursor.own < own.length) {
          await winner(db, current, physical, own[cursor.own]!);
          cursor.own++;
        } else {
          const next = (
            await db.query<RepairSubjectVerification>(
              `SELECT subject::text,home,page,item FROM search.public_filter_repair_subject
               WHERE (partition_no,observation,execution,revision)=($1,$2,$3,$4)
                 AND page IS NOT NULL AND (home,subject)>($5,COALESCE($6::uuid,'00000000-0000-0000-0000-000000000000'))
               ORDER BY home,subject LIMIT 1`,
              [...keyValues, revision, cursor.home, cursor.subject],
            )
          ).rows[0];
          if (!next) {
            cursor.done = true;
            break;
          }
          if ((await winner(db, current, physical, next.subject, next)) && !cursor.superseded)
            cursor.superseded = { subject: next.subject, page: next.page, item: next.item };
          cursor.home = next.home;
          cursor.subject = next.subject;
        }
        checked++;
      }
      const superseded =
        cursor.done && cursor.superseded
          ? await winner(db, current, physical, cursor.superseded.subject, cursor.superseded)
          : undefined;
      if (cursor.done && cursor.superseded && !superseded) throw new Failure('identity_pending');
      if (
        authorityVersion !== (await authority(db, [physical_target], true)) ||
        current.sourceVersion !== (await authority(db, current.sourceTargets, true)) ||
        engineVersion !== (await checkpoint()) ||
        !isDeepStrictEqual(await physicalFor(db), physical)
      )
        throw new Failure('identity_pending');
      if (superseded) {
        const attempt = publicationRepair.getStore();
        if (attempt?.job === input.execution) attempt.writer = superseded;
        throw new Failure('identity_pending');
      }
      if (!cursor.done) {
        if (confirmSourceTerminal) await confirmSourceTerminal();
        await save(db, current, { ...progress, winners: cursor });
        return null;
      }
      const allocation =
        'allocation' in physical && typeof physical.allocation === 'string' ? physical.allocation : undefined;
      const priorFence = state.fence;
      const retainedRefresh =
        previous?.done &&
        previous.basis === basis &&
        priorFence !== null &&
        (subjectPublication || allocation !== undefined) &&
        priorFence.allocation === allocation &&
        priorFence.incarnation === physical.incarnation &&
        priorFence.writeAlias === physical.writeAlias &&
        priorFence.sourceEpoch === retained.definition.source.epoch;
      const refresh = retainedRefresh ? priorFence.refresh : await refreshed();
      validateRefreshResponse(200, refresh);
      // The retained fence already passed the current checkpoint and physical
      // observations above. Only a new refresh needs to be bracketed again.
      if (
        !retainedRefresh &&
        (engineVersion !== (await checkpoint()) || !isDeepStrictEqual(await physicalFor(db), physical))
      )
        throw new Failure('binding_mismatch');
      if (confirmSourceTerminal) await confirmSourceTerminal();
      const final = await read(raw, input, context, meter, initial.definition);
      if (!isDeepStrictEqual(final.execution, retained.execution) || !isDeepStrictEqual(final.covered, state.covered))
        throw new Failure('binding_mismatch');
      const transaction = await repairTransaction.run(db);
      if (!transaction?.id) throw new Failure('owner_unavailable');
      const fenced: RetainedRepairSettlement = {
        ...state,
        fence: {
          transaction: transaction.id,
          incarnation: physical.incarnation,
          ...(allocation === undefined
            ? {}
            : { allocation, engineCheckpoint: engineVersion, evidenceRevision: current.evidenceRevision }),
          writeAlias: physical.writeAlias,
          sourceEpoch: retained.definition.source.epoch,
          refresh,
        },
      };
      const stored = await repairFinish.run(db, {
        ...keys,
        // Discovery reads sealed evidence as JSON at OPEN and FINAL. Subject
        // publication's native acknowledgement reads the original tagged fields.
        next: 'representation' in retained.definition.capture ? encodeRetainedWindow(fenced) : encode(fenced),
        previous: current.stateRow.repair_settlement!,
      });
      if (!stored) throw new Failure('binding_mismatch');
      if (!previous?.done || previous.basis !== basis) await save(db, current, { ...progress, winners: cursor });
      if (input.commitReceiverManifest) {
        if (!subjectPublication) throw new Failure('binding_mismatch');
        // The database binds this insert to repairFinish's own fenced transaction.
        // Original range, terminal, authority lanes and their FKs are bounded points.
        meter.inputKeys += 76;
        meter.rows += 76;
        meter.dependencyPoints += 76;
        meter.frontierWrites++;
        admit();
        await db.query(`INSERT INTO search.public_filter_ack_manifest(job) VALUES ($1::uuid)`, [input.execution]);
      }
      return {
        status: 'settled' as const,
        definition: retained.definition,
        queried: retained.queried,
        execution: retained.execution!,
        settlement: Object.freeze({
          id: state.id,
        }) as NativePublicFilterRepairSettlement,
        cost: meter,
      };
    };
    function confirmed(result: Extract<PublicFilterRepairSettlementResult, { status: 'settled' }>) {
      // Both terminal paths return only after the receiver's fenced transaction commits.
      repairAllowance.getStore()?.receiver?.(pool, result);
      return result;
    }
    const room = () => {
      const remaining = capacity();
      return (
        remaining.bytes >= 1_500_000 &&
        remaining.keys >= winnerReserve &&
        remaining.rows >= 32 &&
        remaining.points >= 10
      );
    };
    for (let step = 0; step < 32; step++) {
      const stage = await local(async (db, raw) => {
        const current = await load(db, raw);
        const { progress, state } = current;
        if (progress.linked < state.pages - 1) {
          await linkPages(db, current);
          return { kind: 'advanced' as const };
        }
        if (progress.page !== null) {
          await foldEffects(db, current);
          return { kind: 'advanced' as const };
        }
        const terminal = state.pages - 1;
        // The exact terminal page is already verified under this retained Source
        // authority revision. Reopen live writer and engine evidence directly.
        if (subjectPublication && progress.after === terminal) {
          const result = await reopen(db, raw, current);
          return result ? { kind: 'settled' as const, result } : { kind: 'advanced' as const };
        }
        if (progress.after < terminal) {
          const batch = await comparedPrefix(db, current);
          if (batch.length) return { kind: 'compared' as const, current, batch };
        }
        const row = await repairPages.run(db, {
          ...keys,
          after: progress.after,
          terminal,
        });
        if (!row) throw new Failure('owner_unavailable');
        const page = decode<RetainedRepairPage>(row.intent);
        validatePage(page, row.ordinal, terminal);
        if (row.ordinal <= progress.after && row.ordinal !== terminal) throw new Failure('binding_mismatch');
        if (
          retainedSourceTerminal &&
          allowance?.maintenance &&
          'representation' in current.retained.definition.capture &&
          progress.after === terminal &&
          row.ordinal === terminal &&
          !page.repairs.length &&
          retainedSourceTerminal.bootstrap === state.bootstrap &&
          retainedSourceTerminal.step === page.sourceStep &&
          retainedSourceTerminal.predecessor === page.predecessor
        ) {
          const result = await reopen(db, raw, current, async () => {
            // The metered query also reads the original owner, bootstrap and predecessor.
            meter.inputKeys += 4;
            meter.dependencyPoints += 4;
            meter.rows += 3;
            admit();
            if (!(await retainedSourceTerminal.confirm(db))) throw new Failure('binding_mismatch');
          });
          return result ? { kind: 'settled' as const, result } : { kind: 'advanced' as const };
        }
        return { kind: 'source' as const, row, page, current };
      });
      if (stage.kind === 'settled') return confirmed(stage.result);
      if (stage.kind === 'source' || stage.kind === 'compared') {
        const verified = await verifySource(
          stage.current.state,
          stage.kind === 'compared' ? stage.batch.map(({ page }) => page) : [stage.page],
        );
        const result = await local(async (db, raw) => {
          const current = await load(db, raw);
          if (
            stage.current.identity !== current.identity ||
            stage.current.revision !== current.revision ||
            stage.current.evidenceRevision !== current.evidenceRevision ||
            stage.current.rowProgress !== current.rowProgress
          )
            throw new Failure('binding_mismatch');
          if (stage.kind === 'compared') {
            await foldCompared(db, current, stage.batch.slice(0, verified));
            return null;
          }
          const { progress, state } = current;
          if (progress.after === state.pages - 1) return reopen(db, raw, current);
          const { ordinal } = stage.row;
          const next = coordinates(stage.page)
            ? { ...progress, page: ordinal, item: 0 }
            : { ...progress, after: ordinal };
          if (next.after === state.pages - 1 && room()) return reopen(db, raw, { ...current, progress: next });
          await save(db, current, next);
          return null;
        });
        if (result) return confirmed(result);
      }
      if (!room()) break;
    }
    return {
      ...failure(new Failure('owner_unavailable'), meter),
      advanced: true,
    };
  } catch (error) {
    return failure(error, meter);
  }
}

/** No Source authority, ACK, permission or population completion is minted by this storage boundary. */
export function createPublicFilterCustody(
  pool: Pool,
  sourceBinding?: PublicFilterRepairSourceBinding,
): PublicFilterCustody {
  if (sourceBinding) repairSources.set(pool, sourceBinding);
  type PitIdentityReader = {
    context: PublicFilterConsumerContext;
    meter: Meter;
    answer: PromiseWithResolvers<string>;
  };
  const pitIdentityReads = new WeakMap<OpenSearch, Map<string, PitIdentityReader[]>>();
  const pending = new Set<Promise<unknown>>();
  let closed = false;
  function run<T>(
    context: PublicFilterConsumerContext,
    work: (meter: Meter, context: PublicFilterConsumerContext) => Promise<T>,
    allowClosed = false,
  ): Promise<T | CustodyFailure> {
    context = requestContext(context);
    const meter = operationCost(pool, context);
    const promise = withRequestDeadline(context.deadline, async () => {
      try {
        check(context);
        if (closed && !allowClosed) throw new Failure('owner_unavailable');
        const value = await work(meter, context);
        check(context);
        return value;
      } catch (error) {
        return failure(error, meter);
      }
    });
    pending.add(promise);
    void promise.finally(() => pending.delete(promise)).catch(() => {});
    return promise;
  }
  function deleteReference(client: Queryable, meter: Meter, use: CustodyUse) {
    return sql(
      client,
      meter,
      'DELETE FROM search.public_filter_reference WHERE (partition_no,observation,token)=($1,$2,$3)',
      [partition(use.observation), use.observation, use.token],
    );
  }
  async function wakeDrainedReference(observation: string, meter: Meter) {
    if (!drainWaiters.has(observation)) return;
    const active = await sql(
      pool,
      meter,
      'SELECT expires_at FROM search.public_filter_reference WHERE (partition_no,observation)=($1,$2) AND expires_at>$3 ORDER BY expires_at DESC LIMIT 1',
      [partition(observation), observation, Date.now()],
    );
    if (!active.rowCount) for (const wake of drainWaiters.get(observation) ?? []) wake();
  }
  async function readRankedPitIdentity(
    search: OpenSearch,
    consumer: PublicFilterConsumer,
    step: 'beforePit' | 'afterPit',
    context: PublicFilterConsumerContext,
    meter: Meter,
  ): Promise<string> {
    check(context);
    const target = consumer.physicalTarget;
    const key = JSON.stringify([step, target, consumer.incarnation]);
    const reads = pitIdentityReads.get(search) ?? new Map<string, PitIdentityReader[]>();
    pitIdentityReads.set(search, reads);
    const waiting = reads.get(key);
    if (waiting?.length === 16) return native(search, meter, context, target);
    const answer = Promise.withResolvers<string>();
    const reader = { context, meter, answer };
    if (waiting) waiting.push(reader);
    else {
      const cohort = [reader];
      reads.set(key, cohort);
      setImmediate(() => {
        // Freeze membership before dispatch. An in-flight read cannot cover a later arrival.
        reads.delete(key);
        void flushPitIdentity(search, target, cohort);
      });
    }
    return answer.promise;
  }
  async function flushPitIdentity(search: OpenSearch, target: string, cohort: PitIdentityReader[]) {
    const ready = cohort.filter(({ context, answer }) => {
      if (context.deadline > Date.now()) return true;
      answer.reject(new Failure('deadline'));
      return false;
    });
    if (!ready.length) return;
    const first = ready.reduce((a, b) => (a.context.deadline <= b.context.deadline ? a : b));
    if (ready.length === 1) {
      first.answer.resolve(native(search, first.meter, first.context, target));
      return;
    }
    const shared = operationCost(pool, first.context);
    const result = await native(search, shared, first.context, target).then<{ uuid: string }, { error: unknown }>(
      (uuid) => ({ uuid }),
      (error: unknown) => ({ error }),
    );
    const retry =
      'error' in result &&
      first.context.deadline <= Date.now() &&
      (result.error instanceof SearchUnavailableError ||
        (result.error instanceof Failure && result.error.reason === 'deadline'));
    for (const [index, { context, meter, answer }] of ready.entries()) {
      addCost(meter, bookCostShare(shared, index, ready.length));
      if (context.deadline <= Date.now()) answer.reject(new Failure('deadline'));
      else if ('uuid' in result) answer.resolve(result.uuid);
      // A peer's shorter budget cannot retire this claim's independent read.
      else if (retry) answer.resolve(native(search, meter, context, target));
      else answer.reject(result.error);
    }
  }
  function bookRows<I>(
    step: BindingStep,
    cohort: string,
    key: string,
    input: I,
    meter: Meter,
    read: (items: readonly I[], shared: Meter, context: PublicFilterConsumerContext) => Promise<QueryResult>,
    writesPerRow = 0,
  ) {
    const { context } = lifetimes.get(meter)!;
    const batch = bookBindingStep(
      step,
      api,
      cohort,
      key,
      context.deadline,
      { key, input },
      async (members, deadline) => {
        const shared = operationCost(pool, { deadline });
        try {
          const result = await read(
            members.map((m) => m.input),
            shared,
            { deadline },
          );
          const rows = new Map(result.rows.map((r) => [r.id, r]));
          const common = { ...shared, resultWrites: shared.resultWrites - writesPerRow * rows.size };
          return members.map((member, i) => {
            const row = rows.get(member.key);
            const cost = bookCostShare(common, i, members.length);
            if (row) cost.resultWrites += writesPerRow;
            return { row, cost };
          });
        } catch (error) {
          const failed = failure(error, shared);
          return members.map((_, i) => ({ ...failed, cost: bookCostShare(shared, i, members.length) }));
        }
      },
    );
    return batch?.then((result) => {
      for (const k of Object.keys(meter) as (keyof Meter)[]) meter[k] += result.cost[k];
      if ('reason' in result) throw new Failure(result.reason);
      return result.row;
    });
  }
  async function registeredOwner(value: CustodyRegistration, meter: Meter, trackBookRank = false) {
    registration(value);
    const rankKeys = trackBookRank ? DISCOVERY_BOOK_RANK_CUT_KEYS : 0;
    const result = await sql(
      pool,
      meter,
      `SELECT r.consumer${trackBookRank ? bookRankCutColumn : ''} FROM search.public_filter_registration r
      JOIN search.public_filter_target t USING (partition_no, physical_target)
      WHERE (r.partition_no,r.id)=($1,$2) AND r.state='active'`,
      [value.partition, value.id],
      trackBookRank ? { points: 2 + rankKeys, keys: 2 + rankKeys, writes: 0 } : undefined,
    );
    if (!result.rows[0]) throw new Failure('definition_missing');
    return result.rows[0];
  }
  async function registered(value: CustodyRegistration, meter: Meter) {
    const consumer = decode<PublicFilterConsumer>((await registeredOwner(value, meter)).consumer);
    publicFilterCatalogue(consumer);
    return consumer;
  }
  async function retain(
    value: CustodyRegistration,
    q: PublicFilterQueriedObservation,
    covered: unknown,
    expiresAt: number,
    prepared: unknown,
    meter: Meter,
    db: PoolClient,
    preparedKey?: Readonly<{ build: string; generation: bigint }>,
  ) {
    const inserted = await sql(
      db,
      meter,
      `WITH retained AS (INSERT INTO search.public_filter_observation
        (partition_no,observation,registration,queried,covered,expires_at,state,prepared_rows,prepared_build,prepared_generation)
      SELECT r.partition_no,$3,r.id,$4,$5,$6,'open',$7,$11,$12
      FROM search.public_filter_registration r JOIN search.public_filter_target t USING (partition_no,physical_target)
      WHERE (r.partition_no,r.id)=($1,$2) AND r.state='active' AND t.incarnation=$8 FOR SHARE OF r,t RETURNING partition_no,observation), owned AS (INSERT INTO search.public_filter_pit SELECT partition_no,observation,$9,$10,'owned' FROM retained WHERE $10::text IS NOT NULL) SELECT observation FROM retained`,
      [
        value.partition,
        value.id,
        q.snapshot.observation,
        encode(q),
        encode(covered),
        expiresAt,
        prepared === null ? null : encode(prepared),
        q.consumer.incarnation,
        q.snapshot.kind === 'pit' ? digest(q.snapshot.pit) : null,
        q.snapshot.kind === 'pit' ? q.snapshot.pit : null,
        preparedKey?.build ?? null,
        preparedKey?.generation.toString() ?? null,
      ],
    );
    if (!inserted.rowCount) throw new Failure('binding_mismatch');
    return { status: 'retained' as const, queried: q, cost: meter };
  }
  async function lockCopyAdmission(client: PoolClient, meter: Meter, target: string) {
    await sql(client, meter, lockPublicationAdmission, [target]);
    return sql(client, meter, readPublicationFence, [target]);
  }
  async function admitPreparationWrite(
    client: PoolClient,
    meter: Meter,
    input: Readonly<{ registration: CustodyRegistration; consumer: PublicFilterConsumer }>,
  ) {
    if ((await lockCopyAdmission(client, meter, input.consumer.physicalTarget)).rowCount)
      throw new Failure('binding_mismatch');
    // The database locks the original incarnation consistently with the active enrollment protocol.
    const active = await sql(
      client,
      meter,
      `WITH target AS MATERIALIZED (
         SELECT partition_no,physical_target,incarnation FROM search.lock_retained_copy_target($1,$3)
       )
       SELECT r.consumer,t.incarnation FROM target t
       JOIN search.public_filter_registration r USING(partition_no,physical_target)
       WHERE r.id=$2 AND r.state='active' FOR SHARE OF r`,
      [input.registration.partition, input.registration.id, input.consumer.physicalTarget],
    );
    if (
      !active.rowCount ||
      active.rows[0]!.incarnation !== input.consumer.incarnation ||
      !isDeepStrictEqual(decode<PublicFilterConsumer>(active.rows[0]!.consumer), input.consumer)
    )
      throw new Failure('binding_mismatch');
  }
  function registrationWork(row: QueryResultRow) {
    return {
      consumerWork: row.consumer_work as string | null,
      consumerBootstrap: row.consumer_bootstrap as string | null,
    };
  }
  // An exact registration can already be replayed under a publication fence.
  // Observe it at one current snapshot without rewriting the target shared by every query.
  async function registeredWork(
    meter: Meter,
    partition: number,
    target: string,
    incarnation: string,
    members: readonly { id: string; consumer: string; definition: string }[],
  ) {
    const rows = await sql(
      pool,
      meter,
      `SELECT r.id,r.consumer_work,r.consumer_bootstrap
       FROM unnest($4::text[],$5::text[],$6::text[]) AS i(id,consumer,definition)
       JOIN search.public_filter_registration r ON (r.partition_no,r.id)=($1,i.id)
       JOIN search.public_filter_target t USING(partition_no,physical_target)
       WHERE r.physical_target=$2 AND t.incarnation=$3 AND r.state='active'
         AND r.consumer=i.consumer AND r.definition=i.definition`,
      [
        partition,
        target,
        incarnation,
        members.map((m) => m.id),
        members.map((m) => m.consumer),
        members.map((m) => m.definition),
      ],
    );
    return new Map(rows.rows.map((row) => [row.id as string, registrationWork(row)]));
  }
  async function closeBarrier(
    db: Queryable,
    input: PublicFilterQueriedObservation,
    meter: Meter,
    release?: CustodyUse,
    assetClose?: AssetClose,
  ) {
    // A fresh numeric page can surrender only its own live use. Keep the lock through
    // deletion so losing a release cannot turn an unrelated close into success.
    const requireLiveUse = assetClose
      ? ` AND state='open' AND EXISTS (
           SELECT 1 FROM search.public_filter_reference
           WHERE (partition_no,observation,token)=($1,$2,$4) AND expires_at>$5 FOR UPDATE)`
      : '';
    const gate = `UPDATE search.public_filter_observation SET state=CASE WHEN state='closed' THEN 'closed' ELSE 'closing' END
      WHERE (partition_no,observation)=($1,$2) AND queried=$3${requireLiveUse}
      RETURNING state,CASE WHEN state='closed' THEN consumer_work END AS consumer_work`;
    const barrier = await sql(
      db,
      meter,
      release
        ? `WITH barrier AS (${gate}), released AS (
           DELETE FROM search.public_filter_reference WHERE (partition_no,observation,token)=($1,$2,$4)
             AND EXISTS (SELECT FROM barrier) RETURNING token)
         SELECT barrier.*, (SELECT count(*)::integer FROM released) AS releases FROM barrier`
        : gate,
      [
        partition(input.snapshot.observation),
        input.snapshot.observation,
        encode(input),
        ...(release ? [release.token] : []),
        ...(assetClose ? [Date.now()] : []),
      ],
      assetClose ? { points: 3, keys: 5, writes: 2 } : undefined,
    );
    if (release && !assetClose) meter.resultWrites += barrier.rows[0]?.releases ?? 0;
    if (!barrier.rowCount || (assetClose && barrier.rows[0]?.releases !== 1)) throw new Failure('observation_lost');
    assetClose?.released(meter);
    return barrier.rows[0]!;
  }
  const api: PublicFilterCustody = {
    register(request, search, context, bookSearch) {
      // Copy before the first await, so concurrent caller mutation never changes persisted identity.
      const meaning = nativePublicFilterMeaning(request.definition.meaning);
      // Unverified releases still take the complete owned copy and digest check.
      const snapshot = decode<typeof request>(
        encode(meaning ? { ...request, definition: { ...request.definition, meaning: null } } : request),
      );
      const input = meaning ? { ...snapshot, definition: { ...snapshot.definition, meaning } } : snapshot;
      validateDefinition(input.definition);
      if ('typeFacet' in input.definition.capture) requireValue(/subjects-g[1-9][0-9]*$/.test(input.physicalTarget));
      text(input.consumerGeneration);
      text(input.projectionGeneration);
      canonicalDiscoveryCatalogue(input.catalogue ?? null);
      const bookScope = input.bookScope;
      const replayIncarnation = bookScope?.uuid ?? input.bookReplayIncarnation;
      if (replayIncarnation !== undefined) {
        text(replayIncarnation);
        requireValue(
          'representation' in input.definition.capture && /discovery-g[1-9][0-9]*$/.test(input.physicalTarget),
        );
      }
      if (bookScope)
        requireValue(
          bookSearch &&
            input.bookReplayIncarnation === undefined &&
            discoveryIndexName(bookScope.prefix, bookScope.generation) === input.physicalTarget,
        );
      return run(context, async (meter, context) => {
        const grouped =
          'bookTypeList' in input.definition.capture &&
          input.definition.capture.bookTypeList &&
          bookBindingStep(
            'registration',
            api,
            JSON.stringify([input.physicalTarget, input.definition.source.partition, input.definition.meaning.digest]),
            input.definition.readDefinition,
            context.deadline,
            input,
            async (inputs, deadline) => {
              const shared = operationCost(pool, { deadline });
              try {
                const incarnation = await native(search, shared, { deadline }, input.physicalTarget);
                const installed = await hasReleaseAuthority(pool, shared, input.definition.meaning.digest);
                const members = inputs.map((item) => {
                  const { consumer, identity } = publicFilterRegistrationIdentity(item, incarnation);
                  const encoded = storedDefinition(item.definition, installed);
                  return {
                    consumer,
                    identity,
                    row: { id: identity.id, consumer: encode(consumer), definition: encoded },
                  };
                });
                const home = input.definition.source.partition;
                const current = await registeredWork(
                  shared,
                  home,
                  input.physicalTarget,
                  incarnation,
                  members.map((m) => m.row),
                );
                const accepted =
                  current.size === members.length
                    ? current
                    : await transaction(shared, async (client) => {
                        // Take a fresh statement snapshot after waiting for publication.
                        await sql(client, shared, lockPublicationAdmission, [input.physicalTarget]);
                        const target = await sql(
                          client,
                          shared,
                          `INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation)
                     SELECT $1,$2,$3 WHERE NOT EXISTS (SELECT 1 FROM search.identity_writer_gate
                       WHERE partition_no=0 AND physical_target=$2 AND publication_fence IS NOT NULL)
                     ON CONFLICT (partition_no,physical_target) DO UPDATE SET incarnation=EXCLUDED.incarnation`,
                          [home, input.physicalTarget, incarnation],
                        );
                        const fenced = !target.rowCount;
                        const rows = await sql(
                          client,
                          shared,
                          fenced
                            ? `SELECT r.id,r.consumer_work,r.consumer_bootstrap FROM jsonb_to_recordset($1) i(id text,consumer text,definition text)
                     JOIN search.public_filter_registration r ON (r.partition_no,r.id)=($2,i.id)
                     JOIN search.public_filter_target t USING(partition_no,physical_target)
                     WHERE r.physical_target=$3 AND t.incarnation=$4 AND r.consumer=i.consumer
                       AND r.definition=i.definition AND r.state='active'`
                            : `INSERT INTO search.public_filter_registration(partition_no,id,physical_target,consumer,definition,state)
                     SELECT $2,i.id,$3,i.consumer,i.definition,'active' FROM jsonb_to_recordset($1)
                       i(id text,consumer text,definition text) ORDER BY i.id
                     ON CONFLICT(partition_no,id) DO UPDATE SET id=EXCLUDED.id
                       WHERE public_filter_registration.consumer=EXCLUDED.consumer AND public_filter_registration.definition=EXCLUDED.definition
                         AND public_filter_registration.state='active' RETURNING id,consumer_work,consumer_bootstrap`,
                          [
                            JSON.stringify(members.map((m) => m.row)),
                            home,
                            input.physicalTarget,
                            ...(fenced ? [incarnation] : []),
                          ],
                        );
                        return new Map(rows.rows.map((row) => [row.id, registrationWork(row)]));
                      });
                return members.map(({ consumer, identity }, i) => ({
                  consumer,
                  identity,
                  work: accepted.get(identity.id),
                  cost: bookCostShare(shared, i, members.length),
                }));
              } catch (e) {
                const failed = failure(e, shared);
                return inputs.map((_, i) => ({ ...failed, cost: bookCostShare(shared, i, inputs.length) }));
              }
            },
          );
        if (grouped) {
          const result = await grouped;
          for (const k of Object.keys(meter) as (keyof Meter)[]) meter[k] += result.cost[k];
          if ('status' in result) return { ...result, cost: meter };
          if (result.work !== undefined)
            return {
              status: 'registered' as const,
              registration: result.identity,
              consumer: result.consumer,
              ...result.work,
              cost: meter,
            };
          // The scalar owner handles legacy embedded definitions and reports its exact replay error.
        }
        const incarnation = replayIncarnation ?? (await native(search, meter, context, input.physicalTarget));
        const { consumer, identity } = publicFilterRegistrationIdentity(input, incarnation);
        const encodedConsumer = encode(consumer);
        const installedDefinition =
          replayIncarnation === undefined ? undefined : encodeInstalledDefinition(input.definition);
        const bookRefusal = (bookScopeFailure: 'incarnation_changed' | 'dependency_unavailable') => ({
          status: 'unready' as const,
          reason: 'binding_mismatch' as const,
          cost: meter,
          bookScopeFailure,
        });
        // The warm Book lookup can replay a compact definition only if the
        // immutable release authority and exact registration exist at the same cut.
        const bookReplay =
          installedDefinition === undefined
            ? undefined
            : (
                await sql(
                  pool,
                  meter,
                  `WITH ${
                    bookScope
                      ? `book AS MATERIALIZED (
                     SELECT g.kinds ${bookTargetBinding('($8,$9,$5,$10::uuid,$4)')}
                   ), `
                      : ''
                  }authority AS (
                     SELECT EXISTS (SELECT FROM semantic.definition_release WHERE route=0 AND digest=$4)
                         OR EXISTS (SELECT FROM semantic.release_composite WHERE digest=$4) AS installed
                     ${bookScope ? 'FROM book' : ''}
                   )
                   SELECT a.installed,r.id,r.consumer_work,r.consumer_bootstrap,
                     CASE WHEN r.id IS NOT NULL THEN ${bookWithdrawalPlacementHint('$3', '$5', '$4')}
                     END AS book_withdrawal_ready_placement
                     ${bookScope ? ', (SELECT kinds FROM book) AS book_kinds' : ''}
                   FROM authority a
                   LEFT JOIN LATERAL (
                     SELECT r.id,r.consumer_work,r.consumer_bootstrap
                     FROM search.public_filter_registration r
                     JOIN search.public_filter_target t USING(partition_no,physical_target)
                     WHERE a.installed AND (r.partition_no,r.id,r.physical_target)=($1,$2,$3)
                       AND t.incarnation=$5 AND r.state='active' AND r.consumer=$6 AND r.definition=$7
                   ) r ON true`,
                  [
                    identity.partition,
                    identity.id,
                    consumer.physicalTarget,
                    input.definition.meaning.digest,
                    incarnation,
                    encodedConsumer,
                    installedDefinition,
                    ...(bookScope ? [bookScope.prefix, bookScope.generation, bookScope.incarnation] : []),
                  ],
                  { points: 4, keys: 10, writes: 0 },
                )
              ).rows[0];
        if (bookScope) {
          if (!Array.isArray(bookReplay?.book_kinds)) return bookRefusal('incarnation_changed');
          // The former Book binding read charged its returned allocation row separately.
          meter.rows++;
          if (!isDeepStrictEqual([...bookReplay.book_kinds].sort(), [...bookScope.kinds].sort()))
            return bookRefusal('dependency_unavailable');
        }
        const installed =
          bookReplay?.installed ?? (await hasReleaseAuthority(pool, meter, input.definition.meaning.digest));
        const encodedDefinition = (installed && installedDefinition) || storedDefinition(input.definition, installed);
        const work = bookReplay?.installed
          ? bookReplay.id === identity.id
            ? registrationWork(bookReplay)
            : undefined
          : (
              await registeredWork(meter, identity.partition, consumer.physicalTarget, incarnation, [
                { id: identity.id, consumer: encodedConsumer, definition: encodedDefinition },
              ])
            ).get(identity.id);
        if (bookScope && bookSearch) {
          // Cold and warm paths qualify the physical index after all read-only lookups.
          // The same check guards a miss's target and registration writes.
          if (!(await discoveryPhysicalTargetMatches(bookSearch, bookScope, 'canonical')))
            return bookRefusal('incarnation_changed');
          check(context);
        }
        if (work !== undefined) {
          return {
            status: 'registered' as const,
            registration: identity,
            consumer,
            ...work,
            ...(bookReplay?.installed &&
              installedDefinition !== undefined && {
                bookRegistrationReplay: {
                  registration: identity,
                  registeredDefinition: installedDefinition,
                  ...(typeof bookReplay.book_withdrawal_ready_placement === 'boolean' && {
                    bookWithdrawalReadyPlacement: bookReplay.book_withdrawal_ready_placement,
                  }),
                },
              }),
            cost: meter,
          };
        }
        // A UUID-only replay without a Book scope still needs a native read before writes.
        if (
          !bookScope &&
          replayIncarnation !== undefined &&
          (await native(search, meter, context, input.physicalTarget)) !== incarnation
        )
          throw new Failure('binding_mismatch');
        await transaction(meter, async (client) => {
          if ((await lockCopyAdmission(client, meter, consumer.physicalTarget)).rowCount) {
            // An exact registration replay needs no new target or copy and cannot change incarnation.
            const replay = (encoded: string) =>
              sql(
                client,
                meter,
                `SELECT 1 FROM search.public_filter_registration r
                 JOIN search.public_filter_target t USING (partition_no,physical_target)
                 WHERE (r.partition_no,r.id,r.physical_target) = ($1,$2,$3)
                   AND t.incarnation=$4 AND r.consumer=$5 AND r.definition=$6 AND r.state='active'`,
                [identity.partition, identity.id, consumer.physicalTarget, incarnation, encodedConsumer, encoded],
              );
            if (!(await replay(encodedDefinition)).rowCount) {
              const previous = installed && encodeEmbeddedDefinition(input.definition);
              if (!previous || !(await replay(previous)).rowCount) throw new Failure('binding_mismatch');
            }
            return;
          }
          await sql(
            client,
            meter,
            `INSERT INTO search.public_filter_target VALUES ($1,$2,$3) ON CONFLICT (partition_no,physical_target) DO UPDATE SET incarnation=EXCLUDED.incarnation`,
            [identity.partition, consumer.physicalTarget, incarnation],
          );
          const result = await sql(
            client,
            meter,
            `INSERT INTO search.public_filter_registration VALUES ($1,$2,$3,$4,$5,'active')
            ON CONFLICT (partition_no,id) DO UPDATE SET id=EXCLUDED.id WHERE public_filter_registration.consumer=EXCLUDED.consumer AND public_filter_registration.definition=EXCLUDED.definition AND public_filter_registration.state='active' RETURNING id`,
            [identity.partition, identity.id, consumer.physicalTarget, encodedConsumer, encodedDefinition],
          );
          if (result.rowCount) return;
          const previous = installed && encodeEmbeddedDefinition(input.definition);
          if (!previous) throw new Failure('binding_mismatch');
          // Convert an exact embedded definition under the same registration and writer admission lock.
          const upgraded = await sql(
            client,
            meter,
            `UPDATE search.public_filter_registration SET definition=$6
             WHERE (partition_no,id,physical_target)=($1,$2,$3)
               AND consumer=$4 AND definition=$5 AND state='active' RETURNING id`,
            [identity.partition, identity.id, consumer.physicalTarget, encodedConsumer, previous, encodedDefinition],
          );
          if (!upgraded.rowCount) throw new Failure('binding_mismatch');
        });
        return { status: 'registered' as const, registration: identity, consumer, cost: meter };
      });
    },
    openPit(request, search, context, admitPhysicalOpen, claimWork) {
      const input = copyCustodyInput(request);
      lifetime(input.keepAliveMs);
      const rankedOpen = claimWork?.rankedOpen;
      requireValue((input.claim !== undefined) === Boolean(admitPhysicalOpen || rankedOpen));
      if (claimWork) requireValue(input.claim !== undefined);
      const trackBookRank = input.retainBookRankCopyCut !== undefined;
      const requireBookRank = input.retainBookRankCopyCut === 'required';
      const boundBookPit = rankedOpen !== undefined && search.boundBookPit === true;
      const compareReader = claimWork?.discoveryReader === true && search.discoveryReaderLease === true;
      if (compareReader)
        requireValue(!!admitPhysicalOpen && !trackBookRank && !rankedOpen && !claimWork?.bookRequestCapture);
      if (rankedOpen) requireValue(requireBookRank && !admitPhysicalOpen);
      if (trackBookRank) requireValue(input.claim !== undefined);
      if (input.retainRankedPageUse) requireValue(requireBookRank);
      const firstWindow = claimWork?.firstWindow;
      if (firstWindow) requireValue(input.retainRankedPageUse && rankedOpen && claimWork?.bookRequestCapture);
      if (input.claim !== undefined) {
        requireValue(
          input.registration.partition === 0 &&
            input.claim === input.covered.observation &&
            /^0:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input.claim),
        );
      }
      text(input.covered.observation);
      return run(context, async (meter, context) => {
        const readOwner = async () => {
          const owners = bookRows(
            'pitOwner',
            JSON.stringify([input.registration.partition, trackBookRank]),
            input.registration.id,
            input.registration.id,
            meter,
            (ids, shared) => {
              const rankKeys = DISCOVERY_BOOK_RANK_CUT_KEYS * ids.length;
              return sql(
                pool,
                shared,
                `SELECT r.id,r.consumer${trackBookRank ? bookRankCutColumn : ''} FROM search.public_filter_registration r
             JOIN search.public_filter_target t USING(partition_no,physical_target)
             WHERE r.partition_no=$1 AND r.id=ANY($2::text[]) AND r.state='active'`,
                [input.registration.partition, ids],
                trackBookRank ? { points: 2 * ids.length + rankKeys, keys: 2 + rankKeys, writes: 0 } : undefined,
              );
            },
          );
          const owner = owners ? await owners : await registeredOwner(input.registration, meter, trackBookRank);
          if (!owner) throw new Failure('definition_missing');
          return owner;
        };
        const checkTarget = async (consumer: PublicFilterConsumer, step: 'beforePit' | 'afterPit') => {
          const batch = bookBindingStep(
            step,
            search,
            consumer.physicalTarget,
            input.registration.id,
            context.deadline,
            null,
            async (members, deadline) => {
              const shared = operationCost(pool, { deadline });
              try {
                const incarnation = await native(search, shared, { deadline }, consumer.physicalTarget);
                return members.map((_, i) => ({ incarnation, cost: bookCostShare(shared, i, members.length) }));
              } catch (error) {
                const failed = failure(error, shared);
                return members.map((_, i) => ({ ...failed, cost: bookCostShare(shared, i, members.length) }));
              }
            },
          );
          if (!batch)
            return rankedOpen
              ? readRankedPitIdentity(search, consumer, step, context, meter)
              : native(search, meter, context, consumer.physicalTarget);
          const result = await batch;
          for (const k of Object.keys(meter) as (keyof Meter)[]) meter[k] += result.cost[k];
          if ('reason' in result) throw new Failure(result.reason);
          return result.incarnation;
        };
        let fund: (() => void) | undefined;
        let dispatched = false;
        let discarded = false;
        let openedAt = 0;
        let readerScope: string | undefined;
        let donor: CustodyUse | undefined;
        let encoding: string;
        let consumer: PublicFilterConsumer;
        let rankCopyCut: RankedBookPitOwner['cut'] | null | undefined;
        let allowRankHistory = false;
        let opened: {
          pit_id: string;
          _shards?: PhysicalPitStats['_shards'] & { skipped: number; failures?: unknown };
          discarded?: true;
          live_uuid?: string;
        };
        try {
          if (rankedOpen) {
            const grant = await rankedOpen();
            if (!grant) throw new Failure('binding_mismatch');
            if (grant.status === 'rank_pending') throw new Failure('identity_pending');
            // Record the sole opener before charging or calling the engine.
            fund = grant.fund;
            fund();
            encoding = grant.owner.consumer;
            rankCopyCut = grant.owner.cut;
            allowRankHistory = grant.allowRankHistory === true;
          } else {
            const owner = await readOwner();
            encoding = owner.consumer;
            rankCopyCut = owner.book_rank_copy_cut;
          }
          if (requireBookRank && rankCopyCut == null) throw new Failure('identity_pending');
          consumer = decode<PublicFilterConsumer>(encoding);
          publicFilterCatalogue(consumer);
          if (!boundBookPit && (await checkTarget(consumer, 'beforePit')) !== consumer.incarnation)
            throw new Failure('binding_mismatch');
          if (compareReader) {
            requireValue(/discovery-g[1-9][0-9]*$/.test(consumer.physicalTarget));
            readerScope = JSON.stringify([consumer.physicalTarget, consumer.incarnation]);
          }
          if (admitPhysicalOpen) {
            // Before this grant, the durable intent proves the physical request could never have run.
            fund = await admitPhysicalOpen();
            if (!fund) throw new Failure('binding_mismatch');
            fund();
          }
          let confirmed: string | undefined;
          if (readerScope) {
            const token = randomUUID();
            const reserved = await sql(pool, meter, reserveDiscoveryReader, [readerScope, context.deadline, token], {
              points: 4,
              keys: 10,
              writes: 1,
            });
            const candidate = reserved.rows[0];
            if (candidate) {
              donor = { observation: candidate.observation, token };
              requireValue(candidate.id === digest(candidate.locator));
              openedAt = Date.now();
              const proof = await engine<{ same: boolean; pit_id?: string; live_uuid?: string }>(
                search,
                meter,
                context,
                'POST',
                '/_rezics_discovery_pit/' + consumer.physicalTarget,
                { pit_id: candidate.locator },
                {
                  query: { index_uuid: consumer.incarnation, keep_alive_ms: String(input.keepAliveMs) },
                  requireOk: true,
                },
              );
              if (
                proof?.same === true &&
                Object.keys(proof).length === 3 &&
                proof.pit_id === candidate.locator &&
                proof.live_uuid === consumer.incarnation
              ) {
                confirmed = candidate.locator;
              } else {
                requireValue(proof?.same === false && Object.keys(proof).length === 1);
                await deleteReference(pool, meter, donor);
                await wakeDrainedReference(donor.observation, meter);
                donor = undefined;
              }
            }
          }
          if (confirmed === undefined) openedAt = Date.now();
          opened =
            confirmed !== undefined
              ? { pit_id: confirmed }
              : await engine<typeof opened>(
                  search,
                  meter,
                  context,
                  'POST',
                  boundBookPit
                    ? `/_rezics_book_pit/${consumer.physicalTarget}`
                    : `/${consumer.physicalTarget}/_search/point_in_time?keep_alive=${input.keepAliveMs}ms`,
                  undefined,
                  {
                    ...(boundBookPit
                      ? { query: { index_uuid: consumer.incarnation, keep_alive_ms: String(input.keepAliveMs) } }
                      : (requireBookRank || compareReader) && { query: { allow_partial_pit_creation: 'false' } }),
                    onDispatch: () => {
                      dispatched = true;
                    },
                  },
                );
          if (boundBookPit && opened?.discarded !== undefined) {
            discarded = opened.discarded === true && Object.keys(opened).length === 1;
            throw new Failure(discarded ? 'binding_mismatch' : 'observation_lost');
          }
        } catch (error) {
          // An undispatched open or the native exact-deletion receipt proves no PIT is held.
          if (fund && input.claim && (!dispatched || discarded)) {
            const claim = input.claim;
            const cleanup = { deadline: Date.now() + 5_000 };
            const retirement = operationCost(pool, cleanup);
            try {
              await withRequestDeadline(cleanup.deadline, async () => {
                await settleUnretainedServingPit(pool, retirement, input.registration.id, claim);
                if (donor) {
                  await deleteReference(pool, retirement, donor);
                  await wakeDrainedReference(donor.observation, retirement);
                }
              });
            } finally {
              addCost(meter, retirement);
            }
          }
          throw error;
        }
        if (requireBookRank) {
          // Without an exact locator the original claim still owns the uncertain open.
          if (!validText(opened?.pit_id)) throw new Failure('observation_lost');
        } else {
          text(opened.pit_id);
        }
        const q: PublicFilterQueriedObservation = {
          consumer,
          snapshot: {
            kind: 'pit',
            observation: input.claim ?? `${input.registration.partition}:${randomUUID()}`,
            pit: opened.pit_id,
          },
        };
        const rankedPageUse = input.retainRankedPageUse
          ? { observation: q.snapshot.observation, token: randomUUID() }
          : undefined;
        let attemptedRetention = false;
        let scalarCommitPossible = false;
        try {
          const shards = opened._shards;
          // The comparison already checked the one local primary and the exact live PIT.
          // No new physical opening took place on that path.
          if (!donor && (!shards || shards.failed)) throw new Failure('observation_lost');
          if (
            (requireBookRank || (readerScope && !donor)) &&
            (!shards ||
              !completePhysicalShards(shards) ||
              shards.skipped !== 0 ||
              (shards.failures !== undefined && (!Array.isArray(shards.failures) || shards.failures.length !== 0)))
          )
            throw new Failure('observation_lost');
          // A complete multi-primary open stays under ordinary custody. Only one primary can sponsor a lease.
          if (readerScope && !donor && shards?.total !== 1) readerScope = undefined;
          const live = boundBookPit ? opened.live_uuid : await checkTarget(consumer, 'afterPit');
          if (live !== consumer.incarnation) throw new Failure('binding_mismatch');
          claimWork?.observeRank?.('pit_opened');
          if (input.claim) {
            const adoptedWork = firstWindow ? await firstWindow.adopted(q) : undefined;
            const retainedWork = firstWindow ? undefined : claimWork?.retained(q, readerScope ? true : undefined);
            const item = {
              previous_work: claimWork?.previous,
              retained_work: retainedWork,
              registration: input.registration.id,
              bootstrap: input.claim.slice(2),
              observation: q.snapshot.observation,
              consumer: encoding,
              queried: encode(q),
              covered: encode(input.covered),
              expires: openedAt + input.keepAliveMs,
              hash: digest(opened.pit_id),
              pit: opened.pit_id,
              book_rank_copy_cut: trackBookRank ? rankCopyCut : undefined,
              require_book_rank: requireBookRank,
              allow_rank_history: allowRankHistory,
              reference_token: rankedPageUse?.token,
              reference_deadline: rankedPageUse ? context.deadline : undefined,
              request_capture: claimWork?.bookRequestCapture,
              ...(firstWindow && { adoption: { ...firstWindow.adoption, work: adoptedWork } }),
            };
            const scopedRank = item.book_rank_copy_cut?.scope === true;
            const historyKeys = allowRankHistory
              ? DISCOVERY_BOOK_RANK_OPEN_HISTORY_KEYS +
                (scopedRank ? 0 : DISCOVERY_BOOK_RANK_CUT_KEYS + DISCOVERY_BOOK_RANK_SCOPED_KEYS)
              : 0;
            const writesPerRow = firstWindow ? 5 : rankedPageUse ? 4 : 3;
            const persist = async (items: readonly (typeof item)[], shared: Meter) => {
              // The publication gate and target are shared. Every opener still
              // retains its own registration, claim, observation and PIT locator.
              const count = items.length;
              const scoped = items.filter(({ book_rank_copy_cut }) => book_rank_copy_cut?.scope === true).length;
              const strict = items.some(
                ({ book_rank_copy_cut }) => book_rank_copy_cut != null && book_rank_copy_cut.scope !== true,
              );
              const rankKeys =
                (strict ? DISCOVERY_BOOK_RANK_CUT_KEYS : 0) +
                scoped * (DISCOVERY_BOOK_RANK_CUT_KEYS + DISCOVERY_BOOK_RANK_SCOPED_KEYS) +
                count * historyKeys;
              const write = async (client: Queryable) => {
                const result = await sql(
                  client,
                  shared,
                  retainServing,
                  [consumer.physicalTarget, consumer.incarnation, JSON.stringify(items)],
                  {
                    points: 2 + (rankedPageUse ? 6 : 5) * count + rankKeys + (firstWindow ? 6 : 0),
                    keys: 5 + (rankedPageUse ? 14 : 12) * count + rankKeys + (firstWindow ? 12 : 0),
                    writes: 0,
                  },
                );
                shared.rows++; // The native publication lock is included in the call.
                shared.resultWrites += writesPerRow * (result.rowCount ?? 0);
                return result;
              };
              const writeReadCommitted = () =>
                transaction(
                  shared,
                  async (client) => {
                    const retained = await write(client);
                    if (!readerScope) return retained;
                    if (items.length !== 1 || retained.rowCount !== 1 || retained.rows[0].id !== item.observation)
                      throw new Failure('binding_mismatch');
                    const joined = await sql(
                      client,
                      shared,
                      enrollDiscoveryReader,
                      [
                        item.observation,
                        item.hash,
                        item.pit,
                        readerScope,
                        item.expires,
                        donor?.observation ?? null,
                        donor?.token ?? null,
                      ],
                      { points: 6, keys: 18, writes: 2 },
                    );
                    if (joined.rowCount !== 1) throw new Failure('observation_lost');
                    if (donor) await deleteReference(client, shared, donor);
                    return retained;
                  },
                  'BEGIN ISOLATION LEVEL READ COMMITTED',
                );
              const saved = firstWindow
                ? await transaction(
                    shared,
                    async (client) => {
                      const result = await write(client);
                      const retained = result.rows[0];
                      if (
                        !rankedPageUse ||
                        !adoptedWork ||
                        result.rowCount !== 1 ||
                        retained?.id !== q.snapshot.observation ||
                        retained.reference_token !== rankedPageUse.token
                      ) {
                        claimWork?.observeRank?.('retention_unproved');
                        throw new Failure('binding_mismatch');
                      }
                      const quiet = retained.rank_history_used === false ? historyKeys : 0;
                      // With adoption supplied, only the adopted Source and its
                      // exact retained reference can produce this native receipt.
                      // Charge the work through COMMIT before persisting the page.
                      await firstWindow.reserve(client, q, rankedPageUse, adoptedWork, {
                        ...shared,
                        inputKeys: shared.inputKeys - quiet,
                        dependencyPoints: shared.dependencyPoints - quiet,
                        rows: shared.rows - quiet,
                        statements: shared.statements + 1,
                        bytes: shared.bytes + Buffer.byteLength('COMMIT') + 2 * treeByteLength([]),
                      });
                      return result;
                    },
                    'BEGIN ISOLATION LEVEL READ COMMITTED',
                  )
                : rankedPageUse
                  ? await write(pool).catch((error: unknown) => {
                      // This guard fires before the native lock or any write.
                      if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 'PFT01')
                        throw error;
                      return writeReadCommitted();
                    })
                  : await writeReadCommitted();
              // Refund only the confirmed quiet members. A refusal or an uncertain
              // commit keeps the reserved cost of the attempted proof.
              if (historyKeys) {
                const unused =
                  saved.rows.filter(({ rank_history_used }) => rank_history_used === false).length * historyKeys;
                shared.inputKeys -= unused;
                shared.dependencyPoints -= unused;
                shared.rows -= unused;
              }
              return saved;
            };
            claimWork?.observeRank?.('retention_started');
            attemptedRetention = true;
            const group =
              !firstWindow &&
              !readerScope &&
              bookRows(
                'retain',
                JSON.stringify([
                  'serving',
                  consumer.physicalTarget,
                  consumer.incarnation,
                  Boolean(rankedPageUse),
                  scopedRank,
                  allowRankHistory,
                ]),
                item.observation,
                item,
                meter,
                persist,
                writesPerRow,
              );
            const saved = group ? await group : (await persist([item], meter)).rows[0];
            if (!saved || (rankedPageUse && saved.reference_token !== rankedPageUse.token)) {
              claimWork?.observeRank?.('retention_unproved');
              throw new Failure('binding_mismatch');
            }
            if (saved.rank_history_used === true) claimWork?.observeRank?.('retained_history');
            claimWork?.observeRank?.(saved.rank_scoped === true ? 'retained_scoped' : 'retained_strict');
            if (rankedPageUse) check(context);
            return {
              status: 'retained' as const,
              queried: q,
              ...(adoptedWork !== undefined && { claimWork: adoptedWork }),
              ...(retainedWork !== undefined && { claimWork: retainedWork }),
              ...(rankedPageUse && {
                rankedPageUse,
                bookRankCut: saved.rank_scoped === true ? ('scoped' as const) : ('strict' as const),
              }),
              cost: meter,
            };
          }
          const batch = bookRows(
            'retain',
            JSON.stringify([input.registration.partition, consumer.physicalTarget, consumer.incarnation]),
            input.registration.id,
            {
              id: input.registration.id,
              observation: q.snapshot.observation,
              queried: encode(q),
              consumer: encode(consumer),
              covered: encode(input.covered),
              expires: openedAt + input.keepAliveMs,
              pit: opened.pit_id,
              hash: digest(opened.pit_id),
            },
            meter,
            (items, shared) =>
              transaction(shared, async (client) => {
                await sql(client, shared, lockPublicationAdmission, [consumer.physicalTarget]);
                return sql(
                  client,
                  shared,
                  `WITH target AS MATERIALIZED (
                SELECT partition_no,physical_target FROM search.lock_retained_copy_target($2,$3)
                WHERE incarnation=$4 AND NOT EXISTS (SELECT 1 FROM search.identity_writer_gate
                    WHERE partition_no=0 AND physical_target=$3 AND publication_fence IS NOT NULL)), admitted AS MATERIALIZED (
                SELECT r.partition_no,i.* FROM target t JOIN search.public_filter_registration r USING(partition_no,physical_target)
                JOIN jsonb_to_recordset($1) i(id text, observation text, queried text, consumer text, covered text, expires bigint, pit text, hash text)
                  ON i.id=r.id AND i.consumer=r.consumer WHERE r.state='active' ORDER BY r.id FOR SHARE OF r), retained AS (
                INSERT INTO search.public_filter_observation(partition_no,observation,registration,queried,covered,expires_at,state)
                SELECT partition_no,observation,id,queried,covered,expires,'open' FROM admitted RETURNING partition_no,observation,registration),
                owned AS (INSERT INTO search.public_filter_pit SELECT r.partition_no,r.observation,i.hash,i.pit,'owned'
                  FROM retained r JOIN admitted i USING(observation)) SELECT registration AS id FROM retained`,
                  [JSON.stringify(items), input.registration.partition, consumer.physicalTarget, consumer.incarnation],
                );
              }),
          );
          if (batch) {
            if (!(await batch)) throw new Failure('binding_mismatch');
            return { status: 'retained' as const, queried: q, cost: meter };
          }
          return await transaction(meter, async (client) => {
            await admitPreparationWrite(client, meter, { registration: input.registration, consumer });
            const retained = await retain(
              input.registration,
              q,
              input.covered,
              openedAt + input.keepAliveMs,
              null,
              meter,
              client,
            );
            // From here COMMIT can make this reader discoverable by the next worker.
            scalarCommitPossible = true;
            return retained;
          });
        } catch (error) {
          if (!input.claim) {
            // A lost COMMIT reply can retire the step's only connection. The
            // original cut keeps any committed PIT. An unretained one expires.
            if (!scalarCommitPossible) await deletePit(opened.pit_id, search, context, meter);
          } else {
            // Only the sole physical opener can supply this exact deletion receipt.
            // A late response can settle an uncertain slot even after the caller timed out.
            const claim = input.claim;
            const cleanup = { deadline: Date.now() + 5_000 };
            const retirement = operationCost(pool, cleanup);
            try {
              await withRequestDeadline(cleanup.deadline, async () => {
                if ((rankedPageUse || readerScope) && attemptedRetention) {
                  const outcome = await inspectFailedRankedOpen(retirement, input.registration.id, q);
                  if (outcome === 'retained') {
                    if (firstWindow && rankedPageUse) {
                      addCost(retirement, (await api.release(rankedPageUse, cleanup)).cost);
                      addCost(
                        retirement,
                        await retireServingPitClaim(
                          pool,
                          search,
                          q.consumer.physicalTarget.replace(/discovery-g[1-9][0-9]*$/, ''),
                          cleanup,
                          { registration: input.registration.id, bootstrap: claim },
                        ),
                      );
                    } else {
                      const closed = await api.closeObservation(q, search, cleanup, rankedPageUse);
                      addCost(retirement, closed.cost);
                    }
                    return;
                  }
                  if (outcome !== 'unretained') return;
                }
                // A donor never dispatched an open for this claim. Release only the reference
                // after the retention outcome is known. A lost release expires independently.
                if (!donor) await deletePit(opened.pit_id, search, cleanup, retirement);
                await settleUnretainedServingPit(pool, retirement, input.registration.id, claim);
                if (donor) {
                  await deleteReference(pool, retirement, donor);
                  await wakeDrainedReference(donor.observation, retirement);
                }
              });
            } finally {
              addCost(meter, retirement);
            }
          }
          throw error;
        }
      });
    },
    retainPrepared(request, context) {
      const input = copyCustodyInput(request);
      rows(input.rows);
      text(input.build);
      text(input.covered.observation);
      requireValue(typeof input.generation === 'bigint' && input.generation > 0n && input.expiresAt > Date.now());
      return run(context, async (meter) => {
        const consumer = await registered(input.registration, meter);
        return transaction(meter, async (client) => {
          await admitPreparationWrite(client, meter, { registration: input.registration, consumer });
          const saved = await sql(
            client,
            meter,
            `INSERT INTO search.public_filter_prepared(partition_no,registration,build,generation,rows) VALUES ($1,$2,$3,$4,$5)
            ON CONFLICT (partition_no,registration,build,generation) DO UPDATE SET build=EXCLUDED.build
            WHERE public_filter_prepared.state='active' AND public_filter_prepared.segment_state='legacy'
              AND public_filter_prepared.rows=EXCLUDED.rows RETURNING build`,
            [
              input.registration.partition,
              input.registration.id,
              input.build,
              input.generation.toString(),
              encode(input.rows),
            ],
          );
          if (!saved.rowCount) throw new Failure('binding_mismatch');
          return retain(
            input.registration,
            {
              consumer,
              snapshot: {
                kind: 'prepared',
                observation: `${input.registration.partition}:${randomUUID()}`,
                build: input.build,
                generation: input.generation,
              },
            },
            input.covered,
            input.expiresAt,
            input.rows,
            meter,
            client,
          );
        });
      });
    },
    retainFacetPopulation(request, context) {
      const input = copyCustodyInput(request);
      registration(input.registration);
      text(input.build);
      text(input.property);
      const now = Date.now();
      requireValue(
        input.covered.observation === input.build &&
          Number.isSafeInteger(input.expiresAt) &&
          input.expiresAt > now &&
          input.expiresAt <= now + FACET_PREPARATION_LIFETIME_MS,
      );
      return run(context, async (meter) => {
        const consumer = await registered(input.registration, meter);
        const marker = { storage: 'facet-population-v1', property: input.property, build: input.build };
        const key = {
          partition_no: input.registration.partition,
          registration: input.registration.id,
          build: input.build,
        };
        return transaction(meter, async (client) => {
          await admitPreparationWrite(client, meter, { registration: input.registration, consumer });
          // Only the original owner of a bound facet definition can retain this
          // descriptor. It cannot attest raw exhaustion or enter the hit reader.
          const saved = await sql(
            client,
            meter,
            facetMarker.sql,
            nativeQueryValues(facetMarker, { ...key, marker: encode(marker), property: input.property }),
          );
          if (saved.rowCount !== 1 || typeof saved.rows[0]?.created !== 'boolean')
            throw new Failure('binding_mismatch');
          if (!saved.rows[0]!.created) {
            const row = await nativeSourceQuery(meteredQueries(client, meter), facetReceipt, {
              ...key,
              now_ms: String(Date.now()),
            });
            if (!row) throw new Failure('observation_lost');
            const value = decode<PublicFilterQueriedObservation>(row.queried);
            queried(value);
            if (
              row.covered !== encode(input.covered) ||
              row.prepared_rows !== encode(marker) ||
              !isDeepStrictEqual(value.consumer, consumer) ||
              value.snapshot.kind !== 'prepared' ||
              value.snapshot.build !== input.build ||
              value.snapshot.generation !== 1n
            )
              throw new Failure('binding_mismatch');
            return { status: 'retained' as const, queried: value, cost: meter };
          }
          const prepared = { build: input.build, generation: 1n };
          return retain(
            input.registration,
            {
              consumer,
              snapshot: {
                kind: 'prepared',
                observation: `${input.registration.partition}:${randomUUID()}`,
                ...prepared,
              },
            },
            input.covered,
            input.expiresAt,
            marker,
            meter,
            client,
            prepared,
          );
        });
      });
    },
    readPreparationFrontier(request, context) {
      const input = copyCustodyInput(request);
      registration(input.registration);
      text(input.build);
      requireValue(typeof input.generation === 'bigint' && input.generation > 0n);
      return run(context, async (meter) => {
        await registered(input.registration, meter);
        const result = await sql(
          pool,
          meter,
          `SELECT population_job,population_verified,segment_state,raw_count,output_count,source_cursor,raw_exhausted,literal_rank
           FROM search.public_filter_prepared
           WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric)`,
          [input.registration.partition, input.registration.id, input.build, input.generation.toString()],
        );
        return {
          status: 'found' as const,
          frontier: preparationFrontier(result.rows[0]),
          cost: meter,
        };
      });
    },
    openLiteralStep(request, context) {
      const input = copyCustodyInput(request);
      queried(input.queried);
      registration(input.registration);
      const binding = literalBinding(input);
      return run(context, async (meter, lifetime) => {
        const use = { observation: input.queried.snapshot.observation, token: randomUUID() };
        // The volatile admission function takes the publication lock, then
        // reads its fresh gate and the original owners inside this statement.
        meter.statements += 2;
        const result = await sql(
          pool,
          meter,
          openLiteral.sql,
          nativeQueryValues(openLiteral, {
            ...binding,
            token: use.token,
            expires: String(Math.min(lifetime.deadline, Date.now() + 300_000)),
          }),
          { points: 8, keys: 12, writes: 1 },
        );
        const row = result.rows[0];
        if (!row) throw new Failure('observation_lost');
        return {
          status: 'acquired' as const,
          use,
          frontier: preparationFrontier(row.segment_state === null ? undefined : row),
          ...(row.queried && { queried: decode<PublicFilterQueriedObservation>(row.queried) }),
          cost: meter,
        };
      });
    },
    appendPreparationSegment(request, context) {
      const input = copyCustodyInput(request);
      registration(input.registration);
      text(input.consumer.physicalTarget);
      text(input.consumer.incarnation);
      text(input.build);
      requireValue(typeof input.generation === 'bigint' && input.generation > 0n);
      requireValue(input.entries.length <= 100);
      requireValue(Number.isInteger(input.expected.rawCount) && Number.isInteger(input.expected.outputCount));
      for (const [index, entry] of input.entries.entries()) {
        requireValue(entry.rawOrdinal === input.expected.rawCount + index);
        if (entry.outputOrdinal !== null) requireValue(Number.isInteger(entry.outputOrdinal));
      }
      if (input.literal) {
        queried(input.literal.queried);
        const { use } = input.literal;
        const advance = literalAdvance(input);
        const n = input.entries.length;
        return run(context, async (meter) => {
          meter.statements += 2;
          // Include the transition table, ordinal keys and inserted witnesses.
          meter.rows += 2 + 4 * n;
          const result = await sql(pool, meter, appendLiteral.sql, nativeQueryValues(appendLiteral, advance), {
            points: 10,
            keys: 24 + n,
            writes: 2 + n + Number(input.rawExhausted),
          });
          const row = result.rows[0];
          if (!row || (!row.replayed && row.added !== n) || Boolean(row.queried) !== input.rawExhausted)
            throw new Failure('observation_lost');
          if (!row.replayed) meter.frontierWrites++;
          await wakeDrainedReference(use.observation, meter);
          return {
            status: row.replayed ? ('replayed' as const) : ('appended' as const),
            ...(row.queried && { queried: decode<PublicFilterQueriedObservation>(row.queried) }),
            cost: meter,
          };
        });
      }
      return run(context, async (meter) => {
        const known = await registered(input.registration, meter);
        if (!isDeepStrictEqual(known, input.consumer)) throw new Failure('binding_mismatch');
        const result = await transaction(meter, async (client) => {
          await admitPreparationWrite(client, meter, input);
          const key = preparationKey(input.registration, input.build, input.generation);
          await sql(
            client,
            meter,
            `INSERT INTO search.public_filter_prepared
              (partition_no,registration,build,generation,rows,state,segment_state,raw_count,output_count,raw_exhausted,source_cursor)
             VALUES ($1,$2,$3,$4,$5,'active','building',0,0,false,NULL)
             ON CONFLICT (partition_no,registration,build,generation) DO NOTHING`,
            [input.registration.partition, input.registration.id, input.build, input.generation.toString(), encode([])],
          );
          const saved = await sql(
            client,
            meter,
            `SELECT population_job,state,segment_state,raw_count,output_count,source_cursor,raw_exhausted,literal_rank
             FROM search.public_filter_prepared
             WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric) FOR UPDATE`,
            [input.registration.partition, input.registration.id, input.build, input.generation.toString()],
          );
          const row = saved.rows[0];
          if (
            !row ||
            row.literal_rank ||
            (row.population_job && row.population_job !== input.populationJob) ||
            row.state !== 'active' ||
            (row.segment_state !== 'building' && row.segment_state !== 'complete')
          )
            throw new Failure('binding_mismatch');
          const current = preparationFrontier(row);
          const nextRaw = input.expected.rawCount + input.entries.length;
          const nextOutput =
            input.expected.outputCount + input.entries.filter((entry) => entry.outputOrdinal !== null).length;
          const nextCursor = preparationCursor(input.after);
          const sameNext =
            current.rawCount === nextRaw &&
            current.outputCount === nextOutput &&
            current.rawExhausted === input.rawExhausted &&
            (row.source_cursor ?? null) === nextCursor;
          const replay =
            sameNext &&
            input.expected.rawCount <= current.rawCount &&
            (input.entries.length > 0 || current.rawExhausted);
          if (replay) {
            const prior = await readSegmentReplay(
              (statement, values) => sql(client, meter, statement, values),
              key,
              input.expected.rawCount,
              nextRaw,
            );
            if (
              prior.rows.length === input.entries.length &&
              prior.rows.every((savedEntry, index) => {
                const requested = input.entries[index]!;
                return (
                  savedEntry.raw_ordinal === requested.rawOrdinal &&
                  savedEntry.output_ordinal === requested.outputOrdinal &&
                  isDeepStrictEqual(savedEntry.payload, requested.payload)
                );
              })
            )
              return 'replayed' as const;
            throw new Failure('binding_mismatch');
          }
          if (
            current.state !== 'building' ||
            current.rawExhausted ||
            current.rawCount !== input.expected.rawCount ||
            current.outputCount !== input.expected.outputCount ||
            !isDeepStrictEqual(current.after, input.expected.after) ||
            (nextRaw > 1000 && !input.populationJob)
          )
            throw new Failure('observation_lost');
          if (nextRaw > 1000) {
            const admitted = await sql(
              client,
              meter,
              `UPDATE search.public_filter_prepared SET population_job=$5
               WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric)
                 AND (population_job IS NULL OR population_job=$5)
                 AND search.private_population_build($5::uuid,$2,$3,$6::jsonb)
               RETURNING population_job`,
              [
                key.partition,
                key.registration,
                key.build,
                key.generation.toString(),
                input.populationJob,
                input.consumer,
              ],
              { points: 7, keys: 18, writes: 1 },
            );
            if (admitted.rowCount !== 1) throw new Failure('binding_mismatch');
          }
          let nextOutputOrdinal = input.expected.outputCount;
          for (const entry of input.entries) {
            if (entry.outputOrdinal !== null) {
              if (entry.outputOrdinal !== nextOutputOrdinal) throw new Failure('binding_mismatch');
              nextOutputOrdinal++;
            }
          }
          // The transition-table check reads the offered rows and at most their
          // single original parent. Its narrow registered build stays on the indexed frontier.
          meter.rows += input.entries.length;
          if (nextRaw > 1000 && input.entries.length) {
            meter.inputKeys += 4;
            meter.dependencyPoints++;
            meter.rows++;
          }
          const inserted = await insertSegmentRows(
            (statement, values) => sql(client, meter, statement, values),
            key,
            input.entries,
          );
          if (inserted !== input.entries.length) throw new Failure('binding_mismatch');
          const advanced = await sql(
            client,
            meter,
            `UPDATE search.public_filter_prepared SET raw_count=$5,output_count=$6,source_cursor=$7,raw_exhausted=$8
             WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric)
               AND state='active' AND segment_state='building' AND raw_count=$9 AND output_count=$10
               AND raw_exhausted=false RETURNING raw_count`,
            [
              input.registration.partition,
              input.registration.id,
              input.build,
              input.generation.toString(),
              nextRaw,
              nextOutput,
              nextCursor,
              input.rawExhausted,
              input.expected.rawCount,
              input.expected.outputCount,
            ],
          );
          if (advanced.rowCount !== 1) throw new Failure('observation_lost');
          meter.frontierWrites++;
          return 'appended' as const;
        });
        return { status: result, cost: meter };
      });
    },
    retainPreparedSegments(request, context) {
      const input = copyCustodyInput(request);
      registration(input.registration);
      text(input.build);
      text(input.covered.observation);
      requireValue(typeof input.generation === 'bigint' && input.generation > 0n);
      requireValue(Number.isInteger(input.rawCount) && input.rawCount >= 0 && input.rawCount < 2 ** 31);
      requireValue(
        Number.isInteger(input.outputCount) && input.outputCount >= 0 && input.outputCount <= input.rawCount,
      );
      requireValue(Number.isSafeInteger(input.expiresAt) && input.expiresAt > Date.now());
      return run(context, async (meter) => {
        const consumer = await registered(input.registration, meter);
        return transaction(meter, async (client) => {
          await admitPreparationWrite(client, meter, { registration: input.registration, consumer });
          const prepared = await sql(
            client,
            meter,
            `SELECT population_job,state,segment_state,raw_count,output_count,source_cursor,raw_exhausted,literal_rank
             FROM search.public_filter_prepared
             WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric) FOR UPDATE`,
            [input.registration.partition, input.registration.id, input.build, input.generation.toString()],
          );
          const frontier = preparationFrontier(prepared.rows[0]);
          if (
            prepared.rows[0]?.state !== 'active' ||
            (frontier.literal
              ? input.populationJob !== undefined || input.covered.observation !== input.build
              : input.rawCount > 1000 &&
                (!input.populationJob || prepared.rows[0]?.population_job !== input.populationJob)) ||
            (frontier.state !== 'building' && frontier.state !== 'complete') ||
            !frontier.rawExhausted ||
            frontier.rawCount !== input.rawCount ||
            frontier.outputCount !== input.outputCount
          )
            throw new Failure('observation_lost');
          const prior = await sql(
            client,
            meter,
            `SELECT queried,covered,expires_at FROM search.public_filter_observation
             WHERE (partition_no,registration,prepared_build,prepared_generation)=($1,$2,$3,$4::numeric)
               AND state='open' ORDER BY observation DESC LIMIT 1`,
            [input.registration.partition, input.registration.id, input.build, input.generation.toString()],
          );
          // EOF created the sole observation in the append transaction.
          // A replay cannot recreate it after withdrawal or refresh its expiry.
          if (
            frontier.literal &&
            (!prior.rowCount ||
              prior.rows[0]!.covered !== encode(input.covered) ||
              Number(prior.rows[0]!.expires_at) <= Date.now())
          )
            throw new Failure('observation_lost');
          if (prior.rowCount) {
            const queriedValue = decode<PublicFilterQueriedObservation>(prior.rows[0]!.queried);
            queried(queriedValue);
            if (
              queriedValue.consumer.incarnation !== consumer.incarnation ||
              queriedValue.snapshot.kind !== 'prepared' ||
              queriedValue.snapshot.build !== input.build ||
              queriedValue.snapshot.generation !== input.generation
            )
              throw new Failure('binding_mismatch');
            return { status: 'retained' as const, queried: queriedValue, cost: meter };
          }
          const marker = {
            storage: 'segments-v1',
            build: input.build,
            generation: input.generation,
            rawCount: input.rawCount,
            outputCount: input.outputCount,
          };
          return retain(
            input.registration,
            {
              consumer,
              snapshot: {
                kind: 'prepared',
                observation: `${input.registration.partition}:${randomUUID()}`,
                build: input.build,
                generation: input.generation,
              },
            },
            input.covered,
            input.expiresAt,
            marker,
            meter,
            client,
            { build: input.build, generation: input.generation },
          );
        });
      });
    },
    completePreparationBuild(request, context) {
      const input = copyCustodyInput(request);
      queried(input.queried);
      requireValue(input.queried.snapshot.kind === 'prepared');
      requireValue(Number.isInteger(input.rawCount) && input.rawCount >= 0 && input.rawCount < 2 ** 31);
      requireValue(
        Number.isInteger(input.outputCount) && input.outputCount >= 0 && input.outputCount <= input.rawCount,
      );
      return run(context, async (meter) => {
        const q = input.queried;
        if (q.snapshot.kind !== 'prepared') throw new Failure('binding_mismatch');
        return transaction(meter, async (client) => {
          const snapshot = q.snapshot;
          if (snapshot.kind !== 'prepared') throw new Failure('binding_mismatch');
          const found = await sql(
            client,
            meter,
            `SELECT o.state,o.queried,o.registration,p.state AS prepared_state,p.segment_state,p.raw_count,p.output_count,
                    p.raw_exhausted,p.population_job,p.verified_raw,p.verified_output,p.literal_rank
             FROM search.public_filter_observation o
             JOIN search.public_filter_prepared p
               ON (p.partition_no,p.registration,p.build,p.generation)=
                  (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
             WHERE (o.partition_no,o.observation)=($1,$2) AND o.queried=$3
               AND o.prepared_build=$4 AND o.prepared_generation=$5::numeric
               AND (NOT p.literal_rank OR (o.expires_at>$6 AND o.covered=$7 AND EXISTS (
                 SELECT FROM semantic.public_filter_bootstrap b
                 WHERE (b.partition_no,b.bootstrap)=(o.partition_no,CASE WHEN p.literal_rank THEN substring(p.build FROM 3)::uuid END)
                   AND b.queried=o.observation AND b.state='adopted' AND b.snapshot_kind='prepared'
                   AND b.publication_job IS NULL AND b.coverage_publication IS NOT NULL FOR SHARE OF b
               )))
             FOR UPDATE OF o,p`,
            [
              partition(snapshot.observation),
              snapshot.observation,
              encode(q),
              snapshot.build,
              snapshot.generation.toString(),
              Date.now(),
              encode({ observation: snapshot.build }),
            ],
          );
          const row = found.rows[0];
          if (!row || row.state !== 'open' || row.prepared_state !== 'active') throw new Failure('observation_lost');
          if (
            row.literal_rank
              ? input.populationJob !== undefined
              : input.rawCount > 1000 && (!input.populationJob || row.population_job !== input.populationJob)
          )
            throw new Failure('binding_mismatch');
          if (row.segment_state === 'complete') {
            if (row.raw_count !== input.rawCount || row.output_count !== input.outputCount)
              throw new Failure('binding_mismatch');
            return { status: 'complete' as const, cost: meter };
          }
          if (
            row.segment_state !== 'building' ||
            !row.raw_exhausted ||
            row.raw_count !== input.rawCount ||
            row.output_count !== input.outputCount
          )
            throw new Failure('observation_lost');
          if (row.population_job && row.raw_count > 1000) {
            // A publication can have arbitrarily many pages. Verify the same contiguous
            // raw and selected-output ordinals in bounded passes under the build lock.
            const from = Number(row.verified_raw);
            let output = Number(row.verified_output);
            const end = Math.min(input.rawCount, from + 100);
            const page = await sql(
              client,
              meter,
              `SELECT raw_ordinal,output_ordinal FROM search.public_filter_preparation_segment
              WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric)
              AND raw_ordinal >= $5 AND raw_ordinal < $6 ORDER BY raw_ordinal LIMIT 100`,
              [
                partition(snapshot.observation),
                row.registration,
                snapshot.build,
                snapshot.generation.toString(),
                from,
                end,
              ],
            );
            if (page.rows.length !== end - from) throw new Failure('observation_lost');
            for (const [offset, entry] of page.rows.entries()) {
              if (entry.raw_ordinal !== from + offset) throw new Failure('observation_lost');
              if (entry.output_ordinal !== null) {
                if (entry.output_ordinal !== output) throw new Failure('observation_lost');
                output++;
              }
            }
            if (end === input.rawCount) {
              if (output !== input.outputCount) throw new Failure('observation_lost');
              const tail = await sql(
                client,
                meter,
                `SELECT 1 WHERE EXISTS (SELECT FROM search.public_filter_preparation_segment
                WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric) AND raw_ordinal >= $5)
                OR EXISTS (SELECT FROM search.public_filter_preparation_segment
                WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric) AND output_ordinal >= $6)`,
                [
                  partition(snapshot.observation),
                  row.registration,
                  snapshot.build,
                  snapshot.generation.toString(),
                  input.rawCount,
                  input.outputCount,
                ],
                { points: 2, keys: 10, writes: 0 },
              );
              if (tail.rowCount) throw new Failure('observation_lost');
            }
            await sql(
              client,
              meter,
              `UPDATE search.public_filter_prepared SET verified_raw=$5,verified_output=$6
              WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric)`,
              [
                partition(snapshot.observation),
                row.registration,
                snapshot.build,
                snapshot.generation.toString(),
                end,
                output,
              ],
            );
            meter.frontierWrites++;
            if (end < input.rawCount) return { status: 'verifying' as const, cost: meter };
          } else if (!row.literal_rank) {
            // The scored append advances over exactly its immutable witnesses
            // and any loss retires the parent. No whole-ranking recount.
            const exact = await sql(
              client,
              meter,
              `SELECT count(*)::integer AS raw_count,min(raw_ordinal) AS first_raw,max(raw_ordinal) AS last_raw,
                    count(output_ordinal)::integer AS output_count,min(output_ordinal) AS first_output,
                    max(output_ordinal) AS last_output
             FROM search.public_filter_preparation_segment
             WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric)`,
              [partition(snapshot.observation), row.registration, snapshot.build, snapshot.generation.toString()],
            );
            const counts = exact.rows[0]!;
            const rawCount = Number(counts.raw_count);
            const outputCount = Number(counts.output_count);
            const rawComplete =
              rawCount === input.rawCount &&
              (rawCount === 0 || (counts.first_raw === 0 && counts.last_raw === rawCount - 1));
            const outputComplete =
              outputCount === input.outputCount &&
              (outputCount === 0 || (counts.first_output === 0 && counts.last_output === outputCount - 1));
            if (!rawComplete || !outputComplete) throw new Failure('observation_lost');
          }
          const completed = await sql(
            client,
            meter,
            `UPDATE search.public_filter_prepared SET segment_state='complete',population_verified=(population_job IS NOT NULL)
             WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric)
               AND state='active' AND segment_state='building' AND raw_exhausted=true
               AND raw_count=$5 AND output_count=$6 RETURNING build`,
            [
              partition(snapshot.observation),
              row.registration,
              snapshot.build,
              snapshot.generation.toString(),
              input.rawCount,
              input.outputCount,
            ],
          );
          if (completed.rowCount !== 1) throw new Failure('observation_lost');
          meter.frontierWrites++;
          return { status: 'complete' as const, cost: meter };
        });
      });
    },
    readPreparedWindow(request, context) {
      const input = copyCustodyInput(request);
      queried(input.queried);
      requireValue(input.queried.snapshot.kind === 'prepared');
      text(input.use.token);
      requireValue(input.use.observation === input.queried.snapshot.observation);
      requireValue(Number.isInteger(input.afterOutputOrdinal) && input.afterOutputOrdinal >= 0);
      if (input.titleWorks !== undefined)
        requireValue(
          input.afterOutputOrdinal === 0 &&
            Array.isArray(input.titleWorks) &&
            input.titleWorks.length === input.size &&
            input.titleWorks.every((id) => typeof id === 'string' && routeOf(id) !== null),
        );
      requireValue(Number.isInteger(input.size) && input.size >= 1 && input.size <= 200);
      if (input.literalAfter !== undefined) {
        if (input.titleWorks !== undefined || (input.literalAfter === null) !== (input.afterOutputOrdinal === 0))
          return run(context, async (meter) => ({ status: 'missing' as const, cost: meter }));
        const seek = literalSeek(input);
        return run(context, async (meter) => {
          const result = await sql(pool, meter, readLiteral.sql, nativeQueryValues(readLiteral, seek), {
            points: 4,
            keys: 8,
            writes: 0,
          });
          const row = result.rows[0];
          meter.rows += result.rows.length;
          if (!row) return { status: 'missing' as const, cost: meter };
          const hits = literalHits(result.rows, input.queried.consumer.physicalTarget);
          if (hits.length !== Math.min(input.size, row.output_count - input.afterOutputOrdinal))
            return { status: 'missing' as const, cost: meter };
          return {
            status: 'ready' as const,
            literalRank: true as const,
            hits,
            rawCount: row.raw_count,
            outputCount: row.output_count,
            cost: meter,
          };
        });
      }
      return run(context, async (meter) =>
        transaction(meter, async (client) => {
          const q = input.queried;
          if (q.snapshot.kind !== 'prepared') throw new Failure('binding_mismatch');
          const observation = await sql(
            client,
            meter,
            `SELECT o.registration FROM search.public_filter_observation o
           JOIN search.public_filter_reference f ON (f.partition_no,f.observation)=(o.partition_no,o.observation)
           WHERE (o.partition_no,o.observation)=($1,$2) AND o.queried=$3 AND o.prepared_build=$4
             AND o.prepared_generation=$5::numeric AND o.state='open' AND o.expires_at>$7
             AND f.token=$6 AND f.expires_at>$7 FOR SHARE OF o,f`,
            [
              partition(q.snapshot.observation),
              q.snapshot.observation,
              encode(q),
              q.snapshot.build,
              q.snapshot.generation.toString(),
              input.use.token,
              Date.now(),
            ],
          );
          if (!observation.rowCount) return { status: 'missing' as const, cost: meter };
          const result = await readSegmentWindow(
            (statement, values) => sql(client, meter, statement, values),
            preparationKey(
              { partition: partition(q.snapshot.observation), id: observation.rows[0]!.registration },
              q.snapshot.build,
              q.snapshot.generation,
            ),
            input.afterOutputOrdinal,
            input.size,
            input.titleWorks,
          );
          const row = result.rows[0];
          if (!row) return { status: 'missing' as const, cost: meter };
          if (row.raw_count > 1000) return { status: 'missing' as const, cost: meter };
          if (row.segment_state !== 'complete' || !row.raw_exhausted)
            return { status: 'preparing' as const, cost: meter };
          const hits = result.rows.flatMap((entry) => (entry.payload === null ? [] : [entry.payload.hit]));
          return {
            status: 'ready' as const,
            hits,
            rawCount: row.raw_count,
            outputCount: row.output_count,
            cost: meter,
          };
        }),
      );
    },
    acquire(q, context, readConsumerWork = false, previousExecution, continuation) {
      const input = copyCustodyInput(q);
      queried(input);
      if (previousExecution !== undefined) text(previousExecution);
      if (continuation)
        requireValue(
          readConsumerWork &&
            previousExecution !== undefined &&
            input.snapshot.kind === 'pit' &&
            repairBootstrap(input) === null &&
            continuation.use.observation === input.snapshot.observation &&
            publicFilterRoleClient(context, pool, 'READ COMMITTED') === continuation.client,
        );
      return run(context, async (meter, context) => {
        const token = continuation?.use.token ?? randomUUID();
        const workColumn = readConsumerWork ? 'o.consumer_work' : 'NULL::text';
        const home = partition(input.snapshot.observation);
        const bootstrap = repairBootstrap(input);
        const batch =
          !continuation &&
          input.snapshot.kind === 'pit' &&
          bootstrap === null &&
          bookRows(
            'reference',
            JSON.stringify([home, input.consumer.physicalTarget, input.consumer.incarnation, readConsumerWork]),
            input.snapshot.observation,
            { observation: input.snapshot.observation, queried: encode(input), token, deadline: context.deadline },
            meter,
            (items, shared) =>
              transaction(shared, async (client) => {
                await sql(client, shared, lockPublicationAdmission, [input.consumer.physicalTarget]);
                return sql(
                  client,
                  shared,
                  `WITH locked AS MATERIALIZED (
              SELECT o.partition_no,i.observation,i.token,i.deadline,${workColumn} AS work,
                CASE WHEN o.book_rank_copy_cut->'scope'='true'::jsonb THEN 'scoped'
                  WHEN o.book_rank_copy_cut IS NOT NULL THEN 'strict' END AS book_rank_cut FROM jsonb_to_recordset($1)
                i(observation text,queried text,token uuid,deadline bigint)
              JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=($2,i.observation)
              JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
              JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
              WHERE o.queried=i.queried AND o.state='open' AND o.expires_at>$3 AND r.state='active'
                AND o.stock_rank_execution IS NULL
                AND r.physical_target=$4 AND t.incarnation=$5 AND NOT EXISTS (SELECT 1 FROM search.identity_writer_gate
                  WHERE partition_no=0 AND physical_target=$4 AND publication_fence IS NOT NULL)
              ORDER BY o.observation FOR UPDATE OF o FOR SHARE OF r,t), enrolled AS (
                INSERT INTO search.public_filter_reference SELECT partition_no,observation,token,least(deadline,$3::bigint+300000) FROM locked
                RETURNING observation)
              SELECT l.observation AS id,l.work,l.book_rank_cut FROM enrolled JOIN locked l USING(observation)`,
                  [JSON.stringify(items), home, Date.now(), input.consumer.physicalTarget, input.consumer.incarnation],
                );
              }),
          );
        if (batch) {
          const row = await batch;
          if (!row) throw new Failure('observation_lost');
          return {
            status: 'acquired' as const,
            use: { observation: input.snapshot.observation, token },
            consumerWork: row.work as string | null,
            ...(row.book_rank_cut && { bookRankCut: row.book_rank_cut as 'strict' | 'scoped' }),
            cost: meter,
          };
        }
        const enroll = async (client: PoolClient) => {
          // Serialize reader enrollment with the ordinary publication admission fence.
          await sql(client, meter, lockPublicationAdmission, [input.consumer.physicalTarget]);
          const withWindow =
            previousExecution !== undefined && readConsumerWork && input.snapshot.kind === 'pit' && bootstrap === null;
          const windowColumn = withWindow
            ? `,(SELECT e.consumer_window FROM search.public_filter_execution e
                  WHERE (e.partition_no,e.observation,e.id)=(l.partition_no,l.observation,$8::text)
                    AND (e.page_id IS NULL OR e.page_status='complete')) AS previous_window`
            : '';
          const result = await sql(
            client,
            meter,
            {
              name: withWindow
                ? 'search_acquire_pit_continuation_v1'
                : readConsumerWork
                  ? 'search_acquire_observation_work_v3'
                  : 'search_acquire_observation_v3',
              text: `WITH locked AS (
          SELECT o.partition_no,o.observation,${workColumn} AS work,
            CASE WHEN o.book_rank_copy_cut->'scope'='true'::jsonb THEN 'scoped'
              WHEN o.book_rank_copy_cut IS NOT NULL THEN 'strict' END AS book_rank_cut
          FROM search.public_filter_observation o
          JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
          JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
          WHERE (o.partition_no,o.observation)=($1,$2) AND o.queried=$3 AND o.state='open'
            AND o.stock_rank_execution IS NULL
            AND ${withWindow ? 'o.expires_at>$4' : '(o.expires_at>$4 OR (o.consumer_bootstrap=$10::text AND o.consumer_work IS NOT NULL))'}
            AND r.state='active' AND t.incarnation=$7
            AND NOT EXISTS (SELECT 1 FROM search.identity_writer_gate g
              WHERE g.partition_no=0 AND g.physical_target=r.physical_target AND g.publication_fence IS NOT NULL)
            ${
              withWindow
                ? ''
                : `AND NOT EXISTS (SELECT 1 FROM search.public_filter_prepared p
              WHERE (p.partition_no,p.registration,p.build,p.generation)=(r.partition_no,r.id,$8::text,$9::bigint)
                AND (p.state='erasing' OR (p.segment_state='building' AND p.raw_exhausted=false)))`
            }
          FOR UPDATE OF o FOR SHARE OF r,t), enrolled AS (
              INSERT INTO search.public_filter_reference SELECT partition_no,observation,$5,$6 FROM locked RETURNING observation)
          SELECT l.work,l.book_rank_cut${windowColumn} FROM enrolled JOIN locked l USING(observation)`,
            },
            [
              partition(input.snapshot.observation),
              input.snapshot.observation,
              encode(input),
              Date.now(),
              token,
              Math.min(context.deadline, Date.now() + 300_000),
              input.consumer.incarnation,
              ...(withWindow
                ? [previousExecution]
                : [
                    input.snapshot.kind === 'prepared' ? input.snapshot.build : null,
                    input.snapshot.kind === 'prepared' ? input.snapshot.generation.toString() : null,
                    bootstrap,
                  ]),
            ],
          );
          if (!result.rowCount) throw new Failure('observation_lost');
          if (withWindow) meter.rows++;
          return {
            status: 'acquired' as const,
            use: continuation?.use ?? { observation: input.snapshot.observation, token },
            consumerWork: result.rows[0].work as string | null,
            ...(withWindow && { previousWindow: result.rows[0].previous_window as string | null }),
            ...(result.rows[0].book_rank_cut && { bookRankCut: result.rows[0].book_rank_cut as 'strict' | 'scoped' }),
            cost: meter,
          };
        };
        return continuation ? enroll(continuation.client) : transaction(meter, enroll);
      });
    },
    appendExecution(request, context) {
      const input = copyCustodyInput(request);
      text(input.execution.id);
      text(input.execution.start.observation);
      rows(input.execution.ownRows);
      return run(context, async (meter) => {
        const result = await sql(
          pool,
          meter,
          `WITH locked AS (
          SELECT o.partition_no,o.observation FROM search.public_filter_observation o JOIN search.public_filter_reference f USING (partition_no,observation)
          WHERE (o.partition_no,o.observation)=($1,$2) AND f.token=$3 AND f.expires_at>$4 AND o.state<>'closed' FOR UPDATE OF o)
          INSERT INTO search.public_filter_execution SELECT partition_no,observation,$5,$6 FROM locked
          ON CONFLICT (partition_no,observation,id) DO UPDATE SET id=EXCLUDED.id WHERE public_filter_execution.execution=EXCLUDED.execution RETURNING id`,
          [
            partition(input.use.observation),
            input.use.observation,
            input.use.token,
            Date.now(),
            input.execution.id,
            encode(input.execution),
          ],
        );
        if (!result.rowCount) throw new Failure('execution_missing');
        return { status: 'appended' as const, cost: meter };
      });
    },
    release(use, context) {
      return run(
        context,
        async (meter) => {
          const home = partition(use.observation);
          const batch = bookRows('release', String(home), use.observation, use, meter, async (items, shared) => {
            const members = JSON.stringify(items);
            const deleted = await sql(
              pool,
              shared,
              `DELETE FROM search.public_filter_reference f USING jsonb_to_recordset($1) i(observation text, token uuid)
              WHERE (f.partition_no,f.observation,f.token)=($2,i.observation,i.token)`,
              [members, home],
            );
            // Only a local closer can use the signal. A new closer reads durable leases itself.
            if (!items.some((item) => drainWaiters.has(item.observation))) return deleted;
            return sql(
              pool,
              shared,
              `SELECT i.observation AS id FROM jsonb_to_recordset($1) i(observation text)
              WHERE NOT EXISTS (SELECT 1 FROM search.public_filter_reference f
                WHERE (f.partition_no,f.observation)=($2,i.observation) AND f.expires_at>$3)`,
              [members, home, Date.now()],
            );
          });
          if (batch) {
            if (await batch) for (const wake of drainWaiters.get(use.observation) ?? []) wake();
            return { status: 'released' as const, cost: meter };
          }
          await deleteReference(pool, meter, use);
          await wakeDrainedReference(use.observation, meter);
          return { status: 'released' as const, cost: meter };
        },
        true,
      );
    },
    releaseBookReference(use, client, context, stockRank) {
      return run(context, async (meter) => {
        let result: QueryResult;
        if (stockRank) {
          const { values, ...statement } = stockBookRankReferenceClose(stockRank, use, context.deadline);
          result = await sql(client, meter, statement, values, { points: 1, keys: 3, writes: 1 });
        } else result = await deleteReference(client, meter, use);
        if (result.rowCount !== 1) throw new Failure('observation_lost');
        return { status: 'released' as const, cost: meter };
      });
    },
    notifyBookReferenceReleased(use, context) {
      return run(
        context,
        async (meter) => {
          await wakeDrainedReference(use.observation, meter);
          return { status: 'released' as const, cost: meter };
        },
        true,
      );
    },
    retainPit(request, context) {
      const input = copyCustodyInput(request);
      text(input.pit);
      queried(input.queried);
      return run(context, async (meter) => {
        const q = input.queried;
        if (q.snapshot.kind !== 'pit' || input.use.observation !== q.snapshot.observation)
          throw new Failure('binding_mismatch');
        const successor = { ...q, snapshot: { ...q.snapshot, pit: input.pit } };
        const home = partition(q.snapshot.observation);
        // Record the late locator for deletion without advancing the tuple of
        // a closing ranked Book. That tuple identifies its durable close lease.
        const batch = bookRows(
          'successor',
          String(home),
          q.snapshot.observation,
          {
            observation: q.snapshot.observation,
            queried: encode(q),
            token: input.use.token,
            hash: digest(input.pit),
            pit: input.pit,
            successor: encode(successor),
          },
          meter,
          (items, shared) =>
            sql(
              pool,
              shared,
              `WITH locked AS MATERIALIZED (
            SELECT o.partition_no,i.* FROM jsonb_to_recordset($1) i(observation text,queried text,token uuid,hash text,pit text,successor text)
            JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=($2,i.observation)
            JOIN search.public_filter_reference f ON (f.partition_no,f.observation,f.token)=(o.partition_no,i.observation,i.token)
            WHERE o.queried=i.queried AND o.state<>'closed' AND o.stock_rank_execution IS NULL
              AND f.expires_at>$3 ORDER BY o.observation FOR UPDATE OF o),
            owned AS (INSERT INTO search.public_filter_pit SELECT partition_no,observation,hash,pit,'owned' FROM locked ON CONFLICT DO NOTHING)
            UPDATE search.public_filter_observation o SET queried=i.successor,revision=revision+1 FROM locked i
            WHERE (o.partition_no,o.observation)=(i.partition_no,i.observation)
              AND (o.state='open' OR o.book_rank_copy_cut IS NULL) RETURNING o.observation AS id`,
              [JSON.stringify(items), home, Date.now()],
            ),
        );
        if (batch) {
          if (!(await batch)) throw new Failure('observation_lost');
          return { status: 'retained' as const, queried: successor, cost: meter };
        }
        const result = await sql(
          pool,
          meter,
          {
            name: 'search_retain_successor_pit_v2',
            text: `WITH locked AS (
          SELECT o.partition_no,o.observation FROM search.public_filter_observation o
          JOIN search.public_filter_reference f USING(partition_no,observation)
          WHERE (o.partition_no,o.observation)=($1,$2) AND o.queried=$3 AND o.state<>'closed'
          AND o.stock_rank_execution IS NULL AND f.token=$4 AND f.expires_at>$5 FOR UPDATE OF o
        ), owned AS (
          INSERT INTO search.public_filter_pit SELECT partition_no,observation,$6,$7,'owned' FROM locked
          ON CONFLICT DO NOTHING
        ) UPDATE search.public_filter_observation o SET queried=$8,revision=revision+1
          FROM locked l WHERE (o.partition_no,o.observation)=(l.partition_no,l.observation)
            AND (o.state='open' OR o.book_rank_copy_cut IS NULL) RETURNING o.observation`,
          },
          [
            partition(q.snapshot.observation),
            q.snapshot.observation,
            encode(q),
            input.use.token,
            Date.now(),
            digest(input.pit),
            input.pit,
            encode(successor),
          ],
        );
        if (!result.rowCount) throw new Failure('observation_lost');
        return { status: 'retained' as const, queried: successor, cost: meter };
      });
    },
    renewPit(q, keepAliveMs, search, context) {
      const input = copyCustodyInput(q);
      queried(input);
      lifetime(keepAliveMs);
      return run(context, async (meter, context) => {
        if (input.snapshot.kind !== 'pit') throw new Failure('binding_mismatch');
        const acquired = await api.acquire(input, context);
        addCost(meter, acquired.cost);
        if (acquired.status !== 'acquired') throw new Failure(acquired.reason);
        try {
          const old = await sql(
            pool,
            meter,
            'SELECT revision FROM search.public_filter_observation WHERE (partition_no,observation)=($1,$2)',
            [partition(input.snapshot.observation), input.snapshot.observation],
          );
          if ((await native(search, meter, context, input.consumer.physicalTarget)) !== input.consumer.incarnation)
            throw new Failure('binding_mismatch');
          const renewedAt = Date.now();
          const response = await engine<{ pit_id?: string; _shards: { failed: number }; timed_out: boolean }>(
            search,
            meter,
            context,
            'POST',
            '/_search',
            {
              size: 0,
              track_total_hits: false,
              query: { match_none: {} },
              pit: { id: input.snapshot.pit, keep_alive: `${keepAliveMs}ms` },
            },
          ).catch(async (error: unknown) => {
            if (error instanceof OpenSearchError && error.status === 404)
              await sql(
                pool,
                meter,
                "UPDATE search.public_filter_observation SET state='closing' WHERE (partition_no,observation)=($1,$2) AND queried=$3 AND revision=$4 AND state='open'",
                [
                  partition(input.snapshot.observation),
                  input.snapshot.observation,
                  encode(input),
                  old.rows[0].revision,
                ],
              );
            throw error;
          });
          const successor: PublicFilterQueriedObservation = {
            consumer: input.consumer,
            snapshot: { ...input.snapshot, pit: response.pit_id ?? input.snapshot.pit },
          };
          await sql(
            pool,
            meter,
            `INSERT INTO search.public_filter_pit VALUES ($1,$2,$3,$4,'owned') ON CONFLICT DO NOTHING`,
            [
              partition(input.snapshot.observation),
              input.snapshot.observation,
              digest(successor.snapshot.kind === 'pit' ? successor.snapshot.pit : ''),
              successor.snapshot.kind === 'pit' ? successor.snapshot.pit : '',
            ],
          );
          if (response.timed_out || response._shards.failed) throw new Failure('observation_lost');
          const updated = await sql(
            pool,
            meter,
            `UPDATE search.public_filter_observation o SET queried=$4,expires_at=$5,revision=o.revision+1 FROM search.public_filter_registration r JOIN search.public_filter_target t USING (partition_no,physical_target)
            WHERE (o.partition_no,o.observation)=($1,$2) AND o.queried=$3 AND o.revision=$6 AND o.state='open' AND o.expires_at>$7
            AND o.stock_rank_execution IS NULL
            AND (r.partition_no,r.id)=(o.partition_no,o.registration) AND r.state='active' AND t.incarnation=$8 RETURNING o.observation`,
            [
              partition(input.snapshot.observation),
              input.snapshot.observation,
              encode(input),
              encode(successor),
              renewedAt + keepAliveMs,
              old.rows[0].revision,
              Date.now(),
              input.consumer.incarnation,
            ],
          );
          if (!updated.rowCount) throw new Failure('observation_lost');
          return { status: 'retained' as const, queried: successor, cost: meter };
        } finally {
          const released = await api.release(acquired.use, context);
          addCost(meter, released.cost);
          if (released.status !== 'released') throw new Failure(released.reason);
        }
      });
    },
    fenceExhaustedBook(q, release, client, context) {
      const input = copyCustodyInput(q);
      queried(input);
      requireValue(input.snapshot.kind === 'pit' && release.observation === input.snapshot.observation);
      return run(context, async (meter) => {
        await closeBarrier(client, input, meter, release);
        return { status: 'fenced' as const, cost: meter };
      });
    },
    closeObservation(q, search, context, release, retireBookSource, committedFence, assetClose) {
      const input = copyCustodyInput(q);
      queried(input);
      if (release) requireValue(release.observation === input.snapshot.observation);
      const independentTarget =
        (retireBookSource || assetClose) &&
        input.snapshot.kind === 'pit' &&
        typeof input.consumer.readDefinition === 'string' &&
        /discovery-g[1-9][0-9]*$/.test(input.consumer.physicalTarget) &&
        /^0:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input.snapshot.observation);
      const ownBookSource = retireBookSource && (release || committedFence) && independentTarget;
      if (committedFence) requireValue(ownBookSource);
      if (assetClose) requireValue(independentTarget && release && !committedFence && !retireBookSource);
      return run(context, async (meter, context) => {
        const values = [partition(input.snapshot.observation), input.snapshot.observation];
        assetClose?.stage?.('barrier');
        const barrier = committedFence ? undefined : await closeBarrier(pool, input, meter, release, assetClose);
        assetClose?.stage?.('inventory');
        if (barrier?.state === 'closed')
          return {
            status: 'closed' as const,
            consumerWork: barrier.consumer_work as string | null,
            cost: meter,
          };
        let publishedHome = false;
        const checkHomeOrder =
          homeOrderObservation(input.snapshot.observation) &&
          /discovery-g[1-9][0-9]*$/.test(input.consumer.physicalTarget);
        const lastReferenceOrPits = `WITH last_ref AS MATERIALIZED (
          SELECT expires_at FROM search.public_filter_reference WHERE (partition_no,observation)=($1,$2)
          ORDER BY expires_at DESC LIMIT 1)
          SELECT expires_at,NULL::text AS id,NULL::text AS locator,NULL::text AS reader_scope FROM last_ref
          UNION ALL (SELECT NULL::bigint,id,locator,reader_scope FROM search.public_filter_pit
            WHERE (partition_no,observation)=($1,$2) AND state='owned' AND NOT EXISTS (SELECT FROM last_ref)
            ORDER BY id LIMIT 32)`;
        const inventory = committedFence
          ? `SELECT o.state,inventory.*
             FROM search.public_filter_observation o
             LEFT JOIN (${lastReferenceOrPits}) inventory ON o.state='closing'
             WHERE (o.partition_no,o.observation)=($1,$2) AND o.queried=$3 AND o.state IN ('closing','closed')`
          : lastReferenceOrPits;
        // The close fence already excludes new readers. Check the Home reader lock in the first inventory exchange.
        const firstInventory = checkHomeOrder
          ? `WITH readers AS MATERIALIZED (${drainHomeOrderReads('$2')})
             SELECT readers.*, inventory.* FROM readers LEFT JOIN (${inventory}) inventory ON readers.drained`
          : inventory;
        const inventoryValues = committedFence ? [...values, encode(input)] : values;
        let expiredReference = false;
        let owned: OwnedLocator[] | undefined;
        const signal = drainSignal(input.snapshot.observation);
        try {
          // At most three indexed maximum probes, including stale delivery and cross-process fallback.
          // Timer fallbacks revalidate halfway and near the deadline, reserving up to 100ms for native close.
          // Release signals can advance a wait; every advance re-reads durable state before deletion.
          for (let attempt = 0; attempt < 3; attempt++) {
            check(context);
            const refs = await sql(pool, meter, attempt === 0 ? firstInventory : inventory, inventoryValues);
            if (attempt === 0 && checkHomeOrder) {
              if (refs.rows[0]?.drained !== true) throw new Failure('deadline');
              publishedHome = refs.rows[0].published === true;
            }
            if (committedFence) {
              if (refs.rows[0]?.state == null) throw new Failure('observation_lost');
              if (refs.rows[0].state === 'closed') {
                // The receipt may outlive a native close completed by another owner.
                // Check exact Source retirement again, with no physical work to repeat.
                owned = [];
                break;
              }
            }
            const last = refs.rows[0]?.expires_at;
            if (last == null) {
              owned = refs.rows.filter((row) => row.id !== null) as OwnedLocator[];
              if (release) for (const wake of drainWaiters.get(release.observation) ?? []) wake();
              break;
            }
            if (Number(last) <= Date.now()) {
              expiredReference = true;
              break;
            }
            if (attempt === 2) throw new Failure('deadline');
            const now = Date.now();
            const remaining = context.deadline - now;
            const next = attempt === 0 ? now + remaining / 2 : context.deadline - Math.min(100, remaining / 4);
            await signal.wait(Math.min(Number(last) + 1, next));
          }
        } finally {
          signal.dispose();
        }
        check(context);
        if (expiredReference) {
          const expired = await sql(
            pool,
            meter,
            `DELETE FROM search.public_filter_reference WHERE (partition_no,observation,token) IN
             (SELECT partition_no,observation,token FROM search.public_filter_reference
              WHERE (partition_no,observation)=($1,$2) AND expires_at<=$3 ORDER BY expires_at LIMIT 1) RETURNING token`,
            [...values, Date.now()],
            { points: 2, keys: 6, writes: 1 },
          );
          if (expired.rowCount) {
            const more = await sql(
              pool,
              meter,
              `SELECT token FROM search.public_filter_reference WHERE (partition_no,observation)=($1,$2)
               AND expires_at<=$3 ORDER BY expires_at LIMIT 1`,
              [...values, Date.now()],
              { points: 1, keys: 3, writes: 0 },
            );
            if (more.rowCount) throw new Failure('deadline');
          }
        }
        check(context);
        // One funded PIT batch per invocation. The owned-only index prevents
        // released locator history from turning a bounded probe into a scan.
        owned ??= (
          await sql(
            pool,
            meter,
            "SELECT id,locator,reader_scope FROM search.public_filter_pit WHERE (partition_no,observation)=($1,$2) AND state='owned' ORDER BY id LIMIT 32",
            values,
          )
        ).rows as OwnedLocator[];
        if (assetClose && owned.some((member) => member.reader_scope != null)) assetClose.stage?.('transfer');
        const physical: OwnedLocator[] = [];
        for (const member of owned) {
          if (member.reader_scope == null || (await needsNativeDelete(meter, input.snapshot.observation, member)))
            physical.push(member);
        }
        if (physical.length) {
          assetClose?.stage?.('delete');
          await deletePits(
            physical.map(({ locator }) => locator),
            search,
            context,
            meter,
          );
        }
        if (publishedHome && !(await homeOrderTasksDrained(input.snapshot.observation, search, context, meter)))
          throw new Failure('deadline');
        check(context);
        assetClose?.stage?.('settlement');
        const ids = physical.map((row) => row.id);
        // The delete receipts and the terminal state commit together. Excluding those exact IDs
        // lets the sibling CTE see whether any other owned locator remains in the same snapshot.
        // The first completed Book window takes custody from the serving claim.
        // Its exact closed observation can retire the independent Source cut.
        const settled = await sql(
          pool,
          meter,
          `WITH released AS (
             UPDATE search.public_filter_pit SET state='released'
             WHERE (partition_no,observation)=($1,$2) AND state='owned' AND id=ANY($3::text[])
           ), settled AS (
             UPDATE search.public_filter_observation o SET state='closed'
             WHERE (o.partition_no,o.observation)=($1,$2) AND o.state IN ('closing','closed')
               AND NOT EXISTS (SELECT 1 FROM search.public_filter_pit p
                 WHERE (p.partition_no,p.observation)=($1,$2) AND p.state='owned' AND p.id<>ALL($3::text[]) LIMIT 1)
             RETURNING o.partition_no,o.observation,o.consumer_bootstrap,o.consumer_work
           )${
             ownBookSource
               ? `, retired AS (
             UPDATE semantic.public_filter_bootstrap b SET state='aborted' FROM settled o
             JOIN core.partition p ON p.partition_no=o.partition_no AND p.write_state='active' AND p.moved_to IS NULL
             WHERE (b.partition_no,b.bootstrap)=(o.partition_no,substring($2::text from 3)::uuid)
               AND o.consumer_bootstrap=o.observation AND o.consumer_work IS NOT NULL
               AND b.queried=o.observation AND b.consumer=$4 AND b.read_definition::text=$5 AND b.owner_epoch=p.epoch
               AND b.snapshot_kind='pit' AND b.coverage_publication IS NOT NULL AND b.publication_job IS NULL
               AND b.state IN ('adopted','aborting','aborted')
               AND NOT EXISTS (
                 SELECT FROM search.public_filter_pit_claim c
                 WHERE (c.partition_no,c.bootstrap)=(b.partition_no,b.bootstrap))
             RETURNING b.bootstrap
           )`
               : ''
           }
           SELECT settled.consumer_work${ownBookSource ? ', EXISTS (SELECT FROM retired) AS source_retired' : ''} FROM settled`,
          [
            ...values,
            ids,
            ...(ownBookSource ? [JSON.stringify(tree(input.consumer, 'value')), input.consumer.readDefinition] : []),
          ],
          {
            points: 2 * ids.length + 2 + (ownBookSource ? 3 : 0),
            keys: ids.length + 6 + (ownBookSource ? 4 : 0),
            writes: ids.length + 1 + (ownBookSource ? 1 : 0),
          },
        );
        if (!settled.rowCount) throw new Failure('deadline');
        assetClose?.stage?.('closed');
        return {
          status: 'closed' as const,
          consumerWork: settled.rows[0].consumer_work as string | null,
          ...(settled.rows[0].source_retired === true ? { sourceRetired: true as const } : {}),
          cost: meter,
        };
      });
    },
    retire(value, context) {
      registration(value);
      return run(context, async (meter) => {
        const result = await sql(
          pool,
          meter,
          "UPDATE search.public_filter_registration SET state='retired' WHERE (partition_no,id)=($1,$2) RETURNING id",
          [value.partition, value.id],
        );
        if (!result.rowCount) throw new Failure('definition_missing');
        return { status: 'retired' as const, cost: meter };
      });
    },
    read(request, context) {
      return run(context, (meter, context) => read(pool, request, context, meter));
    },
    async close() {
      closed = true;
      await Promise.allSettled([...pending]);
    },
  };
  return api;
}

/** A durable Book close receipt is settled only after both PIT and independent Source custody are retired. */
export async function closeFencedBookLease(
  custody: PublicFilterCustody,
  queried: PublicFilterQueriedObservation,
  search: OpenSearch,
  context: PublicFilterConsumerContext,
) {
  const result = await custody.closeObservation(queried, search, context, undefined, true, true);
  if (result.status !== 'closed') throw new Failure(result.reason);
  if (!result.sourceRetired) throw new Failure('owner_unavailable');
  return result.cost;
}

function addCost(target: Meter, value: CustodyCost) {
  for (const key of Object.keys(target) as (keyof Meter)[]) target[key] += value[key];
}
type OwnedLocator = { id: string; locator: string; reader_scope: string | null };

/** Admission has already closed and previous uses have drained. Only a positive handoff
 * removes a locator from the physical DELETE set. A crash leaves either a transferred
 * member or the sole fenced owner responsible for retrying the real DELETE. */
async function needsNativeDelete(meter: Meter, observation: string, pit: OwnedLocator) {
  if (pit.reader_scope == null) return true;
  requireValue(homeOrderObservation(observation) && digest(pit.locator) === pit.id);
  return transaction(
    meter,
    async (db) => {
      await sql(db, meter, lockDiscoveryReader, [pit.id], { points: 1, keys: 1, writes: 0 });
      const stopped = await sql(db, meter, stopDiscoveryReader, [observation, pit.id, pit.locator, pit.reader_scope], {
        points: 2,
        keys: 6,
        writes: 1,
      });
      // A concurrent closer may have transferred the obligation or finished deletion.
      // Re-read on the next turn. A missing row is never a native acknowledgement.
      if (stopped.rowCount !== 1) throw new Failure('observation_lost');
      const transfer = await sql(db, meter, transferDiscoveryReader, [observation, pit.id], {
        points: 3,
        keys: 6,
        writes: 1,
      });
      const row = transfer.rows[0];
      if (row?.sibling === false && row.moved === false) return true;
      if (row?.sibling === true && row.moved === true) return false;
      throw new Failure('binding_mismatch');
    },
    'BEGIN ISOLATION LEVEL READ COMMITTED',
  );
}

async function deletePit(pit: string, search: OpenSearch, context: PublicFilterConsumerContext, meter: Meter) {
  return deletePits([pit], search, context, meter);
}
async function deletePits(
  pits: readonly string[],
  search: OpenSearch,
  context: PublicFilterConsumerContext,
  meter: Meter,
) {
  const receipt = await engine(search, meter, context, 'DELETE', '/_search/point_in_time', { pit_id: pits });
  assertRetainedPitDeletions(pits, receipt);
}

/** A sealed complete stock execution owns its rows until expiry. Its old PIT can drain independently. */
export async function releaseStockBookRankPits(
  pool: Pool,
  q: PublicFilterQueriedObservation,
  execution: string,
  search: OpenSearch,
  incoming: PublicFilterConsumerContext,
): Promise<boolean> {
  if (q.snapshot.kind !== 'pit' || partition(q.snapshot.observation) !== 0) return false;
  const context = requestContext(incoming);
  const meter = operationCost(pool, context);
  const batch = 16;
  const keys = [q.snapshot.observation, encode(q), execution];
  const result = await sql(
    pool,
    meter,
    `SELECT
      (o.queried=$2 AND o.stock_rank_execution=$3::uuid) IS TRUE AS matched,
      NOT EXISTS (SELECT FROM search.public_filter_reference f
        WHERE (f.partition_no,f.observation)=(o.partition_no,o.observation) AND f.expires_at>$4) AS drained,
      coalesce((SELECT jsonb_agg(row_to_json(p)) FROM (
        SELECT p.id,p.locator FROM search.public_filter_pit p
        WHERE (p.partition_no,p.observation,p.state)=(o.partition_no,o.observation,'owned')
        ORDER BY p.id LIMIT $5
      ) p),'[]'::jsonb) AS pits
    FROM search.public_filter_observation o WHERE (o.partition_no,o.observation)=(0,$1)`,
    [...keys, Date.now(), batch],
  );
  const row = result.rows[0] as
    | { matched: boolean; drained: boolean; pits: { id: string; locator: string }[] }
    | undefined;
  if (!row) return true;
  if (!row.matched || !row.drained) return false;
  if (!row.pits.length) return true;
  await deletePits(
    row.pits.map(({ locator }) => locator),
    search,
    context,
    meter,
  );
  await sql(
    pool,
    meter,
    `UPDATE search.public_filter_pit p SET state='released'
    FROM search.public_filter_observation o WHERE (o.partition_no,o.observation)=(0,$1)
      AND o.queried=$2 AND o.stock_rank_execution=$3::uuid
      AND (p.partition_no,p.observation)=(o.partition_no,o.observation)
      AND p.state='owned' AND p.id=ANY($4::text[])`,
    [...keys, row.pits.map(({ id }) => id)],
  );
  return row.pits.length < batch;
}

/** Native admission is fenced and the PIT is gone. A reader that lost its local
 * process or database session can still have a coordinating or shard task. */
async function homeOrderTasksDrained(
  observation: string,
  search: OpenSearch,
  context: PublicFilterConsumerContext,
  meter: Meter,
): Promise<boolean> {
  const result = await engine(search, meter, context, 'GET', '/_tasks', undefined, {
    query: { actions: 'indices:data/read/search*', group_by: 'none', detailed: 'true' },
    requireOk: true,
  });
  return homeOrderTaskInventoryDrained(result, observation);
}

/** Serialize an abandoned opener with its retention before deciding who may close the PIT. */
function inspectFailedRankedOpen(meter: Meter, registration: string, q: PublicFilterQueriedObservation) {
  const observation = q.snapshot.observation;
  const owner = [registration, observation.slice(2)];
  return transaction(
    meter,
    async (client) => {
      const claim = await sql(
        client,
        meter,
        `SELECT state FROM search.public_filter_pit_claim
       WHERE (partition_no,registration,bootstrap)=(0,$1,$2) FOR UPDATE`,
        owner,
        { points: 1, keys: 2, writes: 0 },
      );
      const state = claim.rows[0]?.state;
      if (!state) return;
      // The claim lock may have waited for a transaction whose observation was
      // still invisible when that statement started.
      const retained = await sql(
        client,
        meter,
        'SELECT registration,queried FROM search.public_filter_observation WHERE (partition_no,observation)=(0,$1)',
        [observation],
        { points: 1, keys: 1, writes: 0 },
      );
      const row = retained.rows[0];
      if (row) {
        if (row.registration !== registration || row.queried !== encode(q)) return;
        if (state === 'uncertain')
          await sql(
            client,
            meter,
            `UPDATE search.public_filter_pit_claim SET state='retained'
           WHERE (partition_no,registration,bootstrap)=(0,$1,$2) AND state='uncertain'`,
            owner,
            { points: 1, keys: 2, writes: 1 },
          );
        return 'retained' as const;
      }
      if (state !== 'opening' && state !== 'uncertain') return;
      if (state === 'opening')
        await sql(
          client,
          meter,
          `UPDATE search.public_filter_pit_claim SET state='uncertain',consumer_work=NULL
         WHERE (partition_no,registration,bootstrap)=(0,$1,$2) AND state='opening'`,
          owner,
          { points: 1, keys: 2, writes: 1 },
        );
      return 'unretained' as const;
    },
    'BEGIN ISOLATION LEVEL READ COMMITTED',
  );
}

/** Called only by the single positively admitted opener with a pre-dispatch or exact physical deletion receipt. */
function settleUnretainedServingPit(pool: Pool, meter: Meter, registration: string, claim: string) {
  return sql(
    pool,
    meter,
    `WITH original AS MATERIALIZED (
                     SELECT c.partition_no,c.bootstrap FROM search.public_filter_pit_claim c
                     JOIN semantic.public_filter_bootstrap b USING(partition_no,bootstrap)
                     WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,$2) AND c.state IN ('opening','uncertain')
                       AND b.state IN ('begun','aborting') AND b.queried IS NULL AND b.publication_job IS NULL
                       AND b.coverage_publication IS NOT NULL AND b.snapshot_kind='pit' AND NOT EXISTS
                         (SELECT FROM search.public_filter_observation o WHERE (o.partition_no,o.observation)=(0,$3))
                     FOR UPDATE OF c,b
                   ), settled AS (
                     UPDATE semantic.public_filter_bootstrap b SET state='aborted' FROM original c
                     WHERE (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap) RETURNING b.partition_no,b.bootstrap
                   ) DELETE FROM search.public_filter_pit_claim c USING settled b
                     WHERE (c.partition_no,c.bootstrap)=(b.partition_no,b.bootstrap)`,
    [registration, claim.slice(2), claim],
    { points: 5, keys: 12, writes: 2 },
  );
}

/** The confirmed grant still belongs to the requester and physical dispatch has not started. */
export async function cancelUndispatchedServingPitClaim(
  pool: Pool,
  original: Readonly<{ registration: string; bootstrap: string }>,
  context: PublicFilterConsumerContext,
): Promise<CustodyCost> {
  const meter = operationCost(pool, context);
  await withRequestDeadline(context.deadline, () =>
    settleUnretainedServingPit(pool, meter, original.registration, original.bootstrap),
  );
  return meter;
}

/** Opening claims and completed observations have independent due queues.
 * A backlog or uncertain close on either must not starve the other. */
export async function drainExpiredServingPits(
  pool: Pool,
  search: OpenSearch,
  prefix: string,
  context: PublicFilterConsumerContext,
): Promise<boolean> {
  const results = await Promise.allSettled([
    drainExpiredPitClaims(pool, search, prefix, context),
    drainExpiredDiscoveryWindows(pool, search, prefix, context),
    drainExpiredLiteralOrders(pool, search, prefix, context),
  ]);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
  return results.some((result) => result.status === 'fulfilled' && result.value);
}

/** Drain the indexed due prefix without one transaction per already-closed or undispatched PIT.
 * All other phases still need their original native cleanup. Nothing here proves a lost OS reply. */
async function drainExpiredPitClaims(
  pool: Pool,
  search: OpenSearch,
  prefix: string,
  context: PublicFilterConsumerContext,
): Promise<boolean> {
  const meter = operationCost(pool, context);
  for (let turn = 0; turn < 16; turn++) {
    if (Date.now() >= context.deadline) return true;
    // A rejected or lost open has no physical locator. Under load its older
    // intent must not monopolize retirement while known PITs still occupy the engine.
    const physical = await sql(
      pool,
      meter,
      `SELECT registration,c.bootstrap::text FROM search.public_filter_pit_claim c
       WHERE target_prefix=$1 AND retry_after<=$2 AND deadline<=$2
         AND state IN ('retained','handed','closing')
       ORDER BY retry_after DESC,partition_no DESC,c.bootstrap DESC LIMIT 4`,
      [prefix, Date.now()],
      { points: 4, keys: 5, writes: 0 },
    );
    const closures = await Promise.allSettled(
      physical.rows.map(({ registration, bootstrap }) =>
        retireServingPitClaim(pool, search, prefix, context, {
          registration,
          bootstrap: '0:' + bootstrap,
          requireDue: true,
        }),
      ),
    );
    if (Date.now() >= context.deadline) return true;
    const result = await sql(
      pool,
      meter,
      `WITH due AS MATERIALIZED (
         SELECT c.partition_no,c.bootstrap,c.registration,c.state,c.deadline,c.target_prefix
         FROM search.public_filter_pit_claim c WHERE c.target_prefix=$1 AND c.retry_after<=$2 AND c.state<>'uncertain'
         ORDER BY c.retry_after,c.partition_no,c.bootstrap LIMIT 32 FOR UPDATE SKIP LOCKED
       ), proven AS MATERIALIZED (
         SELECT c.partition_no,c.bootstrap,c.state FROM due c
         JOIN semantic.public_filter_bootstrap b USING(partition_no,bootstrap)
         JOIN core.partition p ON p.partition_no=b.partition_no AND p.epoch=b.owner_epoch AND p.write_state='active'
         JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(c.partition_no,c.registration)
         LEFT JOIN search.public_filter_observation o ON (o.partition_no,o.registration,o.observation)=
           (c.partition_no,c.registration,c.partition_no::text||':'||c.bootstrap::text)
         WHERE c.deadline<=$2 AND b.snapshot_kind='pit' AND b.coverage_publication IS NOT NULL AND b.publication_job IS NULL
           AND regexp_replace(r.physical_target,'(subjects|discovery)-g[1-9][0-9]*$','')=c.target_prefix
           AND ((c.state IN ('new','opening') AND b.state IN ('begun','aborting') AND b.queried IS NULL AND o.observation IS NULL)
             OR (c.state IN ('retained','handed','closing') AND o.state='closed'
               AND (o.consumer_work IS NULL OR o.consumer_bootstrap=o.observation)
               AND b.state IN ('begun','adopted','aborting','aborted')
               AND (b.queried IS NULL OR b.queried=o.observation)
               AND NOT EXISTS (SELECT FROM search.public_filter_pit pit
                 WHERE (pit.partition_no,pit.observation)=(o.partition_no,o.observation) AND pit.state='owned')))
         FOR UPDATE OF b
       ), settled AS (
         UPDATE semantic.public_filter_bootstrap b SET state=CASE WHEN p.state='opening' THEN 'aborting' ELSE 'aborted' END FROM proven p
         WHERE (b.partition_no,b.bootstrap)=(p.partition_no,p.bootstrap) RETURNING b.partition_no,b.bootstrap,p.state
       ), uncertain AS (
         UPDATE search.public_filter_pit_claim c SET state='uncertain',consumer_work=NULL,retry_after=$2+5000
         FROM settled s WHERE (c.partition_no,c.bootstrap)=(s.partition_no,s.bootstrap) AND s.state='opening'
         RETURNING c.bootstrap
       ), removed AS (
         DELETE FROM search.public_filter_pit_claim c USING settled s
         WHERE (c.partition_no,c.bootstrap)=(s.partition_no,s.bootstrap) AND s.state<>'opening' RETURNING c.bootstrap
       ) SELECT (SELECT count(*)::integer FROM due) AS due,((SELECT count(*)::integer FROM removed)+(SELECT count(*)::integer FROM uncertain)) AS removed`,
      [prefix, Date.now()],
      { points: 225, keys: 609, writes: 64 },
    );
    const { due, removed } = result.rows[0];
    const failed = closures.find((closure) => closure.status === 'rejected');
    if (failed) throw failed.reason;
    if (due === 0) return false;
    if (removed === 0) {
      const retired = await retireServingPitClaim(pool, search, prefix, context);
      if (!retired.resultWrites) return false;
    }
  }
  return true;
}

// Completing the first window consumes the opening claim. Its retained
// observation now owns expiry, including any later PIT renewal and cursor.
async function drainExpiredDiscoveryWindows(
  pool: Pool,
  search: OpenSearch,
  prefix: string,
  context: PublicFilterConsumerContext,
): Promise<boolean> {
  const now = Date.now();
  if (now >= context.deadline) return true;
  const meter = operationCost(pool, context);
  const due = await sql(
    pool,
    meter,
    dueDiscoveryWindows.sql,
    nativeQueryValues(dueDiscoveryWindows, {
      prefix,
      now_ms: String(now),
      retry_ms: String(now + 10_000),
    }),
    { points: 56, keys: 120, writes: 8 },
  );
  for (const row of due.rows) {
    if (Date.now() >= context.deadline) return true;
    const q = decode<PublicFilterQueriedObservation>(row.queried);
    queried(q);
    if (
      q.snapshot.kind !== 'pit' ||
      q.snapshot.observation !== row.observation ||
      !q.consumer.readDefinition ||
      q.consumer.readDefinition !== row.definition ||
      q.consumer.physicalTarget !== row.target ||
      !q.consumer.physicalTarget.startsWith(prefix) ||
      !/^discovery-g[1-9][0-9]*$/.test(q.consumer.physicalTarget.slice(prefix.length)) ||
      encode(q.consumer) !== row.registered ||
      JSON.stringify(tree(q.consumer, 'value')) !== row.source ||
      encode({ observation: row.observation }) !== row.covered
    )
      continue;
    const copy = {
      partition: 0,
      observation: row.observation,
      registration: row.registration,
      incarnation: q.consumer.incarnation,
      expiry: { queriedDigest: digest(q), expiresAt: Number(row.expires_at) },
    };
    // Each unit drains at most one original lease, physical PIT or
    // execution/page. A lost response leaves this same observation due.
    for (let unit = 0; unit < 16; unit++) {
      if (Date.now() >= context.deadline) return true;
      const result = await stepObservationCleanup(pool, copy, search, context, true);
      if (result.state !== 'more') break;
    }
  }
  return due.rows.length === 8;
}

/** A sealed Subject order has no serving PIT claim. Its own EOF marker also
 * identifies the input if the producer died between retention and handoff. */
async function drainExpiredLiteralOrders(
  pool: Pool,
  search: OpenSearch,
  prefix: string,
  context: PublicFilterConsumerContext,
) {
  const now = Date.now();
  if (now >= context.deadline) return true;
  const meter = operationCost(pool, context);
  const due = await sql(
    pool,
    meter,
    dueLiterals.sql,
    nativeQueryValues(dueLiterals, {
      prefix,
      now_ms: String(now),
      retry_ms: String(now + 10_000),
    }),
    { points: 12, keys: 16, writes: 4 },
  );
  for (const row of due.rows) {
    const q = decode<PublicFilterQueriedObservation>(row.queried);
    queried(q);
    if (
      q.snapshot.kind !== 'prepared' ||
      q.snapshot.observation !== row.observation ||
      q.snapshot.build !== row.prepared_build ||
      q.snapshot.generation !== 1n ||
      row.covered !== encode({ observation: row.prepared_build }) ||
      !q.consumer.physicalTarget.startsWith(prefix) ||
      !/^subjects-g[1-9][0-9]*$/.test(q.consumer.physicalTarget.slice(prefix.length))
    )
      continue;
    const copy = {
      partition: 0,
      registration: row.registration,
      incarnation: q.consumer.incarnation,
      observation: q.snapshot.observation,
      expiry: { queriedDigest: digest(q), expiresAt: Number(row.expires_at) },
    };
    let original: (RetainedErasureCopy & { input: PublicFilterQueriedObservation }) | undefined;
    if (row.original) {
      const input = decode<PublicFilterQueriedObservation>(row.input_query);
      queried(input);
      if (
        input.snapshot.kind !== 'pit' ||
        input.snapshot.observation !== row.original ||
        row.input_cut !== row.covered ||
        digest(input) !== row.reader ||
        !isDeepStrictEqual(input.consumer, q.consumer)
      )
        continue;
      original = {
        ...copy,
        input,
        observation: input.snapshot.observation,
        expiry: { queriedDigest: row.reader, expiresAt: Number(row.input_expiry) },
      };
    }
    for (let unit = 0; unit < 16; unit++) {
      if (Date.now() >= context.deadline) return true;
      const result = await stepObservationCleanup(pool, original ?? copy, search, context, false, {
        prefix,
        build: q.snapshot.build,
        queried: original?.input ?? q,
      });
      if (result.state === 'more') continue;
      if (result.state !== 'removed' || !original) break;
      original = undefined;
    }
  }
  return due.rows.length === 4;
}

/** The worker owns one bounded scan. Quiet prefixes sleep; remaining work schedules the next scan promptly. */
export function startServingPitRetirement(
  pool: Pool,
  search: OpenSearch,
  prefix: string,
  retireVisitor: (deadline: number) => Promise<boolean>,
) {
  let stopped = false;
  let running: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let failureDelay = 250;
  const schedule = (delay: number) => {
    if (stopped) return;
    timer = setTimeout(() => {
      let nextDelay = 10_000;
      const deadline = Date.now() + 2_000;
      // One failing queue must not prevent a paid retirement on the other.
      running = Promise.allSettled([
        drainExpiredServingPits(pool, search, prefix, { deadline }),
        retireVisitor(deadline),
      ])
        .then((results) => {
          if (results.some((result) => result.status === 'fulfilled' && result.value)) {
            nextDelay = failureDelay = 250;
          } else if (results.some((result) => result.status === 'rejected')) {
            nextDelay = failureDelay;
            failureDelay = Math.min(10_000, failureDelay * 2);
          } else failureDelay = 250;
        })
        .finally(() => {
          running = undefined;
          schedule(nextDelay);
        });
    }, delay);
  };
  schedule(1_000);
  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}

/** Reclaim one unpublished independent opener. A missing receipt after dispatch stays
 * uncertain. Only the exact retained original can certify physical closure. */
export async function retireServingPitClaim(
  pool: Pool,
  search: OpenSearch,
  prefix: string,
  context: PublicFilterConsumerContext,
  original?: Readonly<{ registration: string; bootstrap: string; requireDue?: true }>,
): Promise<CustodyCost> {
  const meter = operationCost(pool, context);
  const now = Date.now();
  const attempt = await transaction(meter, async (db) => {
    const keys = original
      ? { partition_no: 0, bootstrap: original.bootstrap.slice(2) }
      : (
          await sql(
            db,
            meter,
            `SELECT partition_no,bootstrap FROM search.public_filter_pit_claim
           WHERE target_prefix=$1 AND retry_after<=$2 AND state<>'uncertain'
           ORDER BY retry_after,partition_no,bootstrap LIMIT 1 FOR UPDATE SKIP LOCKED`,
            [prefix, now],
          )
        ).rows[0];
    if (!keys) return;
    const {
      rows: [claim],
    } = await sql(
      db,
      meter,
      `SELECT c.bootstrap,c.state,c.registration,o.queried,o.state AS observation_state
       FROM search.public_filter_pit_claim c JOIN semantic.public_filter_bootstrap b USING(partition_no,bootstrap)
       JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(c.partition_no,c.registration)
       JOIN core.partition p ON p.partition_no=c.partition_no AND p.epoch=b.owner_epoch AND p.write_state='active'
       LEFT JOIN search.public_filter_observation o ON (o.partition_no,o.registration,o.observation)=
          (c.partition_no,c.registration,c.partition_no::text||':'||c.bootstrap::text)
       WHERE (c.partition_no,c.bootstrap)=($1,$2) AND c.target_prefix=$3 AND ($4::text IS NULL OR c.registration=$4)
         AND c.state<>'uncertain' AND (c.deadline<=$5 OR ($4::text IS NOT NULL AND NOT $6::boolean)) AND (NOT $6 OR c.retry_after<=$5)
         AND regexp_replace(r.physical_target,'(subjects|discovery)-g[1-9][0-9]*$','')=c.target_prefix
         AND b.state IN ('begun','adopted','aborting') AND b.snapshot_kind='pit' AND b.coverage_publication IS NOT NULL
         AND b.publication_job IS NULL AND (b.queried IS NULL OR b.queried='0:'||b.bootstrap::text)
         AND (o.consumer_work IS NULL OR (c.state IN ('handed','closing') AND o.consumer_bootstrap='0:'||c.bootstrap::text))
         FOR UPDATE OF c,b`,
      [keys.partition_no, keys.bootstrap, prefix, original?.registration ?? null, now, original?.requireDue ?? false],
      { points: 5, keys: 14, writes: 0 },
    );
    if (!claim) {
      // A fenced owner may return later. Keep its exact claim, but let other
      // indexed originals progress while its epoch or Source binding is unavailable.
      if (!original || original.requireDue)
        await sql(
          db,
          meter,
          `UPDATE search.public_filter_pit_claim SET retry_after=$3
        WHERE (partition_no,bootstrap)=($1,$2) AND state<>'uncertain' AND retry_after<=$4`,
          [keys.partition_no, keys.bootstrap, now + 10_000, now],
        );
      return;
    }
    const ids = [keys.partition_no, keys.bootstrap];
    if (claim.state === 'new' && claim.queried === null) {
      // HTTP dispatch requires the prior committed new -> opening transition.
      await sql(
        db,
        meter,
        "UPDATE semantic.public_filter_bootstrap SET state='aborted' WHERE (partition_no,bootstrap)=($1,$2)",
        ids,
      );
      await sql(db, meter, 'DELETE FROM search.public_filter_pit_claim WHERE (partition_no,bootstrap)=($1,$2)', ids);
      return;
    }
    await sql(
      db,
      meter,
      "UPDATE semantic.public_filter_bootstrap SET state='aborting' WHERE (partition_no,bootstrap)=($1,$2)",
      ids,
    );
    await sql(
      db,
      meter,
      `UPDATE search.public_filter_pit_claim SET state=$3,retry_after=$4,
          consumer_work=CASE WHEN $3='uncertain' THEN NULL ELSE consumer_work END
      WHERE (partition_no,bootstrap)=($1,$2)`,
      [...ids, claim.queried === null ? 'uncertain' : 'closing', now + 5_000],
    );
    if (claim.queried === null) return;
    const q = decode<PublicFilterQueriedObservation>(claim.queried);
    queried(q);
    if (
      q.snapshot.kind !== 'pit' ||
      q.snapshot.observation !== '0:' + claim.bootstrap ||
      !q.consumer.physicalTarget.startsWith(prefix) ||
      !/^(subjects|discovery)-g[1-9][0-9]*$/.test(q.consumer.physicalTarget.slice(prefix.length))
    )
      throw new Failure('binding_mismatch');
    return { q, ids, registration: claim.registration as string };
  });
  if (!attempt) return meter;
  const closed = await createPublicFilterCustody(pool).closeObservation(attempt.q, search, context);
  addCost(meter, closed.cost);
  if (closed.status !== 'closed') return meter;
  await sql(
    pool,
    meter,
    `WITH proven AS MATERIALIZED (
       SELECT c.partition_no,c.bootstrap FROM search.public_filter_pit_claim c
       JOIN search.public_filter_observation o ON (o.partition_no,o.registration,o.observation)=(c.partition_no,c.registration,$4)
       WHERE (c.partition_no,c.bootstrap,c.registration)=($1,$2,$3) AND c.state='closing' AND o.state='closed'
         AND (o.consumer_work IS NULL OR o.consumer_bootstrap=$4) AND o.queried=$5 AND NOT EXISTS (
          SELECT FROM search.public_filter_pit p WHERE (p.partition_no,p.observation)=(o.partition_no,o.observation) AND p.state='owned')
       FOR UPDATE OF c
     ), settled AS (
       UPDATE semantic.public_filter_bootstrap b SET state='aborted' FROM proven p
       WHERE (b.partition_no,b.bootstrap)=(p.partition_no,p.bootstrap) AND b.state='aborting' RETURNING b.partition_no,b.bootstrap
     ) DELETE FROM search.public_filter_pit_claim c USING settled s WHERE (c.partition_no,c.bootstrap)=(s.partition_no,s.bootstrap)`,
    [...attempt.ids, attempt.registration, attempt.q.snapshot.observation, encode(attempt.q)],
    { points: 6, keys: 14, writes: 2 },
  );
  return meter;
}

/** Exact located native copy, supplied by inventory receiving custody. No payload in workflow input. */
export type RetainedErasureCopy = Readonly<{
  partition: number;
  registration: string;
  observation: string;
  incarnation: string;
  expiry?: Readonly<{ queriedDigest: string; expiresAt: number }>;
}>;
export type RetainedErasureProgress = Readonly<{
  state: 'more' | 'removed' | 'pending';
  reason?: 'in-use' | 'configuration-unavailable' | 'binding-mismatch' | 'native-ambiguous' | 'deadline';
  cost: CustodyCost;
}>;

/** One finite cleanup unit in existing custody. `removed` covers THIS observation only, never account
 * coverage, source reconciliation or an ACK. Replays remove one child at a time, returning no payload.
 * Existing calls admitted before the barrier drain through their native leases. No connection spans I/O.
 */
export async function stepRetainedObservationErasure(
  pool: Pool,
  copy: RetainedErasureCopy,
  search: OpenSearch | undefined,
  context: PublicFilterConsumerContext,
): Promise<RetainedErasureProgress> {
  return stepObservationCleanup(pool, copy, search, context, false);
}

async function stepObservationCleanup(
  pool: Pool,
  copy: RetainedErasureCopy,
  search: OpenSearch | undefined,
  context: PublicFilterConsumerContext,
  discoveryWindow: boolean,
  literal?: { prefix: string; build: string; queried: PublicFilterQueriedObservation },
): Promise<RetainedErasureProgress> {
  context = requestContext({ deadline: Math.min(context.deadline, Date.now() + 5000) });
  home(copy.partition);
  requireValue(partition(copy.observation) === copy.partition);
  registration({ partition: copy.partition, id: copy.registration });
  text(copy.incarnation);
  const meter = operationCost(pool, context);
  const keys = [copy.partition, copy.observation];
  const literalPrefix = literal?.prefix;
  let q: PublicFilterQueriedObservation | undefined;
  try {
    check(context);
    // The observation lock serializes acquire, renew, execution append and final erasure.
    // Compare against the observation's original UUID; a newer public_filter_target cannot certify it.
    const expireLiteral = async (owner: NonNullable<typeof literal>) => {
      q = owner.queried;
      if (
        !copy.expiry ||
        copy.expiry.expiresAt > Date.now() ||
        digest(q) !== copy.expiry.queriedDigest ||
        q.snapshot.observation !== copy.observation ||
        q.consumer.incarnation !== copy.incarnation ||
        copy.partition !== 0
      )
        return 'mismatch' as const;
      const fenced = await sql(
        pool,
        meter,
        fenceLiteral.sql,
        nativeQueryValues(fenceLiteral, {
          observation: copy.observation,
          registration: copy.registration,
          expires: String(copy.expiry.expiresAt),
          queried: encode(q),
          original: q.snapshot.kind === 'pit',
          prefix: owner.prefix,
          build: owner.build,
          covered: encode({ observation: owner.build }),
        }),
        { points: 4, keys: 8, writes: 2 },
      );
      return fenced.rowCount === 1 ? ('found' as const) : ('mismatch' as const);
    };
    const retainedBarrier = () =>
      transaction(meter, async (tx) => {
        await sql(tx, meter, "SET LOCAL statement_timeout='5000ms'");
        const found = await sql(
          tx,
          meter,
          `SELECT registration,queried,expires_at::text FROM search.public_filter_observation
           WHERE (partition_no,observation)=($1,$2) FOR UPDATE`,
          keys,
        );
        if (!found.rowCount) return 'absent';
        const row = found.rows[0];
        q = decode<PublicFilterQueriedObservation>(row.queried);
        queried(q);
        if (
          row.registration !== copy.registration ||
          q.snapshot.observation !== copy.observation ||
          q.consumer.incarnation !== copy.incarnation ||
          (discoveryWindow &&
            (!copy.expiry || copy.partition !== 0 || q.snapshot.kind !== 'pit' || !q.consumer.readDefinition)) ||
          (copy.expiry !== undefined &&
            (String(copy.expiry.expiresAt) !== row.expires_at ||
              copy.expiry.expiresAt > Date.now() ||
              createHash('sha256').update(row.queried).digest('hex') !== copy.expiry.queriedDigest))
        )
          return 'mismatch';
        await sql(
          tx,
          meter,
          `UPDATE search.public_filter_observation SET state=CASE WHEN state='closed' THEN state ELSE 'closing' END
           WHERE (partition_no,observation)=($1,$2)`,
          keys,
        );
        if (q.snapshot.kind === 'prepared') {
          // The payload is shared with other retained observations. Refuse recapture of this generation
          // before scrubbing its duplicate; their own observation payloads remain separate work items.
          await sql(
            tx,
            meter,
            `UPDATE search.public_filter_prepared SET state='erasing'
             ,segment_state=CASE WHEN segment_state='legacy' THEN 'legacy' ELSE 'erasing' END
             WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4)`,
            [copy.partition, copy.registration, q.snapshot.build, q.snapshot.generation.toString()],
          );
        }
        return 'found';
      });
    const barrier = literal ? await expireLiteral(literal) : await retainedBarrier();
    if (barrier === 'mismatch') return { state: 'pending', reason: 'binding-mismatch', cost: meter };
    if (barrier === 'absent') return { state: 'removed', cost: meter };
    let publishedHome = false;
    if (homeOrderObservation(copy.observation) && q && /discovery-g[1-9][0-9]*$/.test(q.consumer.physicalTarget)) {
      const {
        rows: [readers],
      } = await sql(pool, meter, drainHomeOrderReads('$1'), [copy.observation]);
      if (!readers?.drained) return { state: 'pending', reason: 'in-use', cost: meter };
      publishedHome = readers.published === true;
    }
    check(context);
    const live = await sql(
      pool,
      meter,
      `SELECT token FROM search.public_filter_reference
       WHERE (partition_no,observation)=($1,$2) AND expires_at>$3 ORDER BY expires_at DESC LIMIT 1`,
      [...keys, Date.now()],
    );
    if (live.rowCount) return { state: 'pending', reason: 'in-use', cost: meter };
    // A large literal has many more witnesses than pages. Drain an indexed
    // batch before probing the independent page and repair inventories.
    if (literalPrefix !== undefined && q?.snapshot.kind === 'prepared') {
      const key = preparationKey(
        { partition: copy.partition, id: copy.registration },
        q.snapshot.build,
        q.snapshot.generation,
      );
      const removed = await retireSegmentRows((statement, values) => sql(pool, meter, statement, values), key, 100);
      if (removed) return { state: 'more', cost: meter };
    }
    // Delete one expired lease per unit; don't disguise a large DELETE as a bounded probe.
    const refs = await sql(
      pool,
      meter,
      `DELETE FROM search.public_filter_reference WHERE (partition_no,observation,token) IN
       (SELECT partition_no,observation,token FROM search.public_filter_reference
        WHERE (partition_no,observation)=($1,$2) ORDER BY token LIMIT 1) RETURNING token`,
      keys,
    );
    if (refs.rowCount) return { state: 'more', cost: meter };
    const pits = await sql(
      pool,
      meter,
      `SELECT id,locator,state,reader_scope FROM search.public_filter_pit
       WHERE (partition_no,observation)=($1,$2) ORDER BY id LIMIT 1`,
      keys,
    );
    if (pits.rowCount) {
      const pit = pits.rows[0];
      if (pit.state === 'owned') {
        if (!search) return { state: 'pending', reason: 'configuration-unavailable', cost: meter };
        if (await needsNativeDelete(meter, copy.observation, pit)) await deletePit(pit.locator, search, context, meter);
        if (publishedHome && !(await homeOrderTasksDrained(copy.observation, search, context, meter)))
          return { state: 'pending', reason: 'in-use', cost: meter };
        check(context);
      }
      await sql(pool, meter, 'DELETE FROM search.public_filter_pit WHERE (partition_no,observation,id)=($1,$2,$3)', [
        ...keys,
        pit.id,
      ]);
      return { state: 'more', cost: meter };
    }
    // Closing the observation already excludes current use. Release the manifest's
    // immutable foreign keys before removing the underlying native evidence.
    const ack = await sql(
      pool,
      meter,
      `DELETE FROM search.public_filter_ack_manifest WHERE (partition_no,observation)=($1,$2) RETURNING job`,
      keys,
      { points: 5, keys: 8, writes: 2 },
    );
    if (ack.rowCount) return { state: 'more', cost: meter };
    const proofSubject = await sql(
      pool,
      meter,
      `DELETE FROM search.public_filter_repair_subject WHERE (partition_no,observation,execution,subject) IN
       (SELECT partition_no,observation,execution,subject FROM search.public_filter_repair_subject
        WHERE (partition_no,observation)=($1,$2) ORDER BY execution,subject LIMIT 1) RETURNING subject`,
      keys,
    );
    if (proofSubject.rowCount) return { state: 'more', cost: meter };
    const effect = await sql(
      pool,
      meter,
      `DELETE FROM search.public_filter_repair_effect WHERE (partition_no,observation,execution,page,item) IN
       (SELECT partition_no,observation,execution,page,item FROM search.public_filter_repair_effect
        WHERE (partition_no,observation)=($1,$2) ORDER BY execution,page,item LIMIT 1) RETURNING item`,
      keys,
    );
    if (effect.rowCount) return { state: 'more', cost: meter };
    const page = await sql(
      pool,
      meter,
      `DELETE FROM search.public_filter_repair_page WHERE (partition_no,observation,execution,ordinal) IN
       (SELECT partition_no,observation,execution,ordinal FROM search.public_filter_repair_page
        WHERE (partition_no,observation)=($1,$2) ORDER BY execution,ordinal LIMIT 1) RETURNING ordinal`,
      keys,
    );
    if (page.rowCount) return { state: 'more', cost: meter };
    check(context);
    // A crashed request may never have disposed its root. Close one admitted
    // root before retiring children, retaining its full reservation and meter.
    // The partial index excludes finished/failed history from this finite step.
    const abandoned = await sql(
      pool,
      meter,
      `WITH candidate AS MATERIALIZED (
         SELECT partition_no,id FROM search.public_filter_coverage_page
         WHERE (partition_no,observation)=($1,$2) AND state IN ('planned','open','sealed')
         ORDER BY id LIMIT 1)
       UPDATE search.public_filter_coverage_page p SET state='failed',revision=revision+1
       FROM candidate c WHERE (p.partition_no,p.id)=(c.partition_no,c.id)
         AND p.state IN ('planned','open','sealed') RETURNING p.id`,
      keys,
      { points: 2, keys: 4, writes: 1 },
    );
    if (abandoned.rowCount) return { state: 'more', cost: meter };
    check(context);
    const executions = await sql(
      pool,
      meter,
      // Lock the original observation and page before the child, matching
      // completion's page-before-child order. The trigger rechecks actual drain;
      // an expired/missing lease or a missing deletion receipt is not a shortcut.
      `WITH candidate AS MATERIALIZED (
         SELECT partition_no,observation,id,page_id FROM search.public_filter_execution
         WHERE (partition_no,observation)=($1,$2) ORDER BY id LIMIT 1),
       observation AS MATERIALIZED (
         SELECT o.partition_no,o.observation FROM search.public_filter_observation o
         JOIN candidate c USING(partition_no,observation)
         WHERE o.state IN ('closing','closed') FOR UPDATE OF o),
       page AS MATERIALIZED (
         SELECT p.partition_no,p.id FROM search.public_filter_coverage_page p
         JOIN candidate c ON (p.partition_no,p.id)=(c.partition_no,c.page_id)
         JOIN observation o ON (o.partition_no,o.observation)=(p.partition_no,p.observation) FOR UPDATE OF p)
       DELETE FROM search.public_filter_execution e USING candidate c,observation o
       WHERE (e.partition_no,e.observation,e.id)=(c.partition_no,c.observation,c.id)
         AND (o.partition_no,o.observation)=(c.partition_no,c.observation)
         AND (c.page_id IS NULL OR EXISTS (SELECT 1 FROM page p
           WHERE (p.partition_no,p.id)=(c.partition_no,c.page_id))) RETURNING e.id`,
      keys,
      // Candidate/write, original observation/page, repeated native guard
      // controls, lease/PIT misses and the repair-page foreign-key check. Reserve
      // the entire footprint before dispatch, including an ambiguous response.
      { points: 9, keys: 24, writes: 1 },
    );
    if (executions.rowCount) return { state: 'more', cost: meter };
    check(context);
    // A page retains its immutable plan, cursor boundary and failed dispatches
    // until the original observation has drained. Retire one bounded root only.
    const coveragePage = await sql(
      pool,
      meter,
      `DELETE FROM search.public_filter_coverage_page WHERE (partition_no,id) IN
       (SELECT partition_no,id FROM search.public_filter_coverage_page
        WHERE (partition_no,observation)=($1,$2) ORDER BY id LIMIT 1) RETURNING id`,
      keys,
      { points: 7, keys: 14, writes: 1 },
    );
    if (coveragePage.rowCount) return { state: 'more', cost: meter };
    check(context);
    // Retire one original Source start only after the same observation has
    // excluded admission and drained every native lease, copy and child above.
    // Reserve the candidate/write and four keyed trigger controls, including misses.
    const starts = await sql(
      pool,
      meter,
      `DELETE FROM semantic.public_filter_population_start WHERE (partition_no,id) IN
       (SELECT partition_no,id FROM semantic.public_filter_population_start
        WHERE (partition_no,observation)=($1,$2) ORDER BY id LIMIT 1) RETURNING id`,
      keys,
      { points: 6, keys: 12, writes: 1 },
    );
    if (starts.rowCount) return { state: 'more', cost: meter };
    check(context);
    if (q?.snapshot.kind === 'prepared') {
      const key = preparationKey(
        { partition: copy.partition, id: copy.registration },
        q.snapshot.build,
        q.snapshot.generation,
      );
      if (literalPrefix === undefined) {
        const removed = await retireSegmentRows((statement, values) => sql(pool, meter, statement, values), key, 100);
        if (removed) return { state: 'more', cost: meter };
      }
      await sql(
        pool,
        meter,
        `UPDATE search.public_filter_prepared SET rows=$5,
          segment_state=CASE WHEN segment_state='legacy' THEN 'legacy' ELSE 'erasing' END,
          raw_count=0,output_count=0,raw_exhausted=false,source_cursor=NULL
         WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4) AND state='erasing'`,
        [copy.partition, copy.registration, q.snapshot.build, q.snapshot.generation.toString(), encode([])],
      );
    }
    if (literalPrefix !== undefined && q?.snapshot.kind === 'prepared' && copy.expiry) {
      const removed = await sql(
        pool,
        meter,
        removeLiteral.sql,
        nativeQueryValues(removeLiteral, {
          prefix: literalPrefix,
          bootstrap: q.snapshot.build.slice(2),
          observation: copy.observation,
          registration: copy.registration,
          expires: String(copy.expiry.expiresAt),
          queried: encode(q),
          covered: encode({ observation: q.snapshot.build }),
          consumer: encode(q.consumer),
          target: q.consumer.physicalTarget,
          source: JSON.stringify(tree(q.consumer, 'value')),
        }),
        { points: 12, keys: 16, writes: 4 },
      );
      return removed.rowCount === 1
        ? { state: 'removed', cost: meter }
        : { state: 'pending', reason: 'binding-mismatch', cost: meter };
    }
    const bookPrefix =
      q?.snapshot.kind === 'pit' && copy.partition === 0
        ? /^(.*)discovery-g[1-9][0-9]*$/.exec(q.consumer.physicalTarget)?.[1]
        : undefined;
    if (discoveryWindow && copy.expiry) {
      if (bookPrefix === undefined || !q?.consumer.readDefinition)
        return { state: 'pending', reason: 'binding-mismatch', cost: meter };
      const removed = await sql(
        pool,
        meter,
        removeDiscoveryWindow.sql,
        nativeQueryValues(removeDiscoveryWindow, {
          bootstrap: copy.observation.slice(2),
          observation: copy.observation,
          registration: copy.registration,
          expires_at: String(copy.expiry.expiresAt),
          queried: encode(q),
          covered: encode({ observation: copy.observation }),
          registered: encode(q.consumer),
          target: q.consumer.physicalTarget,
          source: JSON.stringify(tree(q.consumer, 'value')),
          definition: q.consumer.readDefinition,
          prefix: bookPrefix,
        }),
        { points: 24, keys: 48, writes: 2 },
      );
      return removed.rowCount === 1
        ? { state: 'removed', cost: meter }
        : { state: 'pending', reason: 'binding-mismatch', cost: meter };
    }
    const removed = await sql(
      pool,
      meter,
      `WITH ${
        bookPrefix === undefined
          ? ''
          : `member AS MATERIALIZED (
         SELECT c.partition_no,c.bootstrap,c.registration,c.state,c.member_until
         FROM search.public_filter_pit_claim c
         WHERE (c.partition_no,c.bootstrap)=(0,$7) AND c.member_until IS NOT NULL
         FOR UPDATE
       ), eligible_member AS MATERIALIZED (
         SELECT c.registration,c.member_until,c.state FROM member c
         JOIN semantic.public_filter_bootstrap b USING(partition_no,bootstrap)
         JOIN core.partition p ON p.partition_no=b.partition_no AND p.epoch=b.owner_epoch
         WHERE b.snapshot_kind='pit' AND b.publication_job IS NULL AND b.coverage_publication IS NOT NULL
           AND b.consumer=$5 AND b.read_definition::text=$6 AND p.write_state='active' AND p.moved_to IS NULL
           AND c.state IN ('retained','handed','closing')
           AND b.state IN ('begun','adopted','aborting','aborted')
           AND (b.queried=$2 OR (b.queried IS NULL AND c.state IN ('retained','closing')))
         FOR UPDATE OF b FOR SHARE OF p
       ),`
      } removed AS (DELETE FROM search.public_filter_observation o WHERE (partition_no,observation)=($1,$2)
       AND state IN ('closing','closed')${
         bookPrefix !== undefined
           ? ` AND o.queried=$8 AND (NOT EXISTS (SELECT FROM member)
         OR EXISTS (SELECT FROM eligible_member e WHERE e.registration=o.registration AND e.member_until=o.expires_at
           AND (o.consumer_bootstrap=o.observation OR (e.state IN ('retained','closing') AND o.consumer_work IS NULL))))
         AND NOT EXISTS (
         SELECT FROM search.public_preparation WHERE partition_no=0 AND prefix=$3 AND kind='close'
           AND locator->>'key'=$4 AND locator->>'book'='true'
       )`
           : ''
       } RETURNING partition_no,observation,registration,consumer_bootstrap), owned_claim AS (
         DELETE FROM search.public_filter_pit_claim c USING removed o
         WHERE (c.partition_no,c.bootstrap)=(o.partition_no,CASE
           WHEN o.observation ~ '^0:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
           THEN substring(o.observation from 3)::uuid END)
           AND c.registration=o.registration
           AND (c.home_published_at IS NOT NULL${bookPrefix === undefined ? '' : ' OR c.member_until IS NOT NULL'})
         RETURNING c.partition_no,c.bootstrap,c.member_until
       ), owned_source AS (
         SELECT partition_no,bootstrap,member_until FROM owned_claim${
           bookPrefix === undefined
             ? ''
             : `
         UNION ALL
         SELECT b.partition_no,b.bootstrap,NULL::bigint FROM removed o
         JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=
           (o.partition_no,CASE WHEN o.observation ~ '^0:[0-9a-f-]{36}$' THEN substring(o.observation from 3)::uuid END)
         JOIN core.partition p ON p.partition_no=b.partition_no AND p.epoch=b.owner_epoch
         WHERE o.consumer_bootstrap=o.observation AND b.queried=o.observation AND b.snapshot_kind='pit'
           AND b.publication_job IS NULL AND b.coverage_publication IS NOT NULL AND b.book_request_capture IS NOT NULL
           AND b.consumer=$5 AND b.read_definition::text=$6 AND p.write_state='active' AND p.moved_to IS NULL
           AND EXISTS (SELECT FROM search.public_preparation c WHERE c.partition_no=0 AND c.prefix=$3
             AND c.kind='close' AND c.locator->>'key'=$4 AND c.locator->'stockWindow'->>'registration'=o.registration)
         `
         }
       ), retired AS (
         UPDATE semantic.public_filter_bootstrap b SET state='aborted' FROM owned_source c
         WHERE (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap)
           AND ((b.queried=$2 AND b.state IN ('adopted','aborting')) OR
             (c.member_until IS NOT NULL AND b.queried IS NULL AND b.state IN ('begun','aborting')))
         RETURNING b.bootstrap
       ) SELECT observation FROM removed`,
      bookPrefix !== undefined
        ? [
            ...keys,
            `close:${bookPrefix}`,
            digest(q),
            JSON.stringify(tree(q!.consumer, 'value')),
            q!.consumer.readDefinition,
            homeOrderObservation(copy.observation) ? copy.observation.slice(2) : null,
            encode(q!),
          ]
        : keys,
    );
    if (bookPrefix !== undefined && !removed.rowCount) return { state: 'pending', reason: 'in-use', cost: meter };
    return { state: 'removed', cost: meter };
  } catch (error) {
    // Lost native responses and missing endpoints retain the locator for retry. A generic 404 isn't proof.
    if (error instanceof TypeError) throw error;
    return {
      state: 'pending',
      reason: error instanceof Failure && error.reason === 'deadline' ? 'deadline' : 'native-ambiguous',
      cost: meter,
    };
  }
}

/** One registration range of ALL retained populations, including excluded/zero-hit observations and
 * prepared payloads whose last observation was already closed. The stored consumer supplies the UUID;
 * a reused physical name never makes an old PIT belong to the new incarnation.
 */
export async function stepRetainedTargetErasure(
  pool: Pool,
  target: Readonly<{ partition: number; physicalTarget: string; after: string | null }>,
  search: OpenSearch | undefined,
  context: PublicFilterConsumerContext,
): Promise<
  Readonly<{
    state: 'more' | 'complete' | 'pending';
    after: string | null;
    reason?: RetainedErasureProgress['reason'];
    cost: CustodyCost;
  }>
> {
  context = requestContext(context);
  home(target.partition);
  text(target.physicalTarget);
  const meter = operationCost(pool, context);
  try {
    check(context);
    const registrations = await sql(
      pool,
      meter,
      `SELECT id,consumer FROM search.public_filter_registration
       WHERE partition_no=$1 AND physical_target=$2 AND ($3::text IS NULL OR id>$3)
       ORDER BY id LIMIT 1`,
      [target.partition, target.physicalTarget, target.after],
    );
    const row = registrations.rows[0];
    if (!row) return { state: 'complete', after: target.after, cost: meter };
    const consumer = decode<PublicFilterConsumer>(row.consumer);
    requireValue(consumer.physicalTarget === target.physicalTarget);
    const observation = await sql(
      pool,
      meter,
      `SELECT observation FROM search.public_filter_observation
       WHERE (partition_no,registration)=($1,$2) ORDER BY observation LIMIT 1`,
      [target.partition, row.id],
    );
    if (observation.rowCount) {
      const progress = await stepRetainedObservationErasure(
        pool,
        {
          partition: target.partition,
          registration: row.id,
          observation: observation.rows[0].observation,
          incarnation: consumer.incarnation,
        },
        search,
        context,
      );
      addCost(meter, progress.cost);
      return {
        state: progress.state === 'pending' ? 'pending' : 'more',
        after: target.after,
        reason: progress.reason,
        cost: meter,
      };
    }
    // Prepared has independent custody after the observation disappeared. Lock its own immutable
    // key and refuse recapture BEFORE clearing it, under the same lock used by retainPrepared's UPSERT.
    const prepared = await sql(
      pool,
      meter,
      `SELECT p.build,p.generation,p.segment_state,p.rows,p.state
       FROM search.public_filter_prepared p
       WHERE (p.partition_no,p.registration)=($1,$2)
         AND (p.state<>'erasing' OR p.rows<>$3 OR p.raw_count<>0 OR p.output_count<>0
           OR p.raw_exhausted OR p.source_cursor IS NOT NULL OR EXISTS (
           SELECT 1 FROM search.public_filter_preparation_segment s
           WHERE (s.partition_no,s.registration,s.build,s.generation)=
             (p.partition_no,p.registration,p.build,p.generation)))
       ORDER BY p.build,p.generation LIMIT 1 FOR UPDATE`,
      [target.partition, row.id, encode([])],
    );
    if (!prepared.rowCount) return { state: 'more', after: row.id, cost: meter };
    const build = prepared.rows[0]!.build as string;
    const generation = BigInt(String(prepared.rows[0]!.generation));
    await sql(
      pool,
      meter,
      `UPDATE search.public_filter_prepared SET state='erasing',
         segment_state=CASE WHEN segment_state='legacy' THEN 'legacy' ELSE 'erasing' END
       WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric)`,
      [target.partition, row.id, build, generation.toString()],
    );
    const key = preparationKey({ partition: target.partition, id: row.id }, build, generation);
    const removed = await retireSegmentRows((statement, values) => sql(pool, meter, statement, values), key, 100);
    if (removed) return { state: 'more', after: target.after, cost: meter };
    await sql(
      pool,
      meter,
      `UPDATE search.public_filter_prepared SET rows=$5,raw_count=0,output_count=0,
         raw_exhausted=false,source_cursor=NULL
       WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric)
         AND state='erasing' AND (rows<>$5 OR raw_count<>0 OR output_count<>0
           OR raw_exhausted OR source_cursor IS NOT NULL)`,
      [target.partition, row.id, build, generation.toString(), encode([])],
    );
    return { state: 'more', after: target.after, cost: meter };
  } catch (error) {
    if (error instanceof TypeError) throw error;
    return {
      state: 'pending',
      after: target.after,
      reason: error instanceof Failure && error.reason === 'deadline' ? 'deadline' : 'native-ambiguous',
      cost: meter,
    };
  }
}

export const readBookRegistrations: NonNullable<
  import('../semantic/index.ts').PublicFilterSearchBindingPort['readBookRegistrations']
> = async (pool, members, context) => {
  const shared = operationCost(pool, context);
  try {
    const inputs = members.map(({ consumer, definition }) => {
      return {
        id: digest({ consumer, source: definition.source.id }),
        consumer: encode(consumer),
        target: consumer.physicalTarget,
        incarnation: consumer.incarnation,
        definition: encodeInstalledDefinition(definition),
      };
    });
    // Embedded definitions can contain the entire release. Only send that form on the legacy path.
    const rows = await sql(
      pool,
      shared,
      `SELECT r.id FROM jsonb_to_recordset($1)
        i(id text,consumer text,target text,incarnation text,definition text)
        JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,i.id) AND r.consumer=i.consumer
          AND r.definition=i.definition AND r.physical_target=i.target AND r.state='active'
        JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,i.target,i.incarnation)
        WHERE NOT EXISTS (SELECT 1 FROM search.public_filter_registration other
          WHERE other.partition_no=0 AND other.physical_target=i.target AND md5(other.consumer)=md5(i.consumer)
            AND other.consumer=i.consumer AND other.state='active' AND other.id<>r.id)`,
      [JSON.stringify(inputs)],
    );
    const ids = new Set(rows.rows.map((r) => r.id));
    const results = [];
    for (const [index, { consumer, definition }] of members.entries()) {
      const id = inputs[index]!.id;
      const cost = bookCostShare(shared, index, members.length);
      if (ids.has(id))
        results.push({
          definition,
          registeredDefinition: inputs[index]!.definition,
          registration: { partition: 0, id },
          queried: null,
          cost,
        });
      else {
        const original = await readGenerationPublicationCustody(pool, consumer, 0, context, undefined, 'registration');
        for (const k of Object.keys(cost) as (keyof Meter)[]) cost[k] += original.cost[k];
        results.push({ ...original, cost });
      }
    }
    return results;
  } catch (error) {
    const failed = failure(error, shared);
    return members.map((_, i) => ({ ...failed, cost: bookCostShare(shared, i, members.length) }));
  }
};

/** Publication adopts existing immutable custody; it never creates observation readiness.
 * The source home and physical consumer indexes bound both lookups to one native record.
 */
export async function readGenerationPublicationCustody(
  pool: Pool,
  consumer: PublicFilterConsumer,
  sourceHome: number | undefined,
  context: PublicFilterConsumerContext,
  observation?: string,
  recovery?:
    | 'registration'
    | 'discovery-book-registration'
    | 'population'
    | Readonly<{ bootstrap: { observation: string }; snapshot: 'pit' | 'prepared' }>,
): Promise<
  | Readonly<{
      definition: CustodyRetainedDefinition;
      registration: CustodyRegistration;
      queried: PublicFilterQueriedObservation | null;
      registrationWork: string | null;
      registeredDefinition?: string;
      bookWithdrawalReadyPlacement?: boolean;
      cost: CustodyCost;
    }>
  | CustodyFailure
> {
  context = requestContext(context);
  const meter = operationCost(pool, context);
  try {
    check(context);
    if (sourceHome !== undefined) home(sourceHome);
    const original = typeof recovery === 'object' ? recovery : undefined;
    const build = original?.snapshot === 'prepared' ? original.bootstrap.observation : null;
    // A pinned observation at the requested coverage must prove its own
    // physical preparation. Hiding a mismatch as a miss permits recovery to
    // treat the wrong cut as an unfinished registration.
    const pinned = original !== undefined && observation !== undefined;
    // Direct retained rows keep their immutable build and generation in the queried envelope.
    // Segmented preparations also index them. Source bootstraps own generation one of their build.
    const preparedOwner =
      build === null
        ? `prepared_build IS NOT DISTINCT FROM $7::text${original ? ' AND ($5::text IS NOT NULL OR prepared_rows IS NULL OR queried::jsonb @> $9::jsonb)' : ''}`
        : `((prepared_build=$7 AND prepared_generation=1)
            OR (prepared_build IS NULL AND prepared_rows IS NOT NULL
                AND ($5::text IS NOT NULL OR queried::jsonb @> $9::jsonb)
                AND EXISTS (
                  SELECT 1 FROM search.public_filter_prepared p
                  WHERE (p.partition_no,p.registration,p.build,p.generation)=
                    (retained.partition_no,retained.registration,$7,1)
                    AND p.state='active' AND p.segment_state='legacy' AND p.rows=retained.prepared_rows)))`;
    // Only an unpinned population may resume its registered, unfinished materialization.
    const population = recovery === 'population' && observation === undefined;
    const discoveryBook = recovery === 'discovery-book-registration';
    const registrationOnly = discoveryBook || recovery === 'registration';
    if (discoveryBook) {
      // The bounded plan can visit the named view, its receiver and Core placement.
      meter.inputKeys += 3;
      meter.dependencyPoints += 3;
      meter.rows += 3;
    }
    const registered = await sql(
      pool,
      meter,
      `SELECT r.partition_no,r.id,r.definition,o.queried,o.expires_at${original ? ',o.observation' : ''}${pinned ? ',o.owns_cut' : ''}${population ? ',r.consumer_work AS registration_work' : ''}${
        discoveryBook
          ? `, ${bookWithdrawalPlacementHint('$2', '$4', "(semantic.public_filter_native_json(($3::text)::jsonb)->>'meaningDigest')")}
              AS book_withdrawal_ready_placement`
          : ''
      }
       FROM search.public_filter_registration r
       JOIN search.public_filter_target t USING(partition_no,physical_target)
       LEFT JOIN LATERAL (
         SELECT queried,expires_at${original ? ',observation' : ''}${pinned ? `,(${preparedOwner}) AS owns_cut` : ''}
         FROM search.public_filter_observation${build === null ? '' : ' retained'}
         WHERE (partition_no,registration)=(r.partition_no,r.id)
           AND NOT $8::boolean AND ${population ? 'r.consumer_work IS NULL AND ' : ''}(observation=$5::text OR $5::text IS NULL) AND state='open'
           AND ($6::text IS NULL OR
             (md5(covered)=md5($6) AND covered=$6${pinned ? '' : ` AND ${preparedOwner}`}))
         ${original ? '' : 'ORDER BY observation DESC'} LIMIT (CASE WHEN $6::text IS NULL THEN 1 ELSE 2 END)
       ) o ON true
       WHERE ($1::integer IS NULL OR r.partition_no=$1) AND r.physical_target=$2 AND md5(r.consumer)=md5($3)
         AND r.consumer=$3 AND r.state='active' AND t.incarnation=$4 LIMIT 2`,
      [
        sourceHome,
        consumer.physicalTarget,
        encode(consumer),
        consumer.incarnation,
        observation ?? null,
        original ? encode(original.bootstrap) : null,
        build,
        registrationOnly,
        ...(original
          ? [encode({ snapshot: build === null ? { kind: 'pit' } : { kind: 'prepared', build, generation: 1n } })]
          : []),
      ],
    );
    const row = registered.rows[0];
    if (!row || registered.rows.length !== 1) throw new Failure('definition_missing');
    const definition = decode<{ digest: string; data: CustodyRetainedDefinition }>(row.definition);
    requireValue(definition.digest === digest(definition.data));
    const registration = { partition: row.partition_no as number, id: row.id as string };
    const registrationWork = population ? (row.registration_work as string | null) : null;
    if (row.queried === null) {
      if (registrationWork && isReleaseReference(definition.data.meaning.release)) {
        requireValue(definition.data.meaning.release.digest === definition.data.meaning.digest);
        await requireReleaseAuthority(pool, meter, definition.data.meaning.digest);
      }
      return {
        definition: definition.data,
        registration,
        queried: null,
        registrationWork,
        ...(registrationOnly ? { registeredDefinition: row.definition as string } : {}),
        ...(discoveryBook && typeof row.book_withdrawal_ready_placement === 'boolean'
          ? { bookWithdrawalReadyPlacement: row.book_withdrawal_ready_placement }
          : {}),
        cost: meter,
      };
    }
    if (pinned && row.owns_cut !== true) throw new Failure('binding_mismatch');
    const q = decode<PublicFilterQueriedObservation>(row.queried);
    queried(q);
    requireValue(encode(q.consumer) === encode(consumer) && encode(q) === row.queried);
    if (
      original &&
      (q.snapshot.observation !== row.observation ||
        q.snapshot.kind !== original.snapshot ||
        (q.snapshot.kind === 'prepared' && (q.snapshot.build !== build || q.snapshot.generation !== 1n)))
    )
      throw new Failure('binding_mismatch');
    if (!(Number(row.expires_at) > Date.now())) throw new Failure('observation_lost');
    if (isReleaseReference(definition.data.meaning.release)) {
      requireValue(definition.data.meaning.release.digest === definition.data.meaning.digest);
      await requireReleaseAuthority(pool, meter, definition.data.meaning.digest);
    }
    check(context);
    return { definition: definition.data, registration, queried: q, registrationWork, cost: meter };
  } catch (error) {
    return failure(error, meter);
  }
}

export { drainGenerationPublicationProofCopy, hasRetainedWriterPublicationCopies } from './publication-proof-copy.ts';
