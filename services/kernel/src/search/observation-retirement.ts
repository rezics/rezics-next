import { boundedReadWindow } from '../database/bounded-read-window.ts';

type OwnerPool = Readonly<{ options: Readonly<{ max?: number }> }>;
type Retiring = { active: number; waiters: (() => void)[] };
const retiring = new WeakMap<OwnerPool, Retiring>();

/** Several retiring consumers can share one pool. Keep the queue outside the
 * checkout timer and reserve no client while waiting for a turn. Each close
 * still runs under its original deadline and reports its own custody result. */
export async function settleObservationCloses<T, R>(
  pool: OwnerPool,
  observations: readonly T[],
  close: (observation: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const width = pool.options?.max ?? 10;
  let state = retiring.get(pool);
  if (!state) {
    state = { active: 0, waiters: [] };
    retiring.set(pool, state);
  }
  const queue = state;
  return boundedReadWindow(observations, width, async (observation): Promise<PromiseSettledResult<R>> => {
    if (queue.active < width) queue.active++;
    else await new Promise<void>((resolve) => queue.waiters.push(resolve));
    try {
      return { status: 'fulfilled', value: await close(observation) };
    } catch (reason) {
      return { status: 'rejected', reason };
    } finally {
      // Transfer this slot before a producer can take a second turn.
      const resume = queue.waiters.shift();
      if (resume) resume();
      else queue.active--;
    }
  });
}
