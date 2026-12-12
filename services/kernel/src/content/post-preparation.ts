import type { Pool } from 'pg';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { boundedReadWindow } from '../database/bounded-read-window.ts';
import { hasQueryAccounting } from '../database/pool.ts';

// A gap between checkouts does not imply that the other pages have finished.
// Once visits overlap, keep the pool on one worker per page until all have left.
const listings = new WeakMap<Pool, { active: number; overlapped: boolean }>();

export async function withPostListing<T>(pool: Pool, read: () => Promise<T>): Promise<T> {
  let group = listings.get(pool);
  if (group) {
    group.active++;
    group.overlapped = true;
  } else {
    group = { active: 1, overlapped: false };
    listings.set(pool, group);
  }
  try {
    return await read();
  } finally {
    if (--group.active === 0) listings.delete(pool);
  }
}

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
    const busy = pool.totalCount - pool.idleCount;
    const extra =
      metered || listings.get(pool)?.overlapped !== false || pool.waitingCount > 0 || busy > 0
        ? 0
        : Math.min(limit, ids.length - results.length - 1);
    if (extra <= 0) {
      results.push(await prepare(ids[results.length]!));
      continue;
    }
    const width = extra + 1;
    const group = ids.slice(results.length, results.length + width);
    results.push(...(await boundedReadWindow(group, width, prepare, () => requireAccessDeadline(deadline))));
  }
  return results;
}
