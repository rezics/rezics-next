import { classifyUnavailability } from '../access/unavailable.ts';
import { ProblemError } from '../http/problem-error.ts';
import { currentPostHistoryTiming, type PostHistoryPhase } from './post-history-timing.ts';

/** Inclusive elapsed time by phase. Nested and concurrent work can overlap. */
export function measurePostHistoryPhase<T>(phase: PostHistoryPhase, run: () => Promise<T>): Promise<T> {
  const timing = currentPostHistoryTiming();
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
