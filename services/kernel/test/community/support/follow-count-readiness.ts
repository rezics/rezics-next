import { bootstrapFollowCountTargets } from '../../../src/library/adapters/follow-count-bootstrap.ts';
import {
  requireFollowCountHealth,
  sampleFollowCountHealthPage,
} from '../../../src/library/adapters/follow-count-health.ts';
import { bootstrapFollowCountOwner, type CountRuntime } from '../../../src/library/adapters/follow-count-source.ts';
import { FollowCountUnavailableError } from '../../../src/library/contract/index.ts';

// Cover the fresh database before starting the worker. Otherwise the first published thread can reach
// fanout while the cold sweep is still traversing the partition map.
export async function prepareCommunityFollowCounts(counts: CountRuntime) {
  const accounts = await counts.pool.query<{ account_id: string }>(
    "SELECT account_id FROM access.account WHERE state <> 'deleted'",
  );
  for (const { account_id } of accounts.rows) {
    if (!(await bootstrapFollowCountOwner(counts, account_id)).complete)
      throw new Error('Unexpected unfinished follow owner in fresh Community fixture');
  }

  const homes = await counts.pool.query<{ partition_no: number }>(
    'SELECT partition_no FROM library.follow_count_partition ORDER BY partition_no',
  );
  for (let offset = 0; offset < homes.rows.length; offset += 128) {
    const partitions = homes.rows.slice(offset, offset + 128).map(({ partition_no }) => partition_no);
    const pending = await sampleFollowCountHealthPage(counts, partitions);
    if (!pending.length) continue;
    for (const partition of pending) {
      while (!(await bootstrapFollowCountTargets(counts, partition)).complete) {}
    }
    if ((await sampleFollowCountHealthPage(counts, pending)).length)
      throw new Error('Incomplete follow count coverage in fresh Community fixture');
  }
}

// The running effects relay supplies the second half of the native health check.
export async function communityFollowCountsReady(pool: CountRuntime['pool'], deadline: number): Promise<boolean> {
  try {
    await requireFollowCountHealth(pool, deadline);
    return true;
  } catch (error) {
    if (error instanceof FollowCountUnavailableError) return false;
    throw error;
  }
}
