import { discoveryFailureObservation } from './discovery-finalization-trace.ts';
import { hasAssetTypes } from './asset-population.ts';
import { initialClaimDrain } from './initial-discovery-population.ts';
import { SUBJECT_BIRTH_WINDOW } from './subject-birth-window.ts';
import { RELATION_SUBJECT_BUDGET, type SubjectExecutor } from './subject-placement.ts';
import { createReviewDiscoveryReceiving } from './review-discovery-receiving.ts';
import type { ReviewDiscoverySource } from '../content/index.ts';
import { discardConnection } from '../database/pool.ts';
import { readErasureStatus, resolveLateErasureItem } from './native-bindings.ts';
import {
  nativeDiscoveryRegistry,
  createDiscoveryProjection,
  registerRetiredErasure,
  copyLocator,
  type DiscoveryTarget,
} from './account-discovery.ts';
import {
  advanceDiscovery,
  createDiscoveryActiveCoverage,
  discoveryGenerations,
  discoveryConsumer,
  DiscoveryCensusError,
} from './generations.ts';
import { discoveryCapabilityMatches, type DiscoveryGeneration } from './discovery-capability.ts';
import { DiscoveryProducerCoverageError } from './discovery-errors.ts';
import {
  admitSearchTurn,
  runSearchTurn,
  outsideSearchTurn,
  searchForTurn,
  searchTurnMetadataProducers,
  withSearchConnection,
  type SearchTurn,
  type SearchTurnContext,
} from './search-turn.ts';
import { createDiscoveryIndexer } from './indexer.ts';
import { CollectionDiscoveryReadinessError } from './collection-discovery.ts';
import { resolveDiscoveryOwnerAdapters } from './discovery-owner-registry.ts';
import { advanceDiscoveryRankReadiness } from './discovery-rank-readiness.ts';
import { SECOND_SCOPE_PUBLIC_METADATA_KINDS } from './discovery-readiness.ts';
import { discoveryIndexName, discoveryPhysicalTargetMatches, readDiscoveryPhysicalIdentity } from './indices.ts';
import type { PublicPreparation } from './public-preparation.ts';
import {
  currentSubjectProjectionObservation,
  currentSubjectScheduleObservation,
  currentSubjectTransportMode,
} from './subject-schedule-observation.ts';
import type { Pool, PoolClient } from 'pg';
import {
  relayConcurrencyForPool,
  startRelays,
  type RelayProjectionObservation,
  type RelayScheduleObservation,
} from '../events/relays.ts';
import {
  OpenSearchError,
  SearchUnavailableError,
  type OpenSearch,
  type SearchQuery,
  type SearchRequestOptions,
} from './opensearch.ts';
import retire from './retire.sql';
import {
  createSubjectIndex,
  ensureSubjectActivationMetadata,
  ensureSubjectRatingMapping,
  observedWrite,
  readSubjectMapping,
  subjectGenerations,
  subjectIndexName,
  subjectAlias,
  upgradeSearchRefreshInterval,
} from './indices.ts';
import { CALENDAR_INDEX_FORMAT } from './release-search-calendar.ts';
import { createSubjectIndexer } from './indexer.ts';
import { createSearchWriterGuard } from './writer-guard.ts';
import { advanceTypeCollectionRank } from './type-collection-rank-publication.ts';
import type { SubjectListingSource, SubjectSource } from './source.ts';
import type { DiscoveryProducerEntry } from './index.ts';

import { subjectConsumer } from './consumer-name.ts';
export { subjectConsumer } from './consumer-name.ts';

/** Bind native requests to the lifetime that owns the runner and its relays. */
export function runnerSearch(search: OpenSearch, signal: AbortSignal): OpenSearch {
  const combined = (requestSignal?: AbortSignal) => (requestSignal ? AbortSignal.any([signal, requestSignal]) : signal);
  return {
    ...(search.bookRankTerms && { bookRankTerms: true }),
    request<T>(
      method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD',
      path: string,
      body?: unknown,
      options?: SearchRequestOptions,
    ) {
      return searchForTurn(search).request<T>(method, path, body, { ...options, signal: combined(options?.signal) });
    },
    bulk<T>(lines: readonly unknown[], options?: { query?: SearchQuery; timeoutMs?: number; signal?: AbortSignal }) {
      return searchForTurn(search).bulk<T>(lines, { ...options, signal: combined(options?.signal) });
    },
    ...(search.bulkRaw
      ? {
          bulkRaw<T>(body: string, options?: { query?: SearchQuery; timeoutMs?: number; signal?: AbortSignal }) {
            return searchForTurn(search).bulkRaw!<T>(body, { ...options, signal: combined(options?.signal) });
          },
        }
      : {}),
    ...(search.verifyRefreshedSource
      ? {
          verifyRefreshedSource: (
            ...[expected, options]: Parameters<NonNullable<OpenSearch['verifyRefreshedSource']>>
          ) =>
            searchForTurn(search).verifyRefreshedSource!(expected, { ...options, signal: combined(options?.signal) }),
        }
      : {}),
  };
}

/** The caller may leave a queue on expiry; the supervisor still owns the actual dispatched drain. */
function queueSearchTurn(
  previous: Promise<void>,
  context: SearchTurnContext | undefined,
  signal: AbortSignal,
  work: (turn: SearchTurn) => Promise<void>,
) {
  const turn = admitSearchTurn({
    ...context,
    signal: context?.signal ? AbortSignal.any([signal, context.signal]) : signal,
  });
  const queued = previous.then(() => runSearchTurn(turn, () => work(turn))).finally(() => turn.close());
  const result = new Promise<void>((resolve, reject) => {
    const cancel = () => reject(turn.signal.reason);
    if (turn.signal.aborted) cancel();
    else turn.signal.addEventListener('abort', cancel, { once: true });
    void queued.then(resolve, reject).finally(() => turn.signal.removeEventListener('abort', cancel));
  });
  return { queued, result };
}

// Each home releases PostgreSQL before waiting for its refresh-visible bulk receipt.
const REFRESH_VISIBLE_RELAY_HOMES = 16;

type DiscoveryRelayObservers = {
  observeSchedule: (observation: RelayScheduleObservation) => void;
  observeProjection?: (observation: RelayProjectionObservation) => void;
};

