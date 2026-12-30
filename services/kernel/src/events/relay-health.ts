import type { Pool } from 'pg';

type RelayFailure = 'scan' | 'priority' | 'dependency' | 'apply' | 'stopped';
type Backlog = readonly { oldest_pending_at: Date | string | null }[];

const observations = new WeakMap<Pool, Set<RelayObservation>>();

/** Only the owning worker enables observation. Each generation leaves with its scheduler. */
export function observeRelayHealth(pool: Pool) {
  if (observations.has(pool)) throw new Error('Relay observation already installed');
  const rows = new Set<RelayObservation>();
  observations.set(pool, rows);
  return {
    snapshot: (now: number) => Array.from(rows, (row) => row.snapshot(now)),
    close() {
      if (observations.get(pool) === rows) observations.delete(pool);
      rows.clear();
    },
  };
}

export function registerRelayObservation(pool: Pool, consumer: string, intervalMs: number, paused: boolean) {
  const rows = observations.get(pool);
  if (!rows) return;
  const observation = new RelayObservation(consumer, Math.max(60_000, intervalMs * 3), paused);
  rows.add(observation);
  return { observation, retire: () => rows.delete(observation) };
}

/** Store only the most recent facts. No partitions, events, request data or driver errors. */
class RelayObservation {
  private polledAt: number | null = null;
  private progressedAt: number | null = null;
  private pendingSince: number | null = null;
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
    const oldest = homes[0]?.oldest_pending_at;
    const timestamp = oldest == null ? null : new Date(oldest).getTime();
    // A peer may have cleared the oldest envelope while this scheduler was waiting.
    if (timestamp !== null && this.oldestPendingAt !== null && timestamp > this.oldestPendingAt) this.progress(at);
    this.pendingSince = homes.length ? (this.pendingSince ?? at) : null;
    this.polledAt = at;
    this.pendingHomes = homes.length;
    this.oldestPendingAt = timestamp;
  }

  progress(at: number) {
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
    this.polledAt = this.pendingSince = this.oldestPendingAt = null;
    this.pendingHomes = 0;
  }

  private state(now: number) {
    if (this.paused) return 'paused';
    const activity = Math.max(this.polledAt ?? 0, this.progressedAt ?? 0);
    if (this.polledAt === null || now < activity) return 'unknown';
    if (now - activity >= this.staleMs) return 'unavailable';
    if (this.pendingSince === null) return 'idle';
    if (this.oldestPendingAt === null || !Number.isFinite(this.oldestPendingAt)) return 'unknown';
    if (now - Math.max(this.pendingSince, this.progressedAt ?? 0) >= this.staleMs) return 'stalled';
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
      dependencyCheck: this.dependencyCheck,
      lastFailure: this.lastFailure,
      failures: this.failures,
    };
  }
}
