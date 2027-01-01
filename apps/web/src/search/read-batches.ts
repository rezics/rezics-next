import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';

type ReadBatchOptions<T> = {
  signal: AbortSignal;
  current: () => boolean;
  limit: number;
  step: (signal: AbortSignal) => Promise<T>;
  more: (result: T) => boolean;
};

/** Run one bounded continuation. The caller owns the cursor and serializes invocations. */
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
      await nextVisibleRead(signal);
      assertActive();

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
