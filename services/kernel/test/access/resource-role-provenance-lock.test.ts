import { expect, test } from 'bun:test';
import pg from 'pg';
import { newId, partitionOf } from '../../src/route/route.ts';

test('deferred role delivery can share a checkpoint home while excluding ownership changes', async () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  const checkpoint = await pool.connect();
  const writer = await pool.connect();
  const route = 0x6532;
  const home = partitionOf(route);
  const resource = newId(route);
  const creator = newId(0x4720);
  try {
    await checkpoint.query('BEGIN');
    const inserted = await checkpoint.query(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
       SELECT partition_no,$2,CASE WHEN position>0 THEN epoch END,position
       FROM core.partition WHERE partition_no=$1`,
      [home, 'search_test_' + crypto.randomUUID().replaceAll('-', '')],
    );
    expect(inserted.rowCount).toBe(1);

    await writer.query('BEGIN');
    await writer.query("SET LOCAL lock_timeout='250ms'");
    await writer.query(
      `INSERT INTO access.resource_initialization(route,resource_id,resource_type,creator_id,initialized_at)
       VALUES($1,$2,'semantic.subject',$3,now())`,
      [route, resource, creator],
    );
    await writer.query(
      `INSERT INTO access.resource_role_grant(route,resource_id,subject_kind,subject_id,subject_role,grant_role,valid,transaction_id)
       VALUES($1,$2,'identity',$3,'','semantic.subject.owner','(,)',$4)`,
      [route, resource, creator, crypto.randomUUID()],
    );
    await writer.query('SET CONSTRAINTS ALL IMMEDIATE');
    const { rows } = await writer.query(
      'SELECT side,delivery FROM access.resource_role_provenance WHERE route=$1 AND resource_id=$2',
      [route, resource],
    );
    expect(rows).toContainEqual({ side: 'new', delivery: 'not-applicable' });

    await checkpoint.query('ROLLBACK');
    await checkpoint.query('BEGIN');
    await checkpoint.query("SET LOCAL lock_timeout='250ms'");
    await expect(
      checkpoint.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [home]),
    ).rejects.toMatchObject({ code: '55P03' });
  } finally {
    await Promise.all([checkpoint.query('ROLLBACK'), writer.query('ROLLBACK')]);
    checkpoint.release();
    writer.release();
    await pool.end();
  }
});
