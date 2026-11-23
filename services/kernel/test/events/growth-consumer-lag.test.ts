import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readConsumerLag } from '../../src/events/consumer-lag.ts';
import { createRelayDiscovery } from '../../src/events/relay-discovery.ts';
import upsertConsumerLag from '../../src/events/upsert-consumer-lag.sql';
import { checkGrowth, costOf, openGrowthDatabase, settle, type GrowthDatabase } from '../support/growth.ts';

const scales = [64, 512, 4096] as const;
let db: GrowthDatabase;

beforeAll(async () => {
  db = await openGrowthDatabase();
});

afterAll(async () => {
  await db?.close();
});

async function growConsumerRows(prefix: string, target: string, scale: number, previous: number): Promise<void> {
  await db.admin.query(
    `INSERT INTO core.consumer_lag (consumer, oldest_pending_at, observed_at)
     SELECT $1 || '_' || n::text, NULL, clock_timestamp()
     FROM generate_series($2::integer, $3::integer) AS n`,
    [prefix, previous === 0 ? 0 : previous - 1, scale - 2],
  );
  if (previous === 0) {
    await db.admin.query(
      `INSERT INTO core.consumer_lag (consumer, oldest_pending_at, observed_at)
       VALUES ($1, NULL, clock_timestamp())`,
      [target],
    );
  }
  await settle(db, { relations: ['core.consumer_lag'], analyze: true });
}

test('Consumer lag read stays within its bound as consumer rows grow', async () => {
  const prefix = `lag_read_${crypto.randomUUID().replaceAll('-', '')}`;
  const target = `${prefix}_target`;
  await checkGrowth(db, {
    name: 'Consumer lag read',
    scales,
    bounds: { rows: 'constant', statements: 'constant', blocks: 'constant' },
    async grow(_database, scale, previous) {
      await growConsumerRows(prefix, target, scale, previous);
    },
    async operation(database) {
      const client = await database.pool.connect();
      try {
        return await readConsumerLag(client, target);
      } finally {
        client.release();
      }
    },
  });
});

test('Consumer lag record stays within its bound as consumer rows grow', async () => {
  const prefix = `lag_record_${crypto.randomUUID().replaceAll('-', '')}`;
  const target = `${prefix}_target`;
  await checkGrowth(db, {
    name: 'Consumer lag record',
    scales,
    bounds: { rows: 'constant', statements: 'constant', blocks: 'constant' },
    async grow(_database, scale, previous) {
      await growConsumerRows(prefix, target, scale, previous);
    },
    async operation(database) {
      const client = await database.pool.connect();
      try {
        await upsertConsumerLag.run(client, {
          consumers: [target],
          oldest_pending_ats: [''],
        });
      } finally {
        client.release();
      }
    },
  });
});

test('settled relay discovery reads no partition rows as historical head locators grow', async () => {
  const consumer = `relay_idle_${crypto.randomUUID().replaceAll('-', '')}`;
  const scan = createRelayDiscovery(db.pool);
  await db.admin.query(
    `INSERT INTO core.consumer_checkpoint (partition_no, consumer, epoch, position)
     SELECT partition_no, $1, CASE WHEN position > 0 THEN epoch END, position FROM core.partition`,
    [consumer],
  );
  const writer = await db.admin.connect();
  try {
    // Keep a lower, unrelated transaction open across every observation. Later snapshots must probe its ID too.
    await writer.query('BEGIN');
    await writer.query('SELECT pg_current_xact_id()');
    await checkGrowth(db, {
      name: 'Settled relay discovery',
      scales,
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      indexProbes: 2,
      async grow(_db, scale, previous) {
        // Populate the index with already committed transaction IDs without moving an unrelated domain head.
        await db.admin.query(
          'UPDATE core.partition SET relay_head_xid=pg_current_xact_id() WHERE partition_no >= $1 AND partition_no < $2',
          [previous, scale],
        );
        await settle(db, { relations: ['core.partition'], analyze: true });
        await scan([consumer]);
      },
      async operation() {
        return (await scan([consumer])).get(consumer)!.length;
      },
      async verify(_db, _scale, _rep, pending, captured) {
        expect(pending).toBe(0);
        const cost = 'cost' in captured ? captured.cost : costOf(captured);
        const partition = Object.values(cost.relations).find(
          (r) => r.identity?.schema === 'core' && r.identity.name === 'partition',
        );
        expect(partition).toBeDefined();
        expect(partition!.sequentialScans).toBe(0);
        expect(partition!.rows).toBe(0);
      },
    });
  } finally {
    await writer.query('ROLLBACK');
    writer.release();
    await db.admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1', [consumer]);
    await db.admin.query('DELETE FROM core.consumer_lag WHERE consumer=$1', [consumer]);
  }
});
