import { AsyncLocalStorage } from 'node:async_hooks';

const phases = [
  'before_command',
  'knowledge_body_prepare',
  'command_overhead',
  'time_mint',
  'access_prepare',
  'gate_wait',
  'transaction_pool_wait',
  'transaction_body',
  'knowledge_account_lock',
  'knowledge_notebook_lock',
  'knowledge_document_lock',
  'knowledge_revision_write',
  'knowledge_media_claim',
  'event_fence',
  'commit',
  'writable_wait',
  'contention_pause',
  'retry_admission',
  'request_completion',
] as const;
type Phase = (typeof phases)[number];
type Timing = {
  started: number;
  boundary: number;
  phase: Phase;
  durations: Record<Phase, number>;
  rejections?: Partial<Record<Phase, number>>;
  retries: number;
  ended: boolean;
  logged: boolean;
};
const timings = new AsyncLocalStorage<Timing>();

/** Request-local diagnostics only: no wall clock, SQL, body or retained attempt history. */
export async function withCommandTiming<T>(run: () => T | Promise<T>): Promise<T> {
  const existing = timings.getStore();
  if (existing && !existing.ended) return await run();
  const started = performance.now();
  const timing: Timing = {
    started,
    boundary: started,
    phase: 'before_command',
    durations: Object.fromEntries(phases.map((phase) => [phase, 0])) as Record<Phase, number>,
    retries: 0,
    ended: false,
    logged: false,
  };
  return timings.run(timing, async () => {
    try {
      return await run();
    } finally {
      timing.ended = true;
    }
  });
}

export function commandPhase(phase: Phase): void {
  const timing = timings.getStore();
  if (!timing || timing.ended) return;
  const now = performance.now();
  timing.durations[timing.phase] += now - timing.boundary;
  timing.boundary = now;
  timing.phase = phase;
}

function recordRejection(timing: Timing, phase: Phase): void {
  if (timing.ended) return;
  timing.rejections ??= {};
  timing.rejections[phase] = (timing.rejections[phase] ?? 0) + 1;
}

export function measureCommandSyncPhase<T>(phase: Phase, run: () => T): T {
  const timing = timings.getStore();
  if (!timing || timing.ended) return run();
  const previous = timing.phase;
  commandPhase(phase);
  try {
    return run();
  } catch (error) {
    recordRejection(timing, phase);
    throw error;
  } finally {
    commandPhase(previous);
  }
}

export function measureCommandPhase<T>(phase: Phase, run: () => Promise<T>): Promise<T> {
  const timing = timings.getStore();
  if (!timing || timing.ended) return run();
  return measureAsync(timing, phase, run);
}

async function measureAsync<T>(timing: Timing, phase: Phase, run: () => Promise<T>): Promise<T> {
  const previous = timing.phase;
  commandPhase(phase);
  try {
    return await run();
  } catch (error) {
    recordRejection(timing, phase);
    throw error;
  } finally {
    // Include failed attempts. A retired checkout can settle after the caller has moved on.
    if (timing.phase === phase) commandPhase(previous);
  }
}

export function countContentionRetry(): void {
  const timing = timings.getStore();
  if (timing && !timing.ended) timing.retries++;
}

export function commandTimingSnapshot(once = false) {
  const timing = timings.getStore();
  if (!timing || timing.ended || (once && timing.logged)) return undefined;
  if (once) timing.logged = true;
  const now = performance.now();
  const durations = { ...timing.durations };
  durations[timing.phase] += now - timing.boundary;
  const dominant = phases.reduce((a, b) => (durations[a] >= durations[b] ? a : b));
  return {
    elapsed_ms: now - timing.started,
    phases_ms: durations,
    ...(timing.rejections && { phase_rejections: { ...timing.rejections } }),
    contention_retries: timing.retries,
    dominant_phase: dominant,
  };
}
