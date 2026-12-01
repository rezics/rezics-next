import { afterAll, expect, test } from 'bun:test';
import { Pool, type PoolClient } from 'pg';
import { readNativePartitionCoverage, readPartition } from '../src/partition/partition.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated partition-coverage fixture');
const pool = new Pool({ connectionString: databaseUrl });
afterAll(() => pool.end());

async function admitReplacement(client: PoolClient, node: string, home: number | null) {
  // Seed the controlled offline admission on the empty fixture. The actual
  // activation guard on core.partition still verifies the reconciled lineage.
  await client.query('ALTER TABLE access.live_copy_domain DISABLE TRIGGER live_copy_domain_guard');
  await client.query(
    `UPDATE access.live_copy_domain d SET node=$1,epoch=p.epoch+1,domain_id=gen_random_uuid(),admitted_position=p.position
     FROM core.partition p WHERE p.partition_no=d.partition_no AND p.write_state='fenced'
       AND p.partition_no BETWEEN 0 AND 4095 AND ($2::integer IS NULL OR p.partition_no=$2)`,
    [node, home],
  );
  await client.query('ALTER TABLE access.live_copy_domain ENABLE TRIGGER live_copy_domain_guard');
}

test('native topology coverage fences placement and epoch changes while retaining position-only progress', async () => {
  const original = await readNativePartitionCoverage(pool);
  expect(original).toBeString();
  const client = await pool.connect();
  const home = 100;
  try {
    await client.query('BEGIN');
    const root = await readPartition(client, 0);
    if (!root) throw new Error('Expected platform root');

    await client.query('UPDATE core.partition SET position=position+1 WHERE partition_no=$1', [home]);
    expect(await readNativePartitionCoverage(client)).toBe(original);
    await client.query('UPDATE core.partition SET position=position+1,epoch=epoch WHERE partition_no=$1', [home]);
    expect(await readNativePartitionCoverage(client)).toBe(original);

    await client.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [home]);
    expect(await readNativePartitionCoverage(client)).toBeNull();
    await client.query('SAVEPOINT missing_copy_proof');
    await expect(
      client.query("UPDATE core.partition SET epoch=epoch+1,write_state='active' WHERE partition_no=$1", [home]),
    ).rejects.toMatchObject({
      code: '23514',
      message: 'Live copy domain requires native lineage reconciliation before activation',
    });
    await client.query('ROLLBACK TO SAVEPOINT missing_copy_proof');
    expect(await readNativePartitionCoverage(client)).toBeNull();
    await admitReplacement(client, root.node, home);
    await client.query("UPDATE core.partition SET epoch=epoch+1,write_state='active' WHERE partition_no=$1", [home]);
    const replacement = await readNativePartitionCoverage(client);
    expect(replacement).toBeString();
    expect(replacement).not.toBe(original);

    await client.query("UPDATE core.partition SET write_state='moved',moved_to='replacement' WHERE partition_no=$1", [
      home,
    ]);
    expect(await readNativePartitionCoverage(client)).toBeNull();
    await client.query("UPDATE core.partition SET write_state='active',moved_to=NULL WHERE partition_no=$1", [home]);
    const restored = await readNativePartitionCoverage(client);
    expect(restored).toBeString();
    expect(restored).not.toBe(replacement);

    const otherNode = `${root.node}-replacement`;
    await client.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [home]);
    await admitReplacement(client, otherNode, home);
    await client.query("UPDATE core.partition SET node=$1,epoch=epoch+1,write_state='active' WHERE partition_no=$2", [
      otherNode,
      home,
    ]);
    expect(await readNativePartitionCoverage(client)).toBeNull();

    await client.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no BETWEEN 0 AND 4095");
    await admitReplacement(client, otherNode, null);
    await client.query("UPDATE core.partition SET node=$1,epoch=epoch+1,write_state='active' WHERE partition_no=0", [
      otherNode,
    ]);
    expect(await readNativePartitionCoverage(client)).toBeNull();
    await client.query(
      "UPDATE core.partition SET node=$1,epoch=epoch+1,write_state='active' WHERE partition_no BETWEEN 1 AND 4095",
      [otherNode],
    );
    const migrated = await readNativePartitionCoverage(client);
    expect(migrated).toBeString();
    expect(migrated).not.toBe(restored);
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  }
  expect(await readNativePartitionCoverage(pool)).toBe(original);
}, 30_000);
