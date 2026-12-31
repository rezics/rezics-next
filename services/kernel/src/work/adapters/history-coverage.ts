import type { PoolClient } from 'pg';
import { nativeSourceQuery } from '../../database/native-source-query.ts';
import type { HistoryBarrier } from '../../history/contract/index.ts';
import lock from './history-coverage.sql';

type Coverage = { state: 'covered'; cut: string } | { state: 'pending'; gap: string };

/** The caller owns the barrier, home seal and History domain in this same
 * transaction. An origin cut does not substitute for home zero's SDK cut. */
export async function lockHistorySdkCoverage(
  tx: Pick<PoolClient, 'query'>,
  barrier: HistoryBarrier,
  partition: number,
  epoch: number,
): Promise<Coverage> {
  const [row] = await nativeSourceQuery(tx, lock, {
    partition_no: partition,
    epoch,
    account_route: barrier.accountRoute,
    account_id: barrier.accountId,
    version: barrier.version,
    at: barrier.at,
  });
  if (!row) return { state: 'pending', gap: 'sdk-sealed-home-unavailable' };
  if (row.gap !== null) return { state: 'pending', gap: row.gap };
  return { state: 'covered', cut: `sdk:v1:${row.installation}:${row.generation}:${partition}:${epoch}` };
}
