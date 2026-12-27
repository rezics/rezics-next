import { expect, test } from 'bun:test';
import pg from 'pg';
import { isProjectionCommandDeclined, runCommand, runProjectionReservation } from '../../src/command/command.ts';
import { reservationPlan } from '../../src/command/projection.ts';
import { createPool, withQueryAccounting } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';

test('ordinary Subject writers can settle a retained acknowledgement without writing the shared repair revision', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const pool = new pg.Pool({ connectionString: url, max: 3 });
  const prefix = `repair-clock-${crypto.randomUUID()}-`;
  const target = prefix + 'subjects-g1';
  const discovery = prefix + 'discovery-g1';
  const first = 1040;
  const second = first + 16;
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

async function pendingReservation(pool: pg.Pool, partition: number, target: string, consumer: string) {
  const original = newId(partition * 16);
  await pool.query(
    `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position)
     SELECT partition_no,$2,CASE WHEN position>0 THEN epoch END,position FROM core.partition WHERE partition_no=$1`,
    [partition, consumer],
  );
  const birth = await runCommand(pool, { maintenance: true, partition }, async () => ({
    value: null,
    events: [{ type: 'com.rezics.subject.created.v1', subject: original, data: { id: original } }],
  }));
  const { rows } = await pool.query<{ id: string }>(
    'SELECT id FROM core.outbox WHERE partition_no=$1 AND position=$2 ORDER BY event_seq',
    [partition, String(birth.position)],
  );
  const observation = { epoch: birth.epoch, position: String(birth.position), ids: rows.map(({ id }) => id) };
  return {
    partition,
    operation: 'search_subject_reserve' as const,
    payload: {
      target,
      consumer,
      original,
      token: crypto.randomUUID(),
      alias: target + '-writer',
      incarnation: 'allocation',
      observation,
    },
  };
}

test.each([4, 16])('a pending Subject reservation after a repair update %i homes away', async (distance) => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const pool = createPool(url);
  const peer = new pg.Client({ connectionString: url });
  await peer.connect();
  const target = `separate-${crypto.randomUUID()}-subjects-g1`;
  const consumer = 'separate_subject_reservation';
  const partition = 1039;
  try {
    const request = await pendingReservation(pool, partition, target, consumer);
    await pool.query(
      `INSERT INTO search.public_filter_repair_authority(physical_target,lane)
       SELECT $1,lane FROM generate_series(0,15) lane`,
      [target],
    );
    // Sparse Subject activation also takes the four global vectors.
    const witness = async () => {
      const result = await peer.query<{ digest: Buffer | null }>(
        "SELECT search.public_filter_ack_witness(ARRAY['','@source','@accounts','@ack-retention',$1]) AS digest",
        [target],
      );
      return result.rows[0]!.digest;
    };
    const before = await witness();
    expect(before?.length).toBe(32);
    let attempts = 0;
    let conflicts = 0;
    const receipt = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(text, _, dispatch) {
          try {
            const result = await dispatch();
            if (text.startsWith('BEGIN ISOLATION LEVEL SERIALIZABLE') && ++attempts === 1) {
              // Commit the competing trigger's revision after the real transaction
              // snapshot is fixed but before the first Subject reservation writes.
              await peer.query('SELECT search.advance_public_filter_repair_authority($1,$2)', [
                target,
                partition + distance,
              ]);
            }
            return result;
          } catch (error) {
            if (error instanceof Error && 'code' in error && error.code === '40001') conflicts++;
            throw error;
          }
        },
      },
      () => runProjectionReservation(pool, request),
    );
    const { observation } = request.payload;
    expect(receipt).toMatchObject({
      kind: 'reservation',
      partition,
      epoch: observation.epoch,
      through: BigInt(observation.position),
    });
    expect({ attempts, conflicts }).toEqual(
      distance === 4 ? { attempts: 1, conflicts: 0 } : { attempts: 2, conflicts: 1 },
    );
    const after = await peer.query(
      `SELECT lane,revision::int FROM search.public_filter_repair_authority
       WHERE physical_target=$1 AND revision>0 ORDER BY lane`,
      [target],
    );
    // New home gate and original writer each retain their independent increment.
    expect(after.rows).toEqual(
      distance === 4
        ? [
            { lane: 3, revision: 1 },
            { lane: 15, revision: 2 },
          ]
        : [{ lane: 15, revision: 3 }],
    );
    const current = await witness();
    expect(current?.length).toBe(32);
    expect(current).not.toEqual(before);
    await peer.query('DELETE FROM search.public_filter_repair_authority WHERE physical_target=$1 AND lane=15', [
      target,
    ]);
    expect(await witness()).toBeNull();
  } finally {
    await peer.query('DELETE FROM search.identity_writer WHERE physical_target=$1', [target]);
    await peer.query('DELETE FROM search.identity_writer_gate WHERE physical_target=$1', [target]);
    await peer.query('DELETE FROM search.generation_publication_lock WHERE physical_target=$1', [target]);
    await peer.query('DELETE FROM search.public_filter_repair_authority WHERE physical_target=$1', [target]);
    await peer.query('DELETE FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2', [
      partition,
      consumer,
    ]);
    await peer.end();
    await pool.end();
  }
});

