import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { PoolClient } from 'pg';
import { encodeLocator } from '../../src/history/contract/locator.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import {
  assertGrowthAccessPaths,
  capture,
  checkGrowth,
  costOf,
  openGrowthDatabase,
  seed,
  type GrowthDatabase,
} from '../support/growth.ts';

let db: GrowthDatabase;
const route = 0x6a30;
const home = 1970;
const position = 7;
const key = (slot: number, at = position) =>
  Buffer.from(
    encodeLocator({ artifactType: 'outbox-event/v1', partitionNo: home, position: BigInt(at), eventSeq: slot }),
  );
const insert = `INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id)
  SELECT $1,$2,n/4,'recipient_'||n,'delivery-'||n FROM generate_series(0,7) n ON CONFLICT DO NOTHING`;
const complete = `UPDATE core.history_event_consumer SET state='completed'
    WHERE partition_no=$1 AND position=$2 AND event_seq=0 AND state='open'`;
const roles = [newId(route), newId(route), newId(route)];

beforeAll(async () => {
  db = await openGrowthDatabase();
  for (const [n, id] of roles.entries()) {
    await db.admin.query(
      `INSERT INTO core.history_locator(partition_no, account_route, account_id,artifact_type,locator,roles,minimizer_version)
      VALUES ($1,$2,$3,'outbox-event/v1',$4,1,1)`,
      [home, route, id, key(n === 2 ? 1 : 0)],
    );
  }
}, 60_000);
afterAll(async () => {
  await db?.close();
});

async function advance(client: PoolClient) {
  const params = [home, position];
  expect((await client.query(insert, params)).rowCount).toBe(8);
  expect((await client.query(insert, params)).rowCount).toBe(0);
  expect((await client.query(complete, params)).rowCount).toBe(4);
}

async function progress(client: PoolClient) {
  const { rows } = await client.query<{ revision: number; phase: string }>(
    `SELECT f.revision::int,j.phase FROM unnest($1::uuid[]) WITH ORDINALITY a(account_id,n)
    JOIN core.preference_history_job j USING(account_id)
    JOIN core.history_family_fence f ON f.account_route=j.account_route AND f.account_id=j.account_id ORDER BY a.n`,
    [roles],
  );
  return rows.map(({ revision, phase }) => [revision, phase]);
}

async function afterStartup(other: string) {
  // Keep the same connection past the server's plan reuse threshold. Grow
  // the heap inside one transaction so auto-analyze cannot refresh the cut.
  const client = await db.pool.connect();
  try {
    await client.query('ANALYZE core.history_locator');
    await client.query('BEGIN');
    await client.query('SAVEPOINT start');
    for (let i = 0; i < 6; i++) {
      await advance(client);
      await client.query('ROLLBACK TO start');
    }
    const receipts = Array.from({ length: 500 }, (_, index) =>
      Buffer.from(
        encodeLocator({
          artifactType: 'command-receipt/v1',
          partitionNo: home,
          principalKind: 'account',
          principalId: other,
          commandKindId: 1,
          keyVersion: 0,
          keyToken: index.toString(16).padStart(64, '0'),
        }),
      ),
    );
    await client.query(
      `INSERT INTO core.history_locator(partition_no,account_route,account_id,artifact_type,locator,roles,minimizer_version)
       SELECT $1,$2,$3,'command-receipt/v1',key,1,1 FROM unnest($4::bytea[]) AS r(key)`,
      [home, route, other, receipts],
    );
    const active = await capture(db, async () => {
      await advance(client);
      await client.query('ROLLBACK');
    });
    const seen = Object.values(costOf(active.capture).relations).find(
      ({ identity }) => identity?.name === 'history_locator',
    );
    expect(seen?.sequentialScans).toBe(0);
    expect(seen!.rows).toBeLessThanOrEqual(12);
  } finally {
    client.release(true);
  }
}

