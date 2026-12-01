import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool, PoolClient } from 'pg';
import { classifyUnavailability } from '../access/unavailable.ts';
import { ProblemError } from '../http/problem-error.ts';

type Phase =
  | 'reserved_admission'
  | 'normal_admission'
  | 'authentication'
  | 'exposure'
  | 'containing_thread'
  | 'revision_selection'
  | 'revision_candidates'
  | 'revision_currentness'
  | 'thread'
  | 'board'
  | 'thread_currentness'
  | 'board_currentness'
  | 'access_time'
  | 'access_prepare'
  | 'access_check'
  | 'identity'
  | 'subjects'
  | 'media'
  | 'ratings'
  | 'actions';

type Timing = {
  deadline: number;
  started: number;
  phaseTimes: Partial<Record<Phase, number>>;
  firstDeadline?: { phase: Phase; elapsed_ms: number };
  pool: { checkouts: number; pending: number; peak_waiting: number; max_checkout_ms: number };
  ended: boolean;
  logged: boolean;
};

const timingScope = new AsyncLocalStorage<Timing | undefined>();

export function withPostHistoryTiming<T>(deadline: number | undefined, run: () => T | Promise<T>): T | Promise<T> {
  if (deadline === undefined) return timingScope.getStore() ? timingScope.run(undefined, run) : run();
  const started = performance.now();
  const timing: Timing = {
    deadline,
    started,
    phaseTimes: {},
    pool: { checkouts: 0, pending: 0, peak_waiting: 0, max_checkout_ms: 0 },
    ended: false,
    logged: false,
  };
  return timingScope.run(timing, async () => {
    try {
      return await run();
    } finally {
      timing.ended = true;
    }
  });
}

/** Inclusive elapsed time by phase. Nested and concurrent work can overlap. */
export function measurePostHistoryPhase<T>(phase: Phase, run: () => Promise<T>): Promise<T> {
  const timing = timingScope.getStore();
  if (!timing || timing.ended) return run();
  const started = performance.now();
  return (async () => {
    try {
      return await run();
    } catch (error) {
      if (
        !timing.ended &&
        !timing.firstDeadline &&
        ((error instanceof ProblemError && error.code === 'deadline_exceeded') ||
          classifyUnavailability(error) === 'deadline')
      )
        timing.firstDeadline = { phase, elapsed_ms: performance.now() - timing.started };
      throw error;
    } finally {
      if (!timing.ended) timing.phaseTimes[phase] = (timing.phaseTimes[phase] ?? 0) + performance.now() - started;
    }
  })();
}

export function checkoutWithPostHistoryTiming(pool: Pool): Promise<PoolClient> {
  const timing = timingScope.getStore();
  if (!timing || timing.ended) return pool.connect();
  const started = performance.now();
  const checkout = pool.connect();
  const counts = timing.pool;
  counts.checkouts++;
  counts.pending++;
  counts.peak_waiting = Math.max(counts.peak_waiting, pool.waitingCount);
  return checkout.finally(() => {
    if (timing.ended) return;
    counts.pending--;
    counts.max_checkout_ms = Math.max(counts.max_checkout_ms, performance.now() - started);
  });
}

/** Fixed-size diagnostics with no resource, actor, query or body data. */
export function postHistoryTimingSnapshot() {
  const timing = timingScope.getStore();
  if (!timing || timing.ended || timing.logged) return;
  timing.logged = true;
  return {
    elapsed_ms: performance.now() - timing.started,
    remaining_ms: timing.deadline - Date.now(),
    inclusive_phases_ms: { ...timing.phaseTimes },
    first_deadline: timing.firstDeadline,
    pool_checkout: { ...timing.pool },
  };
}