// A single factory supplies both placements. Each relay and its guard retain
// the same pool, source, generation, recovery enrollment and writer lifetime.
export function nativeSubjectProjection(
  options: { pool: Pool; source: SubjectSource; listing: SubjectListingSource; prefix: string },
  search: OpenSearch,
  generation: number,
  wakeCatalogue: ((index: string) => void | Promise<void>) | undefined,
  durableReady: boolean,
) {
  const { pool, source, listing, prefix } = options;
  const owner = {
    pool,
    source,
    listing,
    search,
    index: subjectIndexName(prefix, generation),
    consumer: subjectConsumer(prefix, generation),
  };
  return createSubjectIndexer({
    ...owner,
    ...(wakeCatalogue && { wakeCatalogue }),
    writer: createSearchWriterGuard({
      ...owner,
      recoverRelayEnrollment: true,
      ...(durableReady && { retainRelayReady: true }),
    }),
  });
}

export function startPlacedSubjectRelays(
  pool: Pool,
  relays: ReturnType<typeof nativeSubjectProjection>[],
  paused: boolean,
) {
  return outsideSearchTurn(() =>
    startRelays(pool, relays, {
      paused,
      concurrency: relayConcurrencyForPool(pool, REFRESH_VISIBLE_RELAY_HOMES),
      ...RELATION_SUBJECT_BUDGET.subject,
    }),
  );
}

