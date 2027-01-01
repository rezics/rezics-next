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
