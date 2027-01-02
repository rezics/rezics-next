import type { Pool } from 'pg';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import { PARTITIONS } from '../route/contract.ts';
import type { MainLifecycleReader } from './main-lifecycle-contract.ts';
import { receiveMainLifecycle } from './main-lifecycle-apply.ts';
import visit from './main-lifecycle-visit.sql';
import finish from './main-lifecycle-finish.sql';
import lag from './main-lifecycle-lag.sql';

/** Only the receiver advances revisions. Losing this scheduler in a burst
 * leaves the same visit due, with any committed pages already checkpointed. */
export function lifecycleSweep(pool: Pool, read: MainLifecycleReader) {
  return {
    async step(deadline: number) {
      const home = await withBoundedReadConnection(pool, deadline, (client) => visit.run(client, {}));
      if (
        home?.visit == null ||
        home.partition_no == null ||
        home.last_slot == null ||
        home.deferred == null ||
        !home.began
      )
        throw new Error('Missing Main lifecycle scan cursor');
      const { partition_no, last_slot, visit: slot, began, deferred } = home;
      let failed = !deferred;
      let more = false;
      try {
        if (deferred) return false;
        const page = await receiveMainLifecycle(pool, partition_no, read, deadline);
        failed = false;
        more = page.more;
        return more && !last_slot;
      } finally {
        // A page timeout must still leave time to record failure and move on.
        const last_home = partition_no === PARTITIONS - 1 && (!more || last_slot);
        await withBoundedCommandConnection(pool, Date.now() + 1000, (client) =>
          finish.run(client, { visit: slot, began, deferred, partition_no, failed, more, last_home }),
        );
      }
    },

    async observe(deadline: number) {
      const row = await withBoundedReadConnection(pool, deadline, (client) => lag.run(client, {}));
      if (row?.pending == null || row.stalled == null || row.max_sweep_ms == null)
        throw new Error('Missing Main lifecycle scan cursor');
      return {
        lastSweepAt: row.last_sweep == null ? null : Math.floor(row.last_sweep * 1000),
        maxSweepMs: Math.floor(row.max_sweep_ms),
        pendingHomes: row.pending,
        oldestPendingAt: row.oldest == null ? null : Math.floor(row.oldest * 1000),
        stalledHomes: row.stalled,
      };
    },
  };
}
