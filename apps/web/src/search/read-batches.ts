import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';

type ReadBatchOptions<T> = {
  signal: AbortSignal;
  current: () => boolean;
  limit: number;
  step: (signal: AbortSignal) => Promise<T>;
  more: (result: T) => boolean;
};

/** Callers serialize runs and wait at each inner read, including the first. */
export async function followReadBatches<T>({ signal, current, limit, step, more }: ReadBatchOptions<T>): Promise<T> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 8) {
    throw new RangeError('limit must be an integer from 1 through 8');
  }

  function assertActive(): void {
    // The caller's current() predicate can itself abort the signal.
    const live = !signal.aborted && current();
    if (!live || signal.aborted) {
      throw new DOMException('Read batch cancelled or retired', 'AbortError');
    }
  }

  assertActive();
  try {
    for (let count = 1; ; count++) {
      const result = await step(signal);
      assertActive();
      if (count === limit) return result;

      const again = more(result);
      assertActive();
      if (!again) return result;
    }
  } catch (error) {
    // A wait or read can reject after its generation was replaced.
    assertActive();
    throw error;
  }
}

/** Count only serial reads, keeping hidden time between them outside this allowance. */
export function createReadBudget(limitMs: number, now: () => number = () => performance.now()) {
  if (!Number.isFinite(limitMs) || limitMs <= 0) throw new RangeError('Invalid read budget');
  let spent = 0;
  return {
    get exhausted() {
      return spent >= limitMs;
    },
    async measure<T>(read: () => Promise<T>) {
      const start = now();
      try {
        return await read();
      } finally {
        // An unreliable interval stops the next read without discarding this one.
        const elapsed = now() - start;
        spent += Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : limitMs;
      }
    },
  };
}

/** A pause can interrupt the visibility wait without terminating the scanner. */
export async function waitForReadWindow(scope: AbortSignal, pause: AbortSignal) {
  scope.throwIfAborted();
  if (pause.aborted) return false;
  const signal = AbortSignal.any([scope, pause]);
  try {
    await nextVisibleRead(signal);
  } catch (error) {
    scope.throwIfAborted();
    if (!pause.aborted || error !== signal.reason) throw error;
  }
  scope.throwIfAborted();
  return !pause.aborted;
}