export async function startSearchIndexing(options: {
  subjectExecutor?: SubjectExecutor;
  pool: Pool;
  search: OpenSearch;
  source: SubjectSource;
  listing: SubjectListingSource;
  prefix: string;
  primaryShards?: number;
  intervalMs?: number;
  discoverMs?: number;
  concurrency?: number;
  /** Use the active width as the total admitted width for ordinary publication. */
  maxSubjectTransportHomes?: number | 'concurrency';
  durableSubjectTransportReady?: true;
  observeSubjectSchedule?: (observation: RelayScheduleObservation) => void;
  retireAfterMs?: number;
  discovery?: {
    routeKey: Uint8Array;
    provisionBookRank?: true;
    requiredKinds?: readonly string[];
    producers: DiscoveryProducerEntry;
    publishHomeView?: (target: DiscoveryTarget, context: SearchTurn) => Promise<void>;
    relayObservers?: DiscoveryRelayObservers;
  };
  publicPreparation?: PublicPreparation;
  discoveryShardCheckpoint?: true;
}): Promise<{
  pause(): Promise<void>;
  resume(): void;
  stopPolling(): Promise<void>;
  stop(): Promise<void>;
  refresh(context?: SearchTurnContext): Promise<void>;
}> {
  const discoverMs = options.discoverMs ?? 5000;
  if (!Number.isInteger(discoverMs) || discoverMs < 1) throw new RangeError('discoverMs must be a positive integer');
  const retireAfterMs = options.retireAfterMs ?? 15 * 60_000;
  if (!Number.isFinite(retireAfterMs) || retireAfterMs < 0)
    throw new RangeError('retireAfterMs must be a non-negative finite number');
  const lifetime = new AbortController();
  const observeSubjectSchedule = options.observeSubjectSchedule ?? currentSubjectScheduleObservation();
  const observeSubjectProjection = currentSubjectProjectionObservation();
  const fixtureDurableReady = currentSubjectTransportMode() === 'durable-ready';
  const remote = options.subjectExecutor;
  if (
    remote &&
    (!options.discovery ||
      options.pool.options.max !== RELATION_SUBJECT_BUDGET.total - RELATION_SUBJECT_BUDGET.reserved ||
      fixtureDurableReady ||
      options.durableSubjectTransportReady ||
      options.concurrency !== undefined ||
      options.maxSubjectTransportHomes !== 'concurrency' ||
      options.intervalMs !== undefined ||
      observeSubjectSchedule ||
      observeSubjectProjection)
  )
    throw new Error('Subject placement requires native projection');
  const subjectConcurrency = fixtureDurableReady
    ? 1
    : (options.concurrency ?? relayConcurrencyForPool(options.pool, REFRESH_VISIBLE_RELAY_HOMES));
  const maxSubjectTransportHomes = fixtureDurableReady
    ? 2
    : options.maxSubjectTransportHomes === 'concurrency'
      ? subjectConcurrency
      : options.maxSubjectTransportHomes;
  const search = runnerSearch(options.search, lifetime.signal);
  const relayLifetime = new AbortController();
  const relaySearch = runnerSearch(options.search, relayLifetime.signal);
  const mixed = options.discovery
    ? startDiscoveryIndexing({
        ...options,
        ...options.discovery,
        ...(remote && { separateSubject: true }),
        search,
        source: options.discovery.producers.subjects,
      })
    : undefined;
  let current: ReturnType<typeof startRelays> | undefined;
  let currentGenerations: number[] | undefined;
  const pendingRetirements = new Set<number>();
  let paused = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let discovery = Promise.resolve();
  let pauseDrain = Promise.resolve();
  let resumeAfter: Promise<void> | undefined;
  let pollingStopped: Promise<void> | undefined;
  let closing: Promise<void> | undefined;
  const clearSchedule = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  const discover = async (turn: SearchTurn) => {
    if (stopped) return;
    try {
      let state = await subjectGenerations(search, options.prefix);
      if (stopped) return;
      if (state.generations.length === 0) {
        await createSubjectIndex(search, options.prefix, 1, undefined, options.primaryShards);
        if (stopped) return;
        state = await subjectGenerations(search, options.prefix);
        if (!state.generations.includes(1))
          throw new SearchUnavailableError('Subject generation allocation could not be observed');
      }

      const mappings = new Map(
        await Promise.all(
          state.generations.map(
            async (generation) =>
              [generation, await readSubjectMapping(search, options.prefix, generation, 'historical')] as const,
          ),
        ),
      );
      const calendarCurrent = (generation: number) =>
        mappings.get(generation)?.calendarFormat === CALENDAR_INDEX_FORMAT;
      const recoveringLegacyPartial =
        state.active === null && state.generations.some((generation) => !calendarCurrent(generation));
      const confirmedRatingMappings = new Set<number>();
      if (!options.publicPreparation && state.active === null && !recoveringLegacyPartial) {
        if (state.generations.length !== 1 || state.generations[0] !== 1)
          throw new SearchUnavailableError('Subject bootstrap activation is unavailable');
        await ensureSubjectRatingMapping(search, options.prefix, 1);
        confirmedRatingMappings.add(1);
        if (stopped) return;
        await ensureSubjectActivationMetadata(search, options.prefix, 1);
        if (stopped) return;
        await observedWrite(
          () =>
            search.request('POST', '/_aliases', {
              actions: [{ add: { index: subjectIndexName(options.prefix, 1), alias: subjectAlias(options.prefix) } }],
            }),
          async () => {
            const observed = await subjectGenerations(search, options.prefix);
            return observed.generations.includes(1) && observed.active === 1;
          },
          'Subject bootstrap activation could not be established',
        );
        if (stopped) return;
        state = await subjectGenerations(search, options.prefix);
        if (state.active !== 1 || !state.generations.includes(1))
          throw new SearchUnavailableError('Subject bootstrap activation is unavailable');
        mappings.set(1, await readSubjectMapping(search, options.prefix, 1));
      }

      if (options.publicPreparation) {
        for (const generation of state.generations)
          if (calendarCurrent(generation) && (state.active === null || generation > state.active))
            await turn.call(() => options.publicPreparation!.initialize(generation, turn.signal, turn.deadline));
        if (stopped) return;
        await turn.call(() => options.publicPreparation!.discover(turn.deadline, state.active));
      }
      let activatedAt: number | undefined;
      if (state.active !== null) {
        if (options.publicPreparation) {
          const index = subjectIndexName(options.prefix, state.active);
          const { body } = await search.request<Record<string, { mappings?: { _meta?: { activated_at?: unknown } } }>>(
            'GET',
            `/${index}/_mapping`,
          );
          if (stopped) return;
          const value = body[index]?.mappings?._meta?.activated_at;
          if (typeof value === 'string') {
            const parsed = Date.parse(value);
            if (Number.isFinite(parsed)) activatedAt = parsed;
          }
        } else {
          const observed = mappings.get(state.active)?.activatedAt;
          if (!observed) throw new SearchUnavailableError('Active Subject generation metadata is unavailable');
          activatedAt = Date.parse(observed);
        }
      }

      const liveGenerations = state.generations.filter((generation) => {
        if (!calendarCurrent(generation)) return false;
        if (state.active === null) return true;
        if (generation >= state.active) return true;
        if (activatedAt === undefined) return true;
        return Date.now() < activatedAt + retireAfterMs;
      });
      for (const generation of state.generations) {
        // Legacy allocations can have a publication stamp from an interrupted alias switch.
        // Retain their copies and checkpoints until an operator establishes their custody.
        if (calendarCurrent(generation) && !liveGenerations.includes(generation)) pendingRetirements.add(generation);
        else pendingRetirements.delete(generation);
      }

      if (!currentGenerations || liveGenerations.join(',') !== currentGenerations.join(',')) {
        // Strict mappings on generations created before public rating fields need the two
        // compatible additions before any relay can bulk a rating-bearing document.
        for (const generation of liveGenerations) {
          if (stopped) return;
          if (!confirmedRatingMappings.has(generation))
            await ensureSubjectRatingMapping(search, options.prefix, generation);
        }
        if (stopped) return;
        const prepared = await Promise.allSettled(
          liveGenerations.map(async (generation) => {
            await upgradeSearchRefreshInterval(search, options.prefix, generation, 'subject');
            if (remote) return;
            return nativeSubjectProjection(
              options,
              relaySearch,
              generation,
              options.publicPreparation?.wakeCatalogue,
              !!(fixtureDurableReady || options.durableSubjectTransportReady),
            );
          }),
        );
        const relays = prepared.flatMap((result) => {
          if (result.status === 'rejected') throw result.reason;
          return result.value ? [result.value] : [];
        });
        turn.check();
        const wake = options.publicPreparation?.wakeCatalogue;
        const activate =
          remote && liveGenerations.length
            ? await remote.prepare(
                liveGenerations,
                wake && ((generation) => wake(subjectIndexName(options.prefix, generation))),
              )
            : undefined;
        turn.check();
        const previous = current;
        if (previous) await previous.stop();
        current = undefined;
        currentGenerations = undefined;
        if (stopped) return;
        turn.check();
        const placed = activate?.(paused, turn.deadline);
        const next =
          relays.length === 0
            ? undefined
            : outsideSearchTurn(() =>
                startRelays(options.pool, relays, {
                  // A replacement must inherit intent before its first partition scan can run.
                  paused,
                  ...(options.intervalMs === undefined ? {} : { intervalMs: options.intervalMs }),
                  ...(observeSubjectSchedule ? { observeSchedule: observeSubjectSchedule } : {}),
                  ...(observeSubjectProjection ? { observeProjection: observeSubjectProjection } : {}),
                  ...(maxSubjectTransportHomes === undefined
                    ? {}
                    : {
                        maxTransportHomes: maxSubjectTransportHomes,
                        maxParkedVisibilityHomes:
                          !fixtureDurableReady && options.maxSubjectTransportHomes === 'concurrency'
                            ? SUBJECT_BIRTH_WINDOW
                            : subjectConcurrency,
                      }),
                  concurrency: subjectConcurrency,
                }),
              );
        current = placed ?? next;
        if (placed) {
          await placed.ready;
          try {
            turn.check();
          } catch (error) {
            await placed.stop();
            current = undefined;
            throw error;
          }
        }
        currentGenerations = liveGenerations;
      }

      // Native retained-copy custody must drain before default retirement can delete an exact target.
      if (options.publicPreparation) {
        if (!paused && state.active !== null && calendarCurrent(state.active))
          await turn.call(() =>
            advanceTypeCollectionRank({
              pool: options.pool,
              search,
              prefix: options.prefix,
              generation: state.active!,
              deadline: Math.min(turn.deadline, Date.now() + 2500),
            }),
          );
        return;
      }
      for (const generation of pendingRetirements) {
        if (stopped) return;
        try {
          try {
            await search.request('DELETE', `/${subjectIndexName(options.prefix, generation)}`);
          } catch (error) {
            if (!(error instanceof OpenSearchError && error.status === 404)) throw error;
          }
          await withSearchConnection(options.pool, (client) =>
            retire.run(client, { consumer: subjectConsumer(options.prefix, generation) }),
          );
          pendingRetirements.delete(generation);
        } catch (error) {
          console.error(`Search generation retirement failed for ${options.prefix} generation ${generation}`, error);
        }
      }
    } catch (error) {
      if (!stopped) console.error(`Search index discovery failed for ${options.prefix}`, error);
      throw error;
    }
  };

  const refresh = (context?: SearchTurnContext) => {
    if (stopped) return Promise.resolve();
    const { queued, result } = queueSearchTurn(discovery, context, lifetime.signal, discover);
    discovery = queued.catch(() => undefined);
    return result;
  };
  const schedule = () => {
    if (stopped || paused || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (stopped || paused) return;
      void refresh().catch(() => undefined);
      void discovery.then(schedule);
    }, discoverMs);
  };
  // Keep the initial inventory refresh owned without making worker registration wait for it.
  void refresh().catch(() => undefined);
  void discovery.then(schedule);

  function stopPolling() {
    if (pollingStopped) return pollingStopped;
    stopped = true;
    paused = true;
    resumeAfter = undefined;
    clearSchedule();
    const reason = new Error('Search runner stopped');
    const previous = current;
    // Seal batch admission before cancelling discovery. Admitted Subject batches still
    // own the bulk response, allocation check and checkpoint under their existing bounds.
    const subjectDrain = (previous?.stop() ?? Promise.resolve()).finally(() => relayLifetime.abort(reason));
    lifetime.abort(reason);
    const projection = Promise.all([subjectDrain, mixed?.stop()]);
    const catalogue = options.publicPreparation?.stopCatalogue?.();
    pollingStopped = Promise.all([discovery, projection, catalogue]).then(async () => {
      if (current && current !== previous) await current.stop();
      current = undefined;
      currentGenerations = undefined;
    });
    return pollingStopped;
  }

  return {
    pause() {
      paused = true;
      resumeAfter = undefined;
      clearSchedule();
      const projection = Promise.all([current?.pause(), mixed?.pause()]);
      const preparing = options.publicPreparation?.pause();
      // Discovery owns any relay set being replaced. Its successor is born paused;
      // drain both that admitted chain and the current projection before resuming.
      pauseDrain = Promise.all([discovery, projection, preparing]).then(async () => {
        await current?.pause();
      });
      return pauseDrain;
    },
    resume() {
      if (!paused || stopped || resumeAfter) return;
      const after = pauseDrain;
      resumeAfter = after;
      void after.then(
        () => {
          if (stopped || resumeAfter !== after) return;
          resumeAfter = undefined;
          paused = false;
          options.publicPreparation?.resume();
          outsideSearchTurn(() => current?.resume());
          mixed?.resume();
          schedule();
        },
        (error) => {
          if (resumeAfter === after) resumeAfter = undefined;
          console.error(`Search runner resume failed for ${options.prefix}`, error);
        },
      );
    },
    stopPolling,
    stop() {
      return (closing ??= Promise.all([stopPolling(), options.publicPreparation?.stop()]).then(() => {}));
    },
    async refresh(context?: SearchTurnContext) {
      // Both families spend the same admission time, even when one is queued behind maintenance.
      const turn = admitSearchTurn(context);
      try {
        // Keep the caller connected to each drain if its peer rejects before this refresh finishes.
        const signal = context?.signal ?? turn.signal;
        await Promise.all([
          refresh({ deadline: turn.deadline, signal }),
          mixed?.refresh({ deadline: turn.deadline, signal }),
        ]);
      } finally {
        turn.close();
      }
    },
  };
}