test('consumer admission and replay touch each role, wake only the changed slot and roll back at every density', async () => {
  // The account prefix checks do not exercise the reverse lookup from a receipt
  // or a server plan prepared while the receiving directory was almost empty.
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const empty = await capture(db, async () => {
      await advance(client);
      await client.query('ROLLBACK');
    });
    // There is no erasure, so neither a family nor a pending preference
    // job can need this advance. Identity associations still enroll first.
    const costs = Object.values(costOf(empty.capture).relations);
    expect(costs.some(({ identity }) => identity?.name === 'agent_identity_history_copy')).toBe(true);
    expect(costs.some(({ identity }) => identity?.name === 'history_locator')).toBe(false);
  } finally {
    client.release();
  }
  for (const id of roles) {
    await db.admin.query(
      "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES($1,$2,'actor','deleted',$2)",
      [route, id],
    );
    await db.admin.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES($1,$2,1,now())', [route, id]);
    await db.admin.query(
      "INSERT INTO core.preference_history_job(job_id,partition_no,account_route,account_id,barrier_id,phase) VALUES($1,$2,$3,$1,$1,'pending')",
      [id, partitionOf(route), route],
    );
    await db.admin.query(
      'INSERT INTO core.history_family_fence(account_route,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [route, id],
    );
  }
  const other = newId(route);
  await afterStartup(other);
  const report = await checkGrowth(db, {
    name: 'History consumer receipt advancement with active account barriers',
    scales: [256, 1024, 4096],
    warmups: 1,
    repetitions: 1,
    bounds: { statements: 'constant', rows: 'constant', blocks: 'logarithmic' },
    byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
    async grow(database, scale, from) {
      await seed(
        database,
        {
          name: 'Unrelated outbox roles at the same source home',
          hotPartition: home,
          hotShare: 1,
          rows: ({ ordinal }) => ({
            'core.history_locator': [
              {
                partition_no: home,
                account_route: route,
                account_id: other,
                artifact_type: 'outbox-event/v1',
                locator: key(0, 1000 + ordinal),
                roles: 1,
                minimizer_version: 1,
              },
            ],
          }),
        },
        { from, to: scale },
        { maintenance: false },
      );
    },
    async operation() {
      const session = await db.pool.connect();
      try {
        await session.query('BEGIN');
        await advance(session);
        expect(await progress(session)).toEqual([
          [9, 'scan'],
          [9, 'scan'],
          [5, 'pending'],
        ]);
        await session.query(
          'UPDATE core.history_event_consumer SET coordinate_only=true WHERE partition_no=$1 AND position=$2 AND event_seq=0',
          [home, position],
        );
        await session.query(
          'DELETE FROM core.history_event_consumer WHERE partition_no=$1 AND position=$2 AND event_seq=1',
          [home, position],
        );
        expect(await progress(session)).toEqual([
          [13, 'scan'],
          [13, 'scan'],
          [9, 'pending'],
        ]);
      } finally {
        await session.query('ROLLBACK');
        session.release();
      }
    },
  });
  assertGrowthAccessPaths(report.name, report.samples, ['core.history_locator']);
  for (const { cost } of report.samples) {
    const seen = Object.values(cost.relations).find(({ identity }) => identity?.name === 'history_locator');
    expect(seen).toBeDefined();
    // Two distinct INSERT coordinates, no conflict replay, twelve real
    // UPDATE/DELETE rows. Only the first slot has a second role.
    expect(seen!.nodes).toBeLessThanOrEqual(14);
    expect(seen!.rows).toBeLessThanOrEqual(24);
  }
  const moved = await db.pool.connect();
  try {
    await moved.query('BEGIN');
    await advance(moved);
    await moved.query(
      "UPDATE core.history_event_consumer SET event_seq=1,state='transferred' WHERE workflow_id='delivery-0'",
    );
    expect(await progress(moved)).toEqual([
      [9, 'scan'],
      [9, 'scan'],
      [6, 'scan'],
    ]);
    await expect(moved.query('SELECT core.history_family_touch($1,$2,0)', [route, roles[0]])).rejects.toMatchObject({
      code: '23514',
    });
  } finally {
    await moved.query('ROLLBACK');
    moved.release();
  }
}, 120_000);
