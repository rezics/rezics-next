import { isDeepStrictEqual } from 'node:util';
import { AsyncLocalStorage } from 'node:async_hooks';
import { subjectListingSource } from '../library/listing-counts.ts';
import { documentActions, type IndexAction, type SubjectDocument } from './document.ts';
import { readCreditIndexSnapshot } from './credit-index.ts';
import { withConnection } from '../database/pool.ts';
import { withBoundedReadLifetime } from '../database/bounded-read-lifetime.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { withSingleCommandAttempt } from '../command/command.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import { readAccountDiscoveryWitness, subjectSource, withReadTransaction } from './native-bindings.ts';
import type {
  DiscoveryKey,
  DiscoveryOwnerRegistry,
  DiscoveryRegistry,
  DiscoveryIndexAction,
  IndexedDiscoveryDocument,
} from './discovery.ts';
import type { SubjectListingSource } from './source.ts';
import {
  createDiscoveryProjection,
  withDiscoveryTarget,
  validateAccountPage,
  validateAccountSnapshot,
  DiscoveryPhysicalTargetChangedError,
  type DiscoveryProjection,
  type DiscoveryTarget,
} from './account-discovery.ts';
import {
  discoveryIndexName,
  readDiscoveryPhysicalIdentity,
  discoveryAlias,
  createDiscoveryIndex,
  requireDiscoveryIndexFormat,
} from './indices.ts';
import {
  discoveryDocumentActions,
  parseDiscoveryHitIdentity,
  parseDiscoveryDocumentKey,
  validateDiscoveryDocument,
} from './discovery-documents.ts';
import { lockDiscoveryGenerationTransaction, tryLockDiscoveryPhysicalWriter } from './discovery-physical-admission.ts';
import {
  advanceDiscoveryAllocation,
  advanceDiscoveryAllocationWithBirth,
  observeEmptyDiscoveryPrimary,
  prepareDiscoveryRankBirth,
} from './discovery-rank-birth.ts';
import { prepareBoundedSortKeys } from './bounded-sort-keys.ts';
import { advanceDiscoveryRankReadiness, recordDiscoveryPopulationReady } from './discovery-rank-readiness.ts';
import {
  checkDiscoveryShardCheckpoint,
  observeDiscoveryShardCheckpoint,
  type OpenDiscoveryShardCheckpoint,
} from './discovery-shard-custody.ts';
import type { PublicFilterConsumerJob } from './public-filter-consumer-contract.ts';
import type { BookCandidateCoverage, DiscoveryCandidateRegistration } from './discovery-candidate-coverage.ts';
import {
  completeDiscoveryReplacement,
  currentDiscoveryReplacementCoverage,
  lockDiscoveryReplacement,
  readDiscoveryReplacement,
  requireDiscoveryReplacement,
  requireUnclaimedDiscoveryPublication,
  reserveDiscoveryReplacement,
} from './discovery-replacement.ts';
import {
  discoveryFailureObservation,
  discoveryFinalizationTrace,
  type DiscoveryFinalizationTrace,
} from './discovery-finalization-trace.ts';
import { advanceMaintenanceCuts, maintenanceCutCandidates } from './discovery-maintenance-cuts.ts';
import { validateObservation } from './indexer.ts';
import type { Pool, PoolClient } from 'pg';
import type { DiscoveryMetadataKind, DiscoveryMetadataProducer, DiscoveryMetadataProducers } from './discovery-api.ts';
import { DiscoveryPopulationCutChangedError, DiscoveryProducerCoverageError } from './discovery-errors.ts';
import { DiscoveryReviewFrontierError, DiscoveryReviewInvalidationPendingError } from './operation-outcomes.ts';
import { discoveryCapabilityWitnesses, SECOND_SCOPE_PUBLIC_METADATA_KINDS } from './discovery-readiness.ts';
import { closingBookRealm } from './book-owner-query.ts';
import type { DiscoveryCapabilityWitnesses } from './discovery-readiness.ts';
import { discardConnection } from '../database/pool.ts';
import { MAX_SUBJECT_GENERATIONS } from './generation-limit.ts';
import { CALENDAR_INDEX_FORMAT, LEGACY_CALENDAR_INDEX_FORMAT } from './release-search-calendar.ts';
import {
  createSubjectIndex,
  observedWrite,
  readSubjectCalendarMappingFormatForIndex,
  readSubjectCreditMappingFormatForIndex,
  readSubjectIndexUuid,
  readIndexPrimaryShards,
  readSubjectMapping,
  discoveryPhysicalTargetMatches,
  markSubjectCalendarReady,
  subjectRebuildFormatCurrent,
  SUBJECT_SORT_FORMAT,
  subjectAlias,
  subjectGenerations,
  subjectIndexName,
} from './indices.ts';
import { OpenSearchError, SearchUnavailableError, type OpenSearch, type SearchRequestOptions } from './opensearch.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { DiscoveryVersionCollision } from './write-actions.ts';
import reconcile from './reconcile.sql';
import freshness from './freshness.sql';
import lockRebuild from './rebuild-lock.sql';
import unlockRebuild from './rebuild-unlock.sql';

export { DiscoveryPopulationCutChangedError, DiscoveryProducerCoverageError } from './discovery-errors.ts';
export { discoveryCapabilityWitnesses, SECOND_SCOPE_PUBLIC_METADATA_KINDS } from './discovery-readiness.ts';
export type { DiscoveryCapabilityWitnesses } from './discovery-readiness.ts';

export { observedWrite };
import type { SubjectSource } from './source.ts';
import type { DiscoveryDocumentValue } from './discovery-documents.ts';
import { discoveryConsumer, subjectConsumer } from './consumer-name.ts';
export { discoveryConsumer } from './consumer-name.ts';

export { MAX_SUBJECT_GENERATIONS } from './generation-limit.ts';
export type RebuildReason = 'timeout' | 'mismatch' | 'busy' | 'running' | 'limit';
export type PartitionCount = { partition: number; indexed: number; source: number };

/** Absolute admission deadline, including time spent waiting for the supervisor. */
export type SearchTurnContext = Readonly<{ deadline?: number; signal?: AbortSignal }>;

const SEARCH_TURN_MS = 30_000;
const searchTurns = new AsyncLocalStorage<SearchTurn>();
const pendingSearchCheckouts = new WeakMap<Pool, number>();
export type SearchTurn = ReturnType<typeof admitSearchTurn>;

/** Admission belongs to the caller, before queueing. Closing a turn never renews its deadline. */
export function admitSearchTurn(context: SearchTurnContext = {}) {
  const requestedDeadline = context.deadline ?? deadlineFor(SEARCH_TURN_MS);
  if (!Number.isFinite(requestedDeadline)) throw new RangeError('Search turn deadline must be finite');
  // An explicit maintenance deadline cannot renew an earlier ambient request.
  const deadline = Math.min(requestedDeadline, deadlineFor(Math.max(1, requestedDeadline - Date.now())));
  const outside: <T>(work: () => T) => T = searchTurns.getStore()?.outside ?? AsyncLocalStorage.snapshot();
  const expired = new SearchUnavailableError('Search maintenance deadline expired');
  const controller = new AbortController();
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => controller.abort(context.signal?.reason ?? expired);
  if (context.signal?.aborted) cancel();
  else context.signal?.addEventListener('abort', cancel, { once: true });
  const expire = () => {
    if (Date.now() >= deadline) controller.abort(expired);
    else timer = setTimeout(expire, Math.min(2_147_483_647, Math.max(1, deadline - Date.now())));
  };
  expire();
  const check = () => {
    if (controller.signal.aborted) throw controller.signal.reason;
    if (closed || Date.now() >= deadline) throw expired;
  };
  const call = async <T>(work: () => Promise<T>): Promise<T> => {
    check();
    // Await physical settlement. A caller's cancellation is not evidence that native work stopped.
    const value = await work();
    check();
    return value;
  };
  const requestOptions = (options?: SearchRequestOptions): SearchRequestOptions => {
    check();
    return {
      ...options,
      timeoutMs: Math.min(options?.timeoutMs ?? Infinity, Math.max(1, Math.floor(deadline - Date.now()))),
      signal: options?.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal,
    };
  };
  return {
    deadline,
    signal: controller.signal,
    outside,
    check,
    call,
    search(search: OpenSearch): OpenSearch {
      return {
        request<T>(
          method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD',
          path: string,
          body?: unknown,
          options?: SearchRequestOptions,
        ) {
          return call(() => search.request<T>(method, path, body, requestOptions(options)));
        },
        bulk<T>(lines: readonly unknown[], options?: SearchRequestOptions) {
          return call(() => search.bulk<T>(lines, requestOptions(options)));
        },
        ...(search.bulkRaw
          ? {
              bulkRaw<T>(body: string, options?: SearchRequestOptions) {
                return call(() => search.bulkRaw!<T>(body, requestOptions(options)));
              },
            }
          : {}),
        ...(search.verifyRefreshedSource
          ? {
              verifyRefreshedSource: (
                ...[expected, options]: Parameters<NonNullable<OpenSearch['verifyRefreshedSource']>>
              ) => call(() => search.verifyRefreshedSource!(expected, requestOptions(options))),
            }
          : {}),
      };
    },
    close() {
      closed = true;
      clearTimeout(timer);
      context.signal?.removeEventListener('abort', cancel);
    },
  };
}

export function runSearchTurn<T>(turn: SearchTurn, work: () => Promise<T>): Promise<T> {
  return searchTurns.run(turn, () =>
    withRequestDeadline(turn.deadline, () => withSingleCommandAttempt(() => turn.call(work))),
  );
}

/** Relays own their lifetime; do not capture a maintenance deadline in their asynchronous scans. */
export function outsideSearchTurn<T>(work: () => T): T {
  const run = () => searchTurns.exit(() => withRequestDeadline(Date.now() + SEARCH_TURN_MS, work));
  // Restore all caller contexts, including command retry policy, before starting long-lived work.
  const turn = searchTurns.getStore();
  return turn ? turn.outside(run) : run();
}

export async function withSearchTurn<T>(
  context: SearchTurnContext | undefined,
  work: (turn: SearchTurn) => Promise<T>,
) {
  const parent = searchTurns.getStore();
  if (parent && context === undefined) return parent.call(() => work(parent));
  const turn = admitSearchTurn({
    ...context,
    ...(parent
      ? {
          deadline: Math.min(parent.deadline, context?.deadline ?? Infinity),
          signal: context?.signal ? AbortSignal.any([parent.signal, context.signal]) : parent.signal,
        }
      : {}),
  });
  try {
    return await runSearchTurn(turn, () => work(turn));
  } finally {
    turn.close();
  }
}

/** Check native boundaries without changing the Pool identity or pretending to cancel an unsupported owner. */
export async function searchTurnCall<T>(work: () => Promise<T>): Promise<T> {
  const turn = searchTurns.getStore();
  return turn ? turn.call(work) : work();
}

/** Long-lived transports use the current turn only while maintenance is actually calling them. */
export function searchForTurn(search: OpenSearch): OpenSearch {
  return searchTurns.getStore()?.search(search) ?? search;
}

/** A producer may outlive this turn when installed in a relay. Resolve the context at each call. */
export function searchTurnMetadataProducers(
  producers: DiscoveryMetadataProducers,
  purpose?: 'population',
): DiscoveryMetadataProducers {
  return Object.fromEntries(
    Object.entries(producers).flatMap(([kind, producer]) => {
      if (!producer) return [];
      const readEmptyPositions = producer.readEmptyPositions?.bind(producer);
      const readEmptyStamps = producer.readEmptyStamps?.bind(producer);
      return [
        [
          kind,
          {
            ...producer,
            readiness: (requested?: 'population') => searchTurnCall(() => producer.readiness(purpose ?? requested)),
            page: (...args: Parameters<DiscoveryMetadataProducer['page']>) =>
              searchTurnCall(() => producer.page(...args)),
            read: (...args: Parameters<DiscoveryMetadataProducer['read']>) =>
              searchTurnCall(() => producer.read(...args)),
            position: (partition: number) => searchTurnCall(() => producer.position(partition)),
            ...(readEmptyPositions && {
              readEmptyPositions: (partitions: readonly number[]) =>
                searchTurnCall(() => readEmptyPositions(partitions)),
            }),
            ...(readEmptyStamps && {
              readEmptyStamps: (partitions: readonly number[]) => searchTurnCall(() => readEmptyStamps(partitions)),
            }),
          },
        ] as const,
      ];
    }),
  );
}

/** Only local SQL uses a bounded client. Every native owner still receives the original Pool. */
export async function withSearchConnection<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const turn = searchTurns.getStore();
  if (!turn) return withConnection(pool, work);
  turn.check();
  let acquired = false;
  let checkout: Promise<unknown> | undefined;
  let body: Promise<T> | undefined;
  const failure = (error: unknown) => (error instanceof Error ? error : new Error('Search session became uncertain'));
  try {
    return await withBoundedReadLifetime(
      (read) => {
        turn.check();
        const pending = pendingSearchCheckouts.get(pool) ?? 0;
        if (pending >= (pool.options.max ?? 10))
          throw new SearchUnavailableError('Search maintenance checkouts are still pending');
        pendingSearchCheckouts.set(pool, pending + 1);
        const acquiredOrFailed = () => {
          const left = (pendingSearchCheckouts.get(pool) ?? 1) - 1;
          if (left) pendingSearchCheckouts.set(pool, left);
          else pendingSearchCheckouts.delete(pool);
        };
        const operation = withConnection(pool, async (raw) => {
          acquired = true;
          acquiredOrFailed();
          try {
            turn.check();
            return await read(raw);
          } catch (error) {
            // Also covers a lost BEGIN/COMMIT or advisory-lock response, even between queries.
            discardConnection(raw, failure(error));
            throw error;
          } finally {
            // If engine work holds a session lock, keep it until that work actually settles.
            // A retired query facade prevents the continuation from dispatching another statement.
            await body?.catch(() => undefined);
          }
        }).finally(() => {
          if (!acquired) acquiredOrFailed();
        });
        checkout = operation;
        return operation;
      },
      discardConnection,
      turn.deadline,
      (client) => {
        const guarded = Object.create(client) as PoolClient;
        guarded.query = new Proxy(client.query, {
          apply(query, _receiver, args: unknown[]) {
            turn.check();
            return Reflect.apply(query, client, args);
          },
        });
        body = turn.call(() => work(guarded));
        return body;
      },
      {
        deadlineError: () => new SearchUnavailableError('Search maintenance database deadline expired'),
        isUncertainSettledQueryError: () => true,
        isUncertainWorkError: () => true,
      },
    );
  } finally {
    // Successful local reads close before an owner can check out from the same Pool (including max=1).
    // A late checkout has no dispatched work; its callback checks the retired lifetime and releases it.
    if (acquired) await checkout?.catch(() => undefined);
  }
}

export class RebuildError extends Error {
  readonly reason: RebuildReason;
  readonly generation: number;
  readonly partitions: PartitionCount[];

  constructor(reason: RebuildReason, generation: number, partitions: PartitionCount[] = []) {
    super(`Search generation ${generation} rebuild ${reason}`);
    this.name = 'RebuildError';
    this.reason = reason;
    this.generation = generation;
    this.partitions = partitions;
  }
}

type ReconcileRow = { partition: number; head: string | bigint; checkpoint: string | bigint };
const sleep = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
const numeric = (value: string | bigint): bigint => BigInt(value);

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function readPartitions(
  client: PoolClient,
  consumer: string,
): Promise<Map<number, { head: bigint; checkpoint: bigint }>> {
  const rows = (await reconcile.run(client, { consumer })) as ReconcileRow[];
  return new Map(rows.map((row) => [row.partition, { head: numeric(row.head), checkpoint: numeric(row.checkpoint) }]));
}

type CountSnapshot = { position: bigint; count: number };

function countSnapshot(value: unknown): CountSnapshot {
  if (
    !record(value) ||
    Object.keys(value).length !== 2 ||
    !Object.hasOwn(value, 'position') ||
    !Object.hasOwn(value, 'count') ||
    typeof value.position !== 'bigint' ||
    value.position < 0n ||
    value.position > 9_223_372_036_854_775_807n ||
    typeof value.count !== 'number' ||
    !Number.isSafeInteger(value.count) ||
    value.count < 0
  )
    throw new SearchUnavailableError('Source reconciliation count snapshot is missing or malformed');
  return { position: value.position, count: value.count };
}

async function sourceCounts(
  source: SubjectSource,
  partitions: number[],
  deadline: number,
  check: () => void,
): Promise<Map<number, CountSnapshot>> {
  check();
  const counts = new Map<number, CountSnapshot>();
  for (let offset = 0; offset < partitions.length; offset += 8) {
    const batch = partitions.slice(offset, offset + 8);
    // Drain every dispatched observation even when one receipt is invalid.
    const values = await Promise.allSettled(
      batch.map(async (partition) => {
        check();
        const value = await withRequestDeadline(deadline, () => source.count(partition));
        return [partition, countSnapshot(value)] as const;
      }),
    );
    check();
    for (const value of values) {
      if (value.status === 'rejected') throw value.reason;
      const [partition, snapshot] = value.value;
      counts.set(partition, snapshot);
    }
  }
  return counts;
}

async function indexCounts(search: OpenSearch, index: string): Promise<Map<number, number>> {
  const response = await search.request<unknown>(
    'POST',
    `/${index}/_search`,
    {
      size: 0,
      aggs: { partitions: { terms: { field: 'partition', size: 4096 } } },
    },
    { query: { allow_partial_search_results: false } },
  );
  if (!record(response) || response.status !== 200)
    throw new SearchUnavailableError('OpenSearch reconciliation response is malformed');
  assertCompleteSearch(response.body);

  if (!record(response.body) || !record(response.body.aggregations)) {
    throw new SearchUnavailableError('OpenSearch reconciliation aggregation is missing or malformed');
  }
  const partitions = response.body.aggregations.partitions;
  if (
    !record(partitions) ||
    partitions.doc_count_error_upper_bound !== 0 ||
    partitions.sum_other_doc_count !== 0 ||
    !Array.isArray(partitions.buckets) ||
    partitions.buckets.length > 4096
  ) {
    throw new SearchUnavailableError('OpenSearch reconciliation partitions are missing or malformed');
  }

  const counts = new Map<number, number>();
  for (const bucket of partitions.buckets) {
    if (!record(bucket)) {
      throw new SearchUnavailableError('OpenSearch reconciliation bucket is malformed');
    }
    if (Object.hasOwn(bucket, 'doc_count_error_upper_bound') && bucket.doc_count_error_upper_bound !== 0)
      throw new SearchUnavailableError('OpenSearch reconciliation bucket has incomplete counts');
    const { key, doc_count: count } = bucket;
    if (typeof key !== 'number' || !Number.isInteger(key) || key < 0 || key > 4095 || counts.has(key)) {
      throw new SearchUnavailableError('OpenSearch reconciliation partition is invalid');
    }
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
      throw new SearchUnavailableError('OpenSearch reconciliation count is invalid');
    }
    counts.set(key, count);
  }
  return counts;
}

