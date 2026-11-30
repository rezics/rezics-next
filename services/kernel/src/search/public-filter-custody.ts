import {
  completePhysicalShards,
  physicalPitStatsQuery,
  physicalPitWitness,
  pitSharingWindowMs,
  type PhysicalPitStats,
} from './physical-pit.ts';
import {
  bookBindingStep,
  bookCostShare,
  hasBookBindingSteps,
  type BindingStep,
} from '../request/book-binding-steps.ts';
import { lockPublicationAdmission, readPublicationFence } from './publication-admission.ts';
import { encode, decode, publicFilterDigest as digest, requireValue, treeByteLength } from './public-filter-codec.ts';
import { encodeGenerationPublicationQueried } from './generation-publication-pin.ts';
import { hasExactPublicFilterMeaning, nativePublicFilterMeaning } from './public-filter-meaning.ts';
import { canonicalDiscoveryCatalogue, publicFilterCatalogue } from './discovery-catalogue.ts';
import { DISCOVERY_FORMAT_IDENTITY_QUERY, matchesDiscoveryFormatIdentity } from './discovery-format-identity.ts';
import { verifyPublicFilterRepairSourcePage, PublicFilterRepairSourceError } from './public-filter-custody-source.ts';
import { readRepairWinnerCheckpoint } from './public-filter-repair-checkpoint.ts';
import { nativePublicFilterRepairTerminal, withNativePublicFilterRepairReadBatch } from './native-bindings.ts';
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
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Pool, PoolClient, QueryResult } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import {
  readSearchRepairWinner,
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
import { newPitOpening } from '../request/pit-opening.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { compileDiscoveryConsumerCapture } from './discovery-filter.ts';
import { compileFilter } from './filter.ts';
import { compileText } from './text.ts';
import { validatePublicSuggestionInput } from './public-suggestion-input.ts';
import { INDEX_UUID_QUERY, createOpenSearch, OpenSearchError, type OpenSearch } from './opensearch.ts';
import type { PublicFilterCost } from '../semantic/index.ts';
import { assertRetainedPitDeletion } from './erasure-pit.ts';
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
  CustodyPitPreflight,
  PublicFilterCustody,
  CustodyUse,
} from './public-filter-custody-contract.ts';
import {
  insertSegmentRows,
  readSegmentReplay,
  readSegmentWindow,
  retireSegmentRows,
  type PublicFilterPreparationSegmentKey,
} from './public-filter-preparation-segment.ts';

