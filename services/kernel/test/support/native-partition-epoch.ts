import type { Pool } from 'pg';

/** Model the controlled native owner migration as one coherent partition/domain change. */
export async function setNativePartitionEpochForFixture(
  db: { readonly admin: Pool },
  partition: number,
  epoch: number,
): Promise<void> {
  const client = await db.admin.connect();
  try {
    await client.query('BEGIN');
    // live_copy_domain is immutable to application writers; fixture owner rotation
    // represents the controlled native migration that reconciles both rows together.
    await client.query("SET LOCAL session_replication_role='replica'");
    await client.query('UPDATE core.partition SET epoch=$2 WHERE partition_no=$1', [partition, epoch]);
    await client.query('UPDATE access.live_copy_domain SET epoch=$2 WHERE partition_no=$1', [partition, epoch]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  const owner = (
    await db.admin.query<{ epoch: number; domain_epoch: number; state: string; write_state: string }>(
      `SELECT p.epoch,d.epoch AS domain_epoch,d.state,p.write_state
       FROM core.partition p JOIN access.live_copy_domain d USING(partition_no)
       WHERE p.partition_no=$1`,
      [partition],
    )
  ).rows[0];
  if (
    !owner ||
    owner.epoch !== epoch ||
    owner.domain_epoch !== epoch ||
    owner.state !== 'active' ||
    owner.write_state !== 'active'
  )
    throw new Error('Native owner fixture did not reconcile the active partition epoch');
}