export async function rebuildSubjects(options: {
  pool: Pool;
  search: OpenSearch;
  source: SubjectSource;
  prefix: string;
  primaryShards?: number;
  runner: { refresh(context?: SearchTurnContext): Promise<void> };
  /** The real default worker owns identified reconciliation and alias activation. */
  publication?: 'native';
  pollMs?: number;
  rounds?: number;
  timeoutMs?: number;
}): Promise<{ generation: number; previous: number | null }> {
  const pollMs = options.pollMs ?? 500;
  const rounds = options.rounds ?? 5;
  const timeoutMs = options.timeoutMs ?? 3_600_000;
  if (!Number.isInteger(pollMs) || pollMs < 0) throw new RangeError('pollMs must be a non-negative integer');
  if (!Number.isInteger(rounds) || rounds < 1) throw new RangeError('rounds must be a positive integer');
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0)
    throw new RangeError('timeoutMs must be a non-negative finite number');

  const deadline = Date.now() + timeoutMs;
  const lock = subjectAlias(options.prefix);
  const lifetime = new AbortController();
  let generation = 1;
  const timeoutError = () => new RebuildError('timeout', generation);
  const remaining = () => {
    const milliseconds = deadline - Date.now();
    if (lifetime.signal.aborted || milliseconds <= 0) throw timeoutError();
    return Math.max(1, Math.min(2_147_483_647, Math.floor(milliseconds)));
  };
  const check = () => {
    remaining();
  };
  const poll = async () => {
    await sleep(Math.min(pollMs, remaining()));
    check();
  };
  // Helpers retain their native observation/recovery behavior, with every physical request bounded.
  const search: OpenSearch = {
    ...options.search,
    async request<T>(
      method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD',
      path: string,
      body?: unknown,
      requestOptions?: SearchRequestOptions,
    ) {
      const response = await options.search.request<T>(method, path, body, {
        ...requestOptions,
        timeoutMs: Math.min(requestOptions?.timeoutMs ?? Infinity, remaining()),
        signal: requestOptions?.signal ? AbortSignal.any([lifetime.signal, requestOptions.signal]) : lifetime.signal,
      });
      check();
      return response;
    },
  };

  let connection: PoolClient | undefined;
  let released = false;
  let lockMayBeHeld = false;
  let discard: Error | undefined;
  const release = () => {
    if (!connection || released) return;
    released = true;
    if (lockMayBeHeld) discard ??= new Error('Search rebuild advisory lock custody is uncertain');
    if (discard) discardConnection(connection, discard);
    connection.release(discard);
  };
  const rebuild = async (client: PoolClient): Promise<{ generation: number; previous: number | null }> => {
    // A lost lock response is custody, too: never return that session to the pool.
    lockMayBeHeld = true;
    const row = (await lockRebuild.run(client, { alias: lock })) as { locked: boolean | null };
    if (row.locked !== true && row.locked !== false)
      throw new Error('Search rebuild advisory lock custody could not be established');
    lockMayBeHeld = row.locked;
    if (!lockMayBeHeld) {
      const state = await subjectGenerations(search, options.prefix);
      throw new RebuildError('running', state.generations.at(-1) ?? 1);
    }
    try {
      const state = await subjectGenerations(search, options.prefix);
      const previous = state.active;
      const highest = state.generations.at(-1) ?? 0;
      generation = highest > (previous ?? 0) ? highest : highest + 1;
      // Advanced checkpoints cannot replay documents through a different physical writer codec.
      const primaryShardsMatch = async (selected: number) =>
        options.primaryShards === undefined ||
        (await readIndexPrimaryShards(search, subjectIndexName(options.prefix, selected))) === options.primaryShards;
      const resumable =
        highest > (previous ?? 0) &&
        (await subjectRebuildFormatCurrent(search, options.prefix, highest)) &&
        (await primaryShardsMatch(highest));
      generation = resumable ? highest : highest + 1;
      if (generation > highest && state.generations.length >= MAX_SUBJECT_GENERATIONS)
        throw new RebuildError('limit', generation);
      await createSubjectIndex(search, options.prefix, generation, undefined, options.primaryShards);
      if (!(await subjectRebuildFormatCurrent(search, options.prefix, generation)))
        throw new SearchUnavailableError('Search rebuild requires the current Subject writer mapping');
      if (!(await primaryShardsMatch(generation)))
        throw new SearchUnavailableError('Search rebuild requires the configured Subject primary shard count');
      check();
      await options.runner.refresh({ deadline, signal: lifetime.signal });
      check();

      if (options.publication === 'native') {
        for (;;) {
          const published = await subjectGenerations(search, options.prefix);
          check();
          if (published.active === generation) return { generation, previous };
          if (published.active !== previous) throw new RebuildError('running', generation);
          await poll();
        }
      }

      const consumer = subjectConsumer(options.prefix, generation);
      // Only checkpoint lag is needed here; read it on the bounded lock session in autocommit.
      while ([...(await readPartitions(client, consumer)).values()].some(({ head, checkpoint }) => head > checkpoint))
        await poll();

      const index = subjectIndexName(options.prefix, generation);
      let pending = new Map<number, { head: bigint; checkpoint: bigint }>();
      let lastCounts = new Map<number, PartitionCount>();
      const mismatches = new Map<number, PartitionCount>();
      for (let round = 0; round < rounds; round += 1) {
        check();
        const before = await readPartitions(client, consumer);
        const source = await sourceCounts(options.source, [...before.keys()], deadline, check);
        const indexed = await indexCounts(search, index);
        const after = await readPartitions(client, consumer);
        pending = new Map();
        for (const [partition, start] of before) {
          const finish = after.get(partition);
          const snapshot = source.get(partition)!;
          const sourceCount = snapshot.count;
          const indexedCount = indexed.get(partition) ?? 0;
          const counts = { partition, indexed: indexedCount, source: sourceCount };
          lastCounts.set(partition, counts);
          const quiet =
            finish !== undefined &&
            start.head === start.checkpoint &&
            finish.head === finish.checkpoint &&
            start.head === finish.head &&
            snapshot.position === start.head;
          if (quiet) {
            if (indexedCount !== sourceCount) mismatches.set(partition, counts);
            else mismatches.delete(partition);
          } else {
            pending.set(partition, finish ?? start);
          }
        }
        const added = await sourceCounts(
          options.source,
          [...after.keys()].filter((partition) => !before.has(partition)),
          deadline,
          check,
        );
        for (const [partition, finish] of after) {
          if (!before.has(partition)) {
            pending.set(partition, finish);
            const counts = {
              partition,
              indexed: indexed.get(partition) ?? 0,
              source: added.get(partition)!.count,
            };
            lastCounts.set(partition, counts);
          }
        }
        for (const [partition, indexedCount] of indexed) {
          if (!before.has(partition) && !after.has(partition)) {
            mismatches.set(partition, { partition, indexed: indexedCount, source: 0 });
          }
        }
        check();
        if (mismatches.size > 0) {
          throw new RebuildError(
            'mismatch',
            generation,
            [...mismatches.values()].sort((a, b) => a.partition - b.partition),
          );
        }
        if (pending.size === 0) break;
        if (round + 1 < rounds) await poll();
      }
      if (pending.size > 0) {
        throw new RebuildError(
          'busy',
          generation,
          [...pending.keys()]
            .map((partition) => lastCounts.get(partition) ?? { partition, indexed: 0, source: 0 })
            .sort((a, b) => a.partition - b.partition),
        );
      }

      check();
      const activatedAt = new Date().toISOString();
      const calendarIncarnation = await markSubjectCalendarReady(search, options.prefix, generation);
      const { metadata, sortFormat: format, matchAtoms } = await readSubjectMapping(search, options.prefix, generation);
      if (format !== SUBJECT_SORT_FORMAT || !matchAtoms)
        throw new SearchUnavailableError('Search rebuild requires the current Subject writer mapping');
      const activationMetadata = { ...metadata, activated_at: activatedAt };
      await observedWrite(
        () => search.request('PUT', `/${index}/_mapping`, { _meta: activationMetadata }),
        async () => {
          const observed = await readSubjectMapping(search, options.prefix, generation);
          return (
            observed.matchAtoms &&
            isDeepStrictEqual(observed.metadata, activationMetadata) &&
            observed.metadata.calendar_range_ready === CALENDAR_INDEX_FORMAT &&
            observed.metadata.calendar_range_incarnation === calendarIncarnation &&
            (await readSubjectIndexUuid(search, options.prefix, generation)) === calendarIncarnation
          );
        },
        'Search generation activation mapping could not be established',
      );
      const actions: unknown[] = [];
      if (previous !== null)
        actions.push({
          remove: { index: subjectIndexName(options.prefix, previous), alias: subjectAlias(options.prefix) },
        });
      actions.push({ add: { index, alias: subjectAlias(options.prefix) } });
      await observedWrite(
        () => search.request('POST', '/_aliases', { actions }),
        async () => {
          const final = await subjectGenerations(search, options.prefix);
          return final.active === generation && final.generations.includes(generation);
        },
        'Search generation alias activation could not be established',
      );
      check();
      return { generation, previous };
    } finally {
      try {
        const row = (await unlockRebuild.run(client, { alias: lock })) as { unlocked: boolean | null };
        if (row.unlocked !== true) throw new Error('Search rebuild advisory lock was not held');
        lockMayBeHeld = false;
      } catch (error) {
        discard ??= error instanceof Error ? error : new Error(String(error));
      }
    }
  };
  try {
    return await withBoundedReadLifetime(
      async (work) => {
        // The rebuild owns a session lock, not a native snapshot. Do not install withConnection's
        // nested-checkout guard: Source and the runner still need short reads on this exact Pool.
        connection = await options.pool.connect();
        try {
          return await work(connection);
        } finally {
          release();
        }
      },
      (client, error) => {
        discard ??= error;
        discardConnection(client, error);
      },
      deadline,
      rebuild,
      {
        deadlineError: timeoutError,
        mapError: (error) => (Date.now() >= deadline ? timeoutError() : error),
        isUncertainSettledQueryError: () => true,
      },
    );
  } finally {
    lifetime.abort();
    // Also retire custody when an outer deadline wins before the callback unwinds. A queued
    // checkout that arrives later is retired by the lifetime and released by its own finally.
    release();
  }
}

export type DiscoveryCapabilityBinding = Readonly<{
  physicalTarget: string;
  uuid: string;
  incarnation: string;
  witnesses: DiscoveryCapabilityWitnesses;
}>;
export type DiscoveryGeneration = DiscoveryTarget & {
  state: string;
  kinds: string[];
  capability: DiscoveryCapabilityBinding | null;
  bookRetained?: boolean;
};

export function discoveryCapabilityMatches(
  target: DiscoveryTarget,
  binding: DiscoveryCapabilityBinding | null | undefined,
  witnesses: DiscoveryCapabilityBinding['witnesses'],
): boolean {
  return (
    !!binding &&
    binding.physicalTarget === discoveryIndexName(target.prefix, target.generation) &&
    binding.uuid === target.uuid &&
    binding.incarnation === target.incarnation &&
    isDeepStrictEqual(binding.witnesses, witnesses)
  );
}

/** Used before and after native work, including final disclosure on a retained physical target. */
export async function assertDiscoveryCapabilityBinding(
  pool: Pool,
  target: DiscoveryTarget & Partial<Pick<DiscoveryGeneration, 'capability'>>,
  producers: DiscoveryMetadataProducers,
  bookPage = false,
): Promise<void> {
  // Native status-only producers fence their own rows. Only a witness-producing
  // adapter can change this binding; always recheck Realm and every bound kind.
  const bound = target.capability?.witnesses ?? {};
  const witnessed = Object.fromEntries(
    Object.entries(producers).filter(
      ([kind, producer]) =>
        kind === 'realm' || producer?.pageCapabilityWitness !== 'none' || Object.hasOwn(bound, kind),
    ),
  );
  const boundKinds = Object.keys(target.capability?.witnesses ?? {});
  const generation = {
    text: `SELECT capability FROM search.discovery_generation WHERE partition_no=0 AND prefix=$1 AND generation=$2
       AND index_uuid=$3 AND incarnation=$4::uuid AND state NOT IN ('allocated','retired','quarantined')`,
    values: [target.prefix, target.generation, target.uuid, target.incarnation],
  };
  const realm =
    bookPage && producers.realm && Object.keys(witnessed).length === 1 && closingBookRealm(pool, producers.realm);
  let witnesses: DiscoveryCapabilityWitnesses;
  let capability: DiscoveryCapabilityBinding | null | undefined;
  if (realm) {
    // A new capability read after FINAL must compare the published generation
    // with the actual closing Realm witness, even on an empty Review home.
    const result = await withSearchConnection(pool, (client) => realm(client, generation));
    if (result.realm.state === 'ready' && (!result.realm.generation || !result.realm.cut))
      throw new TypeError('Native discovery capability has no generation/cut witness');
    witnesses = result.realm.state === 'ready' ? { realm: result.realm } : {};
    capability = result.companion as DiscoveryCapabilityBinding | null;
  } else {
    witnesses = await discoveryCapabilityWitnesses(searchTurnMetadataProducers(witnessed));
    if (Object.keys(witnesses).length === 0 && boundKinds.length === 0 && !producers.realm) return;
    capability = await withSearchConnection(
      pool,
      async (client) =>
        (await client.query<{ capability: DiscoveryCapabilityBinding | null }>(generation)).rows[0]?.capability,
    );
  }
  if (!discoveryCapabilityMatches(target, capability, witnesses))
    throw new DiscoveryProducerCoverageError({
      missingKinds: [],
      unsupportedKinds: [
        ...new Set([...boundKinds, ...Object.keys(witnesses), ...Object.keys(capability?.witnesses ?? {})]),
      ],
      duplicateKinds: [],
    });
}

export type DiscoveryProducerRegistration = Readonly<{ kind: string; owner: string }>;

function discoveryProducerRegistrations(registry: DiscoveryRegistry): DiscoveryProducerRegistration[] {
  const registrations: DiscoveryProducerRegistration[] = registry.entries.map(({ kind, owner }) => ({ kind, owner }));
  const ownerRegistry = registry as DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>;
  for (const kind of SECOND_SCOPE_PUBLIC_METADATA_KINDS) {
    const slot = ownerRegistry.ownerAdapters?.[kind];
    if (slot?.readiness === 'ready') registrations.push({ kind, owner: slot.adapter.owner });
  }
  return registrations;
}

/** Validate readiness before allocation can create a physical target or population rows. */
export function assertDiscoveryProducerCoverage(
  registrations: readonly DiscoveryProducerRegistration[],
  requiredKinds: readonly string[] = [],
  producerKinds: readonly string[] = ['account', 'subject'],
): void {
  const owners = new Map<string, string>();
  const duplicates = new Set<string>();
  for (const { kind, owner } of registrations) {
    if (!kind || !owner) throw new TypeError('Discovery producer registrations require a kind and owner');
    if (owners.has(kind)) duplicates.add(kind);
    else owners.set(kind, owner);
  }
  const missingKinds = [...new Set(requiredKinds)].filter((kind) => !owners.has(kind)).sort();
  const expectedOwners: Readonly<Record<string, string>> = {
    account: 'accounts',
    subject: 'semantic',
    collection: 'commerce',
    review: 'content',
    realm: 'content',
    template: 'content',
  };
  const available = new Set(producerKinds);
  const unsupportedKinds = [
    ...new Set([
      ...[...owners]
        .filter(([kind, owner]) =>
          expectedOwners[kind] === undefined ? owner !== 'semantic' : expectedOwners[kind] !== owner,
        )
        .map(([kind]) => kind),
      ...[...owners.keys()].filter((kind) => expectedOwners[kind] !== undefined && !available.has(kind)),
      ...requiredKinds.filter((kind) => owners.has(kind) && !available.has(kind)),
      ...producerKinds.filter((kind) => expectedOwners[kind] === undefined),
    ]),
  ].sort();
  const duplicateKinds = [...duplicates].sort();
  if (missingKinds.length || unsupportedKinds.length || duplicateKinds.length)
    throw new DiscoveryProducerCoverageError({ missingKinds, unsupportedKinds, duplicateKinds });
}

// Circular import evaluation can observe this module before indices.ts initializes MAX_SUBJECT_GENERATIONS.
const DISCOVERY_LIVE_LIMIT = 4;
const LIVE_QUOTA_STATES = new Set(['active', 'retiring', 'quarantined']);

/** Descending primary-key seek for the historical high water, independent of retired-row count. */
export const DISCOVERY_GENERATION_HIGH_WATER_SQL = `SELECT generation::text FROM search.discovery_generation WHERE partition_no=0 AND prefix=$1 ORDER BY partition_no DESC, prefix DESC, generation DESC LIMIT 1`;

/** Partial live index plus overflow LIMIT; a fourth live row is corrupt evidence. */
export const DISCOVERY_LIVE_GENERATIONS_SQL = `SELECT prefix,generation::float8 AS generation,index_uuid AS uuid,
    incarnation::text,state,kinds,capability,
    CASE WHEN state='retiring' THEN search.discovery_book_view_bound(prefix,generation,index_uuid,incarnation)
      ELSE false END AS "bookRetained"
    FROM search.discovery_generation WHERE partition_no=0 AND prefix=$1 AND state <> 'retired' ORDER BY partition_no, prefix, generation LIMIT ${DISCOVERY_LIVE_LIMIT}`;

function admitLiveDiscovery(rows: DiscoveryGeneration[]): DiscoveryGeneration[] {
  if (DISCOVERY_LIVE_LIMIT !== MAX_SUBJECT_GENERATIONS + 1)
    throw new Error('Discovery live overflow LIMIT must stay MAX_SUBJECT_GENERATIONS + 1');
  if (rows.length > MAX_SUBJECT_GENERATIONS)
    throw new SearchUnavailableError('Discovery live generation inventory is corrupt');
  return rows;
}

