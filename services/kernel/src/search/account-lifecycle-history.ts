import { nativeSourceQuery } from '../database/native-source-query.ts';
import type { HistoryTransaction } from '../history/contract/index.ts';
import { discoveryConsumer, isAdmittedSearchPrefix } from './consumer-name.ts';
import generations from './account-lifecycle-generations.sql';
import checkpoint from './account-lifecycle-checkpoint.sql';
import behind from './account-lifecycle-behind.sql';

/** A direct log reader is independent of effects dispatch. Allocation pins all
 * homes at their existing heads before a generation becomes visible. Keep the
 * current pins and their owner rows locked until the outbox write commits. */
export async function lockAccountLifecycleSearchConsumers(
  tx: HistoryTransaction,
  partition: number,
  position: bigint,
): Promise<boolean> {
  const prefix = process.env.KERNEL_SEARCH_PREFIX ?? 'rezics-';
  if (!isAdmittedSearchPrefix(prefix) || position < 1n) return false;
  const live = await nativeSourceQuery(tx, generations, { prefix });
  // The same live quota as allocateDiscovery, with one corrupt overflow row.
  if (live.length > 3) return false;
  for (const row of live) {
    const generation = Number(row.generation);
    if (!Number.isSafeInteger(generation) || generation < 1) return false;
    const pin = await nativeSourceQuery(tx, checkpoint, {
      partition_no: partition,
      consumer: discoveryConsumer(prefix, generation),
      position,
    });
    if (!pin) return false;
  }
  // Other deployments and public-filter creation have their own pins. A
  // negative indexed seek covers them even before Subject retention is enabled.
  return !(await nativeSourceQuery(tx, behind, { partition_no: partition, position }));
}
