import { channel } from 'node:diagnostics_channel';
import type { Pool, PoolClient } from 'pg';
import { NestedPoolCheckoutError, withConnection } from '../database/pool.ts';
import { createRelayDiscovery } from './relay-discovery.ts';
import { registerRelayObservation } from './relay-health.ts';
import { CHANGE_SCAN_LIMIT, settleReadyChanges, type Opening, type ProjectionPage } from './change-page.ts';
import type { BatchResult, ProjectionTrace } from './log.ts';
import { type RelayTransportPhase, withRelayTransportParking } from './relay-transport.ts';
import { withScheduledRelay } from './relay-context.ts';

export { observeRelayHealth } from './relay-health.ts';

type RelayHome = { partition_no: number; position: string | bigint };
type QueuedRelayHome = RelayHome & { checkpoint?: bigint };
type RelayScan = { homes: QueuedRelayHome[]; next: number };
type RelayGrant = { relay: Relay; priority: boolean; through: bigint; successor?: RelayHome };
type RelayResumption = { needsAdmission: boolean; resume: () => void };

// A transport can have completed and still be waiting for its database turn.
// Expose the transitions separately, without a partition, position or payload.
type Occupancy = 'idle' | 'active' | 'page' | 'transport' | 'visibility' | 'ready' | 'readmit';
const occupancy = channel('rezics.relay.occupancy');
function transition(consumer: string, from: Occupancy, to: Occupancy) {
  if (occupancy.hasSubscribers) occupancy.publish({ consumer, from, to });
}
export type Relay = {
  consumer: string;
  /** A sealed owner proof may retire unchanged slices at discovery. */
  projectionPage?: ProjectionPage;
  run(partition: number, trace?: (progress: ProjectionTrace) => void): Promise<BatchResult>;
  scanPriority?(client: PoolClient): Promise<readonly RelayHome[]>;
  /** Defer dispatch while the consumer can prove a durable dependency at the checkpoint. */
  blockedHomes?(client: PoolClient, homes: number[]): Promise<ReadonlySet<number>>;
};

type RelayRelease = BatchResult['status'] | 'failed' | 'interrupted' | 'parked';
type RelayResume = {
  resumed: true;
  parkedGrantSequence: number;
  transportSettledAtMs: number;
  transportPhase?: RelayTransportPhase;
};
type RelayScheduleEdge = { consumer: string } & (
  | { kind: 'scan'; homes: { partition: number; through: string }[] }
  | ({ kind: 'claim'; partition: number; through: string } & Partial<RelayResume>)
  | { kind: 'release'; partition: number; outcome: RelayRelease }
  | { kind: 'reset' }
);
export type RelayScheduleObservation = RelayScheduleEdge & { session: string; sequence: number; atMs: number };
export type RelayProjectionObservation = {
  session: string;
  sequence: number;
  grantSequence: number;
  batch: number;
  consumer: string;
  partition: number;
  atMs: number;
  progress: ProjectionTrace;
};

/** Default in-flight relay homes. A max-one pool shares its only connection; larger pools keep one slot free. */
export function relayConcurrencyForPool(pool: Pool, ceiling = 4): number {
  const max = pool.options.max ?? 10;
  if (!Number.isInteger(max) || max < 1) return 1;
  if (!Number.isSafeInteger(ceiling) || ceiling < 1) throw new RangeError('Invalid relay concurrency ceiling');
  return max <= 1 ? 1 : Math.min(ceiling, max - 1);
}

// Effects, Semantic, Rating and Search can each install a scheduler on the same
// worker pool. Their individual ceilings must not consume the same free slot.
const relaySlots = new WeakMap<Pool, { active: number; waiting: Set<() => void> }>();

function sharedRelaySlots(pool: Pool) {
  const limit = Math.max(1, (pool.options.max ?? 10) - 1);
  let slots = relaySlots.get(pool);
  if (!slots) relaySlots.set(pool, (slots = { active: 0, waiting: new Set() }));
  const state = slots;
  return {
    acquire(resume: () => void) {
      if (state.active >= limit || state.waiting.size) {
        state.waiting.add(resume);
        return false;
      }
      state.active++;
      return true;
    },
    release() {
      state.active--;
      const next = state.waiting.values().next().value;
      if (next) {
        state.waiting.delete(next);
        state.active++;
        next();
      }
    },
    cancel(resume: () => void) {
      state.waiting.delete(resume);
    },
    hasWaiter: () => state.waiting.size > 0,
  };
}

