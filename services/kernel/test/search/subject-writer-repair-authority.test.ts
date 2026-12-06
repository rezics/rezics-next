import { expect, test } from 'bun:test';
import pg from 'pg';
import { newId } from '../../src/route/route.ts';

test('ordinary Subject writers can settle a retained acknowledgement without writing the shared repair revision', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const pool = new pg.Pool({ connectionString: url, max: 3 });
  const prefix = `repair-clock-${crypto.randomUUID()}-`;
  const target = prefix + 'subjects-g1';
  const discovery = prefix + 'discovery-g1';
  const first = 1040;
  const second = first + 4;
  const [firstId, secondId] = [newId(first * 16), newId(second * 16)];
  const revisionSql =
    'SELECT revision::text FROM search.public_filter_repair_authority WHERE (physical_target,lane)=($1,0)';
  const readRevision = async (name = target) => {
    const result = await pool.query<{ revision: string }>(revisionSql, [name]);
    return BigInt(result.rows[0]!.revision);
  };
  const enroll = (home: number, id: string, name = target) =>
    pool.query(
      `INSERT INTO search.identity_writer
        (partition_no,physical_target,original_id,incarnation,owner_epoch,writer_token,writer_transaction_id,writer_position)
       VALUES ($1,$2,$3,'allocation',1,$4,$5,1)`,
      [home, name, id, crypto.randomUUID(), crypto.randomUUID()],
    );
  const dispatch = (client: Pick<pg.PoolClient, 'query'>, home: number, name: string, id: string) =>
    client.query(
      `UPDATE search.identity_writer SET dispatch_state='dispatched',relay_intent='exact-intent'
       WHERE (partition_no,physical_target,original_id)=($1,$2,$3) AND dispatch_state='enrolled'`,
      [home, name, id],
    );
  const settle = (client: pg.PoolClient, home: number, id: string) =>
    client.query(
      `UPDATE search.identity_writer SET
         writer_token=NULL,relay_receipt=NULL,dispatch_state='settled',
         source_position=2,settled_transaction_id=$4,settled_position=3,
         visible_transaction_id=$4,visible_position=3
       WHERE (partition_no,physical_target,original_id)=($1,$2,$3) AND relay_receipt='exact-receipt'`,
      [home, target, id, crypto.randomUUID()],
    );

  try {
    await pool.query(
      `INSERT INTO search.identity_writer_gate
        (partition_no,physical_target,consumer,incarnation,write_alias,owner_epoch)
       SELECT home,$2,'subject_repair_clock','allocation',$3,1 FROM unnest($1::int[]) home`,
      [[first, second], target, target + '-writer'],
    );
    const beforeEnrollment = await readRevision();
    const beforeWriter = await pool.connect();
    try {
      await beforeWriter.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      await beforeWriter.query(revisionSql, [target]);
      await enroll(first, firstId);
      await enroll(second, secondId);
      await expect(beforeWriter.query(revisionSql + ' FOR SHARE', [target])).rejects.toMatchObject({ code: '40001' });
    } finally {
      await beforeWriter.query('ROLLBACK');
      beforeWriter.release();
    }
    const pending = await readRevision();
    expect(pending).toBe(beforeEnrollment + 2n);

    // The shared lock would block each former clock update, even across the two writer homes.
    const reader = await pool.connect();
    const firstWriter = await pool.connect();
    const secondWriter = await pool.connect();
    try {
      await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      await reader.query(revisionSql + ' FOR SHARE', [target]);
      async function dispatchAndRetain(client: pg.PoolClient, home: number, id: string) {
        await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        await client.query("SET LOCAL statement_timeout = '1500ms'");
        const gate = await client.query(
          `UPDATE search.identity_writer_gate SET enrollment_generation=enrollment_generation+1
           WHERE (partition_no,physical_target)=($1,$2)`,
          [home, target],
        );
        const sent = await dispatch(client, home, target, id);
        const receipt = await client.query(
          `UPDATE search.identity_writer SET relay_receipt='exact-receipt'
           WHERE (partition_no,physical_target,original_id)=($1,$2,$3) AND dispatch_state='dispatched'`,
          [home, target, id],
        );
        expect([gate.rowCount, sent.rowCount, receipt.rowCount]).toEqual([1, 1, 1]);
        await client.query('COMMIT');
      }
      const writes = await Promise.allSettled([
        dispatchAndRetain(firstWriter, first, firstId),
        dispatchAndRetain(secondWriter, second, secondId),
      ]);
      for (const outcome of writes) {
        if (outcome.status === 'rejected') throw outcome.reason;
      }
      await reader.query('COMMIT');
      expect((await firstWriter.query(revisionSql, [target])).rows[0]?.revision).toBe(String(pending));

      await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      await reader.query(revisionSql + ' FOR SHARE', [target]);
      await firstWriter.query('BEGIN');
      await firstWriter.query("SET LOCAL statement_timeout = '1500ms'");
      expect((await settle(firstWriter, first, firstId)).rowCount).toBe(1);
      await firstWriter.query('COMMIT');
      // A snapshot on the same revision still cannot use a row it saw pending.
      await expect(
        reader.query(
          `SELECT writer_token FROM search.identity_writer
           WHERE (partition_no,physical_target,original_id)=($1,$2,$3) FOR SHARE`,
          [first, target, firstId],
        ),
      ).rejects.toMatchObject({ code: '40001' });
      await reader.query('ROLLBACK');
      const fresh = await reader.query(
        `SELECT writer_token,dispatch_state,visible_position::text FROM search.identity_writer
         WHERE (partition_no,physical_target,original_id)=($1,$2,$3)`,
        [first, target, firstId],
      );
      expect(fresh.rows).toEqual([{ writer_token: null, dispatch_state: 'settled', visible_position: '3' }]);
      expect((await reader.query(revisionSql, [target])).rows[0]?.revision).toBe(String(pending));

      await secondWriter.query(
        `UPDATE search.identity_writer SET repair_locator='original-repair'
         WHERE (partition_no,physical_target,original_id)=($1,$2,$3)`,
        [second, target, secondId],
      );
      await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      await reader.query(revisionSql, [target]);
      expect((await settle(secondWriter, second, secondId)).rowCount).toBe(1);
      await expect(reader.query(revisionSql + ' FOR SHARE', [target])).rejects.toMatchObject({ code: '40001' });
      await reader.query('ROLLBACK');
    } finally {
      for (const client of [reader, firstWriter, secondWriter]) {
        await client.query('ROLLBACK');
        client.release();
      }
    }
    expect(await readRevision()).toBe(pending + 1n);
    await pool.query(
      `UPDATE search.identity_writer_gate SET
         closed_token=$3,closed_transaction_id=$4,closed_position=4,fence_generation=1
       WHERE (partition_no,physical_target)=($1,$2)`,
      [first, target, crypto.randomUUID(), crypto.randomUUID()],
    );
    expect(await readRevision()).toBe(pending + 2n);

    await enroll(first, firstId, discovery);
    const discoveryPending = await readRevision(discovery);
    expect((await dispatch(pool, first, discovery, firstId)).rowCount).toBe(1);
    expect(await readRevision(discovery)).toBe(discoveryPending + 1n);
  } finally {
    await pool.query('DELETE FROM search.identity_writer WHERE physical_target=ANY($1)', [[target, discovery]]);
    await pool.query('DELETE FROM search.identity_writer_gate WHERE physical_target=$1', [target]);
    await pool.query('DELETE FROM search.public_filter_repair_authority WHERE physical_target=ANY($1)', [
      [target, discovery],
    ]);
    await pool.end();
  }
});