export async function discoveryGenerations(
  pool: Pool,
  prefix: string,
  context?: SearchTurnContext,
): Promise<DiscoveryGeneration[]> {
  return withSearchTurn(context, () =>
    withSearchConnection(pool, async (client) =>
      admitLiveDiscovery((await client.query<DiscoveryGeneration>(DISCOVERY_LIVE_GENERATIONS_SQL, [prefix])).rows),
    ),
  );
}

/** Short allocation transaction registers replay before any native population observation. */
export async function allocateDiscovery(
  pool: Pool,
  prefix: string,
  registry: DiscoveryRegistry,
  requiredKinds: readonly string[] = [],
  producerKinds: readonly string[] = ['account', 'subject'],
  context?: SearchTurnContext,
): Promise<void> {
  return withSearchTurn(context, () => allocateDiscoveryTurn(pool, prefix, registry, requiredKinds, producerKinds));
}

async function allocateDiscoveryTurn(
  pool: Pool,
  prefix: string,
  registry: DiscoveryRegistry,
  requiredKinds: readonly string[],
  producerKinds: readonly string[],
): Promise<void> {
  assertDiscoveryProducerCoverage(discoveryProducerRegistrations(registry), requiredKinds, producerKinds);
  discoveryAlias(prefix);
  await withSearchConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [discoveryAlias(prefix)]);
      const live = admitLiveDiscovery(
        (await client.query<DiscoveryGeneration>(DISCOVERY_LIVE_GENERATIONS_SQL, [prefix])).rows,
      );
      if (live.some((row) => !LIVE_QUOTA_STATES.has(row.state))) {
        await client.query('COMMIT');
        return;
      }
      if (live.length >= MAX_SUBJECT_GENERATIONS) throw new Error('Discovery live generation limit reached');
      const highest = (await client.query<{ generation: string }>(DISCOVERY_GENERATION_HIGH_WATER_SQL, [prefix]))
        .rows[0]?.generation;
      const next = BigInt(highest ?? '0') + 1n;
      if (next > BigInt(Number.MAX_SAFE_INTEGER))
        throw new SearchUnavailableError('Discovery generation numbers are exhausted');
      const generation = Number(next);
      discoveryIndexName(prefix, generation);
      const consumer = discoveryConsumer(prefix, generation);
      await client.query(
        `INSERT INTO search.discovery_generation(prefix,generation,incarnation,kinds,state) VALUES ($1,$2,$3,$4,'allocated')`,
        [prefix, generation, Bun.randomUUIDv7(), registry.entries.map(({ kind }) => kind).sort()],
      );
      await client.query(
        `INSERT INTO search.discovery_population(partition_no,prefix,generation,owner)
        SELECT p,$1,$2,owner FROM generate_series(0,4095) p CROSS JOIN unnest($3::text[]) owner`,
        [
          prefix,
          generation,
          [
            'accounts',
            'semantic',
            ...SECOND_SCOPE_PUBLIC_METADATA_KINDS.filter((kind) => requiredKinds.includes(kind)),
          ],
        ],
      );
      await client.query(
        `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
        SELECT partition_no,$1,CASE WHEN position=0 THEN NULL ELSE epoch END,position
        FROM core.partition ORDER BY partition_no ON CONFLICT DO NOTHING`,
        [consumer],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

type Population = {
  partition: number;
  owner: 'accounts' | 'semantic' | DiscoveryMetadataKind;
  after_route: number | null;
  after_id: string | null;
  continuation: string | null;
  position: string;
  revision: string;
  claim_revision: string;
  indexed: string;
  census: string;
  reconcile_position: string | null;
  native_complete: boolean;
  native_epoch: number | null;
};

const DISCOVERY_POPULATIONS_PER_ADVANCE = 128;
const DISCOVERY_POPULATION_CONCURRENCY = 8;
const DISCOVERY_CERTIFICATION_CONCURRENCY = 16;
const DISCOVERY_CUT_BATCH_SIZE = 100;

async function mapBounded<T, Result>(
  items: readonly T[],
  concurrency: number,
  workForBatch: (batch: readonly T[]) => (item: T) => Promise<Result>,
  stopAfterBatch?: (result: Result) => boolean,
): Promise<Result[]> {
  const results: Result[] = [];
  for (let offset = 0; offset < items.length; offset += concurrency) {
    const itemsInBatch = items.slice(offset, offset + concurrency);
    const work = workForBatch(itemsInBatch);
    const settled = await Promise.allSettled(itemsInBatch.map(work));
    searchTurns.getStore()?.check();
    const batch: Result[] = [];
    for (const outcome of settled) {
      if (outcome.status === 'rejected') throw outcome.reason;
      batch.push(outcome.value);
    }
    results.push(...batch);
    if (stopAfterBatch && batch.some(stopAfterBatch)) break;
  }
  return results;
}

function discoveryPageCapabilityCheck(
  pool: Pool,
  target: DiscoveryGeneration,
  metadataProducers: DiscoveryMetadataProducers,
) {
  let scheduled: Promise<void> | undefined;
  return () => {
    // Share only checks queued before the native observation starts. A page that reaches
    // its next check during that observation must still obtain a fresh one.
    return (scheduled ??= Promise.resolve().then(() => {
      scheduled = undefined;
      return assertDiscoveryCapabilityBinding(pool, target, metadataProducers);
    }));
  };
}

function discoveryPageReadBatch<Result>(rows: readonly Population[], checkEmpty: () => Promise<Result>) {
  const pending = new Set(rows);
  const settled = Promise.withResolvers<void>();
  let emptyPageCheck: Promise<Result> | undefined;
  return {
    observed(row: Population) {
      pending.delete(row);
      if (pending.size === 0) settled.resolve();
    },
    checkEmptyPage() {
      // Start the shared check after all participating native observations have settled.
      return (emptyPageCheck ??= settled.promise.then(checkEmpty));
    },
  };
}

function populationPageProducers(
  producers: DiscoveryMetadataProducers,
  rows: readonly Population[],
): DiscoveryMetadataProducers {
  const batched = { ...producers };
  for (const kind of SECOND_SCOPE_PUBLIC_METADATA_KINDS) {
    const producer = producers[kind];
    const readEmptyFirstPages = producer?.readEmptyFirstPages?.bind(producer);
    if (!producer || !readEmptyFirstPages) continue;
    const homes = new Set(
      rows
        .filter(
          (row) =>
            row.owner === kind &&
            !row.native_complete &&
            row.after_id === null &&
            row.after_route === null &&
            row.continuation === null,
        )
        .slice(0, 100)
        .map(({ partition }) => partition),
    );
    if (homes.size < 2) continue;
    let pages: ReturnType<typeof readEmptyFirstPages> | undefined;
    batched[kind] = {
      ...producer,
      async page(partition, after, continuation, limit) {
        if (after === null && continuation === null && homes.has(partition)) {
          // The first caller has checked the generation capability. The native snapshot ends before index I/O.
          pages ??= searchTurnCall(() => readEmptyFirstPages([...homes]));
          const stamp = (await pages).get(partition);
          if (stamp) return { ...stamp, keys: [], records: [], next: null, continuation: null };
        }
        return producer.page(partition, after, continuation, limit);
      },
    };
  }
  return batched;
}

function emptyPositionBatch(
  rows: readonly { partition: number }[],
  read: NonNullable<DiscoveryMetadataProducer['readEmptyPositions']>,
) {
  const pending = new Set(rows);
  const requested = new Set<number>();
  const settled = Promise.withResolvers<void>();
  let positions: Promise<ReadonlyMap<number, bigint>> | undefined;
  const observed = (row: { partition: number }) => {
    pending.delete(row);
    if (pending.size === 0) settled.resolve();
  };
  return {
    observed,
    async position(row: { partition: number }) {
      requested.add(row.partition);
      observed(row);
      // An earlier owner can short-circuit a row. Batch only the homes that reached this owner.
      positions ??= settled.promise.then(async () => {
        const partitions = rows.filter(({ partition }) => requested.has(partition)).map(({ partition }) => partition);
        const result = await read(partitions);
        for (const [partition, position] of result) {
          if (!requested.has(partition) || typeof position !== 'bigint')
            throw new SearchUnavailableError('Invalid Discovery native position batch');
        }
        return result;
      });
      return (await positions).get(row.partition);
    },
  };
}

type PopulationAdvance = {
  partition_no: number;
  owner: Population['owner'];
  prior_id: string | null;
  prior_continuation: string | null;
  after_route: number | null;
  after_id: string | null;
  continuation: string | null;
  native_epoch: number | null;
  position: string;
};

function populationCheckpointBatch(pool: Pool, target: DiscoveryTarget, rows: readonly Population[]) {
  const plans: PopulationAdvance[] = [];
  const batch = discoveryPageReadBatch(rows, async () => {
    await withSearchConnection(pool, async (client) => {
      await client.query(
        `WITH input AS MATERIALIZED (
           SELECT * FROM jsonb_to_recordset($3::jsonb) AS i(
             partition_no integer, owner text, prior_id uuid, prior_continuation jsonb,
             after_route integer, after_id uuid, continuation jsonb, native_epoch integer, position bigint)
         ), locked AS MATERIALIZED (
           SELECT p.partition_no,p.owner
           FROM search.discovery_population p JOIN input i
             ON (p.partition_no,p.owner)=(i.partition_no,i.owner)
           WHERE p.prefix=$1 AND p.generation=$2 AND NOT p.complete
             AND p.after_id IS NOT DISTINCT FROM i.prior_id
             AND (p.owner IN ('accounts','semantic') OR p.continuation IS NOT DISTINCT FROM i.prior_continuation)
           ORDER BY p.partition_no,p.owner FOR UPDATE OF p
         )
         UPDATE search.discovery_population p
         SET after_route=i.after_route,after_id=i.after_id,complete=i.after_id IS NULL,
             position=GREATEST(p.position,i.position),
             continuation=CASE WHEN p.owner IN ('accounts','semantic') THEN p.continuation ELSE i.continuation END,
             native_epoch=CASE WHEN p.owner IN ('accounts','semantic') THEN p.native_epoch ELSE i.native_epoch END
         FROM input i JOIN locked l ON (l.partition_no,l.owner)=(i.partition_no,i.owner)
         WHERE p.prefix=$1 AND p.generation=$2 AND (p.partition_no,p.owner)=(l.partition_no,l.owner)`,
        [target.prefix, target.generation, JSON.stringify(plans)],
      );
    });
  });
  return {
    observed: batch.observed,
    async save(
      row: Population,
      next: { route: number; id: string } | null,
      position: bigint,
      continuation: string | null = null,
      nativeEpoch: number | null = null,
    ) {
      plans.push({
        partition_no: row.partition,
        owner: row.owner,
        prior_id: row.after_id,
        prior_continuation: row.continuation,
        after_route: next?.route ?? null,
        after_id: next?.id ?? null,
        continuation,
        native_epoch: nativeEpoch,
        position: position.toString(),
      });
      batch.observed(row);
      await batch.checkEmptyPage();
    },
  };
}

async function populationPage(
  pool: Pool,
  projection: DiscoveryProjection,
  row: Population,
  checkCapability: () => Promise<void>,
  reads: ReturnType<typeof discoveryPageReadBatch>,
  checkpoints: ReturnType<typeof populationCheckpointBatch>,
): Promise<boolean> {
  const { registry, target } = projection,
    partition = row.partition;
  const account = registry.get('account');
  if (account.owner !== 'accounts') throw new Error('Native Accounts producer is required');
  let next: { route: number; id: string } | null, keys: DiscoveryKey[], position: bigint;
  if (row.owner === 'accounts') {
    const after = row.after_id === null ? null : { route: row.after_route!, id: row.after_id };
    const page = validateAccountPage(
      await searchTurnCall(() => account.source.page(partition, after, 100)),
      partition,
      after,
      100,
    );
    keys = page.accounts.map(({ id }) => ({ owner: 'accounts', kind: 'account', id, route: routeOf(id)! }));
    next = page.next;
    position = page.position;
  } else if (row.owner === 'semantic') {
    const rows = await withSearchConnection(
      pool,
      async (client) =>
        (
          await client.query<{ route: number; id: string; kind: string }>(
            `SELECT route,subject_id::text AS id,type AS kind FROM semantic.subject WHERE route >= $1 AND route < $2
       AND ($3::integer IS NULL OR (route,subject_id)>($3,$4::uuid)) ORDER BY route,subject_id LIMIT 257`,
            [partition * 16, (partition + 1) * 16, row.after_route, row.after_id],
          )
        ).rows,
    );
    keys = rows.slice(0, 256).map((row) => ({ owner: 'semantic', ...row }));
    const last = keys.at(-1);
    next = rows.length === 257 && last ? { route: last.route, id: last.id } : null;
    position = 0n;
  } else {
    const producer = await retainedMetadataProducer(pool, projection, row.owner);
    if (!producer) return true;
    await checkCapability();
    const after = row.after_id === null ? null : { route: row.after_route!, id: row.after_id };
    const page = await nativePopulationPage(pool, target, producer, partition, after, row.continuation);
    reads.observed(row);
    if (!page) return true;
    if (row.native_epoch !== null && page.epoch !== row.native_epoch) {
      await retireDiscoveryCapability(pool, target);
      return true;
    }
    if (page.position < 0n || page.position > 9_223_372_036_854_775_807n)
      throw new TypeError('Metadata discovery page has an invalid native position');
    const actions = projection.prepareOwnerPageActions(row.owner, partition, page);
    next = page.next;
    position = page.position;
    // Empty native pages advance owner coverage without reserving an engine write.
    if (actions.length === 0) {
      await reads.checkEmptyPage();
      await checkpoints.save(row, next, position, page.continuation, page.epoch ?? null);
      return false;
    }
    checkpoints.observed(row);
    await searchTurnCall(() => projection.applyNativeActions(actions));
    await checkCapability();
    await withSearchConnection(pool, async (client) => {
      await client.query(
        `UPDATE search.discovery_population SET after_route=$5,after_id=$6,continuation=$7::jsonb,
        complete=$8,position=GREATEST(position,$9),native_epoch=$12
        WHERE partition_no=$1 AND prefix=$2 AND generation=$3 AND owner=$4
        AND after_id IS NOT DISTINCT FROM $10::uuid AND continuation IS NOT DISTINCT FROM $11::jsonb AND NOT complete`,
        [
          partition,
          target.prefix,
          target.generation,
          row.owner,
          next?.route ?? null,
          next?.id ?? null,
          page.continuation === null ? null : JSON.stringify(page.continuation),
          next === null,
          position.toString(),
          row.after_id,
          row.continuation === null ? null : JSON.stringify(row.continuation),
          page.epoch ?? null,
        ],
      );
    });
    return false;
  }
  reads.observed(row);
  if (keys.length > 0) checkpoints.observed(row);
  await searchTurnCall(() => projection.project(partition, keys, 0n, true));
  if (keys.length === 0) {
    await checkpoints.save(row, next, position);
    return false;
  }
  await withSearchConnection(pool, async (client) => {
    await client.query(
      `UPDATE search.discovery_population SET after_route=$5,after_id=$6,complete=$7,position=GREATEST(position,$8)
      WHERE partition_no=$1 AND prefix=$2 AND generation=$3 AND owner=$4 AND after_id IS NOT DISTINCT FROM $9::uuid AND NOT complete`,
      [
        partition,
        target.prefix,
        target.generation,
        row.owner,
        next?.route ?? null,
        next?.id ?? null,
        next === null,
        position.toString(),
        row.after_id,
      ],
    );
  });
  return false;
}

export class DiscoveryCensusError extends SearchUnavailableError {
  constructor(readonly partition: number) {
    super('Indexed current Subjects exceed the native census. Check search subject-census before rebuilding.');
    this.name = 'DiscoveryCensusError';
  }
}

/** Validate every indexed identity against current owner truth, not just equal generation counts. */
async function reconcileDiscoveryPage(
  pool: Pool,
  search: OpenSearch,
  projection: DiscoveryProjection,
  row: Population,
  checkCapability: () => Promise<void>,
  indexedReads: ReturnType<typeof discoveryPageReadBatch> | undefined,
  emptyIndexProbe: ReturnType<typeof metadataEmptyIndexProbe>,
  guardedEmptyProbe: ReturnType<typeof reconciliationEmptyIndexProbe>,
  coreReads: ReturnType<typeof coreReconciliationBatch>,
): Promise<boolean> {
  const { registry, target } = projection,
    partition = row.partition;
  if (row.owner === 'collection' || row.owner === 'review' || row.owner === 'realm' || row.owner === 'template') {
    return reconcileMetadataDiscoveryPage(
      pool,
      search,
      projection,
      row,
      checkCapability,
      indexedReads,
      emptyIndexProbe,
      guardedEmptyProbe,
    );
  }
  const entry =
    row.owner === 'accounts' ? registry.get('account') : registry.entries.find((entry) => entry.owner === 'semantic');
  if (!entry || entry.owner !== row.owner) throw new Error('Both native discovery producers are required');
  const count = () => searchTurnCall(() => entry.source.count(partition));
  const { census, witness } = coreReads
    ? await coreReads.before.read(row, count)
    : {
        census: await count(),
        witness: (await searchTurnCall(() => readAccountDiscoveryWitness(pool, [partition]))).get(partition),
      };
  if (!witness) throw new Error('Native Account/claim witness is absent');
  const indexed = BigInt(row.indexed);
  const reset =
    row.reconcile_position === null ||
    BigInt(row.reconcile_position) !== census.position ||
    BigInt(row.revision) !== witness.revision ||
    BigInt(row.claim_revision) !== witness.claimRevision;
  const after = reset ? null : row.after_id;
  const index = discoveryIndexName(target.prefix, target.generation);
  const empty = await guardedEmptyProbe?.isCoreEmpty(
    row,
    census.count === 0 && after === null && (reset || indexed === 0n),
  );
  const hits = empty
    ? []
    : await readDiscoveryIndexHits(search, target, {
        size: 100,
        version: true,
        query: { bool: { filter: discoveryIndexTerms(partition, row.owner) } },
        sort: [{ route: 'asc' }, { id: 'asc' }],
        ...(after === null ? {} : { search_after: [row.after_route, after] }),
      });
  const keys: DiscoveryKey[] = hits.map((hit) => {
    const key = parseDiscoveryHitIdentity(registry, hit);
    if ((key.owner !== 'accounts' && key.owner !== 'semantic') || key.owner !== row.owner)
      throw new Error('Discovery reconciliation owner is inconsistent');
    return key;
  });
  let expected: DiscoveryIndexAction[];
  if (!empty) await requireDiscoveryIndexFormat(search, index);
  // The guarded union and native zero census already prove this exact scope has no keyed data.
  if (empty) {
    expected = [];
  } else if (entry.owner === 'accounts') {
    const snapshot = validateAccountSnapshot(
      await searchTurnCall(() =>
        entry.source.read(
          partition,
          keys.map(({ id }) => id),
        ),
      ),
      partition,
      keys.map(({ id }) => id),
      census.position,
    );
    expected = discoveryDocumentActions(registry, { owner: 'accounts', snapshot }, keys, undefined);
  } else {
    const snapshot = await searchTurnCall(() =>
      readCreditIndexSnapshot(
        entry.source,
        partition,
        keys.map(({ id }) => id),
      ),
    );
    validateObservation(
      snapshot,
      partition,
      keys.map(({ id }) => id),
      census.position,
      true,
    );
    const counts = await searchTurnCall(() =>
      projection.listing.read(
        partition,
        snapshot.subjects.map(({ id }) => id),
      ),
    );
    expected = discoveryDocumentActions(registry, { owner: 'semantic', snapshot }, keys, counts);
  }
  expected = await prepareBoundedSortKeys(search, index, expected);
  let mismatch = false;
  for (let offset = 0; offset < hits.length; offset++) {
    const hit = hits[offset],
      action = expected[offset];
    if (!record(hit) || !action) throw new Error('Discovery reconciliation identity is missing');
    const current = validateDiscoveryDocument(registry, hit._source);
    if (
      BigInt(current.source_position) > census.position ||
      (current.owner === 'accounts' &&
        action.op === 'index' &&
        action.document.owner === 'accounts' &&
        BigInt(current.revision) > BigInt(action.document.revision))
    )
      throw new Error('Discovery native high water rewound; quarantine this incarnation');
    const withoutPosition = ({ source_position, ...body }: IndexedDiscoveryDocument) => body;
    if (action.op !== 'index' || !isDeepStrictEqual(withoutPosition(current), withoutPosition(action.document)))
      mismatch = true;
  }
  if (mismatch) {
    await searchTurnCall(() => projection.project(partition, keys, 0n, true));
    return false;
  }
  const { census: finish, witness: end } = coreReads
    ? await coreReads.after.read(row, count)
    : {
        census: await count(),
        witness: (await searchTurnCall(() => readAccountDiscoveryWitness(pool, [partition]))).get(partition),
      };
  const stable =
    finish.position === census.position &&
    finish.count === census.count &&
    end?.epoch === witness.epoch &&
    end.revision === witness.revision &&
    end.claimRevision === witness.claimRevision;
  const total = (reset ? 0n : indexed) + BigInt(hits.length),
    exhausted = hits.length < 100;
  if (!stable) return false;
  if (exhausted && total !== BigInt(census.count)) {
    // Replaying an already complete owner cannot remove a current, correctly keyed Subject.
    // Keep its frontier unproved until the owner repairs the count or its native position moves.
    if (row.owner === 'semantic' && total > BigInt(census.count)) throw new DiscoveryCensusError(partition);
    // A missing identity has no engine key to repair. Rewalk only this native owner/partition.
    await withSearchConnection(pool, async (client) => {
      await client.query('BEGIN');
      try {
        await client.query(
          `UPDATE search.discovery_population SET complete=false,certified=false,after_route=NULL,
        after_id=NULL,reconcile_position=NULL,indexed=0 WHERE partition_no=$1 AND prefix=$2 AND generation=$3 AND owner=$4`,
          [partition, target.prefix, target.generation, row.owner],
        );
        await client.query(
          "UPDATE search.discovery_generation SET state='populating' WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND state='reconciling'",
          [target.prefix, target.generation],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    });
    return false;
  }
  if (guardedEmptyProbe && empty && initialEmptyCandidate(row)) {
    // Both native censuses and witnesses agree across the guarded empty index read.
    await guardedEmptyProbe.certify(row, census.position, row.native_epoch, witness);
    return false;
  }
  const last = keys.at(-1);
  await withSearchConnection(pool, async (client) => {
    await client.query(
      `UPDATE search.discovery_population SET after_route=$5,after_id=$6,indexed=$7,census=$8,reconcile_position=$9,
      revision=$10,claim_revision=$11,certified=$12 WHERE partition_no=$1 AND prefix=$2 AND generation=$3 AND owner=$4
      AND after_id IS NOT DISTINCT FROM $13::uuid`,
      [
        partition,
        target.prefix,
        target.generation,
        row.owner,
        exhausted ? null : (last?.route ?? null),
        exhausted ? null : (last?.id ?? null),
        total.toString(),
        census.count,
        census.position.toString(),
        witness.revision.toString(),
        witness.claimRevision.toString(),
        exhausted,
        row.after_id,
      ],
    );
  });
  return false;
}

/** Reconcile a metadata producer by current keyed reads; no unavailable census is synthesized. */
async function reconcileMetadataDiscoveryPage(
  pool: Pool,
  search: OpenSearch,
  projection: DiscoveryProjection,
  row: Population,
  checkCapability: () => Promise<void>,
  indexedReads: ReturnType<typeof discoveryPageReadBatch> | undefined,
  emptyIndexProbe: ReturnType<typeof metadataEmptyIndexProbe>,
  guardedEmptyProbe: ReturnType<typeof reconciliationEmptyIndexProbe>,
): Promise<boolean> {
  const { target, registry } = projection;
  const kind = row.owner as DiscoveryMetadataKind;
  const owner = kind === 'collection' ? 'commerce' : 'content';
  const producer = await retainedMetadataProducer(pool, projection, kind);
  if (!producer) return true;
  await checkCapability();
  // Replay the native raw population first: target hits cannot discover a newly eligible identity.
  if (!row.native_complete) {
    const after = row.after_id === null ? null : { route: row.after_route!, id: row.after_id };
    const page = await nativePopulationPage(pool, target, producer, row.partition, after, row.continuation);
    if (!page) return true;
    if (row.native_epoch !== null && page.epoch !== row.native_epoch) {
      await retireDiscoveryCapability(pool, target);
      return true;
    }
    if (row.reconcile_position !== null && BigInt(row.reconcile_position) !== page.position) {
      await restartMetadataReconciliation(pool, target, row.partition, kind);
      return false;
    }
    const actions = projection.prepareOwnerPageActions(kind, row.partition, page);
    const initialEmpty =
      initialEmptyCandidate(row) &&
      page.position >= BigInt(row.position) &&
      (kind !== 'collection' || page.epoch !== undefined) &&
      page.next === null &&
      page.continuation === null &&
      page.keys.length === 0 &&
      page.records.length === 0 &&
      actions.length === 0;
    if (guardedEmptyProbe && (await guardedEmptyProbe.isInitialMetadataEmpty(row, initialEmpty))) {
      await checkCapability();
      // Release the generation lock before acquiring the owner's current read connection.
      const current = await producer.read(row.partition, []);
      if (current.epoch !== page.epoch) {
        await retireDiscoveryCapability(pool, target);
        return true;
      }
      if (current.position !== page.position) {
        await restartMetadataReconciliation(pool, target, row.partition, kind);
        return false;
      }
      if (current.keys.length === 0 && current.records.length === 0) {
        await guardedEmptyProbe.certify(row, page.position, page.epoch ?? null);
        return false;
      }
    }
    if (actions.length > 0) await searchTurnCall(() => projection.applyNativeActions(actions));
    await checkCapability();
    if (page.next === null && (await producer.position(row.partition)) !== page.position) {
      await restartMetadataReconciliation(pool, target, row.partition, kind);
      return false;
    }
    await withSearchConnection(pool, (client) =>
      client.query(
        `UPDATE search.discovery_population SET after_route=$5,after_id=$6,continuation=$7::jsonb,
       native_complete=$8,reconcile_position=$9,native_epoch=$12
       WHERE partition_no=$1 AND prefix=$2 AND generation=$3 AND owner=$4
       AND after_id IS NOT DISTINCT FROM $10::uuid AND continuation IS NOT DISTINCT FROM $11::jsonb`,
        [
          row.partition,
          target.prefix,
          target.generation,
          kind,
          page.next?.route ?? null,
          page.next?.id ?? null,
          page.continuation === null ? null : JSON.stringify(page.continuation),
          page.next === null,
          page.position.toString(),
          row.after_id,
          row.continuation === null ? null : JSON.stringify(row.continuation),
          page.epoch ?? null,
        ],
      ),
    );
    return false;
  }
  const current = await producer.read(row.partition, []);
  if (row.native_epoch !== null && current.epoch !== row.native_epoch) {
    await retireDiscoveryCapability(pool, target);
    return true;
  }
  const after = row.reconcile_position === null ? null : row.after_id;
  const hits = (await emptyIndexProbe?.isEmpty(row))
    ? []
    : await readDiscoveryIndexHits(search, target, {
        size: 100,
        version: true,
        query: { bool: { filter: discoveryIndexTerms(row.partition, owner, kind) } },
        sort: [{ route: 'asc' }, { id: 'asc' }],
        ...(after === null ? {} : { search_after: [row.after_route, after] }),
      });
  // Release populated pages from the empty-page barrier before preparing their writes.
  if (hits.length > 0) indexedReads?.observed(row);
  const keys = hits.map((hit): { route: number; id: string } => {
    if (!record(hit) || typeof hit._id !== 'string' || !record(hit._source))
      throw new GenerationReconciliationMismatch();
    const key = parseDiscoveryDocumentKey(registry, hit._id);
    if (
      key.kind !== kind ||
      key.owner !== owner ||
      partitionOf(key.route) !== row.partition ||
      hit._source.identity !== hit._id ||
      hit._source.kind !== kind ||
      hit._source.owner !== owner ||
      hit._source.id !== key.id ||
      hit._source.route !== key.route ||
      hit._source.partition !== row.partition
    )
      throw new GenerationReconciliationMismatch();
    return { route: key.route, id: key.id };
  });
  const snapshot = await searchTurnCall(() =>
    projection.prepareOwnerActions(
      kind,
      row.partition,
      keys.map(({ id }) => id),
    ),
  );
  if (row.reconcile_position !== null && BigInt(row.reconcile_position) !== snapshot.position) {
    await restartMetadataReconciliation(pool, target, row.partition, kind);
    return false;
  }
  // Empty cleanup still checks the physical target under the same generation lock.
  if (snapshot.actions.length === 0) {
    if (indexedReads && emptyIndexedMetadataCandidate(row)) {
      indexedReads.observed(row);
      await indexedReads.checkEmptyPage();
    } else await withDiscoveryTarget(pool, search, target, async () => {});
  } else await searchTurnCall(() => projection.applyNativeActions(snapshot.actions));
  await checkCapability();
  const exhausted = hits.length < 100;
  const finalPosition = exhausted
    ? await searchTurnCall(() => projection.ownerPosition(kind, row.partition))
    : snapshot.position;
  if (finalPosition !== snapshot.position) {
    await restartMetadataReconciliation(pool, target, row.partition, kind);
    return false;
  }
  const last = keys.at(-1);
  await withSearchConnection(pool, (client) =>
    client.query(
      `UPDATE search.discovery_population SET after_route=$5,after_id=$6,indexed=$7,census=$7,
      reconcile_position=$8,certified=$9 WHERE partition_no=$1 AND prefix=$2 AND generation=$3 AND owner=$4
      AND after_id IS NOT DISTINCT FROM $10::uuid AND reconcile_position IS NOT DISTINCT FROM $11::bigint`,
      [
        row.partition,
        target.prefix,
        target.generation,
        kind,
        exhausted ? null : (last?.route ?? null),
        exhausted ? null : (last?.id ?? null),
        (BigInt(row.indexed) + BigInt(hits.length)).toString(),
        snapshot.position.toString(),
        exhausted,
        row.after_id,
        row.reconcile_position,
      ],
    ),
  );
  return false;
}

function emptyIndexedMetadataCandidate(row: Population) {
  return (
    (row.owner === 'collection' || row.owner === 'review' || row.owner === 'realm' || row.owner === 'template') &&
    row.native_complete &&
    row.after_id === null &&
    row.reconcile_position !== null
  );
}

function discoveryIndexTerms(partition: number | readonly number[], owner: string, kind?: DiscoveryMetadataKind) {
  const homes = typeof partition === 'number' ? { term: { partition } } : { terms: { partition } };
  return [homes, { term: { owner } }, ...(kind ? [{ term: { kind } }] : [])];
}

async function readDiscoveryIndexHits(
  search: OpenSearch,
  target: DiscoveryTarget,
  body: Readonly<Record<string, unknown> & { size: number }>,
) {
  const result = await search.request<unknown>(
    'POST',
    `/${discoveryIndexName(target.prefix, target.generation)}/_search`,
    body,
    { query: { allow_partial_search_results: false } },
  );
  assertCompleteSearch(result.body);
  if (!record(result.body) || !record(result.body.hits) || !Array.isArray(result.body.hits.hits))
    throw new TypeError('Invalid Discovery reconciliation page');
  const hits: unknown[] = result.body.hits.hits;
  if (hits.length > body.size) throw new RangeError('Discovery reconciliation exceeded its page bound');
  return hits;
}

async function discoveryScopesEmpty(
  search: OpenSearch,
  target: DiscoveryTarget,
  scopes: readonly ReturnType<typeof discoveryIndexTerms>[],
) {
  // A complete empty union proves absence in every exact scope. Any hit keeps the keyed path.
  const hits = await readDiscoveryIndexHits(search, target, {
    size: 1,
    _source: false,
    query: { bool: { should: scopes.map((filter) => ({ bool: { filter } })), minimum_should_match: 1 } },
  });
  return hits.length === 0;
}

function guardedDiscoveryScopesEmpty(
  pool: Pool,
  search: OpenSearch,
  target: DiscoveryTarget,
  scopes: readonly ReturnType<typeof discoveryIndexTerms>[],
) {
  return withDiscoveryTarget(pool, search, target, async (_client, index) => {
    const empty = await discoveryScopesEmpty(search, target, scopes);
    if (empty) await requireDiscoveryIndexFormat(search, index);
    return empty;
  });
}

function coreReconciliationBatch(pool: Pool, registry: DiscoveryRegistry, rows: readonly Population[]) {
  if (rows.length < 2) return undefined;
  const accounts = registry.get('account');
  const subjects = registry.entries.find((entry) => entry.owner === 'semantic');
  const sources = {
    accounts: accounts.owner === 'accounts' ? accounts.source : undefined,
    semantic: subjects?.source,
  };
  function witnessBatch() {
    const requested = new Map<Population, () => Promise<{ position: bigint; count: number }>>();
    const reads = discoveryPageReadBatch(rows, () =>
      searchTurnCall(() =>
        withReadTransaction(pool, async () => {
          // Native owners retain their own readers and guards on this pool's one live RR snapshot.
          // Settle every nested read before the snapshot can commit, roll back or release its client.
          const results = await Promise.allSettled(
            (['accounts', 'semantic'] as const).map(async (owner) => {
              const members = [...requested].filter(([row]) => row.owner === owner);
              if (!members.length) return [];
              const source = sources[owner];
              if (!source?.countPartitions) {
                const counts = await Promise.allSettled(
                  members.map(async ([row, count]) => [row, await count()] as const),
                );
                return counts.map((result) => {
                  if (result.status === 'rejected') throw result.reason;
                  return result.value;
                });
              }
              const counts = await source.countPartitions(members.map(([row]) => row.partition));
              return members.map(([row]) => {
                const count = counts.get(row.partition);
                if (!count) throw new SearchUnavailableError('Discovery native census is incomplete');
                return [row, count] as const;
              });
            }),
          );
          const census = new Map<Population, { position: bigint; count: number }>();
          for (const result of results) {
            if (result.status === 'rejected') throw result.reason;
            for (const [row, count] of result.value) census.set(row, count);
          }
          const partitions = [...new Set([...requested.keys()].map((row) => row.partition))];
          return { census, witnesses: await readAccountDiscoveryWitness(pool, partitions) };
        }),
      ),
    );
    return {
      observed: reads.observed,
      async read(row: Population, count: () => Promise<{ position: bigint; count: number }>) {
        requested.set(row, count);
        reads.observed(row);
        const result = await reads.checkEmptyPage();
        return { census: result.census.get(row)!, witness: result.witnesses.get(row.partition) };
      },
    };
  }
  const before = witnessBatch();
  const after = witnessBatch();
  return {
    before,
    after,
    observed(row: Population) {
      before.observed(row);
      after.observed(row);
    },
  };
}

function initialEmptyCandidate(row: Population) {
  return (
    !row.native_complete &&
    row.after_route === null &&
    row.after_id === null &&
    row.continuation === null &&
    row.reconcile_position === null &&
    row.indexed === '0' &&
    row.census === '0'
  );
}

function initialEmptyCandidates(populations: readonly Population[]) {
  const homes = new Set<number>();
  return populations.filter((row) => {
    if (!initialEmptyCandidate(row)) return false;
    if (homes.size === DISCOVERY_CUT_BATCH_SIZE && !homes.has(row.partition)) return false;
    homes.add(row.partition);
    return true;
  });
}

async function readEmptyMetadataPages(
  candidates: readonly Population[],
  producers: DiscoveryMetadataProducers,
  requiresCurrentRead = false,
) {
  const metadata: { row: Population; position: bigint; epoch?: number }[] = [];
  for (const kind of SECOND_SCOPE_PUBLIC_METADATA_KINDS) {
    const producer = producers[kind];
    if (
      !producer?.readEmptyFirstPages ||
      (requiresCurrentRead && !(kind === 'collection' ? producer.readEmptyStamps : producer.readEmptyPositions))
    )
      continue;
    const rows = candidates.filter((row) => row.owner === kind);
    if (!rows.length) continue;
    const pages = await searchTurnCall(() => producer.readEmptyFirstPages!(rows.map((row) => row.partition)));
    for (const row of rows) {
      const page = pages.get(row.partition);
      if (
        page &&
        page.position >= BigInt(row.position) &&
        (kind === 'collection'
          ? page.epoch !== undefined && (row.native_epoch === null || page.epoch === row.native_epoch)
          : page.epoch === undefined && row.native_epoch === null)
      )
        metadata.push({ row, ...page });
    }
  }
  return metadata;
}

async function populateEmptyDiscoveryFrontiers(
  pool: Pool,
  projection: DiscoveryProjection,
  populations: readonly Population[],
  checkCapability: () => Promise<void>,
) {
  const candidates = initialEmptyCandidates(populations);
  if (candidates.length <= DISCOVERY_POPULATION_CONCURRENCY) return new Set<Population>();
  const account = projection.registry.get('account');
  const accounts = candidates.filter(({ owner }) => owner === 'accounts');
  const subjects = candidates.filter(({ owner }) => owner === 'semantic');
  await checkCapability();
  const metadata = await readEmptyMetadataPages(candidates, projection.metadataProducers);
  const accountPages =
    accounts.length && account.owner === 'accounts' && account.source.readEmptyFirstPages
      ? await searchTurnCall(() => account.source.readEmptyFirstPages!(accounts.map(({ partition }) => partition)))
      : new Map<number, bigint>();
  const subjectPages = subjects.length
    ? await withSearchConnection(pool, async (client) => {
        const { rows } = await client.query<{ partition: number }>(
          `SELECT home AS partition FROM unnest($1::integer[]) AS home
       WHERE NOT EXISTS (SELECT 1 FROM semantic.subject s WHERE s.route>=home*16 AND s.route<(home+1)*16)`,
          [subjects.map(({ partition }) => partition)],
        );
        return new Set(rows.map(({ partition }) => partition));
      })
    : new Set<number>();
  const empty = [
    ...metadata,
    ...accounts.flatMap((row) => {
      const position = accountPages.get(row.partition);
      return position === undefined ? [] : [{ row, position, epoch: null }];
    }),
    ...subjects
      .filter(({ partition }) => subjectPages.has(partition))
      .map((row) => ({ row, position: 0n, epoch: null })),
  ];
  if (!empty.length) return new Set<Population>();
  await checkCapability();
  const rows = empty.map(({ row }) => row);
  const checkpoints = populationCheckpointBatch(pool, projection.target, rows);
  await Promise.all(
    empty.map(({ row, position, epoch }) => checkpoints.save(row, null, position, null, epoch ?? null)),
  );
  return new Set(rows);
}

/** Share physical custody across a bounded cohort of exact empty scopes. Every row still needs
 * its own native evidence on both sides of the index read. Unproved rows take the ordinary path. */
async function certifyEmptyDiscoveryFrontiers(
  pool: Pool,
  search: OpenSearch,
  projection: DiscoveryProjection,
  populations: readonly Population[],
  checkCapability: () => Promise<void>,
  phase: 'populating' | 'reconciling',
) {
  const { registry, target, metadataProducers } = projection;
  const early = phase === 'populating';
  const candidates = initialEmptyCandidates(
    early
      ? populations.filter(
          (row) =>
            row.position === '0' && row.native_epoch === null && row.revision === '0' && row.claim_revision === '0',
        )
      : populations,
  );
  if (candidates.length <= DISCOVERY_POPULATION_CONCURRENCY) return new Set<Population>();

  const account = registry.get('account');
  const subject = registry.entries.find((entry) => entry.owner === 'semantic');
  const accountCounts = account.owner === 'accounts' && account.source.countPartitions?.bind(account.source);
  const subjectCounts = subject?.source.countPartitions?.bind(subject.source);
  const coreRows = candidates.filter((row) => row.owner === 'accounts' || row.owner === 'semantic');
  async function readCore(rows: readonly Population[]) {
    if (!rows.length) return [];
    return withReadTransaction(pool, async () => {
      const accounts = rows.filter((row) => row.owner === 'accounts').map((row) => row.partition);
      const subjects = rows.filter((row) => row.owner === 'semantic').map((row) => row.partition);
      const counts = {
        accounts:
          accountCounts && accounts.length ? await accountCounts(accounts, { includeRawAbsence: early }) : undefined,
        semantic:
          subjectCounts && subjects.length ? await subjectCounts(subjects, { includeRawAbsence: early }) : undefined,
      };
      const witnesses = await readAccountDiscoveryWitness(pool, [...new Set([...accounts, ...subjects])]);
      return rows.flatMap((row) => {
        if (row.owner !== 'accounts' && row.owner !== 'semantic') return [];
        const count = counts[row.owner]?.get(row.partition);
        const witness = witnesses.get(row.partition);
        return count?.count === 0 && (!early || count.rawEmpty === true) && witness
          ? [{ row, position: count.position, witness }]
          : [];
      });
    });
  }

  const proved = await (async () => {
    try {
      await checkCapability();
      const core = await readCore(coreRows);
      const metadata = await readEmptyMetadataPages(candidates, metadataProducers, true);
      const rows = [...core, ...metadata].map(({ row }) => row);
      if (rows.length <= DISCOVERY_POPULATION_CONCURRENCY) return [];
      const empty = await guardedDiscoveryScopesEmpty(
        pool,
        search,
        target,
        [...Map.groupBy(rows, (row) => row.owner)].map(([owner, members]) => {
          const homes = members.map(({ partition }) => partition);
          if (owner === 'accounts' || owner === 'semantic') return discoveryIndexTerms(homes, owner);
          return discoveryIndexTerms(homes, owner === 'collection' ? 'commerce' : 'content', owner);
        }),
      );
      if (!empty) return [];
      await checkCapability();
      const currentCore = new Map((await readCore(core.map(({ row }) => row))).map((value) => [value.row, value]));
      const stable = core
        .filter(({ row, position, witness }) => {
          const current = currentCore.get(row);
          return current && current.position === position && isDeepStrictEqual(current.witness, witness);
        })
        .map((value) => ({ ...value, epoch: value.row.native_epoch }));
      const stableMetadata: { row: Population; position: bigint; epoch: number | null; witness?: undefined }[] = [];
      for (const kind of SECOND_SCOPE_PUBLIC_METADATA_KINDS) {
        const entries = metadata.filter(({ row }) => row.owner === kind);
        if (!entries.length) continue;
        const homes = entries.map(({ row }) => row.partition);
        const producer = metadataProducers[kind]!;
        if (kind === 'collection') {
          const stamps = await producer.readEmptyStamps!(homes);
          for (const { row, position, epoch } of entries) {
            const stamp = stamps.get(row.partition);
            if (stamp?.position === position && stamp.epoch === epoch)
              stableMetadata.push({ row, position, epoch: stamp.epoch });
          }
        } else {
          const positions = await producer.readEmptyPositions!(homes);
          for (const { row, position } of entries) {
            if (positions.get(row.partition) === position) stableMetadata.push({ row, position, epoch: null });
          }
        }
      }
      return [...stable, ...stableMetadata];
    } catch (error) {
      if (error instanceof DiscoveryPhysicalTargetChangedError) throw error;
      searchTurns.getStore()?.check();
      return [];
    }
  })();
  if (!proved.length) return new Set<Population>();
  const rows = proved.map(({ row }) => row);
  const certificates = initialEmptyCertificates(pool, target, rows, phase);
  await Promise.all(proved.map((proof) => certificates.save(proof.row, proof.position, proof.epoch, proof.witness)));
  return new Set(rows);
}

function reconciliationEmptyIndexProbe(
  pool: Pool,
  search: OpenSearch,
  target: DiscoveryTarget,
  coreRows: readonly Population[],
  batch: readonly Population[],
) {
  const candidates = batch.filter(initialEmptyCandidate);
  const metadataRows = candidates.filter((row) => row.owner !== 'accounts' && row.owner !== 'semantic');
  if (coreRows.length < 2 && metadataRows.length === 0) return undefined;
  const coreScopes: ReturnType<typeof discoveryIndexTerms>[] = [];
  const metadataScopes: ReturnType<typeof discoveryIndexTerms>[] = [];
  const guardedEmpty = (scopes: readonly ReturnType<typeof discoveryIndexTerms>[]) =>
    guardedDiscoveryScopesEmpty(pool, search, target, scopes);
  async function optionalEmpty(scopes: readonly ReturnType<typeof discoveryIndexTerms>[]) {
    try {
      return await guardedEmpty(scopes);
    } catch (error) {
      if (error instanceof DiscoveryPhysicalTargetChangedError) throw error;
      searchTurns.getStore()?.check();
      return false;
    }
  }
  // Wait for the native observations before taking the lock. A hit or an inconclusive
  // mixed response leaves each role's original probe and fallback in charge.
  const probe = discoveryPageReadBatch(
    [...(coreRows.length < 2 ? [] : coreRows), ...metadataRows],
    async () =>
      coreScopes.length >= 2 && metadataScopes.length > 0 && optionalEmpty([...coreScopes, ...metadataScopes]),
  );
  const certificates = initialEmptyCertificates(pool, target, candidates, 'reconciling');
  let coreEmpty: Promise<boolean> | undefined;
  let metadataEmpty: Promise<boolean> | undefined;
  return {
    certify: certificates.save,
    observed(row: Population) {
      probe.observed(row);
      certificates.observed(row);
    },
    async isCoreEmpty(row: Population, candidate: boolean) {
      if (coreRows.length < 2) return false;
      if (candidate) coreScopes.push(discoveryIndexTerms(row.partition, row.owner));
      probe.observed(row);
      if (!candidate) return false;
      if (await probe.checkEmptyPage()) return true;
      return coreScopes.length >= 2 && (await (coreEmpty ??= guardedEmpty(coreScopes)));
    },
    async isInitialMetadataEmpty(row: Population, candidate: boolean) {
      if (candidate) {
        const kind = row.owner as DiscoveryMetadataKind;
        metadataScopes.push(discoveryIndexTerms(row.partition, kind === 'collection' ? 'commerce' : 'content', kind));
      }
      probe.observed(row);
      if (!candidate) return false;
      if (await probe.checkEmptyPage()) return true;
      return (metadataEmpty ??= optionalEmpty(metadataScopes));
    },
  };
}

function initialEmptyCertificates(
  pool: Pool,
  target: DiscoveryTarget,
  candidates: readonly Population[],
  phase: 'populating' | 'reconciling',
) {
  const proofs: {
    partition: number;
    owner: string;
    position: string;
    observed_position: string;
    prior_epoch: number | null;
    epoch: number | null;
    prior_revision: string;
    prior_claim_revision: string;
    revision: string;
    claim_revision: string;
  }[] = [];
  const batch = discoveryPageReadBatch(candidates, () =>
    withSearchConnection(pool, (client) =>
      client.query(
        `WITH bound AS MATERIALIZED (
           SELECT 1 FROM search.discovery_generation
           WHERE partition_no=0 AND prefix=$1 AND generation=$2
             AND index_uuid=$3 AND incarnation=$4::uuid AND state=$6::text
           FOR SHARE
         ), locked AS MATERIALIZED (
           SELECT p.partition_no,p.owner,i.observed_position,i.epoch,i.revision,i.claim_revision FROM bound,
             jsonb_to_recordset($5::jsonb) AS i(partition integer,owner text,position bigint,observed_position bigint,
               prior_epoch integer,epoch integer,prior_revision bigint,prior_claim_revision bigint,revision bigint,claim_revision bigint)
             JOIN search.discovery_population p ON p.partition_no=i.partition AND p.owner=i.owner
           WHERE p.prefix=$1 AND p.generation=$2 AND p.complete=($6::text='reconciling')
             AND NOT p.native_complete AND NOT p.certified
             AND p.after_route IS NULL AND p.after_id IS NULL AND p.continuation IS NULL AND p.reconcile_position IS NULL
             AND p.indexed=0 AND p.census=0 AND p.position=i.position AND p.native_epoch IS NOT DISTINCT FROM i.prior_epoch
             AND (p.revision,p.claim_revision)=(i.prior_revision,i.prior_claim_revision)
           ORDER BY p.partition_no,p.owner FOR UPDATE OF p
         )
         UPDATE search.discovery_population p
         SET complete=true,position=CASE WHEN $6::text='populating' THEN l.observed_position ELSE p.position END,
           native_complete=(l.owner NOT IN ('accounts','semantic')),
           certified=true,reconcile_position=l.observed_position,native_epoch=l.epoch,
           revision=l.revision,claim_revision=l.claim_revision
         FROM locked l WHERE p.prefix=$1 AND p.generation=$2 AND (p.partition_no,p.owner)=(l.partition_no,l.owner)`,
        [target.prefix, target.generation, target.uuid, target.incarnation, JSON.stringify(proofs), phase],
      ),
    ),
  );
  return {
    observed: batch.observed,
    async save(
      row: Population,
      position: bigint,
      epoch: number | null,
      witness?: { revision: bigint; claimRevision: bigint },
    ) {
      proofs.push({
        partition: row.partition,
        owner: row.owner,
        position: row.position,
        observed_position: position.toString(),
        prior_epoch: row.native_epoch,
        epoch,
        prior_revision: row.revision,
        prior_claim_revision: row.claim_revision,
        revision: witness?.revision.toString() ?? row.revision,
        claim_revision: witness?.claimRevision.toString() ?? row.claim_revision,
      });
      batch.observed(row);
      await batch.checkEmptyPage();
    },
  };
}

function metadataEmptyIndexProbe(search: OpenSearch, target: DiscoveryTarget, batch: readonly Population[]) {
  const candidates = new Set(
    batch.filter((row) => emptyIndexedMetadataCandidate(row) && row.reconcile_position === '0' && row.indexed === '0'),
  );
  if (candidates.size < 2) return undefined;
  const scopes = [...candidates].map((row) =>
    discoveryIndexTerms(
      row.partition,
      row.owner === 'collection' ? 'commerce' : 'content',
      row.owner as DiscoveryMetadataKind,
    ),
  );
  const reads = discoveryPageReadBatch([...candidates], () => discoveryScopesEmpty(search, target, scopes));
  return {
    observed: reads.observed,
    async isEmpty(row: Population) {
      if (!candidates.has(row)) return false;
      reads.observed(row);
      return reads.checkEmptyPage();
    },
  };
}

async function withDiscoveryReplacementLock<T>(pool: Pool, prefix: string, work: (client: PoolClient) => Promise<T>) {
  return withSearchConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      await lockDiscoveryReplacement(client, prefix);
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

async function retireDiscoveryCapability(pool: Pool, target: DiscoveryTarget) {
  const index = discoveryIndexName(target.prefix, target.generation);
  await withDiscoveryReplacementLock(pool, target.prefix, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [index]);
    await client.query(
      `UPDATE search.discovery_generation SET state='retiring' WHERE partition_no=0 AND prefix=$1 AND generation=$2
       AND index_uuid=$3 AND incarnation=$4::uuid AND state NOT IN ('active','retired','quarantined')
       AND NOT EXISTS(SELECT 1 FROM search.discovery_replacement a WHERE (a.prefix,a.generation)=($1,$2))`,
      [target.prefix, target.generation, target.uuid, target.incarnation],
    );
  });
}

/** An allocated owner later omitted as preparing/unavailable retires this generation; it must not loop as unsupported. */
async function retainedMetadataProducer(
  pool: Pool,
  projection: DiscoveryProjection,
  kind: DiscoveryMetadataKind,
): Promise<DiscoveryMetadataProducer | null> {
  const producer = projection.metadataProducers[kind];
  if (producer) return producer;
  await retireDiscoveryCapability(pool, projection.target);
  return null;
}

async function nativePopulationPage(
  pool: Pool,
  target: DiscoveryTarget,
  producer: DiscoveryMetadataProducer,
  partition: number,
  after: Readonly<{ route: number; id: string }> | null,
  continuation: string | null,
) {
  try {
    return await producer.page(partition, after, continuation, 100);
  } catch (error) {
    if (!(error instanceof DiscoveryPopulationCutChangedError)) throw error;
    await retireDiscoveryCapability(pool, target);
    return null;
  }
}

async function restartMetadataReconciliation(pool: Pool, target: DiscoveryTarget, partition: number, kind: string) {
  await withSearchConnection(pool, (client) =>
    client.query(
      `UPDATE search.discovery_population SET certified=false,native_complete=false,after_route=NULL,after_id=NULL,
     continuation=NULL,reconcile_position=NULL,indexed=0 WHERE prefix=$1 AND generation=$2 AND partition_no=$3 AND owner=$4`,
      [target.prefix, target.generation, partition, kind],
    ),
  );
}

export async function discoveryAliasMatches(
  search: OpenSearch,
  target: DiscoveryTarget,
  mode: 'current' | 'historical' = 'current',
): Promise<boolean> {
  let response: { status: number; body: unknown };
  try {
    response = await search.request('GET', `/_alias/${discoveryAlias(target.prefix)}`);
  } catch (error) {
    if (error instanceof OpenSearchError && error.status === 404) return false;
    throw error;
  }
  if (response.status === 404) return false;
  if (response.status !== 200 || !record(response.body))
    throw new SearchUnavailableError('Discovery activation alias is unavailable');
  return (
    Object.keys(response.body).length === 1 &&
    Object.hasOwn(response.body, discoveryIndexName(target.prefix, target.generation)) &&
    (await discoveryPhysicalTargetMatches(search, target, mode))
  );
}

/** Finish only an observed activation of this durable ready target; a lost COMMIT is reread next turn. */
async function completeDiscoveryActivation(
  pool: Pool,
  target: DiscoveryGeneration,
  previous: DiscoveryGeneration | undefined,
  registration?: DiscoveryCandidateRegistration,
  openShardCheckpoint?: OpenDiscoveryShardCheckpoint,
) {
  if (!target.capability || !discoveryCapabilityMatches(target, target.capability, target.capability.witnesses))
    throw new SearchUnavailableError('Discovery activation capability is unavailable');
  return withDiscoveryReplacementLock(pool, target.prefix, async (client) => {
    await requireUnclaimedDiscoveryPublication(client, target.prefix);
    const attempt = await readDiscoveryReplacement(client, target.prefix);
    if (attempt) requireDiscoveryReplacement(attempt, target, previous);
    if (previous) {
      const previousIndex = discoveryIndexName(target.prefix, previous.generation);
      if (attempt) {
        if (!(await tryLockDiscoveryPhysicalWriter(client, previousIndex))) return false;
      } else {
        await client.query(lockDiscoveryGenerationTransaction, [previousIndex]);
      }
    }
    let checkShardCheckpoint;
    if (attempt?.release_head != null && openShardCheckpoint) {
      if (!(await tryLockDiscoveryPhysicalWriter(client, discoveryIndexName(target.prefix, target.generation))))
        return false;
      // Read Engine state before taking the short Privacy and receiver locks.
      checkShardCheckpoint = await openShardCheckpoint(target);
    }
    if (
      attempt &&
      !(await currentDiscoveryReplacementCoverage(
        client,
        target,
        attempt,
        registration,
        'settle',
        checkShardCheckpoint,
      ))
    )
      return false;
    const ready = await client.query<{ state: string }>(
      `SELECT state FROM search.discovery_generation
         WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND index_uuid=$3 AND incarnation=$4::uuid
           AND state IN ('ready','active') AND capability=$5::jsonb FOR UPDATE`,
      [target.prefix, target.generation, target.uuid, target.incarnation, JSON.stringify(target.capability)],
    );
    if (ready.rows[0]?.state === 'active') return true;
    if (ready.rows[0]?.state !== 'ready') throw new SearchUnavailableError('Discovery activation target changed');
    if (attempt) {
      const retired = await client.query(
        `UPDATE search.discovery_generation SET state='retiring'
           WHERE partition_no=0 AND prefix=$1 AND state='active'
             AND (generation,index_uuid,incarnation)=($2,$3,$4::uuid)`,
        [target.prefix, attempt.previous_generation, attempt.previous_uuid, attempt.previous_incarnation],
      );
      if (retired.rowCount !== 1) throw new SearchUnavailableError('Discovery replacement predecessor changed');
    } else {
      await client.query(
        "UPDATE search.discovery_generation SET state='retiring' WHERE partition_no=0 AND prefix=$1 AND state='active' AND generation<>$2",
        [target.prefix, target.generation],
      );
    }
    await client.query(
      `UPDATE search.discovery_generation SET state='active',activated_at=clock_timestamp()
         WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND state='ready'
           AND index_uuid=$3 AND incarnation=$4::uuid`,
      [target.prefix, target.generation, target.uuid, target.incarnation],
    );
    if (attempt) await completeDiscoveryReplacement(client, target.prefix, attempt.attempt);
    return true;
  });
}

export type DiscoveryCut = {
  partition: number;
  position: string;
  revision: string;
  claim_revision: string;
  head: string;
  semantic_position: string;
  semantic_revision: string;
  semantic_claim_revision: string;
  collection_position: string | null;
  collection_epoch: number | null;
  review_position: string | null;
  realm_position: string | null;
  template_position: string | null;
};

export function readDiscoveryCuts(pool: Pool, prefix: string, generation: number, limit?: number) {
  return withSearchConnection(
    pool,
    async (client) =>
      (
        await client.query<DiscoveryCut>(
          `SELECT p.partition_no AS partition,p.reconcile_position::text AS position,p.revision::text,p.claim_revision::text,
          c.position::text AS head,s.reconcile_position::text AS semantic_position,
          s.revision::text AS semantic_revision,s.claim_revision::text AS semantic_claim_revision,
          collection.reconcile_position::text AS collection_position,collection.native_epoch AS collection_epoch,review.reconcile_position::text AS review_position,
          realm.reconcile_position::text AS realm_position,template.reconcile_position::text AS template_position
     FROM search.discovery_population p JOIN core.partition c ON c.partition_no=p.partition_no
     JOIN search.discovery_population s ON s.partition_no=p.partition_no AND s.prefix=p.prefix AND s.generation=p.generation AND s.owner='semantic'
     LEFT JOIN search.discovery_population collection ON collection.partition_no=p.partition_no AND collection.prefix=p.prefix AND collection.generation=p.generation AND collection.owner='collection'
     LEFT JOIN search.discovery_population review ON review.partition_no=p.partition_no AND review.prefix=p.prefix AND review.generation=p.generation AND review.owner='review'
     LEFT JOIN search.discovery_population template ON template.partition_no=p.partition_no AND template.prefix=p.prefix AND template.generation=p.generation AND template.owner='template'
     LEFT JOIN search.discovery_population realm ON realm.partition_no=p.partition_no AND realm.prefix=p.prefix AND realm.generation=p.generation AND realm.owner='realm'
     WHERE p.prefix=$1 AND p.generation=$2 AND p.owner='accounts'
       AND p.complete AND p.certified AND s.complete AND s.certified
       AND (collection.owner IS NULL OR (collection.complete AND collection.certified))
       AND (review.owner IS NULL OR (review.complete AND review.certified))
       AND (realm.owner IS NULL OR (realm.complete AND realm.certified))
       AND (template.owner IS NULL OR (template.complete AND template.certified))
     ORDER BY (p.reconcile_position IS DISTINCT FROM c.position OR s.reconcile_position IS DISTINCT FROM c.position
       OR coalesce(collection.reconcile_position<>c.position,false) OR coalesce(review.reconcile_position<>c.position,false)
       OR coalesce(realm.reconcile_position<>c.position,false) OR coalesce(template.reconcile_position<>c.position,false)) DESC,
              p.partition_no LIMIT $3`,
          [prefix, generation, limit ?? null],
        )
      ).rows,
  );
}

type MaintenanceObservation = {
  positions: Partial<Record<DiscoveryMetadataKind, bigint>>;
  witnessCurrent: boolean;
  refusal?: { kind: DiscoveryMetadataKind; error: unknown };
};

async function checkMetadataCuts(
  pool: Pool,
  chunk: readonly DiscoveryCut[],
  metadataProducers: DiscoveryMetadataProducers,
  requiredKinds: readonly string[],
  trace?: DiscoveryFinalizationTrace,
  maintenance?: ReadonlyMap<DiscoveryCut, MaintenanceObservation>,
) {
  const collection = metadataProducers.collection;
  const readStamps = requiredKinds.includes('collection') ? collection?.readEmptyStamps?.bind(collection) : undefined;
  const review = metadataProducers.review;
  const realm = metadataProducers.realm;
  const template = metadataProducers.template;
  let wide:
    | {
        collection: Awaited<ReturnType<NonNullable<DiscoveryMetadataProducer['readEmptyStamps']>>>;
        review: ReadonlyMap<number, bigint>;
        realm: ReadonlyMap<number, bigint>;
        template: ReadonlyMap<number, bigint>;
      }
    | undefined;
  if (
    chunk.length > DISCOVERY_CERTIFICATION_CONCURRENCY &&
    chunk.length <= DISCOVERY_CUT_BATCH_SIZE &&
    readStamps &&
    review?.readEmptyPositions &&
    realm?.readEmptyPositions &&
    template?.readEmptyPositions &&
    requiredKinds.includes('template') &&
    requiredKinds.includes('review') &&
    requiredKinds.includes('realm')
  ) {
    const homes = chunk.map(({ partition }) => partition);
    const first = homes[0]!;
    const observe = <T>(kind: string, read: () => Promise<T>) =>
      searchTurnCall(() => (trace ? trace.read(kind, first, homes.length, read) : read()));
    const [collections, reviews, realms, templates] = await Promise.allSettled([
      observe('collection-batch', () => readStamps(homes)),
      observe('review-batch', () => review.readEmptyPositions!(homes)),
      observe('realm-batch', () => realm.readEmptyPositions!(homes)),
      observe('template-batch', () => template.readEmptyPositions!(homes)),
    ]);
    if (
      collections.status === 'fulfilled' &&
      collections.value.size === homes.length &&
      reviews.status === 'fulfilled' &&
      realms.status === 'fulfilled' &&
      templates.status === 'fulfilled'
    )
      wide = { collection: collections.value, review: reviews.value, realm: realms.value, template: templates.value };
    else searchTurns.getStore()?.check();
  }
  return mapBounded(
    chunk,
    Math.min(DISCOVERY_CERTIFICATION_CONCURRENCY, Math.max(1, (pool.options.max ?? 10) - 1)),
    (batch) => {
      const positions = new Map(
        (['review', 'realm', 'template'] as const).flatMap((kind) => {
          const read = metadataProducers[kind]?.readEmptyPositions;
          if (wide || !requiredKinds.includes(kind) || !read) return [];
          const observe = (homes: readonly number[]) =>
            trace ? trace.read(`${kind}-batch`, homes[0]!, homes.length, () => read(homes)) : read(homes);
          return [[kind, emptyPositionBatch(batch, observe)] as const];
        }),
      );
      const homes = batch.map((row) => row.partition);
      let stamps: ReturnType<NonNullable<DiscoveryMetadataProducer['readEmptyStamps']>> | undefined;
      const collectionStamp = async (partition: number) => {
        const read = () => readStamps!(homes);
        stamps ??= wide
          ? Promise.resolve(wide.collection)
          : trace
            ? trace.read('collection-batch', homes[0]!, homes.length, read)
            : read();
        const result = await stamps;
        const stamp = result.get(partition);
        if (
          result.size !== (wide ? chunk.length : homes.length) ||
          !stamp ||
          !Number.isSafeInteger(stamp.epoch) ||
          typeof stamp.position !== 'bigint'
        )
          throw new SearchUnavailableError('Discovery Collection stamps are incomplete');
        return stamp;
      };
      return (row) =>
        searchTurnCall(async () => {
          const metadataPositions = {
            collection: row.collection_position,
            review: row.review_position,
            realm: row.realm_position,
            template: row.template_position,
          };
          const candidate = maintenance?.get(row);
          const head = BigInt(row.head);
          let mismatch: { state: 'metadata'; partition: number; kind: DiscoveryMetadataKind } | undefined;
          for (const kind of SECOND_SCOPE_PUBLIC_METADATA_KINDS) {
            if (!requiredKinds.includes(kind)) continue;
            let observation: { position: bigint; epoch?: number };
            try {
              const positionBatch = kind === 'collection' ? undefined : positions.get(kind);
              if (kind === 'collection' && readStamps) observation = await collectionStamp(row.partition);
              else if (kind !== 'collection' && (wide || positionBatch)) {
                const position = wide ? wide[kind].get(row.partition) : await positionBatch!.position(row);
                if (position === undefined)
                  return mismatch ?? { state: 'metadata' as const, partition: row.partition, kind };
                observation = { position };
              } else {
                const read = () => metadataProducers[kind]!.read(row.partition, []);
                observation = trace ? await trace.read(kind, row.partition, 1, read) : await read();
              }
            } catch (error) {
              if (!candidate || !mismatch) throw error;
              // Reopen the already observed mismatches before propagating this sibling's refusal.
              candidate.refusal = { kind, error };
              return mismatch;
            }
            trace?.observe(row, kind, observation.position);
            if (kind === 'collection') trace?.observe(row, 'collectionEpoch', observation.epoch);
            if (kind === 'collection' && row.collection_epoch !== null && observation.epoch !== row.collection_epoch)
              return { state: 'retire' as const, partition: row.partition, kind };
            // This read can land beyond the shared head captured before the
            // owner probes. Re-observe that head before comparing certificates.
            if (observation.position > head) return { state: 'moving' as const, partition: row.partition };
            if (candidate) candidate.positions[kind] = observation.position;
            if (metadataPositions[kind] !== observation.position.toString())
              mismatch ??= { state: 'metadata', partition: row.partition, kind };
            if (mismatch && (!candidate || observation.position.toString() !== row.head)) return mismatch;
          }
          return mismatch ?? { state: 'current' as const };
        }).finally(() => {
          for (const batch of positions.values()) batch.observed(row);
        });
    },
  );
}

// A batch checks native observations only. Generation activation requires the complete inventory below.
export async function checkDiscoveryCutBatch(
  pool: Pool,
  chunk: readonly DiscoveryCut[],
  metadataProducers: DiscoveryMetadataProducers,
  requiredKinds: readonly string[],
  trace?: DiscoveryFinalizationTrace,
  maintenance?: ReadonlyMap<DiscoveryCut, MaintenanceObservation>,
) {
  const partitions = chunk.map(({ partition }) => partition);
  const readWitness = () => readAccountDiscoveryWitness(pool, partitions);
  const witnesses = await searchTurnCall(() =>
    trace ? trace.read('account-witness', partitions[0]!, partitions.length, readWitness) : readWitness(),
  );
  const metadata = await checkMetadataCuts(pool, chunk, metadataProducers, requiredKinds, trace, maintenance);
  return metadata.map((check, index) => {
    if (check.state === 'retire' || check.state === 'moving') return check;
    const row = chunk[index]!;
    const witness = witnesses.get(row.partition);
    trace?.observe(row, 'witnessEpoch', witness?.epoch);
    trace?.observe(row, 'revision', witness?.revision);
    trace?.observe(row, 'claimRevision', witness?.claimRevision);
    const semanticWitnessChanged =
      witness?.revision !== BigInt(row.semantic_revision) ||
      witness.claimRevision !== BigInt(row.semantic_claim_revision);
    const changed = {
      accountPosition: row.position !== row.head,
      semanticPosition: row.semantic_position !== row.head,
      accountRevision: witness?.revision !== BigInt(row.revision),
      claimRevision: witness?.claimRevision !== BigInt(row.claim_revision),
      ...(semanticWitnessChanged && { semanticWitness: true }),
    };
    const candidate = maintenance?.get(row);
    if (candidate)
      candidate.witnessCurrent =
        witness?.epoch === row.collection_epoch &&
        !changed.accountRevision &&
        !changed.claimRevision &&
        !semanticWitnessChanged;
    const coreChanged = Object.values(changed).some(Boolean);
    // Carry the independent core observation even when a metadata owner rejected this home first.
    if (check.state === 'metadata') return { ...check, ...(coreChanged && { changed }) };
    if (!coreChanged) return check;
    return { state: 'native' as const, partition: row.partition, changed };
  });
}

function staleFrontier(row: DiscoveryCut, owner: Population['owner']) {
  const positions = {
    accounts: row.position,
    semantic: row.semantic_position,
    collection: row.collection_position,
    review: row.review_position,
    realm: row.realm_position,
    template: row.template_position,
  };
  return {
    partition: row.partition,
    owner,
    head: row.head,
    position: positions[owner],
    ...(owner === 'accounts' && { revision: row.revision, claim_revision: row.claim_revision }),
    ...(owner === 'semantic' && { revision: row.semantic_revision, claim_revision: row.semantic_claim_revision }),
    ...(owner === 'collection' && { epoch: row.collection_epoch }),
  };
}

async function reopenDiscoveryFrontiers(
  pool: Pool,
  target: DiscoveryTarget,
  stale: readonly ReturnType<typeof staleFrontier>[],
) {
  let reopened = 0;
  for (let offset = 0; offset < stale.length; offset += DISCOVERY_CUT_BATCH_SIZE) {
    const batch = stale.slice(offset, offset + DISCOVERY_CUT_BATCH_SIZE);
    reopened += await withSearchConnection(pool, async (client) => {
      // Another turn may have repaired a certified row since this cut was read.
      const result = await client.query<{ reopened: number }>(
        `WITH bound AS MATERIALIZED (
           SELECT generation FROM search.discovery_generation
           WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND index_uuid=$3 AND incarnation=$4::uuid
             AND state IN ('ready','reconciling') FOR UPDATE
         ), reopened AS (
           UPDATE search.discovery_population p SET certified=false,after_route=NULL,after_id=NULL,
             reconcile_position=NULL,indexed=0,
             native_complete=CASE WHEN p.owner IN ('accounts','semantic') THEN p.native_complete ELSE false END,
             continuation=CASE WHEN p.owner IN ('accounts','semantic') THEN p.continuation ELSE NULL END
           FROM bound,jsonb_to_recordset($5::jsonb)
             AS stale(partition integer,owner text,head bigint,position bigint,revision bigint,claim_revision bigint,epoch integer)
           JOIN core.partition h ON h.partition_no=stale.partition AND h.position=stale.head
           WHERE p.prefix=$1 AND p.generation=bound.generation AND p.partition_no=stale.partition
             AND p.owner=stale.owner AND p.certified AND p.reconcile_position IS NOT DISTINCT FROM stale.position
             AND (stale.revision IS NULL OR (p.revision,p.claim_revision)=(stale.revision,stale.claim_revision))
             AND (p.owner<>'collection' OR p.native_epoch IS NOT DISTINCT FROM stale.epoch)
           RETURNING 1
         ), restart AS (
           UPDATE search.discovery_generation g SET state='reconciling' FROM bound
           WHERE g.partition_no=0 AND g.prefix=$1 AND g.generation=bound.generation AND g.state='ready'
             AND EXISTS (SELECT 1 FROM reopened)
         )
         SELECT count(*)::int AS reopened FROM reopened`,
        [target.prefix, target.generation, target.uuid, target.incarnation, JSON.stringify(batch)],
      );
      return result.rows[0]!.reopened;
    });
  }
  return reopened;
}

async function recheckDiscoveryCutBatch(
  pool: Pool,
  target: DiscoveryTarget,
  chunk: readonly DiscoveryCut[],
  metadataProducers: DiscoveryMetadataProducers,
  requiredKinds: readonly string[],
  trace?: DiscoveryFinalizationTrace,
  candidates: readonly DiscoveryCut[] = [],
) {
  const maintenance = new Map<DiscoveryCut, MaintenanceObservation>(
    candidates.map((row) => [row, { positions: {}, witnessCurrent: false }]),
  );
  const checks = await checkDiscoveryCutBatch(pool, chunk, metadataProducers, requiredKinds, trace, maintenance);
  const retired = checks.find((check) => check.state === 'retire');
  if (retired) {
    trace?.step('retire-epoch');
    await retireDiscoveryCapability(pool, target);
    trace?.report({ outcome: 'native-epoch-changed', partition: retired.partition, kind: retired.kind });
    return { state: 'retiring' as const };
  }
  const observed = candidates.filter((row) => {
    const observation = maintenance.get(row)!;
    return (
      observation.witnessCurrent &&
      SECOND_SCOPE_PUBLIC_METADATA_KINDS.every((kind) => observation.positions[kind]?.toString() === row.head)
    );
  });
  let waitingForReplay = checks.some((check) => check.state === 'moving');
  if (observed.length) {
    const proved = new Set<number>();
    const homesPerWrite = Math.floor(DISCOVERY_CUT_BATCH_SIZE / (2 + SECOND_SCOPE_PUBLIC_METADATA_KINDS.length));
    for (let offset = 0; offset < observed.length; offset += homesPerWrite) {
      const batch = observed.slice(offset, offset + homesPerWrite);
      for (const { partition, advanced } of await withSearchConnection(pool, (client) =>
        advanceMaintenanceCuts(client, target, batch),
      )) {
        proved.add(partition);
        if (!advanced) waitingForReplay = true;
      }
    }
    for (const [index, row] of chunk.entries()) {
      if (proved.has(row.partition)) checks[index] = { state: 'current' };
    }
  }
  const stale: ReturnType<typeof staleFrontier>[] = [];
  for (const [index, check] of checks.entries()) {
    const row = chunk[index]!;
    if (check.state === 'metadata') stale.push(staleFrontier(row, check.kind));
    if (!('changed' in check) || !check.changed) continue;
    const { accountPosition, semanticPosition, accountRevision, claimRevision } = check.changed;
    if (accountPosition || accountRevision || claimRevision) stale.push(staleFrontier(row, 'accounts'));
    if (semanticPosition || check.changed.semanticWitness) stale.push(staleFrontier(row, 'semantic'));
  }
  if (stale.length) {
    trace?.step('restart-frontiers');
    const rejected = trace?.rejectedCuts(
      pool,
      chunk.filter((_, index) => checks[index]!.state === 'metadata'),
    );
    if (rejected) await rejected('before-reopen');
    try {
      const initial = await reopenDiscoveryFrontiers(pool, target, stale);
      // The first mismatch skips later metadata owners. Check only the skipped reads in the rejected homes.
      // Persist each owner's proven mismatches before another owner can refuse its observation.
      let additionalMetadataFrontiers = 0;
      const kinds = SECOND_SCOPE_PUBLIC_METADATA_KINDS.filter((kind) => requiredKinds.includes(kind));
      for (const [index, kind] of kinds.entries()) {
        const earlier = kinds.slice(0, index);
        const remaining = chunk.filter((_, row) => {
          const check = checks[row]!;
          return check.state === 'metadata' && earlier.includes(check.kind);
        });
        if (!remaining.length) continue;
        const changed: ReturnType<typeof staleFrontier>[] = [];
        const unread = remaining.filter((row) => {
          const observation = maintenance.get(row);
          if (observation?.refusal?.kind === kind) throw observation.refusal.error;
          const position = observation?.positions[kind];
          if (position === undefined) return true;
          const frontier = staleFrontier(row, kind);
          if (position.toString() !== frontier.position) changed.push(frontier);
          return false;
        });
        if (unread.length) {
          const siblings = await checkMetadataCuts(pool, unread, metadataProducers, [kind], trace);
          siblings.forEach((check, index) => {
            if (check.state === 'metadata') changed.push(staleFrontier(unread[index]!, check.kind));
          });
        }
        additionalMetadataFrontiers += await reopenDiscoveryFrontiers(pool, target, changed);
        stale.push(...changed);
      }
      trace?.report({
        outcome: 'cuts-changed',
        first: { partition: stale[0]!.partition, owner: stale[0]!.owner },
        frontiers: initial + additionalMetadataFrontiers,
        additionalMetadataFrontiers,
      });
      return {
        state: 'changed' as const,
        repairPartitions:
          initial + additionalMetadataFrontiers === stale.length && stale.length <= DISCOVERY_POPULATIONS_PER_ADVANCE
            ? [...new Set(stale.map((row) => row.partition))]
            : undefined,
      };
    } finally {
      if (rejected) await rejected('after-reopen');
    }
  }
  return waitingForReplay ? { state: 'waiting-for-replay' as const } : { state: 'current' as const };
}

type AdvanceDiscoveryOptions = SearchTurnContext & {
  provisionBookRank?: true;
  primaryShards?: number;
  pool: Pool;
  search: OpenSearch;
  prefix: string;
  registry: DiscoveryRegistry;
  listing: SubjectListingSource;
  requiredKinds?: readonly string[];
  metadataProducers?: DiscoveryMetadataProducers;
  capabilityWitnesses?: DiscoveryCapabilityWitnesses;
  activeCoverage?: ReturnType<typeof createDiscoveryActiveCoverage>;
  enqueueShardRepair?: (job: PublicFilterConsumerJob, deadline: number) => Promise<void>;
  resolveDefaultHomeRegistration?: (
    target: DiscoveryTarget,
    registry: DiscoveryRegistry,
    deadline: number,
  ) => Promise<DiscoveryCandidateRegistration | undefined>;
  readBookCandidateCoverage?: (target: DiscoveryTarget, deadline: number) => Promise<BookCandidateCoverage | undefined>;
  publishBookView?: (target: DiscoveryTarget, deadline: number) => Promise<boolean>;
};

function readActiveCoverage(pool: Pool, active: DiscoveryGeneration, requiredKinds: readonly string[]) {
  return withSearchConnection(pool, async (client) => {
    const coverage = await client.query<{ owner: string; complete: boolean; partitions: string }>(
      `SELECT owner,bool_and(complete AND certified) AS complete,count(*)::text AS partitions
       FROM search.discovery_population WHERE prefix=$1 AND generation=$2 AND owner=ANY($3::text[]) GROUP BY owner`,
      [active.prefix, active.generation, requiredKinds],
    );
    const byOwner = new Map(coverage.rows.map((row) => [row.owner, row]));
    return requiredKinds.every((kind) => {
      const owner = byOwner.get(kind);
      return owner?.complete === true && Number(owner.partitions) === PARTITIONS;
    });
  });
}

/** The runner owns one inventory proof for its active target. Certification can
 * reopen immediately, so every turn still checks the pending indexes. */
export function createDiscoveryActiveCoverage(pool: Pool, now = () => performance.now()) {
  let inventory: { key: string; through: number } | undefined;
  return async (target: DiscoveryGeneration, kinds: readonly string[]) => {
    const key = JSON.stringify([target.prefix, target.generation, target.incarnation, target.uuid, [...kinds].sort()]);
    if (inventory?.key !== key || now() >= inventory.through) {
      // Allocation inserts all homes atomically. Whole-generation retirement
      // removes them. Periodically recheck membership on the installed data.
      const complete = await readActiveCoverage(pool, target, kinds);
      inventory = complete ? { key, through: now() + 30_000 } : undefined;
      return complete;
    }
    const ready = await withSearchConnection(pool, async (client) => {
      const { rows } = await client.query<{ ready: boolean }>(
        `SELECT NOT EXISTS (
           SELECT 1 FROM search.discovery_population
           WHERE prefix=$1 AND generation=$2 AND owner=ANY($3::text[]) AND NOT complete
         ) AND NOT EXISTS (
           SELECT 1 FROM search.discovery_population
           WHERE prefix=$1 AND generation=$2 AND owner=ANY($3::text[]) AND NOT certified
         ) AS ready`,
        [target.prefix, target.generation, kinds],
      );
      return rows[0]?.ready === true;
    });
    if (!ready) inventory = undefined;
    return ready;
  };
}

/** One bounded maintenance step; failed external work leaves its actual frontier replayable. */
export async function advanceDiscovery(options: AdvanceDiscoveryOptions) {
  const context = options.deadline === undefined && options.signal === undefined ? undefined : options;
  let trace: DiscoveryFinalizationTrace | undefined;
  try {
    return await withSearchTurn(context, (turn) => {
      if (process.env.REZICS_MIXED_HOME_TIMING === '1')
        trace = discoveryFinalizationTrace(options.prefix, turn.deadline);
      return advanceDiscoveryTurn({ ...options, deadline: turn.deadline, search: turn.search(options.search) }, trace);
    });
  } catch (error) {
    trace?.report({ outcome: 'error', error: discoveryFailureObservation(error) });
    throw error;
  }
}

async function advanceDiscoveryTurn(
  options: AdvanceDiscoveryOptions,
  trace?: DiscoveryFinalizationTrace,
): Promise<void | 'waiting-for-review-invalidation' | 'waiting-for-replay'> {
  const { pool, search, prefix, registry } = options;
  const resolveHomeRegistration = async (target: DiscoveryGeneration) => {
    const deadline = Date.now() + 250;
    if (!options.resolveDefaultHomeRegistration || (options.deadline ?? Infinity) <= deadline + 1000) return;
    trace?.step('default-home-coverage');
    try {
      return await options.resolveDefaultHomeRegistration(target, registry, deadline);
    } catch {
      return undefined;
    }
  };
  const observeBookCandidate = async (target: DiscoveryGeneration) => {
    const deadline = Date.now() + 1_000;
    if (!trace || !options.readBookCandidateCoverage || (options.deadline ?? Infinity) <= deadline + 1_000) return;
    trace.step('book-candidate-coverage');
    try {
      const result = await options.readBookCandidateCoverage(target, deadline);
      trace.report({ outcome: 'book-candidate-coverage', bookCoverage: result?.status ?? 'unavailable' });
    } catch {
      trace.report({ outcome: 'book-candidate-coverage', bookCoverage: 'unavailable' });
    }
  };
  const retainBookPredecessor = async (previous: DiscoveryGeneration | undefined) => {
    if (!previous || !options.publishBookView) return;
    const deadline = Math.min(Date.now() + 3_000, (options.deadline ?? Infinity) - 1_000);
    if (deadline <= Date.now()) return;
    trace?.step('book-predecessor');
    await options.publishBookView(previous, deadline);
  };
  let shardReplay: PublicFilterConsumerJob | undefined;
  const enqueueShardRepair = options.enqueueShardRepair;
  const openShardCheckpoint: OpenDiscoveryShardCheckpoint | undefined = enqueueShardRepair
    ? async (target) => {
        const observed = await observeDiscoveryShardCheckpoint(search, target);
        return (proof, named) => {
          const checked = checkDiscoveryShardCheckpoint(target, proof, named, observed);
          shardReplay = checked.repair;
          return checked.current;
        };
      }
    : undefined;
  const queueShardReplay = async () => {
    if (!shardReplay || !enqueueShardRepair) return false;
    await enqueueShardRepair(shardReplay, deadlineFor(30_000));
    return true;
  };
  const metadataProducers = searchTurnMetadataProducers(options.metadataProducers ?? {}, 'population');
  const requiredKinds = options.requiredKinds ?? Object.keys(metadataProducers);
  const witnesses = options.capabilityWitnesses ?? (await discoveryCapabilityWitnesses(metadataProducers));
  const producerKinds = ['account', 'subject'];
  for (const kind of SECOND_SCOPE_PUBLIC_METADATA_KINDS) {
    const producer = metadataProducers[kind];
    if (producer) producerKinds.push(kind);
  }
  assertDiscoveryProducerCoverage(discoveryProducerRegistrations(registry), requiredKinds, producerKinds);
  let generations = await discoveryGenerations(pool, prefix);
  const kinds = registry.entries.map(({ kind }) => kind).sort();
  const active = generations.find((row) => row.state === 'active');
  for (const ready of generations) {
    if (ready.state !== 'ready') continue;
    trace?.start(ready.generation, 'recover-alias');
    if (await discoveryAliasMatches(search, ready, 'historical')) {
      if (trace) await observeBookCandidate(ready);
      await retainBookPredecessor(active);
      // A lost alias reply retains the same physical pair, including while a new owner cut prepares.
      trace?.step('recover-active-cas');
      if (!(await completeDiscoveryActivation(pool, ready, active, undefined, openShardCheckpoint))) {
        if (await queueShardReplay()) return 'waiting-for-replay';
        const registration = await resolveHomeRegistration(ready);
        if (
          !registration ||
          !(await completeDiscoveryActivation(pool, ready, active, registration, openShardCheckpoint))
        ) {
          await queueShardReplay();
          return 'waiting-for-replay';
        }
      }
      trace?.report({ outcome: 'active' });
      return;
    }
    trace?.report({ outcome: 'alias-not-published' });
    trace?.step('select-target');
  }
  const activePhysicalTargetMatches = active ? await discoveryPhysicalTargetMatches(search, active) : true;
  let activeCoverageComplete =
    !active || (activePhysicalTargetMatches && discoveryCapabilityMatches(active, active.capability, witnesses));
  if (active && activeCoverageComplete && requiredKinds.length > 0) {
    activeCoverageComplete = await (options.activeCoverage
      ? options.activeCoverage(active, requiredKinds)
      : readActiveCoverage(pool, active, requiredKinds));
  }
  let removedCandidate = false;
  for (const candidate of generations) {
    if (['active', 'retiring', 'retired', 'quarantined'].includes(candidate.state)) continue;
    const index = discoveryIndexName(prefix, candidate.generation);
    const physical = await readDiscoveryPhysicalIdentity(search, index);
    const matches =
      physical !== null &&
      physical.incarnation === candidate.incarnation &&
      (candidate.uuid === null || candidate.uuid === physical.uuid);
    if (matches && physical.calendarFormat === LEGACY_CALENDAR_INDEX_FORMAT) {
      // Preserve population and replay state with its exact physical copy.
      // Only retiring rows enter the deletion supervisor.
      trace?.start(candidate.generation, 'quarantine-calendar-format');
      await withDiscoveryReplacementLock(pool, prefix, (client) =>
        client.query(
          `UPDATE search.discovery_generation SET state='quarantined'
           WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND incarnation=$3::uuid
             AND index_uuid IS NOT DISTINCT FROM $4 AND state=$5
             AND NOT EXISTS(SELECT 1 FROM search.discovery_replacement a WHERE (a.prefix,a.generation)=($1,$2))`,
          [prefix, candidate.generation, candidate.incarnation, candidate.uuid, candidate.state],
        ),
      );
      trace?.report({ outcome: 'calendar-format-changed' });
      removedCandidate = true;
    } else if (candidate.uuid && !matches) {
      trace?.start(candidate.generation, 'retire-physical-target');
      await retireDiscoveryCapability(pool, candidate);
      trace?.report({ outcome: 'physical-target-changed' });
      removedCandidate = true;
    }
  }
  if (removedCandidate) return;
  if (
    generations.length === 0 ||
    generations.every((row) => ['retiring', 'quarantined'].includes(row.state)) ||
    (generations.every((row) => ['active', 'retiring', 'quarantined'].includes(row.state)) &&
      generations.some(
        (row) => row.state === 'active' && (!isDeepStrictEqual(row.kinds, kinds) || !activeCoverageComplete),
      ))
  ) {
    // Let the runner drain abandoned physical targets before consuming another live slot.
    if (generations.length >= MAX_SUBJECT_GENERATIONS) return;
    await allocateDiscovery(pool, prefix, registry, requiredKinds, producerKinds);
    generations = await discoveryGenerations(pool, prefix);
  }
  const target = generations.find((row) => !['active', 'retiring', 'quarantined'].includes(row.state));
  if (!target) return;
  if (!isDeepStrictEqual(target.kinds, registry.entries.map(({ kind }) => kind).sort()))
    throw new Error('Discovery registry changed during population');
  const index = discoveryIndexName(prefix, target.generation);
  if (target.state === 'allocated') {
    const birth = options.provisionBookRank
      ? await prepareDiscoveryRankBirth(pool, target, options.deadline ?? Infinity)
      : undefined;
    let allocationFailure: unknown;
    try {
      await createDiscoveryIndex(
        search,
        prefix,
        target.generation,
        target.incarnation,
        options.provisionBookRank,
        birth?.attempt,
        options.primaryShards,
      );
    } catch (error) {
      allocationFailure = error;
    }
    // A lost allocation response is recovered from one exact physical observation. Expiry leaves
    // the durable allocated row for a later turn; it cannot bind an unobserved UUID or incarnation.
    const physical = await readDiscoveryPhysicalIdentity(
      search,
      index,
      undefined,
      birth ? { servingCopies: true, bookRankBirth: true } : undefined,
    );
    if (!physical || physical.incarnation !== target.incarnation || physical.calendarFormat !== CALENDAR_INDEX_FORMAT)
      throw allocationFailure ?? new SearchUnavailableError('Discovery allocation identity is unavailable');
    const uuid = physical.uuid;
    const witness =
      birth && physical.bookRankBirth === birth.attempt && physical.oneServingCopy
        ? await observeEmptyDiscoveryPrimary(search, index, uuid)
        : undefined;
    const advance = [
      prefix,
      target.generation,
      uuid,
      JSON.stringify({ physicalTarget: index, uuid, incarnation: target.incarnation, witnesses }),
      target.incarnation,
    ];
    await withSearchConnection(pool, (client) =>
      birth && witness
        ? client.query(advanceDiscoveryAllocationWithBirth, [...advance, birth.attempt, witness])
        : client.query(advanceDiscoveryAllocation, advance),
    );
    return;
  }
  if (!discoveryCapabilityMatches(target, target.capability, witnesses)) {
    trace?.start(target.generation, 'retire-capability');
    await retireDiscoveryCapability(pool, target);
    trace?.report({ outcome: 'capability-changed' });
    return;
  }
  const advancePopulation = async (phase: 'populating' | 'reconciling', partitions?: readonly number[]) => {
    const review = metadataProducers.review;
    const readInvalidation = review?.populationInvalidationPending?.bind(review);
    let reviewInvalidationPending = readInvalidation ? await searchTurnCall(readInvalidation) : false;
    const pending = phase === 'populating' ? 'NOT complete' : 'NOT certified';
    // Each owner can prove up to 100 empty homes. Unproved rows keep the ordinary per-turn budget.
    const populations = await withSearchConnection(
      pool,
      async (client) =>
        (
          await client.query<Population>(
            `SELECT partition_no AS partition,owner,after_route,after_id::text,continuation #>> '{}' AS continuation,position::text,
               revision::text,claim_revision::text,indexed::text,census::text,reconcile_position::text,native_complete,native_epoch
             FROM (
               SELECT p.*,dense_rank() OVER (ORDER BY partition_no) AS home_rank
               FROM search.discovery_population p
               WHERE prefix=$1 AND generation=$2 AND ${pending}
                 AND ($5::int[] IS NULL OR partition_no=ANY($5))
                 AND ($4::boolean=false OR owner<>'review')
             ) pending_homes
             WHERE home_rank<=$3::integer ORDER BY partition_no,owner`,
            [prefix, target.generation, DISCOVERY_CUT_BATCH_SIZE, reviewInvalidationPending, partitions ?? null],
          )
        ).rows,
    );
    if (populations.length > 0) {
      const projection = createDiscoveryProjection({
        ...options,
        target,
        metadataProducers: populationPageProducers(metadataProducers, populations),
        ...(phase === 'populating' && { population: true as const }),
      });
      let retiring: Promise<void> | undefined;
      let deferredReview: DiscoveryProducerCoverageError | undefined;
      const checkCapability = discoveryPageCapabilityCheck(pool, target, metadataProducers);
      const candidates = reviewInvalidationPending
        ? populations.filter(({ owner }) => owner !== 'review')
        : populations;
      let settled: ReadonlySet<Population>;
      try {
        if (phase === 'populating') {
          // The receiver was registered before allocation. Only the cold candidate
          // can settle untouched raw and physical absence before ordinary replay.
          const certified = active
            ? new Set<Population>()
            : await certifyEmptyDiscoveryFrontiers(pool, search, projection, candidates, checkCapability, phase);
          const populated = await populateEmptyDiscoveryFrontiers(
            pool,
            projection,
            candidates.filter((row) => !certified.has(row)),
            checkCapability,
          );
          settled = new Set([...certified, ...populated]);
        } else {
          settled = await certifyEmptyDiscoveryFrontiers(pool, search, projection, candidates, checkCapability, phase);
        }
      } catch (error) {
        if (!(error instanceof DiscoveryPhysicalTargetChangedError)) throw error;
        await retireDiscoveryCapability(pool, target);
        return 'retiring';
      }
      // Do not start another wave near the maintenance deadline. Each drained wave
      // owns a durable checkpoint and the supervisor can resume the next one.
      const yieldAt = Math.min(Date.now() + SEARCH_TURN_MS / 2, (options.deadline ?? Infinity) - 1_000);
      const results = await mapBounded(
        populations.filter((row) => !settled.has(row)).slice(0, DISCOVERY_POPULATIONS_PER_ADVANCE),
        Math.min(DISCOVERY_POPULATION_CONCURRENCY, Math.max(1, (pool.options.max ?? 10) - 1)),
        (batch) => {
          const reads = phase === 'populating' ? discoveryPageReadBatch(batch, checkCapability) : undefined;
          const checkpoints = reads ? populationCheckpointBatch(pool, target, batch) : undefined;
          const indexedReads =
            phase === 'reconciling'
              ? discoveryPageReadBatch(batch.filter(emptyIndexedMetadataCandidate), () =>
                  withDiscoveryTarget(pool, search, target, async () => {}),
                )
              : undefined;
          const emptyIndexProbe = phase === 'reconciling' ? metadataEmptyIndexProbe(search, target, batch) : undefined;
          const coreRows = reads ? [] : batch.filter((row) => row.owner === 'accounts' || row.owner === 'semantic');
          const guardedEmptyProbe =
            phase === 'reconciling' ? reconciliationEmptyIndexProbe(pool, search, target, coreRows, batch) : undefined;
          const coreReads = coreReconciliationBatch(pool, registry, coreRows);
          return async (population) => {
            try {
              if (population.owner === 'review' && reviewInvalidationPending) return false;
              return await searchTurnCall(() =>
                reads && checkpoints
                  ? populationPage(pool, projection, population, checkCapability, reads, checkpoints)
                  : reconcileDiscoveryPage(
                      pool,
                      search,
                      projection,
                      population,
                      checkCapability,
                      indexedReads,
                      emptyIndexProbe,
                      guardedEmptyProbe,
                      coreReads,
                    ),
              );
            } catch (error) {
              if (population.owner === 'review' && error instanceof DiscoveryReviewFrontierError) {
                // A fresh read has no accepted result. Its durable frontier remains selected for the next turn.
                deferredReview ??= error;
                return false;
              }
              if (population.owner === 'review' && error instanceof DiscoveryReviewInvalidationPendingError) {
                deferredReview ??= error;
                // The fence can open after selection. Later waves defer Review, and the next turn reads Content again.
                reviewInvalidationPending = true;
                return false;
              }
              // Exact external versions cannot overwrite a different body. Rebuild the
              // candidate on a fresh allocation, leaving any active predecessor alone.
              if (
                !(error instanceof DiscoveryPhysicalTargetChangedError) &&
                !(error instanceof DiscoveryVersionCollision)
              )
                throw error;
              retiring ??= retireDiscoveryCapability(pool, target);
              await retiring;
              return true;
            } finally {
              reads?.observed(population);
              checkpoints?.observed(population);
              indexedReads?.observed(population);
              emptyIndexProbe?.observed(population);
              guardedEmptyProbe?.observed(population);
              coreReads?.observed(population);
            }
          };
        },
        (retired) => retired || Date.now() >= yieldAt,
      );
      if (results.includes(true)) return 'retiring';
      if (deferredReview) throw deferredReview;
      return 'advanced';
    }
    // A filtered selection cannot certify exhaustion. Keep the held Review frontier intact.
    if (
      reviewInvalidationPending &&
      (await withSearchConnection(
        pool,
        async (client) =>
          (
            await client.query(
              `SELECT 1 FROM search.discovery_population
         WHERE prefix=$1 AND generation=$2 AND owner='review' AND ${pending}
           AND ($3::int[] IS NULL OR partition_no=ANY($3)) LIMIT 1`,
              [prefix, target.generation, partitions ?? null],
            )
          ).rowCount === 1,
      ))
    )
      return 'waiting-for-review-invalidation';
    return 'complete';
  };
  if (target.state === 'populating' || target.state === 'reconciling') {
    const progress = await advancePopulation(target.state);
    if (progress === 'waiting-for-review-invalidation') return progress;
    if (progress !== 'complete') return;
  }
  if (target.state === 'populating') {
    await withSearchConnection(pool, (client) =>
      client.query(
        "UPDATE search.discovery_generation SET state='replaying' WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND state='populating'",
        [prefix, target.generation],
      ),
    );
    return;
  }
  trace?.start(target.generation, 'replay-freshness');
  const replayCurrent = async () => {
    const replay = await withSearchConnection(pool, (client) =>
      freshness.run(client, { consumer: discoveryConsumer(prefix, target.generation) }),
    );
    if (!replay || (replay.behind > 0 && replay.oldest === null))
      throw new SearchUnavailableError('Discovery replay freshness is unavailable');
    if (replay.behind > 0) trace?.report({ outcome: 'replay-behind', behind: replay.behind });
    return replay.behind === 0;
  };
  const caughtUp = await replayCurrent();
  if (target.state === 'replaying') {
    // Reconciliation observes every owner again and leaves the alias unpublished.
    // Let it run while the relay catches up. Publication still requires fresh replay.
    await withSearchConnection(pool, (client) =>
      client.query(
        "UPDATE search.discovery_generation SET state='reconciling' WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND state='replaying'",
        [prefix, target.generation],
      ),
    );
    trace?.report({ outcome: 'reconciling' });
    return;
  }
  trace?.step('population-heads');
  let observations = await readDiscoveryCuts(
    pool,
    prefix,
    target.generation,
    caughtUp ? undefined : DISCOVERY_CUT_BATCH_SIZE,
  );
  // A shared head advance can make several certified owners due for inspection while the relay catches up.
  // Inspect only those homes here. Every metadata comparison still uses that producer's own cut.
  const drift = observations
    .slice(0, DISCOVERY_CUT_BATCH_SIZE)
    .filter((row) =>
      [
        row.position,
        row.semantic_position,
        row.collection_position,
        row.review_position,
        row.realm_position,
        row.template_position,
      ].some((cut) => cut !== null && cut !== row.head),
    );
  const mixed = SECOND_SCOPE_PUBLIC_METADATA_KINDS.every((kind) => requiredKinds.includes(kind));
  if (drift.length) {
    const maintenance = mixed ? maintenanceCutCandidates(drift) : undefined;
    // A home outside this turn's suffix allowance has not failed its proof.
    const current = maintenance ? drift.filter((row) => !maintenance.deferred.has(row)) : drift;
    const result = await recheckDiscoveryCutBatch(
      pool,
      target,
      current,
      metadataProducers,
      requiredKinds,
      trace,
      maintenance?.candidates,
    );
    if (result.state === 'retiring') return;
    if (result.state === 'waiting-for-replay') return result.state;
    if (result.state === 'changed') {
      if (!result.repairPartitions) return;
      const progress = await advancePopulation('reconciling', result.repairPartitions);
      if (progress === 'waiting-for-review-invalidation') return progress;
      if (progress !== 'advanced') return;
    }
    if (maintenance?.deferred.size) return;
    if (!(await replayCurrent())) return 'waiting-for-replay';
    // Repair can perform real writes. Take the entire publication inventory again after it settles.
    observations = await readDiscoveryCuts(pool, prefix, target.generation);
    if (observations.length < PARTITIONS) return;
  } else if (!caughtUp) return 'waiting-for-replay';
  if (observations.length !== PARTITIONS) throw new Error('Discovery population partitions are incomplete');
  let reopenedCuts = false;
  for (let offset = 0; offset < observations.length; offset += DISCOVERY_CUT_BATCH_SIZE) {
    const chunk = observations.slice(offset, offset + DISCOVERY_CUT_BATCH_SIZE);
    trace?.step('native-cuts', offset);
    const maintenance = mixed ? maintenanceCutCandidates(chunk) : undefined;
    const current = maintenance ? chunk.filter((row) => !maintenance.deferred.has(row)) : chunk;
    const result = await recheckDiscoveryCutBatch(
      pool,
      target,
      current,
      metadataProducers,
      requiredKinds,
      trace,
      maintenance?.candidates,
    );
    if (result.state === 'waiting-for-replay') return result.state;
    if (result.state === 'retiring' || maintenance?.deferred.size) return;
    // Later homes can expose independent changes on this same bounded inventory.
    // A changed batch prevents publication until every reopened frontier is certified again.
    if (result.state === 'changed') reopenedCuts = true;
  }
  if (reopenedCuts) return;
  trace?.step('physical-target', observations.length);
  if (!(await discoveryPhysicalTargetMatches(search, target, 'historical'))) {
    await retireDiscoveryCapability(pool, target);
    trace?.report({ outcome: 'physical-target-changed' });
    return;
  }
  // Format incompatibility cannot turn an intact physical copy into a retirement.
  await requireDiscoveryIndexFormat(search, index);
  trace?.step('capability');
  await assertDiscoveryCapabilityBinding(pool, target, metadataProducers);
  const previous = generations.find((row) => row.state === 'active');
  trace?.step('ready-cas');
  const rankPending = await withSearchConnection(pool, (client) =>
    recordDiscoveryPopulationReady(client, target, options.provisionBookRank === true && mixed),
  );
  if (rankPending) await advanceDiscoveryRankReadiness(pool, search, target, options.deadline ?? Infinity);
  if (trace) await observeBookCandidate(target);
  await retainBookPredecessor(previous);
  trace?.step('alias-read');
  let homeCoverage: 'reserved' | 'unproven' | undefined;
  let registration: DiscoveryCandidateRegistration | undefined;
  if (!(await discoveryAliasMatches(search, target))) {
    let attempt: Extract<Awaited<ReturnType<typeof reserveDiscoveryReplacement>>, { pending: false }> | undefined;
    if (previous) {
      const previousMatches = await discoveryAliasMatches(search, previous, 'historical');
      if (previousMatches) registration = await resolveHomeRegistration(target);
      const reservation = await withDiscoveryReplacementLock(pool, prefix, (client) =>
        reserveDiscoveryReplacement(client, target, previous, previousMatches, registration),
      );
      if (reservation?.pending) return 'waiting-for-replay';
      attempt = reservation;
      if (attempt && !previousMatches)
        throw new SearchUnavailableError('Discovery replacement predecessor alias changed');
      homeCoverage = attempt?.hasCoverage ? 'reserved' : 'unproven';
    }

    const switchAlias = async () => {
      trace?.step('alias-write');
      await observedWrite(
        () =>
          search.request('POST', '/_aliases', {
            actions: [
              ...(previous
                ? [
                    {
                      remove: {
                        index: discoveryIndexName(prefix, previous.generation),
                        alias: discoveryAlias(prefix),
                        ...(attempt ? { must_exist: true } : {}),
                      },
                    },
                  ]
                : []),
              { add: { index, alias: discoveryAlias(prefix) } },
            ],
          }),
        () => {
          trace?.step('alias-readback');
          return discoveryAliasMatches(search, target);
        },
        'Discovery activation could not be established',
      );
    };
    if (attempt) {
      const token = attempt.token;
      const switched = await withDiscoveryReplacementLock(pool, prefix, async (client) => {
        const retained = await readDiscoveryReplacement(client, prefix);
        if (!retained || retained.attempt !== token) return false;
        requireDiscoveryReplacement(retained, target, previous);
        let checkShardCheckpoint;
        if (retained.release_head !== null && openShardCheckpoint) {
          if (!(await tryLockDiscoveryPhysicalWriter(client, index))) return false;
          checkShardCheckpoint = await openShardCheckpoint(target);
        }
        if (
          !(await currentDiscoveryReplacementCoverage(
            client,
            target,
            retained,
            undefined,
            'before-alias',
            checkShardCheckpoint,
          ))
        )
          return false;
        await switchAlias();
        return true;
      });
      if (!switched) {
        await queueShardReplay();
        return 'waiting-for-replay';
      }
    } else {
      await switchAlias();
    }
  }
  trace?.step('active-cas');
  if (!(await completeDiscoveryActivation(pool, target, previous, registration, openShardCheckpoint))) {
    await queueShardReplay();
    return 'waiting-for-replay';
  }
  trace?.report({ outcome: 'active', homeCoverage });
}

/** Shared native keyed observations for publication; no census or prepared output is completeness evidence. */
export async function nativeGenerationActions(options: {
  pool: Pool;
  search: OpenSearch;
  index: string;
  partition: number;
  ids: readonly string[];
  obligation: bigint;
  registry?: DiscoveryRegistry;
  keys?: readonly DiscoveryKey[];
}): Promise<readonly (DiscoveryIndexAction | IndexAction<SubjectDocument>)[]> {
  const { pool, search, index, partition, ids, obligation, registry } = options;
  if (ids.length > 100) throw new RangeError('Generation reconciliation accepts at most 100 native keys');
  const listing = subjectListingSource(pool);
  if (!registry) {
    const source = subjectSource(pool);
    await readSubjectCalendarMappingFormatForIndex(search, index);
    await readSubjectCreditMappingFormatForIndex(search, index);
    const snapshot = await readCreditIndexSnapshot(source, partition, ids);
    validateObservation(snapshot, partition, ids, obligation, true);
    // The supplied native writer owns factual projection, foreign fences and rating decoration.
    // This raw native observation supplies eligibility, key identity and external versions only.
    return documentActions(snapshot, ids);
  }
  const keys = options.keys;
  if (!keys || keys.length !== ids.length) throw new TypeError('Native discovery keys are required');
  await requireDiscoveryIndexFormat(search, index);
  const account = keys[0]?.owner === 'accounts';
  if (keys.some((key) => (key.owner === 'accounts') !== account)) throw new TypeError('Mixed owner key batch');
  let actions: DiscoveryIndexAction[];
  if (account) {
    const entry = registry.get('account');
    if (entry.owner !== 'accounts') throw new TypeError('Native Account producer is required');
    const snapshot = validateAccountSnapshot(await entry.source.read(partition, ids), partition, ids, obligation);
    actions = discoveryDocumentActions(registry, { owner: 'accounts', snapshot }, keys, undefined);
  } else {
    const entry = registry.entries.find((entry) => entry.owner === 'semantic');
    if (!entry || entry.owner !== 'semantic') throw new TypeError('Native Subject producer is required');
    const observed = await readCreditIndexSnapshot(entry.source, partition, ids);
    validateObservation(observed, partition, ids, obligation, true);
    // A type change removes the old kind-key; native key enumeration separately supplies the new kind-key.
    const kind = new Map(keys.map((key) => [key.id, key.kind]));
    const snapshot = { ...observed, subjects: observed.subjects.filter((row) => kind.get(row.id) === row.type) };
    const counts = await listing.read(
      partition,
      snapshot.subjects.map(({ id }) => id),
    );
    actions = discoveryDocumentActions(registry, { owner: 'semantic', snapshot }, keys, counts);
    const semantic = actions.filter(
      (
        action,
      ): action is Extract<DiscoveryIndexAction, { op: 'index' }> & {
        document: SubjectDocument & IndexedDiscoveryDocument;
      } => action.op === 'index' && action.document.owner === 'semantic',
    );
    const prepared = await prepareBoundedSortKeys(search, index, semantic);
    const byId = new Map(prepared.map((action) => [action.id, action]));
    actions = actions.map((action) => byId.get(action.id) ?? action);
  }
  return actions;
}

export class GenerationReconciliationMismatch extends Error {
  constructor() {
    super('Native generation keys or external versions do not match');
  }
}

/** Search-visible keyed evidence shared by ordinary and mixed physical generations.
 * Ordinary bodies belong to the supplied native writer (including foreign fences and rating decoration);
 * native mixed producers additionally provide their exact full projection for comparison here.
 */
export async function assertNativeGenerationActionsVisible(
  search: OpenSearch,
  index: string,
  actions: readonly (DiscoveryIndexAction | IndexAction<SubjectDocument>)[],
  wholePartition?: number,
): Promise<number> {
  if (actions.length > 100) throw new RangeError('Native reconciliation accepts at most 100 keyed actions');
  if (!actions.length && wholePartition === undefined) return 0;
  const response = await search.request<unknown>(
    'POST',
    `/${index}/_search`,
    {
      // For whole-partition verification, one lookahead hit refutes completeness.
      size: wholePartition === undefined ? actions.length : actions.length + 1,
      version: true,
      track_total_hits: false,
      query:
        wholePartition === undefined
          ? { ids: { values: actions.map(({ id }) => id) } }
          : { term: { partition: wholePartition } },
    },
    { query: { allow_partial_search_results: false } },
  );
  assertCompleteSearch(response.body);
  if (
    response.status !== 200 ||
    !record(response.body) ||
    !record(response.body.hits) ||
    !Array.isArray(response.body.hits.hits) ||
    response.body.hits.hits.length > actions.length
  )
    throw new GenerationReconciliationMismatch();
  const hits = new Map<string, Record<string, unknown>>();
  for (const hit of response.body.hits.hits) {
    if (!record(hit) || hit._index !== index || typeof hit._id !== 'string' || hits.has(hit._id))
      throw new GenerationReconciliationMismatch();
    hits.set(hit._id, hit);
  }
  for (const action of actions) {
    const hit = hits.get(action.id);
    if (action.op === 'delete') {
      if (hit) throw new GenerationReconciliationMismatch();
    } else if (
      !hit ||
      String(hit._version) !== action.version.toString() ||
      !nativeGenerationDocumentMatches(hit._source, action.document)
    ) {
      const actual = record(hit?._source) ? hit._source : {};
      const expected = action.document as Record<string, unknown>;
      const fields = [...new Set([...Object.keys(actual), ...Object.keys(expected)])];
      console.warn('Search publication projection trace', {
        hit: Boolean(hit),
        actualVersion: hit?._version,
        expectedVersion: action.version.toString(),
        fields: fields.filter((field) => !isDeepStrictEqual(actual[field], expected[field])),
      });
      throw new GenerationReconciliationMismatch();
    }
    hits.delete(action.id);
  }
  if (hits.size) throw new GenerationReconciliationMismatch();
  return response.body.hits.hits.length;
}

function nativeGenerationDocumentMatches(
  actual: unknown,
  expected: SubjectDocument | IndexedDiscoveryDocument | DiscoveryDocumentValue,
): boolean {
  return isDeepStrictEqual(actual, expected);
}