/** A command already holds the only connection; do not queue behind it until the next interval. */
function maxOnePoolBusy(pool: Pool): boolean {
  const max = pool.options.max ?? 10;
  return max <= 1 && (pool.waitingCount > 0 || (pool.totalCount > 0 && pool.idleCount === 0));
}

function isPoolAcquireTimeout(error: unknown): boolean {
  return (
    error instanceof NestedPoolCheckoutError ||
    (error instanceof Error && /timeout exceeded when trying to connect/i.test(error.message))
  );
}

export function startRelays(
  pool: Pool,
  relays: Relay[],
  options: {
    intervalMs?: number;
    concurrency?: number;
    paused?: boolean;
    /** Count active homes and ordinary transport waits against this admission limit. */
    maxTransportHomes?: number;
    /** Bound extra homes waiting only for visibility of a dispatched effect. */
    maxParkedVisibilityHomes?: number;
    /** Observe an ordinary scan and the lifetime of its scheduler grant. */
    observeSchedule?: (observation: RelayScheduleObservation) => void;
    /** Observe native batch phases within recorded scheduler grants. */
    observeProjection?: (observation: RelayProjectionObservation) => void;
  } = {},
) {
  const intervalMs = options.intervalMs ?? 100;
  const max = pool.options.max ?? 10;
  const concurrency = options.concurrency ?? relayConcurrencyForPool(pool);
  if (!Number.isInteger(intervalMs) || intervalMs < 1) throw new RangeError('intervalMs must be a positive integer');
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError('concurrency must be a positive integer below the pool size');
  }
  if (max <= 1 ? concurrency !== 1 : concurrency >= max) {
    throw new RangeError('concurrency must be a positive integer below the pool size');
  }
  const maxTransportHomes = options.maxTransportHomes;
  if (maxTransportHomes !== undefined && (!Number.isSafeInteger(maxTransportHomes) || maxTransportHomes < concurrency))
    throw new RangeError('maxTransportHomes must be an integer at least as large as relay concurrency');
  const maxParkedVisibilityHomes = options.maxParkedVisibilityHomes ?? 0;
  if (
    !Number.isSafeInteger(maxParkedVisibilityHomes) ||
    maxParkedVisibilityHomes < 0 ||
    (maxParkedVisibilityHomes > 0 && maxTransportHomes === undefined)
  )
    throw new RangeError('maxParkedVisibilityHomes requires bounded ordinary admission');
  const discover = createRelayDiscovery(pool, intervalMs);
  const slots = sharedRelaySlots(pool);
  const health = new Map(
    relays.map(
      (relay) => [relay, registerRelayObservation(pool, relay.consumer, intervalMs, options.paused ?? false)] as const,
    ),
  );
  let observeSchedule = options.observeSchedule;
  let observeProjection = options.observeProjection;
  const session = observeSchedule ? crypto.randomUUID() : '';
  let sequence = 0;
  let projectionSequence = 0;
  const observe = (edge: RelayScheduleEdge) => {
    try {
      observeSchedule?.({ ...edge, session, sequence: sequence++, atMs: performance.now() });
    } catch {
      // A failed capture ends here. It cannot interfere with a live relay or strand its grant.
      observeSchedule = undefined;
    }
  };
  let paused = options.paused ?? false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = 0;
  let ticking = false;
  const inFlight = new Map<string, RelayGrant>();
  let parkedVisibilityHomes = 0;
  const resumptions: RelayResumption[] = [];
  const hasAdmission = () =>
    maxTransportHomes === undefined || inFlight.size - parkedVisibilityHomes < maxTransportHomes;
  // Each consumer retains its oldest-first scan. A slow consumer can drain that scan
  // while another discovers positions committed since its own last scan.
  const pending = new Map<Relay, RelayScan>();
  // Keep the remainder of an already ordered native scan. Passing the
  // remainder straight to individual dispatch makes overload abandon all
  // sharing after the first page. No local cursor can advance a checkpoint.
  const remainder = new Map<Relay, readonly RelayHome[]>();
  // settleReadyChanges offers at most one receiver per consumer at a time.
  const waitingPages = new Set<(granted: boolean) => void>();
  let preferPage = true;
  const priority = new Map<Relay, RelayScan>();
  let preferPriority = true;
  const stopPositions = new Map<string, string>();
  const waiters: (() => void)[] = [];
  const key = (relay: Relay, partition: number) => `${relays.indexOf(relay)}:${partition}`;
  const rememberSuccessor = (grant: RelayGrant, home: RelayHome) => {
    const through = BigInt(home.position);
    if (through > grant.through && (!grant.successor || through > BigInt(grant.successor.position)))
      grant.successor = home;
  };
  const observeReady = (relay: Relay, scan: RelayScan) => {
    if (observeSchedule)
      observe({
        kind: 'scan',
        consumer: relay.consumer,
        homes: scan.homes
          .slice(scan.next)
          .filter((home) => !inFlight.has(key(relay, home.partition_no)))
          .map((home) => ({ partition: home.partition_no, through: String(home.position) })),
      });
  };
  const notifyIdle = () => {
    if (inFlight.size === 0 && !ticking) for (const resolve of waiters.splice(0)) resolve();
  };
  const idle = () =>
    inFlight.size === 0 && !ticking ? Promise.resolve() : new Promise<void>((resolve) => waiters.push(resolve));

  const readyHomes = async <Home extends RelayHome>(client: PoolClient, relay: Relay, homes: readonly Home[]) => {
    if (!relay.blockedHomes || !homes.length) return homes;
    try {
      const blocked = await relay.blockedHomes(
        client,
        homes.map(({ partition_no }) => partition_no),
      );
      const ready = homes.filter(({ partition_no }) => !blocked.has(partition_no));
      health.get(relay)?.observation.dependencies(homes.length, homes.length - ready.length, Date.now());
      return ready;
    } catch (error) {
      if (!(max <= 1 && isPoolAcquireTimeout(error)))
        console.error(`Relay ${relay.consumer} dependency scan failed`, error);
      health.get(relay)?.observation.dependencies(homes.length, null, Date.now());
      health.get(relay)?.observation.failure('dependency', Date.now());
      return homes;
    }
  };

  const run = async (relay: Relay, home: QueuedRelayHome, singleBatch: boolean, opening?: Opening) => {
    const partition = home.partition_no;
    const through = BigInt(home.position);
    const identity = key(relay, partition);
    const grant: RelayGrant = { relay, priority: singleBatch, through };
    inFlight.set(identity, grant);
    active++;
    transition(relay.consumer, 'idle', 'active');
    let outcome: RelayRelease = 'interrupted';
    let covered = home.checkpoint;
    let reofferCaptured = false;
    let grantSequence = sequence;
    const claim = (resume?: RelayResume) => {
      grantSequence = sequence;
      if (observeSchedule)
        observe({
          kind: 'claim',
          consumer: relay.consumer,
          partition,
          through: String(through),
          ...resume,
        });
    };
    claim();
    let holdingGrant = true;
    const park = async <T>(send: () => Promise<T>, phase?: RelayTransportPhase): Promise<T> => {
      if (!holdingGrant) throw new Error('A parked relay cannot park another transport');
      const needsAdmission = phase === 'visibility' && parkedVisibilityHomes < maxParkedVisibilityHomes;
      if (needsAdmission) parkedVisibilityHomes++;
      holdingGrant = false;
      active--;
      const waiting = needsAdmission ? 'visibility' : 'transport';
      const ready = needsAdmission ? 'readmit' : 'ready';
      transition(relay.consumer, 'active', waiting);
      if (observeSchedule) observe({ kind: 'release', consumer: relay.consumer, partition, outcome: 'parked' });
      slots.release();
      try {
        const response = send();
        dispatch();
        return await response;
      } finally {
        transition(relay.consumer, waiting, ready);
        const resume: RelayResume | undefined = observeSchedule
          ? {
              resumed: true,
              parkedGrantSequence: grantSequence,
              transportSettledAtMs: performance.now(),
              ...(phase && { transportPhase: phase }),
            }
          : undefined;
        // Drain admitted home work even if the scheduler stopped accepting new homes.
        await new Promise<void>((resolve) => {
          resumptions.push({
            needsAdmission,
            resume() {
              if (needsAdmission) parkedVisibilityHomes--;
              active++;
              holdingGrant = true;
              transition(relay.consumer, ready, 'active');
              claim(resume);
              resolve();
            },
          });
          dispatch();
        });
      }
    };
    let nextBatch = 0;
    try {
      for (;;) {
        if (stopped || paused) return;
        let trace: ((progress: ProjectionTrace) => void) | undefined;
        if (observeSchedule && observeProjection) {
          const batch = nextBatch++;
          trace = (progress) => {
            if (!observeSchedule) return;
            try {
              observeProjection?.({
                session,
                sequence: projectionSequence++,
                grantSequence,
                batch,
                consumer: relay.consumer,
                partition,
                atMs: performance.now(),
                progress,
              });
            } catch {
              // A failed phase sink must not interrupt a claimed batch.
              observeProjection = undefined;
            }
          };
        }
        const start = () => (trace ? relay.run(partition, trace) : relay.run(partition));
        const first = opening;
        opening = undefined;
        const result = await withScheduledRelay(
          pool,
          () =>
            withRelayTransportParking(pool, maxTransportHomes === undefined ? undefined : park, () =>
              first ? first(start) : start(),
            ),
          relay.consumer,
        );
        outcome = result.status;
        const advanced = result.status === 'read' && (covered === undefined || result.position > covered);
        if (result.status === 'read') covered = result.position;
        if (result.status === 'read' && advanced && result.envelopes > 0)
          health.get(relay)?.observation.progress(Date.now(), partition);
        if (result.status === 'stopped') {
          health.get(relay)?.observation.failure('stopped', Date.now());
          if (stopPositions.get(identity) !== String(result.position)) {
            stopPositions.set(identity, String(result.position));
            console.warn(
              `Relay ${relay.consumer} stopped at partition ${partition} position ${result.position}: ${result.reason}`,
            );
          }
          return;
        }
        if (singleBatch || result.status === 'busy' || result.envelopes === 0 || result.position >= through) return;
        if (pending.size > 0 || priority.size > 0 || waitingPages.size > 0 || slots.hasWaiter()) {
          // Give waiting homes a turn at the batch boundary, including homes on this scheduler.
          // Keep the captured remainder queued even if the next scan is blocked.
          reofferCaptured = advanced;
          return;
        }
      }
    } catch (error) {
      outcome = 'failed';
      health.get(relay)?.observation.failure('apply', Date.now());
      if (!(max <= 1 && isPoolAcquireTimeout(error)))
        console.error(`Relay ${relay.consumer} failed on partition ${partition}`, error);
    } finally {
      inFlight.delete(identity);
      active--;
      transition(relay.consumer, 'active', 'idle');
      if (observeSchedule) observe({ kind: 'release', consumer: relay.consumer, partition, outcome });
      const successor = grant.successor ?? (reofferCaptured ? home : undefined);
      if (
        !paused &&
        !stopped &&
        outcome === 'read' &&
        successor &&
        covered !== undefined &&
        covered < BigInt(successor.position)
      ) {
        // The next ordinary turn reads the committed checkpoint under a fresh grant.
        const scan = pending.get(relay) ?? { homes: [], next: 0 };
        scan.homes.push({ ...successor, checkpoint: covered });
        pending.set(relay, scan);
        observeReady(relay, scan);
      }
      slots.release();
      notifyIdle();
    }
  };

  const resume = () => dispatch(true);
  const canStart = () => !stopped && !paused && hasAdmission() && (pending.size > 0 || priority.size > 0);
  const dispatch = (granted = false, fresh?: { scan: RelayScan; openings: ReadonlyMap<number, Opening> }) => {
    while (active < concurrency) {
      // An ordinary resumption already holds its admission and can make room
      // for a visibility resumption waiting ahead of it.
      const room = hasAdmission();
      const ready = resumptions.findIndex(({ needsAdmission }) => !needsAdmission || room);
      const scalar = canStart();
      const urgent = scalar && priority.size > 0 && (preferPriority || !pending.size);
      const page =
        waitingPages.size > 0 && !urgent && (preferPage || !scalar) ? waitingPages.values().next().value : undefined;
      if (ready < 0 && !scalar && !page) break;
      if (!granted && !slots.acquire(resume)) return;
      granted = true;
      if (ready >= 0) {
        const [finishTransport] = resumptions.splice(ready, 1);
        granted = false;
        finishTransport!.resume();
        continue;
      }
      if (page) {
        // Charge both seats together. With a backlog the next ordinary
        // home gets a turn before a second page, even after a refusal.
        granted = false;
        active++;
        preferPage = false;
        page(true);
        continue;
      }
      const queue = urgent ? priority : pending;
      const [relay, partitions] = queue.entries().next().value!;
      queue.delete(relay);
      const row = partitions.homes[partitions.next++];
      if (!row) continue;
      // An exhausted scan is not pending work, even when every grant is occupied.
      // Rotate consumers only when this scan still has another home to offer.
      if (partitions.next < partitions.homes.length) queue.set(relay, partitions);
      const grant = inFlight.get(key(relay, row.partition_no));
      if (grant) {
        if (!urgent) rememberSuccessor(grant, row);
        continue;
      }
      granted = false;
      // Priority work can bring a home forward by one batch. Oldest-first dispatch
      // keeps moving even when every scan finds more priority work waiting.
      preferPriority = !urgent;
      if (!urgent) preferPage = true;
      const opening = !urgent && fresh?.scan === partitions ? fresh.openings.get(row.partition_no) : undefined;
      void run(relay, row, urgent, opening).then(() => dispatch());
    }
    if (granted) slots.release();
  };

  const tick = async () => {
    if (stopped || paused || ticking) return;
    ticking = true;
    try {
      if (maxOnePoolBusy(pool)) return;
      const priorityBusy = new Set<Relay>();
      for (const relay of relays) {
        if (stopped || paused) break;
        const scanPriority = relay.scanPriority?.bind(relay);
        if (scanPriority) {
          const homes = await withConnection(pool, async (client) => {
            const demand = await scanPriority(client);
            // A receiving page must yield even if priority was dispatched or
            // deferred by a durable repair before the ordinary scan.
            if (demand.length) priorityBusy.add(relay);
            return readyHomes(client, relay, demand);
          }).catch((error: unknown) => {
            priorityBusy.add(relay);
            health.get(relay)?.observation.failure('priority', Date.now());
            if (!(max <= 1 && isPoolAcquireTimeout(error)))
              console.error(`Relay ${relay.consumer} priority scan failed`, error);
            return [];
          });
          if (stopped || paused) break;
          // A batch may outlast several scans. Keep live homes that still await
          // a turn ahead of homes whose previous batch has already started.
          const live = new Map(homes.map((home) => [home.partition_no, home]));
          const waiting: RelayHome[] = [];
          const previous = priority.get(relay);
          if (previous)
            for (let index = previous.next; index < previous.homes.length; index++) {
              const home = live.get(previous.homes[index]!.partition_no);
              if (home) {
                waiting.push(home);
                live.delete(home.partition_no);
              }
            }
          waiting.push(...live.values());
          if (waiting.length) priority.set(relay, { homes: waiting, next: 0 });
          else priority.delete(relay);
          dispatch();
        }
      }
      if (paused || stopped) return;
      const available = relays.filter((relay) => !pending.has(relay));
      if (!available.length) return;
      const sampledAt = Date.now();
      const backlogs = await discover(
        available.filter((relay) => !remainder.has(relay)).map((relay) => relay.consumer),
      );
      const readyByRelay = new Map<Relay, readonly RelayHome[]>();
      const tails = new Map<Relay, readonly RelayHome[]>();
      for (const relay of available) {
        const fresh = backlogs.get(relay.consumer);
        if (fresh && !paused && !stopped) health.get(relay)?.observation.poll(fresh, sampledAt);
        const ordered = remainder.get(relay) ?? fresh!;
        const backlog =
          relay.projectionPage && ordered.length > CHANGE_SCAN_LIMIT ? ordered.slice(0, CHANGE_SCAN_LIMIT) : ordered;
        if (backlog !== ordered) tails.set(relay, ordered.slice(CHANGE_SCAN_LIMIT));
        const ready =
          relay.blockedHomes && backlog.length
            ? await withConnection(pool, (client) => readyHomes(client, relay, backlog))
            : backlog;
        if (paused || stopped) return;
        readyByRelay.set(relay, ready);
      }
      // The scan owns this bounded pass. A pause waits for this tick. Never
      // include an existing grant or a home blocked by a durable repair.
      const closed = () => stopped || paused;
      // A full scheduler yields at a batch boundary. Stop waiting after
      // one stalled turn in this scan so the next priority poll can run.
      let stalled = false;
      const reservePage = () => {
        const turn = Promise.withResolvers<boolean>();
        let deadline: ReturnType<typeof setTimeout> | undefined;
        const finish = (granted: boolean) => {
          if (deadline !== undefined) clearTimeout(deadline);
          waitingPages.delete(finish);
          if (!granted && !waitingPages.size && !resumptions.length && !canStart()) slots.cancel(resume);
          turn.resolve(granted);
        };
        waitingPages.add(finish);
        dispatch();
        if (waitingPages.has(finish)) {
          if (stalled) finish(false);
          else
            deadline = setTimeout(() => {
              stalled = true;
              finish(false);
            }, 100);
        }
        return turn.promise;
      };
      const pages = available.map((relay) => {
        if (!relay.projectionPage) return;
        const homes = readyByRelay.get(relay)!;
        const eligible: RelayHome[] = [];
        for (const home of homes) {
          if (!inFlight.has(key(relay, home.partition_no))) eligible.push(home);
          if (eligible.length === CHANGE_SCAN_LIMIT) break;
        }
        const projection = relay.projectionPage;
        const receiver = projection.receive;
        if (!receiver) return settleReadyChanges(pool, relay.consumer, projection, eligible, closed);
        return settleReadyChanges(
          pool,
          relay.consumer,
          {
            ...projection,
            async receive(sources) {
              // No source checkout is held while waiting for both grants.
              const none = new Set<number>();
              const blocked = () =>
                closed() ||
                priorityBusy.has(relay) ||
                (relay.scanPriority && [...inFlight.values()].some((g) => g.relay === relay && g.priority)) ||
                [...sources.keys()].some((home) => inFlight.has(key(relay, home)));
              if ((stalled && active >= concurrency) || blocked() || !(await reservePage())) return none;
              try {
                if (blocked()) return none;
                transition(relay.consumer, 'idle', 'page');
                try {
                  return await receiver(sources);
                } finally {
                  transition(relay.consumer, 'page', 'idle');
                }
              } finally {
                active--;
                slots.release();
                dispatch();
              }
            },
          },
          eligible,
          closed,
        );
      });
      const settled = await Promise.all(pages);
      if (paused || stopped) return;
      for (const [index, relay] of available.entries()) {
        const ready = readyByRelay.get(relay)!;
        const accepted = settled[index]?.accepted;
        if (accepted?.size) health.get(relay)?.observation.progress(Date.now(), accepted);
        const continuation = remainder.has(relay);
        const tail = tails.get(relay);
        if (tail) remainder.set(relay, tail);
        else remainder.delete(relay);
        // A scan can still see the old checkpoint. Only a head beyond the
        // active grant's captured bound can warrant its next ordinary turn.
        if (!continuation) for (const grant of inFlight.values()) if (grant.relay === relay) delete grant.successor;
        const homes = ready.filter((row) => {
          if (settled[index]?.accepted.has(row.partition_no)) return false;
          const grant = inFlight.get(key(relay, row.partition_no));
          if (grant) rememberSuccessor(grant, row);
          return !grant;
        });
        const scan = { homes, next: 0 };
        observeReady(relay, scan);
        if (homes.length) {
          pending.set(relay, scan);
          const openings = settled[index]?.openings;
          dispatch(false, openings?.size ? { scan, openings } : undefined);
          openings?.clear();
        }
      }
    } catch (error) {
      for (const entry of health.values()) entry?.observation.failure('scan', Date.now());
      if (!(max <= 1 && isPoolAcquireTimeout(error))) console.error('Relay partition scan failed', error);
    } finally {
      ticking = false;
      notifyIdle();
      if (!stopped && !paused) timer = setTimeout(() => void tick(), intervalMs);
    }
  };
  void tick();

  return {
    async pause(): Promise<void> {
      const reset = !paused && !stopped;
      paused = true;
      for (const entry of health.values()) entry?.observation.pause(true);
      for (const finish of waitingPages) finish(false);
      remainder.clear();
      if (!resumptions.length) slots.cancel(resume);
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      pending.clear();
      priority.clear();
      for (const grant of inFlight.values()) delete grant.successor;
      if (reset && observeSchedule) for (const { consumer } of relays) observe({ kind: 'reset', consumer });
      await idle();
    },
    resume(): void {
      if (stopped || !paused) return;
      paused = false;
      for (const entry of health.values()) entry?.observation.pause(false);
      void tick();
    },
    async stop(): Promise<void> {
      const reset = !stopped;
      stopped = true;
      for (const entry of health.values()) entry?.retire();
      for (const finish of waitingPages) finish(false);
      remainder.clear();
      if (!resumptions.length) slots.cancel(resume);
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      pending.clear();
      priority.clear();
      if (reset && observeSchedule) for (const { consumer } of relays) observe({ kind: 'reset', consumer });
      await idle();
    },
  };
}
