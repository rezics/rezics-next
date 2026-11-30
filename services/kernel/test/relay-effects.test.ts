import { expect, test } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import pg from 'pg';
import {
  EFFECTS_CONSUMER,
  effectWorkflowId,
  effectsRelay,
  registerEffects,
  type Effect,
} from '../src/events/effects.ts';
import type { CloudEvent } from '../src/events/log.ts';
import scanPartitions from '../src/events/scan-partitions.sql';
import { readWorkerConfig, startWorker } from '../src/worker.ts';
import type { WorkContext } from '../src/work/registry.ts';
import { capture, checkGrowth, type GrowthDatabase } from './support/growth.ts';
import { openIsolatedGrowthDatabase } from './support/isolated-growth-database.ts';
import { testReceiptKeysEnv } from './support/receipt-keys.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const CREATED = 'com.rezics.subject.created.v1';
let nextPartition = 3072 + Math.floor(Math.random() * 512);
const freshPartition = () => nextPartition++;
const recorded: CloudEvent[] = [];
const effect: Effect = {
  name: 'relay_record',
  types: [CREATED],
  run: async (event) => void recorded.push(event),
};

async function append(
  admin: pg.Pool,
  partition: number,
): Promise<{ epoch: number; position: bigint; subject: string }> {
  const subject = crypto.randomUUID();
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ epoch: number; position: string }>(
      'UPDATE core.partition SET position = position + 1 WHERE partition_no = $1 RETURNING epoch, position::text',
      [partition],
    );
    const { epoch, position } = rows[0]!;
    await client.query(
      `INSERT INTO core.outbox (partition_no, position, event_seq, event_count, epoch, id, type, subject, data)
       VALUES ($1, $2, 0, 1, $3, $4, $5, $6, $7)`,
      [partition, position, epoch, Bun.randomUUIDv7(), CREATED, subject, JSON.stringify({ id: subject })],
    );
    await client.query('COMMIT');
    return { epoch, position: BigInt(position), subject };
  } finally {
    client.release();
  }
}

async function checkpoint(admin: pg.Pool, partition: number): Promise<string | undefined> {
  const { rows } = await admin.query<{ position: string }>(
    'SELECT position::text FROM core.consumer_checkpoint WHERE consumer = $1 AND partition_no = $2',
    [EFFECTS_CONSUMER, partition],
  );
  return rows[0]?.position;
}

async function until(condition: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = performance.now() + 15_000;
  while (!(await condition())) {
    if (performance.now() > deadline) throw new Error('condition not reached');
    await Bun.sleep(10);
  }
}

test('the worker relays a committed event to its effect without a caller naming the partition', async () => {
  recorded.length = 0;
  const partition = freshPartition();
  const emptyPartition = freshPartition();
  const module = {
    name: 'relay_test',
    register(context: WorkContext) {
      context.addEffects([effect]);
    },
  };
  const env = {
    ...testReceiptKeysEnv(),
    DATABASE_URL: databaseUrl,
    KERNEL_EXECUTOR_ID: `relay-test-${crypto.randomUUID()}`,
  };
  const worker = await startWorker(readWorkerConfig(env), [module], env);
  const admin = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  try {
    const { epoch, position, subject } = await append(admin, partition);
    await until(async () => (await checkpoint(admin, partition)) === String(position));
    await until(() => recorded.some((event) => event.subject === subject));
    await DBOS.retrieveWorkflow(
      effectWorkflowId({ partition, epoch, position, events: [] }, 0, 'relay_record'),
    ).getResult();
    expect(recorded.filter((event) => event.subject === subject)).toHaveLength(1);
    expect(await checkpoint(admin, emptyPartition)).toBeUndefined();
  } finally {
    await Promise.all([worker.stop(), admin.end()]);
  }
}, 30_000);