/** Default mixed-family lifecycle. Population and relays share the exact native projection/writer. */
export function startDiscoveryIndexing(options: {
  separateSubject?: true;
  pool: Pool;
  search: OpenSearch;
  source: SubjectSource;
  listing: SubjectListingSource;
  prefix: string;
  primaryShards?: number;
  routeKey: Uint8Array;
  provisionBookRank?: true;
  intervalMs?: number;
  concurrency?: number;
  requiredKinds?: readonly string[];
  producers?: DiscoveryProducerEntry;
  reviewSource?: ReviewDiscoverySource;
  publicPreparation?: PublicPreparation;
  discoveryShardCheckpoint?: true;
  relayObservers?: DiscoveryRelayObservers;
  publishHomeView?: (target: DiscoveryTarget, context: SearchTurn) => Promise<void>;
}) {
  const poolConcurrency = relayConcurrencyForPool(options.pool, REFRESH_VISIBLE_RELAY_HOMES);
  const configuredConcurrency = options.concurrency ?? poolConcurrency;
  if (!Number.isInteger(configuredConcurrency) || configuredConcurrency < 1)
    throw new RangeError('concurrency must be a positive integer below the pool size');
  const relayConcurrency = Math.min(configuredConcurrency, poolConcurrency);
  const lifetime = new AbortController();
  const search = runnerSearch(options.search, lifetime.signal);
  type Installation = {
    bindings: Map<number, string>;
    receivers: Map<number, ReturnType<typeof createReviewDiscoveryReceiving>>;
    relay: ReturnType<typeof startRelays>;
  };
  let installation: Installation | undefined;
  const activeCoverage = createDiscoveryActiveCoverage(options.pool);
  const deferInitialClaims = initialClaimDrain();
  const maintenanceAttempts = new Map<string, { order: number; due: number }>();
  let maintenanceOrder = 0;
  let lastRetirement = 0;
  let stopped = false,
    paused = false,
    timer: ReturnType<typeof setTimeout> | undefined,
    running = Promise.resolve(),
    pauseDrain = Promise.resolve(),
    resumeAfter: Promise<void> | undefined,
    closing: Promise<void> | undefined,
    delay = options.intervalMs ?? 100;
  const clearSchedule = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const maintain = async (turn: SearchTurn) => {
    if (stopped || paused) return;
    const producers = options.producers;
    const ownerAdapters = producers
      ? await turn.call(() =>
          resolveDiscoveryOwnerAdapters({
            ...producers,
            metadataProducers: searchTurnMetadataProducers(producers.metadataProducers, 'population'),
          }),
        )
      : undefined;
    if (stopped || paused) return;
    const registry = await turn.call(() =>
      nativeDiscoveryRegistry(
        options.pool,
        options.routeKey,
        options.source,
        ownerAdapters && producers
          ? {
              ownerAdapters: ownerAdapters.ownerAdapters,
              accounts: producers.accounts,
              omittedKinds: ownerAdapters.omittedKinds,
            }
          : undefined,
      ),
    );
    if (stopped || paused) return;
    const metadataProducers = ownerAdapters?.metadataProducers;
    const reviewSource = producers?.reviewSource ?? options.reviewSource;
    let readiness: Error | undefined;
    let waitingForProducer = false;
    try {
      const result = await advanceDiscovery({
        ...options,
        search,
        registry,
        activeCoverage,
        ...(options.publicPreparation
          ? {
              resolveDefaultHomeRegistration: options.publicPreparation.resolveDefaultHomeCandidateRegistration,
              readBookCandidateCoverage: options.publicPreparation.readBookCandidateCoverage,
              publishBookView: options.publicPreparation.publishBookView,
            }
          : {}),
        ...(options.discoveryShardCheckpoint && options.publicPreparation
          ? { enqueueShardRepair: options.publicPreparation.enqueueRepair }
          : {}),
        requiredKinds: options.requiredKinds ?? Object.keys(metadataProducers ?? {}),
        ...(metadataProducers ? { metadataProducers } : {}),
        ...(ownerAdapters ? { capabilityWitnesses: ownerAdapters.capabilityWitnesses } : {}),
      });
      waitingForProducer = result !== undefined;
    } catch (error) {
      if (!(error instanceof DiscoveryProducerCoverageError) && !(error instanceof CollectionDiscoveryReadinessError))
        throw error;
      readiness = error;
    }
    if (stopped || paused) return;
    const generations = await discoveryGenerations(options.pool, options.prefix);
    if (stopped || paused) return;
    // Let the native producer or relay acquire the locks the finalization turn needs it to move.
    delay =
      !readiness &&
      !waitingForProducer &&
      generations.some((row) => !['active', 'retiring', 'quarantined'].includes(row.state))
        ? 0
        : (options.intervalMs ?? 100);

    const relayTargets: (DiscoveryGeneration & { uuid: string })[] = [];
    for (const target of generations) {
      if (
        !target.uuid ||
        ['allocated', 'retired', 'quarantined'].includes(target.state) ||
        (target.state === 'retiring' && !target.bookRetained)
      )
        continue;
      if (await discoveryPhysicalTargetMatches(search, target)) relayTargets.push(target);
    }
    const bindings = new Map<number, string>(
      relayTargets.map((target) => [target.generation, target.uuid + ':' + target.incarnation]),
    );
    const sameBindings =
      installation !== undefined &&
      bindings.size === installation.bindings.size &&
      [...bindings].every(([generation, binding]) => installation!.bindings.get(generation) === binding);

    if (relayTargets.length > 0 && !sameBindings) {
      // Prepare the complete replacement before stopping the current relay set. A
      // failed projection leaves the installed generations owned and running.
      const prepared: {
        target: (typeof relayTargets)[number];
        projection: ReturnType<typeof createDiscoveryProjection>;
        relay: ReturnType<typeof createDiscoveryIndexer>;
      }[] = [];
      for (const target of relayTargets) {
        if (stopped || paused) return;
        await upgradeSearchRefreshInterval(search, options.prefix, target.generation, 'discovery');
        const projection = createDiscoveryProjection({
          ...options,
          search,
          target,
          registry,
          ...(metadataProducers ? { metadataProducers } : {}),
        });
        prepared.push({
          target,
          projection,
          relay: createDiscoveryIndexer(options.pool, projection, discoveryConsumer(options.prefix, target.generation)),
        });
      }

      const nextReceivers = new Map<number, ReturnType<typeof createReviewDiscoveryReceiving>>();
      for (const { target, projection } of prepared) {
        if (stopped || paused) return;
        if (
          reviewSource &&
          registry.ownerAdapters?.review?.readiness === 'ready' &&
          (await withSearchConnection(
            options.pool,
            async (client) =>
              (
                await client.query(
                  `SELECT 1 FROM search.discovery_population
               WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND owner='review'`,
                  [target.prefix, target.generation],
                )
              ).rowCount === 1,
          ))
        ) {
          if (stopped || paused) return;
          nextReceivers.set(
            target.generation,
            createReviewDiscoveryReceiving({
              ...options,
              search,
              projection,
              source: reviewSource,
            }),
          );
        }
      }
      if (stopped || paused) return;

      // All generations sharing this Pool share one relay budget. Per-generation
      // supervisors could each pass the local pool guard while exhausting the
      // connection reserved for source reads, receiving and lifecycle commands.
      turn.check();
      const previous = installation;
      if (previous) await previous.relay.stop();
      if (installation === previous) installation = undefined;
      if (stopped) return;
      turn.check();
      const relay = outsideSearchTurn(() =>
        startRelays(
          options.pool,
          prepared.map(({ relay }) => relay),
          {
            paused,
            intervalMs: options.intervalMs ?? 100,
            concurrency: relayConcurrency,
            // The main placement allows one additional cohort to wait on the shared Book refresh.
            ...(options.separateSubject
              ? RELATION_SUBJECT_BUDGET.discovery
              : { maxTransportHomes: relayConcurrency, maxParkedVisibilityHomes: relayConcurrency }),
            ...options.relayObservers,
          },
        ),
      );
      installation = { bindings, receivers: nextReceivers, relay };
    } else if (relayTargets.length === 0 && installation) {
      const previous = installation;
      await previous.relay.stop();
      if (installation === previous) installation = undefined;
    }

    const work: { key: string; interval: number; run(): Promise<unknown> }[] = [];
    const rankWitnesses = options.provisionBookRank && ownerAdapters?.capabilityWitnesses;
    const requiredKinds = options.requiredKinds ?? Object.keys(metadataProducers ?? {});
    if (rankWitnesses && SECOND_SCOPE_PUBLIC_METADATA_KINDS.every((kind) => requiredKinds.includes(kind))) {
      for (const target of relayTargets) {
        if (
          (target.state !== 'active' && !(target.state === 'retiring' && target.bookRetained)) ||
          !discoveryCapabilityMatches(target, target.capability, rankWitnesses)
        )
          continue;
        work.push({
          key: `book-rank-readiness:${target.generation}:${target.uuid}:${target.incarnation}`,
          interval: 30_000,
          run: () => advanceDiscoveryRankReadiness(options.pool, turn.search(search), target, turn.deadline),
        });
      }
    }
    // Each live target can receive one finite current-Review page per turn.
    for (const target of relayTargets) {
      const receiver = installation?.receivers.get(target.generation);
      if (receiver)
        work.push({
          key: `review:${target.generation}:${target.uuid}:${target.incarnation}`,
          interval: 0,
          run: () => receiver.next({ deadline: turn.deadline }),
        });
    }
    const preparation = options.publicPreparation;
    const publishedHomeTarget = generations.find(({ state }) => state === 'active');
    const publishHomeView = options.publishHomeView;
    if (publishedHomeTarget && publishHomeView)
      work.push({
        key: `home-ordered:${publishedHomeTarget.generation}:${publishedHomeTarget.uuid}`,
        interval: 10_000,
        run: () => publishHomeView(publishedHomeTarget, turn),
      });
    if (preparation) {
      const homes = generations.some(({ state }) => state === 'active')
        ? [
            relayTargets.find(({ state }) => state === 'active'),
            relayTargets.find(({ state }) => state === 'reconciling' || state === 'ready'),
          ]
        : [relayTargets.findLast(({ state }) => state !== 'retiring')];
      const first = !publishedHomeTarget && homes[0]?.generation === 1 && homes[0].state === 'populating';
      const waitForClaims =
        first &&
        (await deferInitialClaims(() =>
          withSearchConnection(options.pool, async (client) => {
            const page = await client.query(
              'SELECT 1 FROM access.account_discovery_claim_intent ORDER BY route,account_id LIMIT 1',
            );
            return page.rowCount === 1;
          }),
        ));
      const populations = [
        ...homes.flatMap((target) => {
          if (!target || waitForClaims) return [];
          // Keep the first Book registration ahead of Home. Both Home
          // scopes have a fixed schedule independent of readers and terms.
          const order =
            !publishedHomeTarget && target.generation === 1
              ? (['book-filters', 'home', 'mixed-home'] as const)
              : (['home', 'book-filters', 'mixed-home'] as const);
          const plans = order.map((population) => ({ target, population }));
          return target.state === 'active' && hasAssetTypes(target.kinds)
            ? [...plans, { target, population: 'asset-numbers' as const }]
            : plans;
        }),
        ...relayTargets
          .filter(({ state }) => state === 'retiring')
          .map((target) => ({ target, population: 'book-filters' as const })),
      ];
      for (const { target, population } of populations)
        work.push({
          key: `${population}:${target.generation}:${target.uuid}:${target.incarnation}:${target.state === 'active'}`,
          interval: 30_000,
          run: () => preparation.prepareDefaultHome(target, turn.deadline, population),
        });
    }

    const live = new Set(work.map(({ key }) => key));
    for (const key of maintenanceAttempts.keys()) if (!live.has(key)) maintenanceAttempts.delete(key);
    // Older and untried attempts go first when a receiver or preparation consumed an earlier turn.
    work.sort((a, b) => (maintenanceAttempts.get(a.key)?.order ?? 0) - (maintenanceAttempts.get(b.key)?.order ?? 0));
    const failures: unknown[] = [];
    for (const { key, interval, run } of work) {
      if (stopped || paused) return;
      if ((maintenanceAttempts.get(key)?.due ?? 0) > Date.now()) continue;
      try {
        await turn.call(async () => {
          maintenanceAttempts.set(key, { order: ++maintenanceOrder, due: Date.now() + interval });
          await run();
        });
      } catch (error) {
        failures.push(error);
        if (turn.signal.aborted || Date.now() >= turn.deadline) break;
      }
    }
    if (failures.length) throw failures[0];
    if (readiness) throw readiness;
  };
  let retirementFirst = false;
  const retireOne = async (turn: SearchTurn, scheduled: boolean) => {
    const generations = await discoveryGenerations(options.pool, options.prefix);
    const retiring = generations.filter((row) => row.state === 'retiring' && !row.bookRetained);
    const target = retiring.find((row) => row.generation > lastRetirement) ?? retiring[0];
    if (!target) return;
    lastRetirement = target.generation;
    const active = generations.find((row) => row.state === 'active');
    // Do not accelerate a configured schedule, a rebuild or competing retirements.
    const canDrain =
      scheduled && options.intervalMs === undefined && generations.length === 2 && active
        ? () => !paused && !stopped
        : undefined;
    await retireDiscovery(options.pool, search, target, active, turn, canDrain);
  };
  const step = async (turn: SearchTurn, scheduled: boolean) => {
    if (stopped || paused) return;
    // Neither a broken producer nor a slow retired copy owns every future turn's first budget.
    const retire = (current: SearchTurn) => retireOne(current, scheduled);
    const work = retirementFirst ? [retire, maintain] : [maintain, retire];
    retirementFirst = !retirementFirst;
    const failures: unknown[] = [];
    for (const next of work) {
      if (stopped || paused) return;
      try {
        turn.check();
        await next(turn);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length) throw failures[0];
  };
  const runTurn = (context?: SearchTurnContext, scheduled = false) => {
    if (stopped) return Promise.resolve();
    const { queued, result } = queueSearchTurn(running, context, lifetime.signal, (turn) => step(turn, scheduled));
    running = queued.catch((error) => {
      delay = options.intervalMs ?? (error instanceof DiscoveryCensusError ? 30_000 : 100);
      if (!stopped)
        console.error(
          'Discovery maintenance failed',
          process.env.REZICS_MIXED_HOME_TIMING === '1' ? JSON.stringify(discoveryFailureObservation(error)) : error,
        );
    });
    return result;
  };
  const schedule = (waitMs: number) => {
    if (stopped || paused || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      void runTurn(undefined, true).catch(() => undefined);
      void running.then(() => schedule(delay));
    }, waitMs);
  };
  schedule(0);
  return {
    refresh: (context?: SearchTurnContext) => runTurn(context),
    pause() {
      paused = true;
      resumeAfter = undefined;
      clearSchedule();
      const projection = installation?.relay.pause() ?? Promise.resolve();
      // Finish in-flight maintenance and relay drains, then apply the current
      // pause intent to every retained or newly created relay.
      pauseDrain = Promise.all([running, projection]).then(async () => {
        if (stopped) return;
        await installation?.relay.pause();
      });
      return pauseDrain;
    },
    resume() {
      if (!paused || stopped || resumeAfter) return;
      const after = pauseDrain;
      resumeAfter = after;
      void after.then(
        () => {
          if (stopped || resumeAfter !== after) return;
          resumeAfter = undefined;
          paused = false;
          outsideSearchTurn(() => installation?.relay.resume());
          schedule(0);
        },
        (error) => {
          if (resumeAfter === after) resumeAfter = undefined;
          console.error('Discovery runner resume failed', error);
        },
      );
    },
    stop() {
      if (closing) return closing;
      stopped = true;
      paused = true;
      lifetime.abort(new Error('Discovery runner stopped'));
      resumeAfter = undefined;
      clearSchedule();
      const previous = installation;
      const projection = previous?.relay.stop();
      return (closing = Promise.all([running, projection]).then(async () => {
        if (installation && installation !== previous) await installation.relay.stop();
        installation = undefined;
      }));
    },
  };
}

