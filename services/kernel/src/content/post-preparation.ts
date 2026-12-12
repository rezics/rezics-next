import type { Pool } from 'pg';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { boundedReadWindow } from '../database/bounded-read-window.ts';
import { hasQueryAccounting } from '../database/pool.ts';

// Count extra preparation workers, never checked-out clients. Each access owner
// still releases its own read before moving to the next partition.
const extraWorkers = new WeakMap<Pool, number>();

/** Prepare independent siblings before the resource snapshot. Retain input order
 * and join all dispatched work before releasing the pass's authoritative time. */
export async function prepareSiblingPosts<T>(
  pool: Pool,
  deadline: number,
  ids: readonly string[],
  prepare: (id: string) => Promise<T>,
): Promise<T[]> {
  const maximum = pool.options.max ?? 10;
  const limit = Math.min(3, Math.floor(maximum / 4));
  const metered = hasQueryAccounting(pool);
  const results: T[] = [];
  while (results.length < ids.length) {
    requireAccessDeadline(deadline);
    const active = extraWorkers.get(pool) ?? 0;
    const busy = pool.totalCount - pool.idleCount;
    const extra =
      metered || pool.waitingCount > 0 || busy >= maximum / 2
        ? 0
        : Math.min(limit - active, ids.length - results.length - 1);
    if (extra <= 0) {
      results.push(await prepare(ids[results.length]!));
      continue;
    }
    extraWorkers.set(pool, active + extra);
    try {
      const width = extra + 1;
      const group = ids.slice(results.length, results.length + width);
      results.push(...(await boundedReadWindow(group, width, prepare, () => requireAccessDeadline(deadline))));
    } finally {
      const remaining = extraWorkers.get(pool)! - extra;
      if (remaining === 0) extraWorkers.delete(pool);
      else extraWorkers.set(pool, remaining);
    }
  }
  return results;
}