test('effects relay discovery stays within its bound as outbox history grows', async () => {
  const { database: growth, close } = await openIsolatedGrowthDatabase();
  const start = 4096 - 96 - Math.floor(Math.random() * 64);
  const hot = start;
  const consumerName = EFFECTS_CONSUMER;
  const consumer = { enqueue: async () => {} } as ReturnType<typeof registerEffects>;
  const relay = effectsRelay(growth.pool, consumer);
  // Settled history outside the measured partitions keeps the full production checkpoint join from making a broad
  // outbox scan cheaper than the next-envelope probe; checkpoints sit beyond these rows, so none are pending.
  const historyFirst = 1000;
  const historyLast = historyFirst + 39;
  const historyPerPartition = 12_500;
  const historyHeads = new Map<number, number>();
  try {
    const advancedHot = await growth.admin.query<{ epoch: number; position: string }>(
      'UPDATE core.partition SET position = position + 1 WHERE partition_no = $1 RETURNING epoch, position::text',
      [hot],
    );
    const hotHead = advancedHot.rows[0]!.position;
    const hotId = Bun.randomUUIDv7();
    await growth.admin.query(
      `INSERT INTO core.outbox (partition_no, position, event_seq, event_count, epoch, id, type, subject, data)
       VALUES ($1, $2, 0, 1, $3, $4, $5, $6, $7)`,
      [hot, hotHead, advancedHot.rows[0]!.epoch, hotId, CREATED, crypto.randomUUID(), { id: crypto.randomUUID() }],
    );
    const history = await growth.admin.query<{ partition_no: number; position: string }>(
      `UPDATE core.partition SET position = position + $3
       WHERE partition_no BETWEEN $1 AND $2
       RETURNING partition_no, position::text`,
      [historyFirst, historyLast, historyPerPartition],
    );
    for (const row of history.rows) {
      historyHeads.set(row.partition_no, Number(row.position));
    }
    await growth.admin.query(
      `INSERT INTO core.outbox (partition_no, position, event_seq, event_count, epoch, id, type, subject, data)
       SELECT partition.partition_no, partition.position - $4::int + step, 0, 1, 1, gen_random_uuid(), $3,
              gen_random_uuid()::text, '{}'::jsonb
       FROM core.partition AS partition
       CROSS JOIN generate_series(1, $4::int) AS step
       WHERE partition.partition_no BETWEEN $1 AND $2`,
      [historyFirst, historyLast, CREATED, historyPerPartition],
    );
    await growth.admin.query(
      `INSERT INTO core.consumer_checkpoint (partition_no, consumer, epoch, position, updated_at)
       SELECT partition_no, $1, CASE WHEN partition_no = $2 AND position = 0 THEN NULL ELSE 1 END,
              CASE WHEN partition_no = $2 THEN position ELSE position + 8192 END, now()
       FROM core.partition
       ON CONFLICT (consumer, partition_no) DO UPDATE
       SET epoch = 1, position = EXCLUDED.position, updated_at = EXCLUDED.updated_at`,
      [consumerName, hot],
    );
    await checkGrowth(growth, {
      name: 'effects relay discovery',
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      indexProbes: 1,
      grow: async (db, scale, previous) => {
        for (let offset = previous; offset < scale; offset++) {
          const partition = historyFirst + (offset % (historyLast - historyFirst + 1));
          const position = historyHeads.get(partition)! + 1 + Math.floor(offset / (historyLast - historyFirst + 1));
          const id = Bun.randomUUIDv7();
          await db.admin.query(
            `INSERT INTO core.outbox (partition_no, position, event_seq, event_count, epoch, id, type, subject, data)
             VALUES ($1, $2, 0, 1, 1, $3, $4, $5, $6)`,
            [partition, position, id, CREATED, crypto.randomUUID(), { id: crypto.randomUUID() }],
          );
        }
      },
      prepare: async (db) => {
        const head = await db.admin.query<{ position: string }>(
          'SELECT position::text FROM core.partition WHERE partition_no = $1',
          [hot],
        );
        const currentHead = BigInt(head.rows[0]!.position);
        await db.admin.query(
          `UPDATE core.consumer_checkpoint
           SET epoch = CASE WHEN $3::bigint = 0 THEN NULL ELSE epoch END, position = $3
           WHERE consumer = $1 AND partition_no = $2`,
          [consumerName, hot, String(currentHead - 1n)],
        );
        let measured;
        try {
          measured = await capture(db, () =>
            withGrowthConnection(db, (client) => scanPartitions.run(client, { consumer: consumerName })),
          );
        } finally {
          await db.admin.query(
            `UPDATE core.consumer_checkpoint
             SET epoch = 1, position = $3 WHERE consumer = $1 AND partition_no = $2`,
            [consumerName, hot, currentHead.toString()],
          );
        }
        const nodes: Record<string, unknown>[] = [];
        const visit = (value: unknown): void => {
          if (!value || typeof value !== 'object' || Array.isArray(value)) return;
          const node = value as Record<string, unknown>;
          nodes.push(node);
          if (Array.isArray(node.Plans)) for (const child of node.Plans) visit(child);
        };
        for (const plan of measured.capture.plans) {
          for (const entry of Array.isArray(plan) ? plan : [plan]) {
            if (entry && typeof entry === 'object' && 'Plan' in entry) visit((entry as { Plan: unknown }).Plan);
          }
        }
        const nextEnvelopeProbe = nodes.some(
          (node) =>
            node['Schema'] === 'core' &&
            node['Relation Name'] === 'outbox' &&
            node['Index Name'] === 'outbox_pkey' &&
            String(node['Index Cond'] ?? '').includes('position'),
        );
        if (!nextEnvelopeProbe) throw new Error(`missing next-envelope outbox probe: ${JSON.stringify(nodes)}`);
      },
      operation: async (db) => {
        const { rows } = await db.admin.query<{ position: string }>(
          'UPDATE core.partition SET position = position + 1 WHERE partition_no = $1 RETURNING position::text',
          [hot],
        );
        const position = rows[0]!.position;
        const id = Bun.randomUUIDv7();
        await db.admin.query(
          `INSERT INTO core.outbox (partition_no, position, event_seq, event_count, epoch, id, type, subject, data)
           VALUES ($1, $2, 0, 1, 1, $3, $4, $5, $6)`,
          [hot, position, id, CREATED, crypto.randomUUID(), { id: crypto.randomUUID() }],
        );
        await withGrowthConnection(db, async (client) => {
          const discovered = await scanPartitions.run(client, { consumer: consumerName });
          if (discovered.length !== 1 || discovered[0]!.partition_no !== hot)
            throw new Error(`expected only hot partition ${hot}, found ${discovered.map((row) => row.partition_no)}`);
          const result = await relay.run(hot);
          if (result.status !== 'read' || result.envelopes !== 1)
            throw new Error(
              `expected one effects batch, received ${result.status}/${result.status === 'read' ? result.envelopes : ''}`,
            );
          return result;
        });
      },
      repetitions: 1,
    });
  } finally {
    await close();
  }
}, 120_000);

async function withGrowthConnection<T>(
  db: GrowthDatabase,
  run: (client: import('pg').PoolClient) => Promise<T>,
): Promise<T> {
  const client = await db.pool.connect();
  try {
    return await run(client);
  } finally {
    client.release();
  }
}