const DISCOVERY_RETIREMENT_MS = 5000;

function retirementFailure(error: unknown): Error {
  return error instanceof Error ? error : new Error('Discovery retirement session became uncertain');
}

const discoveryRetirementDue = `SELECT (activated_at IS NULL OR EXISTS (
    SELECT 1 FROM search.discovery_generation a WHERE a.partition_no=0 AND a.prefix=$1
      AND a.generation=$3 AND a.state='active' AND a.activated_at < clock_timestamp()-interval '15 minutes'
  )) AS due FROM search.discovery_generation
  WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND state='retiring'
    AND index_uuid=$4 AND incarnation=$5::uuid
    AND NOT search.discovery_book_view_bound(prefix,generation,index_uuid,incarnation)`;

const RETIREMENT_PAGE_SIZE = 100;
const MIXED_RETIREMENT_LIMIT = 16;
const RETIREMENT_PAGES_PER_TURN = 24;
const RETIREMENT_DISPATCH_MS = 100;
type RetirementPage = {
  size: number;
  removed: number;
  mixed: { route: number; id: string; kind: string }[] | null;
};

// An Account vetoes the whole clean deletion. A concurrent placement change or
// a busy generation cannot produce an empty-page observation.
const retireDiscoveryLocators = `WITH admitted AS MATERIALIZED (
    ${discoveryRetirementDue} FOR SHARE SKIP LOCKED
  ), page AS MATERIALIZED (
    SELECT route,source_id,kind FROM search.discovery_copy
    WHERE prefix=$1 AND generation=$2
    ORDER BY route,source_id,kind LIMIT ${RETIREMENT_PAGE_SIZE}
  ), removed AS (
    DELETE FROM search.discovery_copy c USING page p
    WHERE c.prefix=$1 AND c.generation=$2 AND c.kind<>'account'
      -- Give discovery_copy_generation both scan bounds even if the join reads c first.
      -- The exact key still decides membership, including after a concurrent row change.
      AND (c.route,c.source_id,c.kind) >= (
        SELECT route,source_id,kind FROM page ORDER BY route,source_id,kind LIMIT 1
      )
      AND (c.route,c.source_id,c.kind) <= (
        SELECT route,source_id,kind FROM page ORDER BY route DESC,source_id DESC,kind DESC LIMIT 1
      )
      AND (c.route,c.source_id,c.kind)=(p.route,p.source_id,p.kind)
      AND (SELECT due FROM admitted)
      AND NOT EXISTS (SELECT FROM page WHERE kind='account')
    RETURNING 1
  )
  SELECT (SELECT count(*)::integer FROM page) AS size,
         (SELECT count(*)::integer FROM removed) AS removed,
         CASE WHEN EXISTS (SELECT FROM page WHERE kind='account') THEN (
           SELECT json_agg(json_build_object('route',route,'id',source_id,'kind',kind)
                           ORDER BY route,source_id,kind) FROM page
         ) END AS mixed
  FROM admitted WHERE due`;

