import type { PoolClient } from 'pg';
import { PARTITIONS } from '../route/route.ts';

export const LIVE_COPY_PREFIX = 16;

/** An independent point proof for each home. The first absent seal, inactive
 * placement or unfinished historical inventory terminates the prefix. */
export async function retainedLiveCopyPrefix(
  tx: Pick<PoolClient, 'query'>,
  accountId: string,
  partition: number,
  end: number,
) {
  if (
    !Number.isInteger(partition) ||
    !Number.isInteger(end) ||
    partition < 0 ||
    partition >= end ||
    end > PARTITIONS ||
    end - partition > LIVE_COPY_PREFIX
  )
    throw new TypeError('Invalid live copy seal range');
  const { rows } = await tx.query<{ missing: number }>(
    `SELECT home AS missing FROM generate_series($2::integer,$3::integer-1) home
       WHERE (SELECT true FROM access.live_copy_seal s
         JOIN access.live_copy_domain d USING(partition_no)
         JOIN core.partition p USING(partition_no)
         JOIN access.live_copy_bootstrap b USING(partition_no)
        WHERE s.partition_no=home AND s.account_id=$1 AND s.sealed
          AND d.state='active' AND p.write_state='active'
          AND (d.node,d.epoch)=(p.node,p.epoch) AND p.position>=d.admitted_position
          AND b.covered AND b.sales_covered AND b.work_covered AND b.receipts_covered
        LIMIT 1) IS NOT TRUE ORDER BY home LIMIT 1`,
    [accountId, partition, end],
  );
  return rows[0]?.missing ?? end;
}