test('disjoint reservations install their complete holders once without a writer-wide read dependency', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const pool = createPool(url);
  const target = `single-insert-${crypto.randomUUID()}-subjects-g1`;
  const consumer = 'subject_reservation_pair';
  const homes = [1104, 1108];
  try {
    const requests = await Promise.all(homes.map((home) => pendingReservation(pool, home, target, consumer)));
    // Populate the gates independently of a newly empty holder table. Existing
    // gates pay only the original writer increment, once on each distinct lane.
    await pool.query('INSERT INTO search.generation_publication_lock(physical_target) VALUES($1)', [target]);
    await pool.query(
      `INSERT INTO search.identity_writer_gate(partition_no,physical_target,consumer,incarnation,owner_epoch,write_alias)
       SELECT home,$1,$2,'allocation',1,$3 FROM generate_series(1024,1279) home`,
      [target, consumer, target + '-writer'],
    );
    await pool.query('ANALYZE search.identity_writer_gate; ANALYZE search.identity_writer');
    const attempts = homes.map(() => crypto.randomUUID());
    const peers = await Promise.all(homes.map(() => pool.connect()));
    try {
      // Use the actual reservation statement with no automatic retry. Both
      // SERIALIZABLE snapshots precede the first write and remain open together.
      for (const client of peers)
        await client.query(
          "BEGIN ISOLATION LEVEL SERIALIZABLE; SET LOCAL lock_timeout = '200ms'; SELECT transaction_timestamp()",
        );
      for (const [index, request] of requests.entries()) {
        const client = peers[index]!;
        const observed = request.payload.observation;
        const cut = await reservationPlan(request).run(client, request.partition, attempts[index]!);
        expect(cut).toEqual([{ epoch: observed.epoch, position: BigInt(observed.position) }]);
        const stats = await client.query(
          `SELECT pg_stat_get_xact_tuples_inserted('search.identity_writer'::regclass)::int AS inserted,
                  pg_stat_get_xact_tuples_updated('search.identity_writer'::regclass)::int AS updated,
                  EXISTS(SELECT FROM pg_locks WHERE pid=pg_backend_pid() AND mode='SIReadLock'
                    AND locktype='relation' AND relation='search.identity_writer'::regclass) AS scanned`,
        );
        expect(stats.rows).toEqual([{ inserted: 1, updated: 0, scanned: false }]);
      }
      for (const client of peers) await client.query('COMMIT');
    } finally {
      for (const client of peers) {
        await client.query('ROLLBACK');
        client.release();
      }
    }
    const replay = await runProjectionReservation(pool, requests[0]!).catch((error: unknown) => error);
    expect(isProjectionCommandDeclined(replay)).toBe(true);
    const saved = await pool.query(
      `SELECT w.partition_no,w.writer_transaction_id,w.writer_token,w.reservation_origin,w.reservation_position::text,
              w.reservation_revision=r.revision AND w.reserved_at IS NOT NULL AS bound,
              g.enrollment_generation::int,a.revision::int
       FROM search.identity_writer w
       JOIN search.identity_writer_gate g USING(partition_no,physical_target)
       JOIN search.public_filter_repair_authority a ON a.physical_target=w.physical_target AND a.lane=w.partition_no%16
       CROSS JOIN core.relay_checkpoint_reset r
       WHERE r.singleton AND w.physical_target=$1 ORDER BY w.partition_no`,
      [target],
    );
    expect(saved.rows).toEqual(
      requests.map(({ partition, payload }, index) => ({
        partition_no: partition,
        writer_transaction_id: attempts[index],
        writer_token: payload.token,
        reservation_origin: payload.observation.ids[0],
        reservation_position: payload.observation.position,
        bound: true,
        enrollment_generation: 1,
        revision: 256 / 16 + 1,
      })),
    );
  } finally {
    await pool.query('DELETE FROM search.identity_writer WHERE physical_target=$1', [target]);
    await pool.query('DELETE FROM search.identity_writer_gate WHERE physical_target=$1', [target]);
    await pool.query('DELETE FROM search.generation_publication_lock WHERE physical_target=$1', [target]);
    await pool.query('DELETE FROM search.public_filter_repair_authority WHERE physical_target=$1', [target]);
    await pool.query('DELETE FROM core.consumer_checkpoint WHERE partition_no=ANY($1) AND consumer=$2', [
      homes,
      consumer,
    ]);
    await pool.end();
  }
});