// These bounds help discovery_copy_generation on both the lock and the delete.
// Only members of the original ordered run qualify, including on a concurrent change.
const mixedRetirementKey = `c.prefix=$1 AND c.generation=$2 AND c.kind<>'account'
    AND (c.route,c.source_id,c.kind)=(p.route,p.source_id,p.kind)
    AND (c.route,c.source_id,c.kind) >= (($3::integer[])[1],($4::uuid[])[1],($5::text[])[1])
    AND (c.route,c.source_id,c.kind) <= (
      ($3::integer[])[$6::integer],($4::uuid[])[$6::integer],($5::text[])[$6::integer]
    )`;

// Physical custody has ended. A competing worker can own some of these keys.
// Lock the exact run in page order and leave the entire run for a fresh turn
// if one key is busy or gone. No row lock crosses an Account operation.
const retireMixedRun = `WITH mixed_keys AS MATERIALIZED (
    SELECT c.route,c.source_id,c.kind
    FROM search.discovery_copy c, unnest($3::integer[],$4::uuid[],$5::text[]) AS p(route,source_id,kind)
    WHERE ${mixedRetirementKey}
    ORDER BY c.route,c.source_id,c.kind FOR UPDATE OF c SKIP LOCKED
  )
  DELETE FROM search.discovery_copy c USING mixed_keys p
  WHERE ${mixedRetirementKey}
    AND (SELECT count(*) FROM mixed_keys)=$6::integer`;