const retainServing = readFileSync(new URL('./public-filter-custody-retain-serving.sql', import.meta.url), 'utf8');
const readSql = readFileSync(new URL('./public-filter-custody-read.sql', import.meta.url), 'utf8');
// Process-local hints span factories (and wrapped pools). No hint can establish durable drain.
const drainWaiters = new Map<string, Set<() => void>>();
type PhysicalPitAttachment = { witness: string; physical_expires: number; created: boolean };
const openingPhysicalPits = new WeakMap<Pool, Map<string, Promise<void>>>();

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
function text(value: unknown): asserts value is string {
  requireValue(typeof value === 'string' && value.length > 0 && value.length <= 65536 && !value.includes('\0'));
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
/** Validate the original START and each owned row before persisting an execution. */
export function encodeCustodyExecution(execution: CustodyExecution): string {
  text(execution.id);
  text(execution.start.observation);
  rows(execution.ownRows);
  return encode(execution);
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

function observeCustodyQueries(raw: PoolClient): PoolClient {
  const observed = Object.create(raw) as PoolClient;
  observed.query = ((query: NativeReadQueryConfig | string, values?: unknown[]) => {
    const complete = queryCompletion.getStore();
    // Account the physical reply even when its caller already expired.
    return raw.query(query, values).then((result) => {
      complete?.(result);
      return result;
    });
  }) as PoolClient['query'];
  return observed;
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
          const observed = observeCustodyQueries(raw);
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
class DiscoveryGenerationChanged extends Failure {
  constructor() {
    super('binding_mismatch');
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
    ...(error instanceof DiscoveryGenerationChanged && { physicalChanged: true as const }),
    cost: meter,
  };
}
async function sql(
  db: Queryable,
  meter: Meter,
  statement: string | Readonly<{ name: string; text: string }>,
  values: unknown[] = [],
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
async function hasReleaseAuthority(pool: Queryable, meter: Meter, digest: string) {
  const db = { query: (query: string, values?: unknown[]) => sql(pool, meter, query, values) } as Queryable;
  return Boolean((await releaseExists.run(db, { route: 0, digest })) || (await compositeReference.run(db, { digest })));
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
function encodeInstalledDefinition(definition: CustodyDefinition<PublicCanonicalCaptureInput>, checkSize = true) {
  // Installed releases share the same immutable owner reference at every size.
  const retained: CustodyRetainedDefinition = {
    ...definition,
    meaning: {
      digest: definition.meaning.digest,
      release: { authority: 'semantic.readRelease', digest: definition.meaning.digest },
    },
  };
  const encoded = encode({ digest: digest(retained), data: retained });
  if (checkSize) requireValue(Buffer.byteLength(encoded) <= 1_048_576);
  return encoded;
}
async function engine<T>(
  search: OpenSearch,
  meter: Meter,
  context: PublicFilterConsumerContext,
  method: Parameters<OpenSearch['request']>[0],
  path: string,
  body?: unknown,
  options?: { onDispatch?: () => void; query?: Record<string, string>; requiredStatus?: number },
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
  if (options?.requiredStatus !== undefined && response.status !== options.requiredStatus)
    throw new Failure('owner_unavailable');
  if (path.endsWith('/_search'))
    meter.engineIteratorSteps += (response.body as { _shards: { total: number } })._shards.total;
  return response.body;
}
async function native(
  search: OpenSearch,
  meter: Meter,
  context: PublicFilterConsumerContext,
  target: string,
  discoveryGeneration?: Readonly<{ uuid: string; incarnation: string }>,
): Promise<string> {
  requireValue(/^[a-z0-9][a-z0-9_-]{0,254}$/.test(target));
  if (discoveryGeneration) {
    const metadata = await engine<unknown>(search, meter, context, 'GET', `/${target}`, undefined, {
      query: DISCOVERY_FORMAT_IDENTITY_QUERY,
      requiredStatus: 200,
    });
    if (!matchesDiscoveryFormatIdentity(metadata, target, discoveryGeneration)) throw new DiscoveryGenerationChanged();
    return discoveryGeneration.uuid;
  }
  const metadata = await engine<Record<string, { settings: { index: { uuid: string } } }>>(
    search,
    meter,
    context,
    'GET',
    `/${target}/_settings`,
    undefined,
    { query: INDEX_UUID_QUERY },
  );
  if (Object.keys(metadata).length !== 1 || !metadata[target]?.settings.index.uuid)
    throw new Failure('binding_mismatch');
  return metadata[target]!.settings.index.uuid;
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
  const definition = decode<{ digest: string; data: CustodyRetainedDefinition }>(row.definition);
  requireValue(definition.digest === digest(definition.data));
  if (isReleaseReference(definition.data.meaning.release)) {
    requireValue(definition.data.meaning.release.digest === definition.data.meaning.digest);
    if (verifiedDefinition !== undefined && !isDeepStrictEqual(verifiedDefinition, definition.data))
      throw new Failure('binding_mismatch');
    if (verifiedDefinition === undefined) await requireReleaseAuthority(pool, meter, definition.data.meaning.digest);
    check(context);
  }
  return {
    status: 'found',
    definition: definition.data,
    queried: decode(row.queried),
    covered: decode(row.covered),
    execution: execution === undefined ? null : decode(row.execution),
    cost: meter,
  };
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
    after: row.source_cursor === null ? undefined : decode(row.source_cursor),
    rawExhausted: row.raw_exhausted,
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
const publicationRepair = new AsyncLocalStorage<{ job: string; writer?: SupersededSearchRepair }>();
export async function readWithPublicationWriterRepair<T>(job: string, read: () => Promise<T>) {
  const attempt: { job: string; writer?: SupersededSearchRepair } = { job };
  const result = await publicationRepair.run(attempt, read);
  return { result, writer: attempt.writer };
}

/** The sole native guard: owner verification runs between released and freshly reopened local homes. */
type VerificationRow = { revision: string; evidence_revision: string; progress: string | null };
type RepairVerificationProgress = {
  identity: string;
  linkIdentity?: string;
  privacyIdentity?: string | null;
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
  request: Readonly<{
    queried: PublicFilterQueriedObservation;
    execution: string;
    commitReceiverManifest?: true;
    terminalReceipt?: object;
  }>,
  context: PublicFilterConsumerContext,
): Promise<PublicFilterRepairSettlementResult> {
  context = requestContext(context);
  const meter = operationCost(pool, context);
  const allowance = repairAllowance.getStore();
  const spent = allowance?.spent ?? cost();
  const inputLimit = 1000;
  const input = structuredClone(request);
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
      // An independent settlement verifies original repair inputs, including empty windows.
      // An enclosing serving role keeps its own candidate-based allowance.
      const width = Math.max(allowance?.maintenance === false ? spent.candidates + meter.candidates : inputs, 1);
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
    // Resolve wide immutable release authority without holding Search's retained checkout.
    const initial = await read(pool, input, context, meter);
    admit();
    const subjectPublication =
      publicationRepair.getStore()?.job === input.execution && !('representation' in initial.definition.capture);
    const q = input.queried;
    const home = partition(q.snapshot.observation);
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
            query: async (statement: string, values: unknown[] = []) => {
              admit();
              const result = await sql(client, meter, statement, values);
              admit();
              return result;
            },
          } as Queryable;
          return work(db, client);
        },
        'BEGIN ISOLATION LEVEL REPEATABLE READ',
        admit,
      );
    const readAuthorities = async (db: Queryable, targets: string[], lock = false) => {
      const points = targets.length * 4;
      // Each target is one bounded range probe over four native revision rows.
      meter.inputKeys += points - 1;
      meter.dependencyPoints += targets.length;
      meter.rows += points - 1;
      const result = await db.query<{ physical_target: string; revisions: string[] }>(
        `SELECT physical_target,array_agg(revision::text ORDER BY lane) AS revisions
         FROM (
           SELECT physical_target,lane,revision FROM search.public_filter_repair_authority
           WHERE physical_target=ANY($1::text[]) ORDER BY physical_target,lane ${lock ? 'FOR SHARE' : ''}
         ) authority GROUP BY physical_target`,
        [targets],
      );
      return new Map(result.rows.map((row) => [row.physical_target, row.revisions]));
    };
    const authorityDigest = (rows: Map<string, string[]>, targets: string[]) =>
      digest(
        [...targets].sort().flatMap((target) => {
          const revisions = rows.get(target);
          if (revisions?.length !== 4) throw new Failure('owner_unavailable');
          return revisions;
        }),
      );
    const authority = async (db: Queryable, targets: string[], lock = false) =>
      authorityDigest(await readAuthorities(db, targets, lock), targets);
    const sourceAuthority = async (db: Queryable, targets: string[], lock = false) => {
      const rows = await readAuthorities(db, [...targets, '@privacy'], lock);
      return {
        sourceVersion: authorityDigest(rows, targets),
        privacyVersion: rows.has('@privacy')
          ? authorityDigest(
              rows,
              targets.map((target) => (target === '@source' ? '@privacy' : target)),
            )
          : null,
      };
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
        !isDeepStrictEqual(retained.execution, initial.execution)
      )
        throw new Failure('binding_mismatch');
      const work = decode<{
        bootstrap: { id: string; covered: unknown };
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
      const { sourceVersion, privacyVersion } = await sourceAuthority(db, sourceTargets);
      const original = {
        ...state,
        fence: null,
        definition: retained.definition,
        execution: retained.execution,
        queried: retained.queried,
        // Current work may record a subsequent query on the same immutable observation.
        // The original is bound above by its own closed execution, cut and native fence.
        registration: stateRow.registration,
      };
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
      // Changing any original page or effect clears the row's progress and advances
      // evidence_revision. A different owner's projection can change Source authority,
      // but cannot change these retained ordinal/predecessor links.
      const linkIdentity = digest({ original, evidenceRevision: row.evidence_revision });
      const identity = digest({ linkIdentity, sourceVersion, ...(privacyVersion && { privacyVersion }) });
      const privacyIdentity = privacyVersion ? digest({ linkIdentity, privacyVersion }) : undefined;
      const initialProgress: RepairVerificationProgress = {
        identity,
        linkIdentity,
        ...(privacyIdentity && { privacyIdentity }),
        linked: -1,
        linkFrontier: null,
        after: -1,
        page: null,
        item: 0,
        winners: null,
      };
      let progress = row.progress ? decode<RepairVerificationProgress>(row.progress) : null;
      // Existing completed proofs carry the former digest, which covered both the
      // original and live authority. Adopt them only under that exact current digest.
      if (
        progress &&
        !privacyVersion &&
        !progress.linkIdentity &&
        progress.identity === digest({ ...original, sourceVersion })
      )
        progress = { ...progress, identity, linkIdentity };
      // Every accepted native Source step in this prefix used retained complete
      // dependencies. Replacing a mutable projection build cannot change those steps.
      if (progress && privacyIdentity && progress.privacyIdentity === privacyIdentity)
        progress = { ...progress, identity };
      if (progress && progress.identity !== identity) {
        const sameLinks = progress.linkIdentity === linkIdentity;
        const hasLiveProgress = progress.after >= 0 || progress.page !== null || progress.winners !== null;
        progress = sameLinks
          ? { ...initialProgress, linked: progress.linked, linkFrontier: progress.linkFrontier }
          : initialProgress;
        if (!sameLinks || hasLiveProgress) {
          // Folded Subject effects are keyed by revision. Retire them before
          // restarting live verification. No effects exist during link-only work.
          row = (
            await db.query<VerificationRow>(
              `UPDATE search.public_filter_repair_verification SET revision=revision+1,progress=$4
               WHERE (partition_no,observation,execution)=($1,$2,$3)
               RETURNING revision::text,evidence_revision::text,progress`,
              [...keyValues, encode(progress)],
            )
          ).rows[0]!;
        }
      }
      return {
        state,
        stateRow,
        retained,
        identity,
        sourceVersion,
        privacyVersion,
        privacyIdentity,
        sourceTargets,
        revision: row.revision,
        rowProgress: row.progress,
        progress: progress ?? initialProgress,
      };
    };
    const verifySource = async (state: RetainedRepairSettlement, page: RetainedRepairPage) => {
      let retainedDependencies = false;
      const execution = {
        bootstrap: state.bootstrap,
        queried: q,
        execution: input.execution,
      };
      const verify = () =>
        withRequestDeadline(context.deadline, () =>
          verifyPublicFilterRepairSourcePage(
            binding,
            { ...execution, predecessor: page.predecessor },
            page,
            context,
            charge,
            undefined,
            (usesProjectionBuild) => {
              retainedDependencies = usesProjectionBuild === false;
            },
          ),
        );
      await (withNativePublicFilterRepairReadBatch?.(binding, execution, context, verify, {
        ids: page.account ? [page.account.id] : [],
        charge,
      }) ?? verify());
      return retainedDependencies;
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
    const foldEffects = async (db: Queryable, current: Awaited<ReturnType<typeof load>>) => {
      const { progress, revision, state } = current;
      const ordinal = progress.page!;
      const retained = await repairPage.run(db, { ...keys, ordinal });
      if (!retained) throw new Failure('owner_unavailable');
      const page = decode<RetainedRepairPage>(retained.intent);
      validatePage(page, ordinal, state.pages - 1);
      const end = Math.min(progress.item + 8, coordinates(page));
      const items = [];
      for (let item = progress.item; item < end; item++)
        if (page.account || page.subject || page.repairs[item]!.projection.status === 'complete') items.push(item);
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
      const values = new Map<string, RepairSubjectVerification>();
      let item = progress.item;
      for (; item < end; item++) {
        const repair = page.repairs[item];
        const account = page.account;
        const subjectSource = page.subject ?? repair?.source;
        const subject = account?.id ?? subjectSource!.subject;
        const partition_no = subjectPartition(subject);
        const source = subjectSource ? encode(subjectSource) : null;
        const receipt = effects.find((effect) => effect.item === item);
        const complete = !!account || !!page.subject || repair!.projection.status === 'complete';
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
        const writer = decode<PublicFilterRepairWriterReceipt>(receipt!.receipt);
        if (
          writer.locator !==
            encode({
              observation: keys.observation,
              execution: keys.execution,
              page: ordinal,
              item,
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
              writer.enrollment.position <= BigInt(previous.completion!)))
        )
          throw new Failure('binding_mismatch');
        validatePublicFilterRepairWriterEvidence(q.consumer.physicalTarget, writer);
        values.set(subject, {
          ...previous,
          pending_source: account ? previous.pending_source : null,
          page: ordinal,
          item,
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
    const winner = async (
      db: Queryable,
      current: Awaited<ReturnType<typeof load>>,
      physical: Awaited<ReturnType<typeof physicalFor>>,
      subject: string,
      coordinate?: Pick<RepairSubjectVerification, 'page' | 'item'>,
    ): Promise<SupersededSearchRepair | undefined> => {
      const partition_no = subjectPartition(subject);
      meter.candidates++;
      meter.inputKeys += 6;
      admit();
      const [gate] = await repairGate.run(db, {
        homes: [partition_no],
        physical_target,
      });
      const [owner] = await repairOwner.run(db, { homes: [partition_no] });
      const [writer] = await repairWriters.run(db, {
        subjects: [{ partition_no, original_id: subject }],
        physical_target,
      });
      if (owner?.write_state !== 'active') throw new Failure('owner_unavailable');
      if (
        (gate &&
          (gate.incarnation !== physical.incarnation ||
            gate.write_alias !== physical.writeAlias ||
            gate.closed_token ||
            gate.owner_epoch !== owner.epoch)) ||
        (writer &&
          (writer.writer_token ||
            writer.closed_job ||
            writer.dispatch_state !== 'settled' ||
            writer.incarnation !== physical.incarnation ||
            writer.owner_epoch !== owner.epoch))
      )
        throw new Failure('identity_pending');
      if (!coordinate) return;
      const stored = await repairEffect.run(db, {
        ...keys,
        page: coordinate.page!,
        item: coordinate.item!,
      });
      if (!stored) throw new Failure('owner_unavailable');
      let receipt = decode<PublicFilterRepairWriterReceipt>(stored.receipt);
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
    const reopen = async (db: Queryable, raw: Queryable, current: Awaited<ReturnType<typeof load>>) => {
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
        meter.inputKeys += 4;
        await db.query(
          `INSERT INTO search.public_filter_repair_authority(physical_target,lane)
           SELECT $1,lane FROM generate_series(0,3) lane ON CONFLICT DO NOTHING`,
          [physical_target],
        );
      }
      const physical = await physicalFor(db);
      const authorityVersion = await authority(db, [physical_target]);
      const checkpoint = async () =>
        digest(await readRepairWinnerCheckpoint(search, physical_target, physical.incarnation));
      const engineVersion = await checkpoint();
      const basis = digest({ authorityVersion, engineVersion, physical });
      const previous = progress.winners;
      const cursor: NonNullable<RepairVerificationProgress['winners']> =
        previous?.basis === basis ? { ...previous } : { basis, own: 0, home: -1, subject: null, done: false };
      if (previous?.basis !== basis) await refreshed();

      const own = [...new Set(retained.execution!.ownRows.flatMap((row) => [row.original, row.terminal]))].sort();
      // Bound both owner/writer work and exact engine bodies in this transaction.
      let checked = 0;
      while (!cursor.done && checked < 8 && (checked === 0 || room())) {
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
      const lockedWriter = await authority(db, [physical_target], true);
      const lockedSource = await sourceAuthority(db, current.sourceTargets, true);
      if (
        authorityVersion !== lockedWriter ||
        current.sourceVersion !== lockedSource.sourceVersion ||
        current.privacyVersion !== lockedSource.privacyVersion ||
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
      if (
        !(subjectPublication && retainedRefresh) &&
        (engineVersion !== (await checkpoint()) || !isDeepStrictEqual(await physicalFor(db), physical))
      )
        throw new Failure('binding_mismatch');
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
          ...(allocation === undefined ? {} : { allocation }),
          writeAlias: physical.writeAlias,
          sourceEpoch: retained.definition.source.epoch,
          refresh,
        },
      };
      const stored = await repairFinish.run(db, {
        ...keys,
        next: encode(fenced),
        previous: current.stateRow.repair_settlement!,
      });
      if (stored.length !== 1) throw new Failure('binding_mismatch');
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
      return remaining.bytes >= 1_500_000 && remaining.keys >= 160 && remaining.rows >= 32 && remaining.points >= 10;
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
        const row = await repairPages.run(db, {
          ...keys,
          after: progress.after,
          terminal,
        });
        if (!row) throw new Failure('owner_unavailable');
        const page = decode<RetainedRepairPage>(row.intent);
        validatePage(page, row.ordinal, terminal);
        if (row.ordinal <= progress.after && row.ordinal !== terminal) throw new Failure('binding_mismatch');
        if (request.terminalReceipt && progress.after === terminal && row.ordinal === terminal) {
          const witness = nativePublicFilterRepairTerminal?.(
            binding,
            request.terminalReceipt,
            state.bootstrap,
            input.execution,
            q,
          );
          if (witness) {
            // Both owners have independently verified this immutable terminal under the current
            // revision. Reopen the live writer, engine and registration fences in this transaction.
            if (page.sourceStep !== witness.step || page.predecessor !== witness.predecessor || coordinates(page))
              throw new Failure('binding_mismatch');
            const result = await reopen(db, raw, current);
            return result ? { kind: 'settled' as const, result } : { kind: 'advanced' as const };
          }
        }
        return { kind: 'source' as const, row, page, current };
      });
      if (stage.kind === 'settled') return confirmed(stage.result);
      if (stage.kind === 'source') {
        const retainedDependencies = await verifySource(stage.current.state, stage.page);
        const result = await local(async (db, raw) => {
          const current = await load(db, raw);
          const samePrivacy =
            retainedDependencies &&
            !!current.privacyIdentity &&
            current.privacyIdentity === stage.current.progress.privacyIdentity;
          if (
            (stage.current.identity !== current.identity && !samePrivacy) ||
            stage.current.revision !== current.revision ||
            stage.current.rowProgress !== current.rowProgress
          )
            throw new Failure('binding_mismatch');
          const { state } = current;
          const progress = retainedDependencies ? current.progress : { ...current.progress, privacyIdentity: null };
          if (progress.after === state.pages - 1) return reopen(db, raw, { ...current, progress });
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
  const pending = new Set<Promise<unknown>>();
  const newlyRegistered = new WeakMap<
    CustodyRegistration,
    { id: string; partition: number; encoding: string; deadline: number }
  >();
  const handoffAdmissions = new WeakMap<PoolClient, string>();
  const pitPreflights = new WeakMap<
    CustodyPitPreflight,
    {
      registration: CustodyRegistration;
      search: OpenSearch;
      keepAliveMs: number;
      deadline: number;
      encoding: string;
      witness: string | undefined;
      candidate: { locator: string; expires_at: string } | undefined;
      consume(): void;
    }
  >();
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
  async function registeredEncoding(value: CustodyRegistration, meter: Meter) {
    registration(value);
    const result = await sql(
      pool,
      meter,
      `SELECT r.consumer FROM search.public_filter_registration r JOIN search.public_filter_target t USING (partition_no, physical_target)
      WHERE (r.partition_no,r.id)=($1,$2) AND r.state='active'`,
      [value.partition, value.id],
    );
    if (!result.rows[0]) throw new Failure('definition_missing');
    return result.rows[0].consumer as string;
  }
  async function registered(value: CustodyRegistration, meter: Meter) {
    const consumer = decode<PublicFilterConsumer>(await registeredEncoding(value, meter));
    publicFilterCatalogue(consumer);
    return consumer;
  }
  const shareableTarget = (target: string) => /(?:subjects|discovery)-g[1-9][0-9]*$/.test(target);
  async function physicalCut(
    search: OpenSearch,
    meter: Meter,
    context: PublicFilterConsumerContext,
    consumer: PublicFilterConsumer,
  ) {
    const target = consumer.physicalTarget;
    const stats = await engine<PhysicalPitStats>(
      search,
      meter,
      context,
      'GET',
      `/${target}/_stats/refresh`,
      undefined,
      {
        query: physicalPitStatsQuery,
      },
    );
    if (stats.indices?.[target]?.uuid !== consumer.incarnation) throw new Failure('binding_mismatch');
    return physicalPitWitness(stats, target, consumer.incarnation);
  }
  const storedPhysicalPit = (meter: Meter, witness: string, expires: number) =>
    sql(
      pool,
      meter,
      'SELECT locator,expires_at FROM search.public_filter_physical_pit WHERE witness=$1 AND NOT closing AND expires_at>=$2 ORDER BY expires_at DESC LIMIT 1',
      [witness, expires],
    );
  async function retain(
    value: CustodyRegistration,
    q: PublicFilterQueriedObservation,
    covered: unknown,
    expiresAt: number,
    prepared: unknown,
    meter: Meter,
    db: PoolClient,
    preparedKey?: Readonly<{ build: string; generation: bigint }>,
    physical?: PhysicalPitAttachment,
  ) {
    const inserted = await sql(
      db,
      meter,
      `WITH retained AS (INSERT INTO search.public_filter_observation
        (partition_no,observation,registration,queried,covered,expires_at,state,prepared_rows,prepared_build,prepared_generation)
      SELECT r.partition_no,$3,r.id,$4,$5,$6,'open',$7,$11,$12
      FROM search.public_filter_registration r JOIN search.public_filter_target t USING (partition_no,physical_target)
      WHERE (r.partition_no,r.id)=($1,$2) AND r.state='active' AND t.incarnation=$8 FOR SHARE OF r,t RETURNING partition_no,observation), owned AS (INSERT INTO search.public_filter_pit SELECT partition_no,observation,$9,$10,'owned',search.attach_physical_pit($9,$10,$13,$14,$15) FROM retained WHERE $10::text IS NOT NULL) SELECT observation FROM retained`,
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
        physical?.witness ?? null,
        physical?.physical_expires ?? null,
        physical?.created ?? false,
      ],
    );
    if (!inserted.rowCount) throw new Failure('binding_mismatch');
    return { status: 'retained' as const, queried: q, cost: meter };
  }
  async function retainSegmentObservation(
    input: Parameters<PublicFilterCustody['retainPreparedSegments']>[0],
    consumer: PublicFilterConsumer,
    meter: Meter,
    client: PoolClient,
    recover: boolean,
  ) {
    if (recover) {
      const prior = await sql(
        client,
        meter,
        `SELECT queried,covered FROM search.public_filter_observation
         WHERE (partition_no,registration,prepared_build,prepared_generation)=($1,$2,$3,$4::numeric)
           AND state='open' ORDER BY observation DESC LIMIT 1`,
        [input.registration.partition, input.registration.id, input.build, input.generation.toString()],
      );
      if (prior.rowCount) {
        const queriedValue = decode<PublicFilterQueriedObservation>(prior.rows[0]!.queried);
        queried(queriedValue);
        if (
          !isDeepStrictEqual(queriedValue.consumer, consumer) ||
          !isDeepStrictEqual(decode(prior.rows[0]!.covered), input.covered) ||
          queriedValue.snapshot.kind !== 'prepared' ||
          queriedValue.snapshot.build !== input.build ||
          queriedValue.snapshot.generation !== input.generation
        )
          throw new Failure('binding_mismatch');
        return { status: 'retained' as const, queried: queriedValue, cost: meter };
      }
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
  }
  async function lockCopyAdmission(client: PoolClient, meter: Meter, target: string) {
    await sql(client, meter, lockPublicationAdmission, [target]);
    return sql(client, meter, readPublicationFence, [target]);
  }
  async function admitPreparationWrite(
    client: PoolClient,
    meter: Meter,
    input: Readonly<{ registration: CustodyRegistration; consumer: PublicFilterConsumer }>,
    updateRegistration = false,
  ) {
    // Take a fresh snapshot after the target admission lock. The fence must clear before enrollment locks the copy.
    await sql(client, meter, lockPublicationAdmission, [input.consumer.physicalTarget]);
    const active = await sql(
      client,
      meter,
      `WITH admitted AS MATERIALIZED (
         SELECT $1::text AS physical_target WHERE NOT EXISTS (${readPublicationFence})
       ), target AS MATERIALIZED (
         SELECT t.partition_no,t.physical_target,t.incarnation FROM admitted a
         CROSS JOIN LATERAL search.lock_retained_copy_target($2,a.physical_target) t
       )
       SELECT r.consumer,t.incarnation FROM target t
       JOIN search.public_filter_registration r USING(partition_no,physical_target)
       WHERE r.id=$3 AND r.state='active' FOR ${updateRegistration ? 'NO KEY UPDATE' : 'SHARE'} OF r`,
      [input.consumer.physicalTarget, input.registration.partition, input.registration.id],
    );
    if (
      !active.rowCount ||
      active.rows[0]!.incarnation !== input.consumer.incarnation ||
      !isDeepStrictEqual(decode<PublicFilterConsumer>(active.rows[0]!.consumer), input.consumer)
    )
      throw new Failure('binding_mismatch');
  }
  function registrationIdentity(input: Parameters<PublicFilterCustody['register']>[0], incarnation: string) {
    const definition = input.definition;
    const consumer: PublicFilterConsumer = {
      physicalTarget: input.physicalTarget,
      incarnation,
      consumerGeneration: input.consumerGeneration,
      projectionGeneration: input.projectionGeneration,
      meaningDigest: definition.meaning.digest,
      readDefinition: definition.readDefinition,
      catalogue: canonicalDiscoveryCatalogue(input.catalogue ?? null),
    };
    const identity = {
      partition: definition.source.partition,
      id: digest({ consumer, source: definition.source.id }),
    };
    return { consumer, identity };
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
    return retainedRegistrations(rows.rows);
  }
  function retainedRegistrations(rows: readonly { [key: string]: unknown }[]) {
    return new Map(rows.map((row) => [row.id as string, {
      consumerWork: row.consumer_work as string | null,
      consumerBootstrap: row.consumer_bootstrap as string | null,
    }]));
  }
  const api: PublicFilterCustody = {
    preflightPit(registration, keepAliveMs, search, context) {
      const registered = { ...registration };
      const prior = newlyRegistered.get(registration);
      newlyRegistered.delete(registration);
      const expected =
        prior && prior.id === registered.id && prior.partition === registered.partition && prior.deadline === context.deadline
          ? prior.encoding
          : undefined;
      lifetime(keepAliveMs);
      return run(context, async (meter, context) => {
        // For the registration just read by this instance, the immutable identity locates its
        // physical metadata. The current registration is still required before issuing a plan.
        const encoding = expected ?? (await registeredEncoding(registered, meter));
        const consumer = decode<PublicFilterConsumer>(encoding);
        publicFilterCatalogue(consumer);
        let witness: string | undefined;
        if (shareableTarget(consumer.physicalTarget)) {
          try {
            witness = await physicalCut(search, meter, context, consumer);
          } catch (error) {
            if (!(error instanceof OpenSearchError && error.status === 403)) throw error;
          }
        }
        if (!witness && (await native(search, meter, context, consumer.physicalTarget)) !== consumer.incarnation)
          throw new Failure('binding_mismatch');
        let candidate: { locator: string; expires_at: string } | undefined;
        if (expected !== undefined) {
          const current = await sql(
            pool,
            meter,
            {
              name: 'search_registered_pit_candidate_v1',
              text: `SELECT found.locator,found.expires_at FROM search.public_filter_registration r
              JOIN search.public_filter_target t USING(partition_no,physical_target)
              LEFT JOIN LATERAL (SELECT p.locator,p.expires_at FROM search.public_filter_physical_pit p
                WHERE p.witness=$5 AND NOT p.closing AND p.expires_at>=$6 ORDER BY p.expires_at DESC LIMIT 1) found ON true
              WHERE (r.partition_no,r.id)=($1,$2) AND r.consumer=$3 AND r.state='active' AND t.incarnation=$4`,
            },
            [registered.partition, registered.id, encoding, consumer.incarnation, witness ?? null, Date.now() + keepAliveMs],
            { points: 3, keys: 6, writes: 0 },
          );
          const row = current.rows[0];
          if (!row) throw new Failure('definition_missing');
          if (row.locator !== null) candidate = { locator: row.locator, expires_at: row.expires_at };
        } else if (witness) {
          candidate = (await storedPhysicalPit(meter, witness, Date.now() + keepAliveMs)).rows[0] as
            | { locator: string; expires_at: string } | undefined;
        }
        const pending = openingPhysicalPits.get(pool) ?? new Map<string, Promise<void>>();
        openingPhysicalPits.set(pool, pending);
        const newReader = !candidate && (!witness || !pending.has(witness));
        const claim = newReader ? newPitOpening() : undefined;
        let consumed = false;
        let done: (() => void) | undefined;
        if (newReader && witness) {
          const key = witness;
          const opening = Promise.withResolvers<void>();
          pending.set(key, opening.promise);
          done = () => {
            if (pending.get(key) === opening.promise) pending.delete(key);
            opening.resolve();
          };
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        const preflight = Object.freeze({
          ...(candidate && { hasCandidate: true as const }),
          ...(claim && {
            original: Object.freeze({
              claim,
              async cancelUndispatched() {
                if (consumed) return;
                const cleanup = { deadline: Date.now() + 5_000 };
                const retirement = operationCost(pool, cleanup);
                await withRequestDeadline(cleanup.deadline, () =>
                  settleUnretainedServingPit(pool, retirement, registered.id, '0:' + claim.id),
                );
                return retirement;
              },
            }),
          }),
          release() {
            pitPreflights.delete(preflight);
            clearTimeout(timer);
            done?.();
          },
        });
        if (done) {
          timer = setTimeout(preflight.release, Math.max(1, context.deadline - Date.now()));
          timer.unref();
        }
        pitPreflights.set(preflight, {
          registration: registered,
          search,
          keepAliveMs,
          deadline: context.deadline,
          encoding,
          witness,
          candidate,
          consume: () => {
            consumed = true;
          },
        });
        return { status: 'planned' as const, preflight, cost: meter };
      });
    },
    register(request, search, context) {
      // Copy before the first await, so concurrent caller mutation never changes persisted identity.
      const meaning = nativePublicFilterMeaning(request.definition.meaning);
      // Unverified releases still take the complete owned copy and digest check.
      const snapshot = decode<typeof request>(
        encode(meaning ? { ...request, definition: { ...request.definition, meaning: null } } : request),
      );
      const input = meaning ? { ...snapshot, definition: { ...snapshot.definition, meaning } } : snapshot;
      validateDefinition(input.definition);
      if (input.discoveryGeneration) {
        requireValue(
          'representation' in input.definition.capture && /discovery-g[1-9][0-9]*$/.test(input.physicalTarget),
        );
        text(input.discoveryGeneration.uuid);
        text(input.discoveryGeneration.incarnation);
      }
      text(input.consumerGeneration);
      text(input.projectionGeneration);
      canonicalDiscoveryCatalogue(input.catalogue ?? null);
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
                  const { consumer, identity } = registrationIdentity(item, incarnation);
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
                        return retainedRegistrations(rows.rows);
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
        const incarnation = await native(search, meter, context, input.physicalTarget, input.discoveryGeneration);
        const { consumer, identity } = registrationIdentity(input, incarnation);
        const encodedConsumer = encode(consumer);
        // Read the installed release and its exact retained registration in one snapshot.
        // Embedded definitions still need their original full comparison when the release is absent.
        const compact = encodeInstalledDefinition(input.definition, false);
        const boundedCompact = Buffer.byteLength(compact) <= 1_048_576 ? compact : null;
        const checked = await sql(
          pool,
          meter,
          {
            name: 'search_registered_release_work_v2',
            text: `WITH authority AS (
            SELECT EXISTS (SELECT FROM semantic.definition_release WHERE route=0 AND digest=$7)
                OR EXISTS (SELECT FROM semantic.release_composite WHERE digest=$7) AS installed
          )
          SELECT a.installed, x.id, x.consumer_work, x.consumer_bootstrap FROM authority a LEFT JOIN (
            SELECT r.id,r.consumer_work,r.consumer_bootstrap FROM search.public_filter_registration r
            JOIN search.public_filter_target t USING (partition_no,physical_target)
            WHERE (r.partition_no,r.id,r.physical_target)=($1,$2,$3) AND t.incarnation=$4
              AND r.consumer=$5 AND r.definition=$6 AND r.state='active'
          ) x ON a.installed`,
          },
          [
            identity.partition,
            identity.id,
            consumer.physicalTarget,
            incarnation,
            encodedConsumer,
            boundedCompact,
            input.definition.meaning.digest,
          ],
          { points: 4, keys: 9, writes: 0 },
        );
        const registered = checked.rows[0];
        if (!registered) throw new Failure('definition_missing');
        const installed = registered.installed === true;
        if (installed) requireValue(boundedCompact !== null);
        const encodedDefinition = installed ? compact : storedDefinition(input.definition, false);
        let retained = registered.id === identity.id ? {
          consumerWork: registered.consumer_work as string | null,
          consumerBootstrap: registered.consumer_bootstrap as string | null,
        } : undefined;
        if (!installed) {
          const current = await registeredWork(meter, identity.partition, consumer.physicalTarget, incarnation, [
            { id: identity.id, consumer: encodedConsumer, definition: encodedDefinition },
          ]);
          retained = current.get(identity.id);
        }
        if (retained) {
          newlyRegistered.set(identity, { ...identity, encoding: encodedConsumer, deadline: context.deadline });
          return {
            status: 'registered' as const,
            registration: identity,
            consumer,
            ...retained,
            cost: meter,
          };
        }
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
        newlyRegistered.set(identity, { ...identity, encoding: encodedConsumer, deadline: context.deadline });
        return { status: 'registered' as const, registration: identity, consumer, cost: meter };
      });
    },
    openPit: function openPit(
      request,
      search,
      context,
      admitPhysicalOpen,
      claimWork,
      preflight,
      materialization,
      openNewReader = false,
    ): ReturnType<PublicFilterCustody['openPit']> {
      const input = decode<typeof request>(encode(request));
      lifetime(input.keepAliveMs);
      requireValue((input.claim !== undefined) === (admitPhysicalOpen !== undefined));
      if (claimWork) requireValue(input.claim !== undefined);
      const preparation = materialization && { ...materialization };
      if (preparation) requireValue(!input.claim && preparation.bootstrap === input.covered.observation);
      if (input.claim !== undefined) {
        requireValue(
          input.registration.partition === 0 &&
            input.claim === input.covered.observation &&
            /^0:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input.claim),
        );
      }
      text(input.covered.observation);
      return run(context, async (meter, context) => {
        const plan = preflight && pitPreflights.get(preflight);
        if (
          preflight &&
          (!plan ||
            !isDeepStrictEqual(plan.registration, input.registration) ||
            plan.search !== search ||
            plan.keepAliveMs !== input.keepAliveMs ||
            plan.deadline !== context.deadline ||
            !input.claim ||
            hasBookBindingSteps())
        )
          throw new Failure('binding_mismatch');
        if (preflight && plan) {
          if (preflight.original && input.claim !== '0:' + preflight.original.claim.id)
            throw new Failure('binding_mismatch');
          pitPreflights.delete(preflight);
        }
        const owners = plan
          ? undefined
          : bookRows(
              'pitOwner',
              String(input.registration.partition),
              input.registration.id,
              input.registration.id,
              meter,
              (ids, shared) =>
                sql(
                  pool,
                  shared,
                  `SELECT r.id,r.consumer FROM search.public_filter_registration r JOIN search.public_filter_target t USING(partition_no,physical_target)
             WHERE r.partition_no=$1 AND r.id=ANY($2::text[]) AND r.state='active'`,
                  [input.registration.partition, ids],
                ),
            );
        const owner = await owners;
        if (owners && !owner) throw new Failure('definition_missing');
        const encoding: string =
          plan?.encoding ?? owner?.consumer ?? (await registeredEncoding(input.registration, meter));
        const consumer = decode<PublicFilterConsumer>(encoding);
        publicFilterCatalogue(consumer);
        const checkTarget = async (step: 'beforePit' | 'afterPit') => {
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
          if (!batch) return native(search, meter, context, consumer.physicalTarget);
          const result = await batch;
          for (const k of Object.keys(meter) as (keyof Meter)[]) meter[k] += result.cost[k];
          if ('reason' in result) throw new Failure(result.reason);
          return result.incarnation;
        };
        const target = consumer.physicalTarget;
        const readCut = () => physicalCut(search, meter, context, consumer);
        let witness = plan?.witness;
        if (!plan && shareableTarget(target)) {
          try {
            witness = await readCut();
          } catch (error) {
            if (!(error instanceof OpenSearchError && error.status === 403)) throw error;
          }
        }
        if (!plan && !witness && (await checkTarget('beforePit')) !== consumer.incarnation)
          throw new Failure('binding_mismatch');
        let fund: (() => void) | undefined;
        const grant = async (client?: PoolClient) => {
          if (!admitPhysicalOpen) return;
          fund = await admitPhysicalOpen(client);
          if (!fund) throw new Failure('binding_mismatch');
        };
        const staged = hasBookBindingSteps();
        if (staged) await grant();
        let dispatched = false;
        let borrowed = false;
        let materializingCommit: CustodyUse | undefined;
        let physical: PhysicalPitAttachment | undefined;
        let finishOpen: (() => void) | undefined;
        const openedAt = Date.now();
        let opened: { pit_id: string; _shards: { failed: number } };
        try {
          if (witness && !openNewReader) {
            const pending = openingPhysicalPits.get(pool) ?? new Map<string, Promise<void>>();
            openingPhysicalPits.set(pool, pending);
            const lookup = async () => (await storedPhysicalPit(meter, witness!, openedAt + input.keepAliveMs)).rows[0];
            let candidate =
              plan?.candidate && Number(plan.candidate.expires_at) >= openedAt + input.keepAliveMs
                ? plan.candidate
                : preflight?.original
                  ? undefined
                  : await lookup();
            // A coordinated catalogue child may have to reach its next named stage before a
            // sibling can commit. Only independently scheduled callers can wait for that commit.
            if (!candidate && !preflight?.original && !hasBookBindingSteps()) {
              const prior = pending.get(witness);
              if (prior) {
                let timeout: ReturnType<typeof setTimeout> | undefined;
                try {
                  await Promise.race([
                    prior,
                    new Promise<void>((_, reject) => {
                      timeout = setTimeout(
                        () => reject(new Failure('deadline')),
                        Math.max(1, context.deadline - Date.now()),
                      );
                    }),
                  ]);
                } finally {
                  clearTimeout(timeout);
                }
                candidate = await lookup();
              }
              if (!candidate && !pending.has(witness)) {
                const key = witness;
                const promise = new Promise<void>((done) => {
                  finishOpen = () => {
                    pending.delete(key);
                    done();
                  };
                });
                pending.set(key, promise);
              }
            }
            if (candidate) {
              // A writer can advance the index during the durable lookup. No physical dispatch
              // or ownership has happened yet, so a fresh request can still open its own cut.
              if ((await readCut()) === witness) {
                if (staged) fund?.();
                borrowed = true;
                physical = { witness, physical_expires: openedAt + input.keepAliveMs, created: false };
                opened = { pit_id: candidate.locator, _shards: { failed: 0 } };
              } else witness = undefined;
            }
          }
          if (!borrowed) {
            if (!staged) await grant();
            let share = witness;
            if (share) {
              // Expose the complete replicated prefix before taking a reusable PIT. Subsequent
              // borrowers need only the native history and sequence witness for that same prefix.
              const refreshed = await engine<{ _shards: PhysicalPitStats['_shards'] }>(
                search,
                meter,
                context,
                'POST',
                `/${target}/_refresh`,
              );
              if (!completePhysicalShards(refreshed._shards)) share = undefined;
            }
            const lifetime = input.keepAliveMs + (share ? pitSharingWindowMs : 0);
            opened = await engine<typeof opened>(
              search,
              meter,
              context,
              'POST',
              `/${target}/_search/point_in_time?keep_alive=${lifetime}ms&allow_partial_pit_creation=false`,
              undefined,
              {
                onDispatch: () => {
                  fund?.();
                  plan?.consume();
                  dispatched = true;
                },
              },
            );
            if (share) physical = { witness: share, physical_expires: openedAt + lifetime, created: true };
          }
        } catch (error) {
          finishOpen?.();
          // A granted caller that exhausted its deadline or budget before dispatch has
          // the same proof of absence as the exact opener with a confirmed deletion.
          if (fund && input.claim && !dispatched) {
            const claim = input.claim;
            const cleanup = { deadline: Date.now() + 5_000 };
            const retirement = operationCost(pool, cleanup);
            try {
              await withRequestDeadline(cleanup.deadline, () =>
                settleUnretainedServingPit(pool, retirement, input.registration.id, claim),
              );
              plan?.consume();
            } finally {
              addCost(meter, retirement);
            }
          }
          throw error;
        }
        try {
          text(opened!.pit_id);
          // A newly opened PIT is reusable only when the native reader stayed at its original cut.
          if (physical?.created && (await readCut()) !== physical.witness) physical = undefined;
          if (opened!._shards.failed) throw new Failure('observation_lost');
          if (!physical && (await checkTarget('afterPit')) !== consumer.incarnation)
            throw new Failure('binding_mismatch');
          const q: PublicFilterQueriedObservation = {
            consumer,
            snapshot: {
              kind: 'pit',
              observation: input.claim ?? `${input.registration.partition}:${randomUUID()}`,
              pit: opened!.pit_id,
            },
          };
          if (input.claim) {
            const retainedWork = claimWork?.retained(q);
            // Coordinated callers need their independent named stages. An ordinary
            // fresh claim can hand off this same retained receipt before its commit.
            const handoff = staged ? undefined : claimWork?.handoff;
            if (handoff) await handoff.checkTarget(q, meter);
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
              hash: digest(opened!.pit_id),
              pit: opened!.pit_id,
              ...physical,
            };
            const persist = (items: readonly (typeof item)[], shared: Meter) =>
              transaction(shared, async (client) => {
                await handoff?.prepareTransaction?.(client);
                // Install the first window's planner setting on the real admission lock.
                // The subsequent gate and grant still take a fresh snapshot after that lock.
                const admission = handoff?.genericPlans
                  ? lockPublicationAdmission + ", set_config('plan_cache_mode','force_generic_plan',true)"
                  : lockPublicationAdmission;
                await sql(client, shared, admission, [consumer.physicalTarget]);
                // A borrowed reader has no external open to recover. Its original
                // grant and this logical ownership can share a durable transaction.
                if (borrowed && !staged) {
                  await grant(client);
                  fund?.();
                }
                // The gate and target are shared. Each opener retains its own registration,
                // bootstrap, claim, observation and PIT locator by their complete native keys.
                const count = items.length;
                const result = await sql(
                  client,
                  shared,
                  { name: 'search_retain_serving_pit_v2', text: retainServing },
                  [consumer.physicalTarget, consumer.incarnation, JSON.stringify(items), Date.now()],
                  { points: 2 + 5 * count, keys: 4 + 12 * count, writes: 0 },
                );
                shared.resultWrites += 3 * (result.rowCount ?? 0);
                if (handoff && result.rows[0]?.id === q.snapshot.observation) {
                  handoffAdmissions.set(client, consumer.physicalTarget);
                  try {
                    await handoff.adopt(client, q, retainedWork!, shared);
                  } finally {
                    handoffAdmissions.delete(client);
                  }
                }
                return result;
              }, 'BEGIN ISOLATION LEVEL READ COMMITTED');
            const group = bookRows(
              'retain',
              JSON.stringify(['serving', consumer.physicalTarget, consumer.incarnation]),
              item.observation,
              item,
              meter,
              persist,
              3,
            );
            if (!(group ? await group : (await persist([item], meter)).rows[0])) throw new Failure('binding_mismatch');
            return {
              status: 'retained' as const,
              queried: q,
              ...(retainedWork === undefined ? {} : { claimWork: retainedWork }),
              cost: meter,
            };
          }
          const batch = !preparation && bookRows(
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
              pit: opened!.pit_id,
              ...physical,
              hash: digest(opened!.pit_id),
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
                JOIN jsonb_to_recordset($1) i(id text, observation text, queried text, consumer text, covered text, expires bigint, pit text, hash text, witness text, physical_expires bigint, created boolean)
                  ON i.id=r.id AND i.consumer=r.consumer WHERE r.state='active' ORDER BY r.id FOR SHARE OF r), retained AS (
                INSERT INTO search.public_filter_observation(partition_no,observation,registration,queried,covered,expires_at,state)
                SELECT partition_no,observation,id,queried,covered,expires,'open' FROM admitted RETURNING partition_no,observation,registration),
                owned AS (INSERT INTO search.public_filter_pit SELECT r.partition_no,r.observation,i.hash,i.pit,'owned',search.attach_physical_pit(i.hash,i.pit,i.witness,i.physical_expires,i.created)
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
            await admitPreparationWrite(client, meter, { registration: input.registration, consumer }, !!preparation);
            const retained = await retain(
              input.registration,
              q,
              input.covered,
              openedAt + input.keepAliveMs,
              null,
              meter,
              client,
              undefined,
              physical,
            );
            if (!preparation) return retained;
            const work = preparation.retained(retained.queried);
            const use = { observation: q.snapshot.observation, token: randomUUID() };
            const expiresAt = openedAt + input.keepAliveMs;
            // This transaction just admitted the active target and created its immutable PIT.
            // The exact registration CAS grants the first reader of the retained materializer.
            const enrolled = await sql(
              client,
              meter,
              `WITH moved AS (
                UPDATE search.public_filter_registration SET consumer_work=$5
                WHERE (partition_no,id,consumer_bootstrap,consumer_work)=($1,$2,$3,$4) AND state='active'
                  AND $8::bigint > $9::bigint RETURNING partition_no
              ) INSERT INTO search.public_filter_reference (partition_no,observation,token,expires_at)
                SELECT partition_no,$6,$7,$8 FROM moved RETURNING token`,
              [
                input.registration.partition,
                input.registration.id,
                preparation.bootstrap,
                preparation.previous,
                work,
                use.observation,
                use.token,
                Math.min(context.deadline, expiresAt, Date.now() + 300_000),
                Date.now(),
              ],
              { points: 2, keys: 4, writes: 2 },
            );
            if (enrolled.rowCount !== 1) throw new Failure('observation_lost');
            materializingCommit = use;
            return { ...retained, materializing: { work, use, expiresAt } };
          });
        } catch (error) {
          // The last owner can close a candidate between the reader inventory and the
          // exact native attachment. The failed transaction owns no reference and any
          // inline grant rolled back. Retain the same Source cut and fund one real open.
          if (
            !staged &&
            borrowed &&
            error instanceof Error &&
            'code' in error &&
            error.code === 'P0001' &&
            error.message === 'Physical PIT is no longer available' &&
            'where' in error &&
            typeof error.where === 'string' &&
            error.where.includes('attach_physical_pit(')
          ) {
            const retried = await openPit(input, search, context, admitPhysicalOpen, claimWork, undefined, preparation, true);
            addCost(meter, retried.cost);
            return { ...retried, cost: meter };
          }
          if (!input.claim) {
            if (materializingCommit) {
              // COMMIT may already have accepted this recovery locator. Serialize with the
              // original registration write, then read its outcome in a fresh statement snapshot.
              const use = materializingCommit;
              const cleanup = { deadline: Date.now() + 5_000 };
              const retirement = operationCost(pool, cleanup);
              try {
                const retained = await transaction(retirement, async (client) => {
                  await sql(
                    client,
                    retirement,
                    `SELECT id FROM search.public_filter_registration
                    WHERE (partition_no,id)=($1,$2) FOR NO KEY UPDATE`,
                    [input.registration.partition, input.registration.id],
                  );
                  return sql(
                    client,
                    retirement,
                    `WITH retained AS MATERIALIZED (
                      SELECT p.partition_no,p.observation FROM search.public_filter_pit p
                      JOIN search.public_filter_observation o USING(partition_no,observation)
                      WHERE (p.partition_no,p.observation,p.id,p.locator,o.registration)=($1,$2,$3,$4,$5)
                    ), released AS (
                      DELETE FROM search.public_filter_reference f USING retained r
                      WHERE (f.partition_no,f.observation,f.token)=(r.partition_no,r.observation,$6)
                    ) SELECT observation FROM retained`,
                    [
                      input.registration.partition,
                      use.observation,
                      digest(opened!.pit_id),
                      opened!.pit_id,
                      input.registration.id,
                      use.token,
                    ],
                  );
                });
                if (!borrowed && !retained.rowCount)
                  await discardUnattachedPit(opened!.pit_id, search, cleanup, retirement, !!physical);
              } finally {
                addCost(meter, retirement);
              }
            } else if (!borrowed) await discardUnattachedPit(opened!.pit_id, search, context, meter, !!physical);
          } else {
            // Only the sole physical opener can supply this exact deletion receipt.
            // A late response can settle an uncertain slot even after the caller timed out.
            const claim = input.claim;
            const cleanup = { deadline: Date.now() + 5_000 };
            const retirement = operationCost(pool, cleanup);
            try {
              await withRequestDeadline(cleanup.deadline, async () => {
                if (!borrowed) await discardUnattachedPit(opened!.pit_id, search, cleanup, retirement, !!physical);
                await settleUnretainedServingPit(pool, retirement, input.registration.id, claim);
              });
            } finally {
              addCost(meter, retirement);
            }
          }
          throw error;
        } finally {
          finishOpen?.();
        }
      });
    },
    retainPrepared(request, context) {
      const input = decode<typeof request>(encode(request));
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
            ON CONFLICT (partition_no,registration,build,generation) DO UPDATE SET build=EXCLUDED.build WHERE public_filter_prepared.state='active' AND public_filter_prepared.rows=EXCLUDED.rows RETURNING build`,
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
    readPreparationFrontier(request, context, roleClient) {
      const input = decode<typeof request>(encode(request));
      registration(input.registration);
      text(input.build);
      requireValue(typeof input.generation === 'bigint' && input.generation > 0n);
      return run(context, async (meter) => {
        const result = await sql(
          roleClient ? observeCustodyQueries(roleClient) : pool,
          meter,
          `SELECT r.consumer,p.generation,p.population_job,p.population_verified,p.segment_state,p.raw_count,
              p.output_count,p.source_cursor,p.raw_exhausted
           FROM search.public_filter_registration r JOIN search.public_filter_target t USING (partition_no,physical_target)
           LEFT JOIN search.public_filter_prepared p
             ON (p.partition_no,p.registration,p.build,p.generation)=(r.partition_no,r.id,$3,$4::numeric)
           WHERE (r.partition_no,r.id)=($1,$2) AND r.state='active'`,
          [input.registration.partition, input.registration.id, input.build, input.generation.toString()],
          { points: 3, keys: 6, writes: 0 },
        );
        const row = result.rows[0];
        if (!row) throw new Failure('definition_missing');
        publicFilterCatalogue(decode<PublicFilterConsumer>(row.consumer));
        return {
          status: 'found' as const,
          frontier: preparationFrontier(row.generation === null ? undefined : row),
          cost: meter,
        };
      });
    },
    appendPreparationSegment(request, context, completion) {
      const input = decode<typeof request>(encode(request));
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
      if (input.retain) {
        requireValue(input.rawExhausted);
        text(input.retain.covered.observation);
        requireValue(Number.isSafeInteger(input.retain.expiresAt) && input.retain.expiresAt > Date.now());
      }
      const original = completion && {
        use: { ...completion.use },
        queried: encode(completion.materializing),
        close: completion.closeMaterializer === true,
        previous: completion.previous,
        retained: completion.retained,
      };
      if (original) {
        requireValue(input.retain && !input.populationJob);
        requireValue(completion!.materializing.snapshot.kind === 'pit');
        requireValue(original.use.observation === completion!.materializing.snapshot.observation);
        requireValue(isDeepStrictEqual(completion!.materializing.consumer, input.consumer));
        text(original.use.token);
      }
      return run(context, async (meter) => {
        const result = await transaction(meter, async (client) => {
          await admitPreparationWrite(client, meter, input, !!original);
          const key = preparationKey(input.registration, input.build, input.generation);
          const columns = 'population_job,state,segment_state,raw_count,output_count,source_cursor,raw_exhausted';
          const createdBuild = await sql(
            client,
            meter,
            `INSERT INTO search.public_filter_prepared
              (partition_no,registration,build,generation,rows,state,segment_state,raw_count,output_count,raw_exhausted,source_cursor)
             VALUES ($1,$2,$3,$4,$5,'active','building',0,0,false,NULL)
             ON CONFLICT (partition_no,registration,build,generation) DO NOTHING RETURNING ${columns}`,
            [input.registration.partition, input.registration.id, input.build, input.generation.toString(), encode([])],
          );
          const saved = createdBuild.rowCount
            ? createdBuild
            : await sql(
                client,
                meter,
                `SELECT ${columns}
             FROM search.public_filter_prepared
             WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric) FOR UPDATE`,
                [input.registration.partition, input.registration.id, input.build, input.generation.toString()],
              );
          const row = saved.rows[0];
          if (
            !row ||
            (row.population_job && row.population_job !== input.populationJob) ||
            row.state !== 'active' ||
            row.segment_state === 'erasing' ||
            row.segment_state === 'legacy'
          )
            throw new Failure('binding_mismatch');
          const current = preparationFrontier(row);
          const nextRaw = input.expected.rawCount + input.entries.length;
          const nextOutput =
            input.expected.outputCount + input.entries.filter((entry) => entry.outputOrdinal !== null).length;
          const completed = async (status: 'replayed' | 'appended') => {
            if (!input.retain) return { status };
            const retained = await retainSegmentObservation(
              { ...key, registration: input.registration, ...input.retain, rawCount: nextRaw, outputCount: nextOutput },
              input.consumer,
              meter,
              client,
              status === 'replayed',
            );
            if (!original) return { status, queried: retained.queried };
            const work = original.retained(retained.queried);
            // A terminal caller that already owns immediate drainage can gate this exact
            // materializer here. Existing sibling tokens still drain through normal custody.
            const gate = original.close
              ? `, gated AS (
                 UPDATE search.public_filter_observation o SET state='closing' FROM live,moved
                 WHERE moved.partition_no=live.partition_no AND (o.partition_no,o.observation)=
                   (live.partition_no,live.observation) AND o.state='open' RETURNING o.partition_no
               )`
              : '';
            const receipt = await sql(
              client,
              meter,
              `WITH live AS MATERIALIZED (
                 SELECT o.partition_no,o.observation,f.token FROM search.public_filter_observation o
                 JOIN search.public_filter_reference f USING(partition_no,observation)
                 WHERE (o.partition_no,o.registration,o.observation,o.queried,o.covered)=($1,$2,$6,$7,$9)
                   AND f.token=$8 AND o.state='open' AND o.expires_at>$10 AND f.expires_at>$10
                 FOR UPDATE OF o,f
               ), moved AS (
                 UPDATE search.public_filter_registration r SET consumer_work=$5 FROM live
                 WHERE (r.partition_no,r.id,r.consumer_bootstrap,r.consumer_work)=(live.partition_no,$2,$3,$4)
                   AND r.state='active' RETURNING r.partition_no
               )${gate} DELETE FROM search.public_filter_reference f USING live,moved
                 WHERE moved.partition_no=live.partition_no AND (f.partition_no,f.observation,f.token)=
                   (live.partition_no,live.observation,live.token)
                   ${original.close ? 'AND EXISTS (SELECT FROM gated)' : ''} RETURNING f.token`,
              [
                input.registration.partition,
                input.registration.id,
                input.build,
                original.previous,
                work,
                original.use.observation,
                original.queried,
                original.use.token,
                encode(input.retain.covered),
                Date.now(),
              ],
              { points: original.close ? 4 : 3, keys: original.close ? 8 : 6, writes: original.close ? 3 : 2 },
            );
            if (receipt.rowCount !== 1) throw new Failure('observation_lost');
            return { status, queried: retained.queried, retainedWork: work };
          };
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
              return completed('replayed');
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
          return completed('appended');
        });
        if (original && 'retainedWork' in result)
          for (const wake of drainWaiters.get(original.use.observation) ?? []) wake();
        return { ...result, cost: meter };
      });
    },
    retainPreparedSegments(request, context) {
      const input = decode<typeof request>(encode(request));
      registration(input.registration);
      text(input.build);
      text(input.covered.observation);
      requireValue(typeof input.generation === 'bigint' && input.generation > 0n);
      requireValue(
        Number.isInteger(input.rawCount) && input.rawCount >= 0 && (input.rawCount <= 1000 || !!input.populationJob),
      );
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
            `SELECT population_job,state,segment_state,raw_count,output_count,source_cursor,raw_exhausted
             FROM search.public_filter_prepared
             WHERE (partition_no,registration,build,generation)=($1,$2,$3,$4::numeric) FOR UPDATE`,
            [input.registration.partition, input.registration.id, input.build, input.generation.toString()],
          );
          const frontier = preparationFrontier(prepared.rows[0]);
          if (
            prepared.rows[0]?.state !== 'active' ||
            (input.rawCount > 1000 && prepared.rows[0]?.population_job !== input.populationJob) ||
            (frontier.state !== 'building' && frontier.state !== 'complete') ||
            !frontier.rawExhausted ||
            frontier.rawCount !== input.rawCount ||
            frontier.outputCount !== input.outputCount
          )
            throw new Failure('observation_lost');
          return retainSegmentObservation(input, consumer, meter, client, true);
        });
      });
    },
    completePreparationBuild(request, context, roleClient) {
      const input = decode<typeof request>(encode(request));
      queried(input.queried);
      requireValue(input.queried.snapshot.kind === 'prepared');
      requireValue(
        Number.isInteger(input.rawCount) && input.rawCount >= 0 && (input.rawCount <= 1000 || !!input.populationJob),
      );
      requireValue(
        Number.isInteger(input.outputCount) && input.outputCount >= 0 && input.outputCount <= input.rawCount,
      );
      return run(context, async (meter) => {
        const q = input.queried;
        if (q.snapshot.kind !== 'prepared') throw new Failure('binding_mismatch');
        const complete = async (client: PoolClient) => {
          const snapshot = q.snapshot;
          if (snapshot.kind !== 'prepared') throw new Failure('binding_mismatch');
          const found = await sql(
            client,
            meter,
            `SELECT o.state,o.queried,o.registration,p.state AS prepared_state,p.segment_state,p.raw_count,p.output_count,
                    p.raw_exhausted,p.population_job,p.verified_raw,p.verified_output
             FROM search.public_filter_observation o
             JOIN search.public_filter_prepared p
               ON (p.partition_no,p.registration,p.build,p.generation)=
                  (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
             WHERE (o.partition_no,o.observation)=($1,$2) AND o.queried=$3
               AND o.prepared_build=$4 AND o.prepared_generation=$5::numeric
             FOR UPDATE OF o,p`,
            [
              partition(snapshot.observation),
              snapshot.observation,
              encode(q),
              snapshot.build,
              snapshot.generation.toString(),
            ],
          );
          const row = found.rows[0];
          if (!row || row.state !== 'open' || row.prepared_state !== 'active') throw new Failure('observation_lost');
          if (input.rawCount > 1000 && (!input.populationJob || row.population_job !== input.populationJob))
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
          } else {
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
        };
        return roleClient ? complete(observeCustodyQueries(roleClient)) : transaction(meter, complete);
      });
    },
    readPreparedWindow(request, context) {
      const input = decode<typeof request>(encode(request));
      queried(input.queried);
      requireValue(input.queried.snapshot.kind === 'prepared');
      text(input.use.token);
      requireValue(input.use.observation === input.queried.snapshot.observation);
      requireValue(Number.isInteger(input.afterOutputOrdinal) && input.afterOutputOrdinal >= 0);
      requireValue(Number.isInteger(input.size) && input.size >= 1 && input.size <= 200);
      return run(context, async (meter) => {
        const q = input.queried;
        if (q.snapshot.kind !== 'prepared') throw new Failure('binding_mismatch');
        // The exact live lease and immutable output window are locked and read in one statement.
        const result = await readSegmentWindow(
          (statement, values) => sql(pool, meter, statement, values),
          {
            partition: partition(q.snapshot.observation),
            observation: q.snapshot.observation,
            build: q.snapshot.build,
            generation: q.snapshot.generation,
            queried: encode(q),
            token: input.use.token,
            now: Date.now(),
          },
          input.afterOutputOrdinal,
          input.size,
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
      });
    },
    acquire(q, context, readConsumerWork = false, roleClient) {
      const encoded = encode(q);
      const input = decode<typeof q>(encoded);
      queried(input);
      return run(context, async (meter, context) => {
        const token = randomUUID();
        const workColumn = readConsumerWork ? 'o.consumer_work' : 'NULL::text';
        const home = partition(input.snapshot.observation);
        const bootstrap = repairBootstrap(input);
        const batch =
          !roleClient &&
          input.snapshot.kind === 'pit' &&
          bootstrap === null &&
          bookRows(
            'reference',
            JSON.stringify([home, input.consumer.physicalTarget, input.consumer.incarnation, readConsumerWork]),
            input.snapshot.observation,
            { observation: input.snapshot.observation, queried: encoded, token, deadline: context.deadline },
            meter,
            (items, shared) =>
              transaction(shared, async (client) => {
                await sql(client, shared, lockPublicationAdmission, [input.consumer.physicalTarget]);
                return sql(
                  client,
                  shared,
                  `WITH locked AS MATERIALIZED (
              SELECT o.partition_no,i.observation,i.token,i.deadline,${workColumn} AS work FROM jsonb_to_recordset($1)
                i(observation text,queried text,token uuid,deadline bigint)
              JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=($2,i.observation)
              JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
              JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
              WHERE o.queried=i.queried AND o.state='open' AND o.expires_at>$3 AND r.state='active'
                AND r.physical_target=$4 AND t.incarnation=$5 AND NOT EXISTS (SELECT 1 FROM search.identity_writer_gate
                  WHERE partition_no=0 AND physical_target=$4 AND publication_fence IS NOT NULL)
              ORDER BY o.observation FOR UPDATE OF o FOR SHARE OF r,t), enrolled AS (
                INSERT INTO search.public_filter_reference SELECT partition_no,observation,token,least(deadline,$3::bigint+300000) FROM locked
                RETURNING observation)
              SELECT l.observation AS id,l.work FROM enrolled JOIN locked l USING(observation)`,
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
            cost: meter,
          };
        }
        const enroll = async (client: PoolClient) => {
          // Serialize reader enrollment with the ordinary publication admission fence.
          if (!roleClient || handoffAdmissions.get(roleClient) !== input.consumer.physicalTarget)
            await sql(client, meter, lockPublicationAdmission, [input.consumer.physicalTarget]);
          const token = randomUUID();
          const result = await sql(
            client,
            meter,
            {
              name: readConsumerWork ? 'search_acquire_observation_work_v1' : 'search_acquire_observation_v1',
              text: `WITH locked AS (
          SELECT o.partition_no,o.observation,${workColumn} AS work FROM search.public_filter_observation o
          JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
          JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
          WHERE (o.partition_no,o.observation)=($1,$2) AND o.queried=$3 AND o.state='open'
            AND (o.expires_at>$4 OR (o.consumer_bootstrap=$10::text AND o.consumer_work IS NOT NULL))
            AND r.state='active' AND t.incarnation=$7
            AND NOT EXISTS (SELECT 1 FROM search.identity_writer_gate g
              WHERE g.partition_no=0 AND g.physical_target=r.physical_target AND g.publication_fence IS NOT NULL)
            AND NOT EXISTS (SELECT 1 FROM search.public_filter_prepared p
              WHERE (p.partition_no,p.registration,p.build,p.generation)=(r.partition_no,r.id,$8::text,$9::bigint)
                AND (p.state='erasing' OR (p.segment_state='building' AND p.raw_exhausted=false)))
          FOR UPDATE OF o FOR SHARE OF r,t), enrolled AS (
              INSERT INTO search.public_filter_reference SELECT partition_no,observation,$5,$6 FROM locked RETURNING observation)
          SELECT l.work FROM enrolled JOIN locked l USING(observation)`,
            },
            [
              partition(input.snapshot.observation),
              input.snapshot.observation,
              encoded,
              Date.now(),
              token,
              Math.min(context.deadline, Date.now() + 300_000),
              input.consumer.incarnation,
              input.snapshot.kind === 'prepared' ? input.snapshot.build : null,
              input.snapshot.kind === 'prepared' ? input.snapshot.generation.toString() : null,
              bootstrap,
            ],
          );
          if (!result.rowCount) throw new Failure('observation_lost');
          return {
            status: 'acquired' as const,
            use: { observation: input.snapshot.observation, token },
            consumerWork: result.rows[0].work as string | null,
            cost: meter,
          };
        };
        return roleClient ? enroll(observeCustodyQueries(roleClient)) : transaction(meter, enroll);
      });
    },
    appendExecution(request, context) {
      const input = decode<typeof request>(encode(request));
      const encodedExecution = encodeCustodyExecution(input.execution);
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
            encodedExecution,
          ],
        );
        if (!result.rowCount) throw new Failure('execution_missing');
        return { status: 'appended' as const, cost: meter };
      });
    },
    release(use, context, role) {
      return run(
        context,
        async (meter) => {
          const home = partition(use.observation);
          const batch =
            !role &&
            bookRows('release', String(home), use.observation, use, meter, async (items, shared) => {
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
          const db = role ? observeCustodyQueries(role.client) : pool;
          await sql(
            db,
            meter,
            'DELETE FROM search.public_filter_reference WHERE (partition_no,observation,token)=($1,$2,$3)',
            [partition(use.observation), use.observation, use.token],
          );
          if (!drainWaiters.has(use.observation)) return { status: 'released' as const, cost: meter };
          const active = await sql(
            db,
            meter,
            'SELECT expires_at FROM search.public_filter_reference WHERE (partition_no,observation)=($1,$2) AND expires_at>$3 ORDER BY expires_at DESC LIMIT 1',
            [partition(use.observation), use.observation, Date.now()],
          );
          if (!active.rowCount) {
            const notify = () => {
              for (const wake of drainWaiters.get(use.observation) ?? []) wake();
            };
            if (role) role.afterCommit(notify);
            else notify();
          }
          return { status: 'released' as const, cost: meter };
        },
        true,
      );
    },
    retainPit(request, context) {
      const input = decode<typeof request>(encode(request));
      text(input.pit);
      queried(input.queried);
      return run(context, async (meter) => {
        const q = input.queried;
        if (q.snapshot.kind !== 'pit' || input.use.observation !== q.snapshot.observation)
          throw new Failure('binding_mismatch');
        const successor = { ...q, snapshot: { ...q.snapshot, pit: input.pit } };
        const home = partition(q.snapshot.observation);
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
            WHERE o.queried=i.queried AND o.state<>'closed' AND f.expires_at>$3 ORDER BY o.observation FOR UPDATE OF o),
            owned AS (INSERT INTO search.public_filter_pit SELECT partition_no,observation,hash,pit,'owned' FROM locked ON CONFLICT DO NOTHING)
            UPDATE search.public_filter_observation o SET queried=i.successor,revision=revision+1 FROM locked i
            WHERE (o.partition_no,o.observation)=(i.partition_no,i.observation) RETURNING o.observation AS id`,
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
            name: 'search_retain_successor_pit_v1',
            text: `WITH locked AS (
          SELECT o.partition_no,o.observation FROM search.public_filter_observation o
          JOIN search.public_filter_reference f USING(partition_no,observation)
          WHERE (o.partition_no,o.observation)=($1,$2) AND o.queried=$3 AND o.state<>'closed'
          AND f.token=$4 AND f.expires_at>$5 FOR UPDATE OF o
        ), owned AS (
          INSERT INTO search.public_filter_pit SELECT partition_no,observation,$6,$7,'owned' FROM locked
          ON CONFLICT DO NOTHING
        ) UPDATE search.public_filter_observation o SET queried=$8,revision=revision+1
          FROM locked l WHERE (o.partition_no,o.observation)=(l.partition_no,l.observation) RETURNING o.observation`,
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
      const encoded = encode(q);
      const input = decode<typeof q>(encoded);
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
                  encoded,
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
            AND (r.partition_no,r.id)=(o.partition_no,o.registration) AND r.state='active' AND t.incarnation=$8 RETURNING o.observation`,
            [
              partition(input.snapshot.observation),
              input.snapshot.observation,
              encoded,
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
    closeObservation(q, search, context, release, finish) {
      const encoded = encode(q);
      const input = decode<typeof q>(encoded);
      queried(input);
      if (release) requireValue(release.observation === input.snapshot.observation);
      return run(context, async (meter, context) => {
        const values = [partition(input.snapshot.observation), input.snapshot.observation];
        const gate = `UPDATE search.public_filter_observation SET state=CASE WHEN state='closed' THEN 'closed' ELSE 'closing' END
          WHERE (partition_no,observation)=($1,$2) AND queried=$3
          RETURNING state,CASE WHEN state='closed' THEN consumer_work END AS consumer_work`;
        // Closing is monotonic. A transferred or recovered reader already has a durable gate.
        // Replaying it must not append another WAL update solely to write the same state.
        const replayGate = `WITH prior AS MATERIALIZED (
            SELECT state,CASE WHEN state='closed' THEN consumer_work END AS consumer_work
            FROM search.public_filter_observation
            WHERE (partition_no,observation)=($1,$2) AND queried=$3 AND state IN ('closing','closed')
          ), gated AS (
            UPDATE search.public_filter_observation SET state=CASE WHEN state='closed' THEN 'closed' ELSE 'closing' END
            WHERE (partition_no,observation)=($1,$2) AND queried=$3 AND NOT EXISTS (SELECT FROM prior)
            RETURNING state,CASE WHEN state='closed' THEN consumer_work END AS consumer_work
          ) SELECT * FROM prior UNION ALL SELECT * FROM gated`;
        const barrier = await sql(
          pool,
          meter,
          release
            ? `WITH barrier AS (${gate}), released AS (
               DELETE FROM search.public_filter_reference WHERE (partition_no,observation,token)=($1,$2,$4)
                 AND EXISTS (SELECT FROM barrier) RETURNING token)
             SELECT barrier.*, (SELECT count(*)::integer FROM released) AS releases FROM barrier`
            : replayGate,
          [...values, encoded, ...(release ? [release.token] : [])],
        );
        if (release) meter.resultWrites += barrier.rows[0]?.releases ?? 0;
        if (!barrier.rowCount) throw new Failure('observation_lost');
        if (barrier.rows[0].state === 'closed')
          return {
            status: 'closed' as const,
            consumerWork: barrier.rows[0].consumer_work as string | null,
            cost: meter,
          };
        let expiredReference = false;
        let owned: OwnedPit[] | undefined;
        const signal = drainSignal(input.snapshot.observation);
        try {
          // At most three indexed maximum probes, including stale delivery and cross-process fallback.
          // Timer fallbacks revalidate halfway and near the deadline, reserving up to 100ms for native close.
          // Release signals can advance a wait; every advance re-reads durable state before deletion.
          for (let attempt = 0; attempt < 3; attempt++) {
            check(context);
            const refs = await sql(
              pool,
              meter,
              `WITH last_ref AS MATERIALIZED (
                 SELECT expires_at FROM search.public_filter_reference WHERE (partition_no,observation)=($1,$2)
                 ORDER BY expires_at DESC LIMIT 1)
               SELECT expires_at,NULL::text AS id,NULL::text AS locator,NULL::text AS physical FROM last_ref
               UNION ALL (SELECT NULL::bigint,id,locator,physical FROM search.public_filter_pit
                 WHERE (partition_no,observation)=($1,$2) AND state='owned' AND NOT EXISTS (SELECT FROM last_ref)
                 ORDER BY id LIMIT 32)`,
              values,
            );
            const last = refs.rows[0]?.expires_at;
            if (last == null) {
              owned = refs.rows as OwnedPit[];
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
            "SELECT id,locator,physical FROM search.public_filter_pit WHERE (partition_no,observation)=($1,$2) AND state='owned' ORDER BY id LIMIT 32",
            values,
          )
        ).rows as OwnedPit[];
        const observation = input.snapshot.observation;
        const tail = owned.at(-1);
        const tailKey = tail && physicalPitKey(tail, observation);
        for (const pit of owned) {
          if (pit === tail && tailKey) break;
          const receipt = await deleteOwnedPit(pool, pit, observation, search, context, meter);
          if (receipt && !(await confirmDeletedPit(pool, meter, receipt))) throw new Failure('deadline');
        }
        check(context);
        const ids = owned.map((row) => row.id);
        // The delete receipts and the terminal state commit together. Excluding those exact IDs
        // lets the sibling CTE see whether any other owned locator remains in the same snapshot.
        const settle = (client: Queryable) =>
          sql(
            client,
            meter,
            `WITH released AS (
             UPDATE search.public_filter_pit SET state='released'
             WHERE (partition_no,observation)=($1,$2) AND state='owned' AND id=ANY($3::text[])
           ) UPDATE search.public_filter_observation o SET state='closed'
           WHERE (o.partition_no,o.observation)=($1,$2) AND o.state IN ('closing','closed')
             AND NOT EXISTS (SELECT 1 FROM search.public_filter_pit p
               WHERE (p.partition_no,p.observation)=($1,$2) AND p.state='owned' AND p.id<>ALL($3::text[]) LIMIT 1)
           RETURNING o.consumer_work`,
            [...values, ids],
            { points: 2 * ids.length + 2, keys: ids.length + 6, writes: ids.length + 1 },
          );
        // No engine call runs inside this transaction. A partial locator batch must
        // commit its receipts even when the observation still needs another pass.
        async function finishOn(client: PoolClient) {
          const settled = await settle(client);
          const finished = settled.rowCount === 1 && !!finish && (await finish(client, settled.rows[0]!.consumer_work));
          return { settled, finished };
        }
        const { settled, finished } = await (async () => {
          if (!tailKey) return finish ? transaction(meter, finishOn) : { settled: await settle(pool), finished: false };
          const release = await transaction(meter, async (client) => {
            if (await needsPhysicalDelete(client, meter, tailKey)) return;
            // A sibling owns the same physical cut. Its lock and our exact logical
            // release, closed observation and original cleanup receipt commit together.
            return finishOn(client);
          });
          if (release) return release;
          // The final physical owner committed its closing gate. Only confirmed external
          // deletion can now settle this observation; a lost reply leaves it recoverable.
          const receipt = await deletePhysicalAliases(pool, meter, tailKey, search, context);
          return transaction(meter, async (client) =>
            (await confirmDeletedPit(client, meter, receipt))
              ? finishOn(client)
              : { settled: undefined, finished: false },
          );
        })();
        if (!settled?.rowCount) throw new Failure('deadline');
        return {
          status: 'closed' as const,
          consumerWork: settled.rows[0].consumer_work as string | null,
          ...(finished ? { settled: true as const } : {}),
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
function addCost(target: Meter, value: CustodyCost) {
  for (const key of Object.keys(target) as (keyof Meter)[]) target[key] += value[key];
}
type OwnedPit = { id: string; locator: string; physical: string | null };

type PhysicalPitKey = [reader: string, partition: number, observation: string, pit: string];
type PhysicalPitReceipt = { key: PhysicalPitKey; aliases: string[] };

function physicalPitKey(pit: OwnedPit, observation: string): PhysicalPitKey | undefined {
  return pit.physical ? [pit.physical, partition(observation), observation, pit.id] : undefined;
}

async function needsPhysicalDelete(client: Queryable, meter: Meter, key: PhysicalPitKey) {
  const release = await sql(client, meter, 'SELECT search.release_physical_pit($1,$2,$3,$4) AS final', key, {
    points: 4,
    keys: 8,
    writes: 1,
  });
  return release.rows[0].final === true;
}

async function deletePhysicalAliases(
  pool: Pool,
  meter: Meter,
  key: PhysicalPitKey,
  search: OpenSearch,
  context: PublicFilterConsumerContext,
): Promise<PhysicalPitReceipt> {
  const aliases = await sql(
    pool,
    meter,
    'SELECT id,locator FROM search.public_filter_physical_pit_locator WHERE physical=$1 ORDER BY id LIMIT 32',
    [key[0]],
  );
  for (const alias of aliases.rows) await deletePit(alias.locator, search, context, meter);
  return { key, aliases: aliases.rows.map((row) => row.id) };
}

async function deleteOwnedPit(
  pool: Pool,
  pit: OwnedPit,
  observation: string,
  search: OpenSearch,
  context: PublicFilterConsumerContext,
  meter: Meter,
): Promise<PhysicalPitReceipt | undefined> {
  const key = physicalPitKey(pit, observation);
  if (!key) await deletePit(pit.locator, search, context, meter);
  else if (await needsPhysicalDelete(pool, meter, key)) return deletePhysicalAliases(pool, meter, key, search, context);
}

async function confirmDeletedPit(client: Queryable, meter: Meter, { key, aliases }: PhysicalPitReceipt) {
  const confirmed = await sql(
    client,
    meter,
    'SELECT search.confirm_physical_pit($1,$2,$3,$4,$5) AS complete',
    [...key, aliases],
    { points: 4 + aliases.length, keys: 8 + aliases.length, writes: 2 + aliases.length },
  );
  return confirmed.rows[0].complete === true;
}

async function discardUnattachedPit(
  pit: string,
  search: OpenSearch,
  context: PublicFilterConsumerContext,
  meter: Meter,
  shareable: boolean,
) {
  if (shareable) {
    const retained = await sql(
      lifetimes.get(meter)!.pool,
      meter,
      'SELECT 1 FROM search.public_filter_physical_pit WHERE id=$1 AND locator=$2',
      [digest(pit), pit],
    );
    if (retained.rowCount) return;
  }
  await deletePit(pit, search, context, meter);
}

async function deletePit(pit: string, search: OpenSearch, context: PublicFilterConsumerContext, meter: Meter) {
  const receipt = await engine(search, meter, context, 'DELETE', '/_search/point_in_time', { pit_id: [pit] });
  assertRetainedPitDeletion(pit, receipt);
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

/** Drain the indexed due prefix without one transaction per already-closed or undispatched PIT.
 * All other phases still need their original native cleanup. Nothing here proves a lost OS reply. */
export async function drainExpiredServingPits(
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

/** The worker owns one bounded scan. Quiet prefixes sleep; remaining work schedules the next scan promptly. */
export function startServingPitRetirement(pool: Pool, search: OpenSearch, prefix: string) {
  let stopped = false;
  let running: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let failureDelay = 250;
  const schedule = (delay: number) => {
    if (stopped) return;
    timer = setTimeout(() => {
      let nextDelay = 10_000;
      running = drainExpiredServingPits(pool, search, prefix, { deadline: Date.now() + 2_000 })
        .then(
          (pending) => {
            nextDelay = pending ? 250 : 10_000;
            failureDelay = 250;
          },
          () => {
            nextDelay = failureDelay;
            failureDelay = Math.min(10_000, failureDelay * 2);
          },
        )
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
  context = requestContext({ deadline: Math.min(context.deadline, Date.now() + 5000) });
  home(copy.partition);
  requireValue(partition(copy.observation) === copy.partition);
  registration({ partition: copy.partition, id: copy.registration });
  text(copy.incarnation);
  const meter = operationCost(pool, context);
  const keys = [copy.partition, copy.observation];
  let q: PublicFilterQueriedObservation | undefined;
  try {
    check(context);
    // The observation lock serializes acquire, renew, execution append and final erasure.
    // Compare against the observation's original UUID; a newer public_filter_target cannot certify it.
    const barrier = await transaction(meter, async (tx) => {
      await sql(tx, meter, "SET LOCAL statement_timeout='5000ms'");
      const found = await sql(
        tx,
        meter,
        `SELECT registration,queried FROM search.public_filter_observation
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
        q.consumer.incarnation !== copy.incarnation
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
    if (barrier === 'mismatch') return { state: 'pending', reason: 'binding-mismatch', cost: meter };
    if (barrier === 'absent') return { state: 'removed', cost: meter };
    check(context);
    const live = await sql(
      pool,
      meter,
      `SELECT token FROM search.public_filter_reference
       WHERE (partition_no,observation)=($1,$2) AND expires_at>$3 ORDER BY expires_at DESC LIMIT 1`,
      [...keys, Date.now()],
    );
    if (live.rowCount) return { state: 'pending', reason: 'in-use', cost: meter };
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
      `SELECT id,locator,state,physical FROM search.public_filter_pit
       WHERE (partition_no,observation)=($1,$2) ORDER BY id LIMIT 1`,
      keys,
    );
    if (pits.rowCount) {
      const pit = pits.rows[0];
      if (pit.state === 'owned') {
        if (!search) return { state: 'pending', reason: 'configuration-unavailable', cost: meter };
        const receipt = await deleteOwnedPit(pool, pit as OwnedPit, copy.observation, search, context, meter);
        if (receipt && !(await confirmDeletedPit(pool, meter, receipt))) throw new Failure('deadline');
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
      const removed = await retireSegmentRows((statement, values) => sql(pool, meter, statement, values), key, 100);
      if (removed) return { state: 'more', cost: meter };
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
    await sql(
      pool,
      meter,
      `DELETE FROM search.public_filter_observation WHERE (partition_no,observation)=($1,$2)
       AND state IN ('closing','closed')`,
      keys,
    );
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
    | 'population'
    | Readonly<{ bootstrap: { observation: string }; snapshot: 'pit' | 'prepared' }>,
): Promise<
  | Readonly<{
      definition: CustodyRetainedDefinition;
      registration: CustodyRegistration;
      queried: PublicFilterQueriedObservation | null;
      registrationWork: string | null;
      registeredDefinition?: string;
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
                    AND p.state='active' AND p.rows=retained.prepared_rows)))`;
    // Only an unpinned population may resume its registered, unfinished materialization.
    const pinnedOriginal = original !== undefined && observation !== undefined;
    const population = recovery === 'population' && observation === undefined;
    const registered = await sql(
      pool,
      meter,
      `SELECT r.partition_no,r.id,r.definition,o.queried,o.expires_at${pinnedOriginal ? ',o.matches_preparation' : ''}${original ? ',o.observation' : ''}${population ? ',r.consumer_work AS registration_work' : ''}
       FROM search.public_filter_registration r
       JOIN search.public_filter_target t USING(partition_no,physical_target)
       LEFT JOIN LATERAL (
         SELECT queried,expires_at${pinnedOriginal ? `,(${preparedOwner}) AS matches_preparation` : ''}${original ? ',observation' : ''} FROM search.public_filter_observation${build === null ? '' : ' retained'}
         WHERE (partition_no,registration)=(r.partition_no,r.id)
           AND NOT $8::boolean AND ${population ? 'r.consumer_work IS NULL AND ' : ''}(observation=$5::text OR $5::text IS NULL) AND state='open'
           AND ($6::text IS NULL OR
             (md5(covered)=md5($6) AND covered=$6${pinnedOriginal ? '' : ` AND ${preparedOwner}`}))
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
        recovery === 'registration',
        ...(original
          ? [encode({ snapshot: build === null ? { kind: 'pit' } : { kind: 'prepared', build, generation: 1n } })]
          : []),
      ],
    );
    const row = registered.rows[0];
    if (!row || registered.rows.length !== 1) throw new Failure('definition_missing');
    if (pinnedOriginal && row.queried !== null && row.matches_preparation !== true) throw new Failure('binding_mismatch');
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
        ...(recovery === 'registration' ? { registeredDefinition: row.definition as string } : {}),
        cost: meter,
      };
    }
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
