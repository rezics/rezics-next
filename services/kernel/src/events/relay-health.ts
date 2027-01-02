import type { Pool } from 'pg';

type RelayFailure = 'scan' | 'priority' | 'dependency' | 'apply' | 'stopped';
type Backlog = readonly { partition_no: number; oldest_pending_at: Date | string | null }[];

type Consumer = RelayObservation | PageObservation;
const observations = new WeakMap<Pool, Set<Consumer>>();

/** Only the owning worker enables observation. Each generation leaves with its scheduler. */
export function observeRelayHealth(pool: Pool) {
  if (observations.has(pool)) throw new Error('Relay observation already installed');
  const rows = new Set<Consumer>();
  observations.set(pool, rows);
  return {
    snapshot: (now: number) => Array.from(rows, (row) => row.snapshot(now)),
    close() {
      if (observations.get(pool) === rows) observations.delete(pool);
      rows.clear();
    },
  };
}

// A durable page worker has no outbox checkpoint. Report actual settled polls
// without manufacturing a watermark or inferring that an account was erased.
export type PageLag = {
  publishedAt?: number;
  oldestPreparedAt?: number | null;
  oldestDeliveryAt?: number | null;
  lastSweepAt?: number | null;
  maxSweepMs?: number;
  pendingHomes?: number;
  oldestPendingAt?: number | null;
  stalledHomes?: number;
};

export function registerPageObservation(pool: Pool, consumer: string, lag?: () => PageLag) {
  const rows = observations.get(pool);
  if (!rows) return;
  const observation = new PageObservation(consumer, lag);
  rows.add(observation);
  return { observation, retire: () => rows.delete(observation) };
}

class PageObservation {
  private polledAt: number | null = null;
  private active = false;
  private lastFailure: { at: number; kind: 'poll' } | null = null;
  private failures = 0;

  constructor(
    private readonly consumer: string,
    private readonly lag?: () => PageLag,
  ) {}

  settle(at: number, active: boolean) {
    this.polledAt = at;
    this.active = active;
  }

  failure(at: number) {
    this.lastFailure = { at, kind: 'poll' };
    this.failures++;
  }

  snapshot(now: number) {
    const { consumer, polledAt, lastFailure, failures } = this;
    const state =
      polledAt === null || now < polledAt
        ? 'unknown'
        : now - polledAt >= 60_000
          ? 'unavailable'
          : this.active
            ? 'working'
            : 'idle';
    return { consumer, state, polledAt, lastFailure, failures, ...this.lag?.() };
  }
}

export function registerRelayObservation(pool: Pool, consumer: string, intervalMs: number, paused: boolean) {
  const rows = observations.get(pool);
  if (!rows) return;
  const observation = new RelayObservation(consumer, Math.max(60_000, intervalMs * 3), paused);
  rows.add(observation);
  return { observation, retire: () => rows.delete(observation) };
}

/** The oldest home stays private to this scheduler. No partition, event or raw error goes into reports. */
class RelayObservation {
  private polledAt: number | null = null;
  private progressedAt: number | null = null;
  private headHome: number | null = null;
  private headSince: number | null = null;
  private oldestPendingAt: number | null = null;
  private pendingHomes = 0;
  private dependencyCheck: { at: number; checked: number; blocked: number | null } | null = null;
  private lastFailure: { at: number; kind: RelayFailure } | null = null;
  private failures = 0;

  constructor(
    private readonly consumer: string,
    private readonly staleMs: number,
    private paused: boolean,
  ) {}

  poll(homes: Backlog, at: number) {
    const head = homes[0]?.partition_no ?? null;
    const oldest = homes[0]?.oldest_pending_at;
    const timestamp = oldest == null ? null : new Date(oldest).getTime();
    // A peer may have cleared the oldest envelope while this scheduler was waiting.
    if (timestamp !== null && this.oldestPendingAt !== null && timestamp > this.oldestPendingAt)
      this.progress(at, this.headHome);
    if (head !== this.headHome || timestamp !== this.oldestPendingAt) this.headSince = head === null ? null : at;
    this.headHome = head;
    this.polledAt = at;
    this.pendingHomes = homes.length;
    this.oldestPendingAt = timestamp;
  }

  progress(at: number, home: number | null | ReadonlySet<number>) {
    if (this.headHome !== null && (typeof home === 'object' ? home?.has(this.headHome) : this.headHome === home))
      this.headSince = Math.max(this.headSince ?? at, at);
    this.progressedAt = Math.max(this.progressedAt ?? at, at);
  }

  dependencies(checked: number, blocked: number | null, at: number) {
    this.dependencyCheck = { at, checked, blocked };
  }

  failure(kind: RelayFailure, at: number) {
    this.lastFailure = { kind, at };
    this.failures++;
  }

  pause(value: boolean) {
    this.paused = value;
    this.dependencyCheck = null;
    this.polledAt = this.headHome = this.headSince = this.oldestPendingAt = null;
    this.pendingHomes = 0;
  }

  private state(now: number) {
    if (this.paused) return 'paused';
    const activity = Math.max(this.polledAt ?? 0, this.progressedAt ?? 0);
    if (this.polledAt === null || now < activity) return 'unknown';
    if (now - activity >= this.staleMs) return 'unavailable';
    if (this.headSince === null) return 'idle';
    if (this.oldestPendingAt === null || !Number.isFinite(this.oldestPendingAt)) return 'unknown';
    // Progress on other homes cannot cover repeated discovery of one blocked head.
    // A long admitted pass with no new scan is not proof of a blocked head.
    if (
      this.polledAt - this.headSince >= this.staleMs ||
      now - Math.max(this.headSince, this.progressedAt ?? 0) >= this.staleMs
    )
      return 'stalled';
    return 'working';
  }

  snapshot(now: number) {
    return {
      consumer: this.consumer,
      state: this.state(now),
      polledAt: this.polledAt,
      progressedAt: this.progressedAt,
      pendingHomes: this.pendingHomes,
      oldestPendingAt: this.oldestPendingAt,
      headSince: this.headSince,
      dependencyCheck: this.dependencyCheck,
      lastFailure: this.lastFailure,
      failures: this.failures,
    };
  }
}