/** Internal worker step. Even a complete last page needs another, fresh empty observation. */
export async function retireDiscovery(
  pool: Pool,
  search: OpenSearch,
  target: DiscoveryGeneration,
  active: DiscoveryGeneration | undefined,
  parent: SearchTurn,
  canDrain?: () => boolean,
) {
  const turn = admitSearchTurn({
    deadline: Math.min(parent.deadline, Date.now() + DISCOVERY_RETIREMENT_MS),
    signal: parent.signal,
  });
  search = turn.search(search);
  try {
    return await runSearchTurn(turn, async () => {
      if (!target.uuid || !target.incarnation)
        throw new SearchUnavailableError('Discovery retirement identity is unavailable');
      const index = discoveryIndexName(target.prefix, target.generation);
      const coordinates = [target.prefix, target.generation, active?.generation ?? null, target.uuid, target.incarnation];
      const due = async (client: PoolClient) =>
        (await client.query<{ due: boolean }>(discoveryRetirementDue, coordinates)).rows[0]?.due === true;
      const dispatchBefore = Math.min(turn.deadline, Date.now() + RETIREMENT_DISPATCH_MS);
      const reclaim = () =>
        withSearchConnection(pool, async (client) => {
          // Grace-period ticks need only one bounded read, without taking writer custody.
          if (!(await due(client))) return;
          const lock = await client.query<{ locked: boolean }>(
            'SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',
            [index],
          );
          if (lock.rows[0]?.locked !== true) return;
          try {
            // Recheck grace, state and the captured identity while holding physical-target custody.
            if (!(await due(client))) return;
            const physical = await readDiscoveryPhysicalIdentity(search, index);
            // A different UUID proves the old copy gone. An unchanged UUID with changed metadata does not.
            if (physical?.uuid === target.uuid) {
              if (physical.incarnation !== target.incarnation)
                throw new SearchUnavailableError('Discovery retirement physical incarnation changed');
              try {
                const deleted = await search.request<{ acknowledged?: boolean }>('DELETE', `/${index}`);
                if (deleted.status !== 404 && (deleted.status !== 200 || deleted.body?.acknowledged !== true))
                  throw new SearchUnavailableError('Discovery retirement deletion is unconfirmed');
              } catch (error) {
                if (!(error instanceof OpenSearchError && error.status === 404)) throw error;
              }
              if ((await readDiscoveryPhysicalIdentity(search, index))?.uuid === target.uuid)
                throw new SearchUnavailableError('Discovery retirement physical copy remains');
            }
            // Finish the autocommit statement before releasing physical writer custody.
            return (await client.query<RetirementPage>(retireDiscoveryLocators, coordinates)).rows[0];
          } finally {
            try {
              const unlocked = await client.query<{ unlocked: boolean }>(
                'SELECT pg_advisory_unlock(hashtextextended($1,0)) AS unlocked',
                [index],
              );
              if (unlocked.rows[0]?.unlocked !== true) throw new Error('Discovery retirement lock was not held');
            } catch (error) {
              discardConnection(client, retirementFailure(error));
              throw error;
            }
          }
        });
      let page = await reclaim();
      if (!page) return;
      if (page.mixed === null && page.size > 0) {
        for (let pages = 1; ; pages++) {
          if (page.removed !== page.size) throw new SearchUnavailableError('Discovery retirement locator page changed');
          if (
            page.size !== RETIREMENT_PAGE_SIZE ||
            pages >= RETIREMENT_PAGES_PER_TURN ||
            !canDrain?.() ||
            Date.now() >= dispatchBefore
          )
            return;
          // A new checkout, generation lock and physical observation for every page.
          // Mixed and terminal pages wait for the next ordinary turn.
          page = await reclaim();
          if (!page || page.mixed !== null || page.size === 0) return;
        }
      }
      // Release the session and lock before Access can acquire its own connection.
      const copies = page.mixed ?? [];
      for (let start = 0; start < copies.length; ) {
        const copy = copies[start]!;
        if (copy.kind === 'account') {
          const status = await withSearchConnection(pool, (client) => readErasureStatus(client, copy.id));
          if (status) {
            await turn.call(() => registerRetiredErasure(pool, target, copy.id));
            await turn.call(() =>
              resolveLateErasureItem(
                { pool },
                { accountId: copy.id, participant: 'search', locator: copyLocator(target) },
              ),
            );
          }
        } else {
          let end = start + 1;
          const cap = Math.min(copies.length, start + MIXED_RETIREMENT_LIMIT);
          while (end < cap && copies[end]!.kind !== 'account') end++;
          // Avoid an extra scalar tail that would wait on an otherwise skippable final key.
          if (
            end - start === MIXED_RETIREMENT_LIMIT &&
            end < copies.length &&
            copies[end]!.kind !== 'account' &&
            (end + 1 === copies.length || copies[end + 1]!.kind === 'account')
          )
            end--;
          if (end > start + 1) {
            const run = copies.slice(start, end);
            const removed = await withSearchConnection(pool, (client) =>
              client.query(retireMixedRun, [
                target.prefix,
                target.generation,
                run.map((key) => key.route),
                run.map((key) => key.id),
                run.map((key) => key.kind),
                run.length,
              ]),
            );
            if (removed.rowCount !== run.length) return;
            start = end;
            continue;
          }
        }
        await withSearchConnection(pool, (client) =>
          client.query(
            'DELETE FROM search.discovery_copy WHERE route=$1 AND source_id=$2 AND prefix=$3 AND generation=$4 AND kind=$5',
            [copy.route, copy.id, target.prefix, target.generation, copy.kind],
          ),
        );
        start++;
      }
      if (copies.length) return;
      await withSearchConnection(pool, async (client) => {
        try {
          await client.query('BEGIN');
          const retired = await client.query(
            `UPDATE search.discovery_generation SET state='retired'
             WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND state='retiring'
               AND index_uuid=$3 AND incarnation=$4::uuid
               AND NOT search.discovery_book_view_bound(prefix,generation,index_uuid,incarnation)
               AND NOT EXISTS (SELECT 1 FROM search.discovery_copy WHERE prefix=$1 AND generation=$2)
             RETURNING generation`,
            [target.prefix, target.generation, target.uuid, target.incarnation],
          );
          if (retired.rowCount) {
            await client.query('DELETE FROM search.discovery_population WHERE prefix=$1 AND generation=$2', [
              target.prefix,
              target.generation,
            ]);
            await client.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1', [
              discoveryConsumer(target.prefix, target.generation),
            ]);
          }
          await client.query('COMMIT');
        } catch (error) {
          try {
            await client.query('ROLLBACK');
          } catch (cleanupError) {
            discardConnection(client, retirementFailure(cleanupError));
          }
          throw error;
        }
      });
    });
  } finally {
    turn.close();
  }
}
