import { expect, test } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import pg from 'pg';
import { EFFECTS_CONSUMER, effectsRelay, registerEffects, type Effect } from '../src/events/effects.ts';
import { effectWorkflowId } from '../src/events/effect-workflow-id.ts';
import type { CloudEvent } from '../src/events/log.ts';
import scanPartitions from '../src/events/scan-partitions.sql';
import { readWorkerConfig, startWorker } from '../src/worker.ts';
import type { WorkContext } from '../src/work/registry.ts';
import { checkGrowth, type GrowthDatabase } from './support/growth.ts';
import { openIsolatedGrowthDatabase } from './support/isolated-growth-database.ts';
import { testReceiptKeysEnv } from './support/receipt-keys.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const admin = new pg.Pool({ connectionString: databaseUrl, max: 2 });
const CREATED = 'com.rezics.subject.created.v1';
let nextPartition = 3072 + Math.floor(Math.random() * 512);
const freshPartition = () => nextPartition++;
const recorded: CloudEvent[] = [];
const effect: Effect = {
  name: 'relay_record',
  types: [CREATED],
  run: async (event) => void recorded.push(event),
};

async function append(partition: number): Promise<{ epoch: number; position: bigint; subject: string }> {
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

async function checkpoint(partition: number): Promise<string | undefined> {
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
  try {
    const { epoch, position, subject } = await append(partition);
    await until(async () => (await checkpoint(partition)) === String(position));
    await until(() => recorded.some((event) => event.subject === subject));
    await DBOS.retrieveWorkflow(
      effectWorkflowId({ partition, epoch, position, events: [] }, 0, 'relay_record'),
    ).getResult();
    expect(recorded.filter((event) => event.subject === subject)).toHaveLength(1);
    expect(await checkpoint(emptyPartition)).toBeUndefined();
  } finally {
    try {
      await worker.stop();
    } finally {
      await admin.end();
    }
  }
}, 30_000);

test('effects relay discovery stays within its bound as outbox history grows', async () => {
  // A real committed tail cannot be rewound. Discard the isolated database
  // with its immutable history and move every checkpoint forward only.
  const isolated = await openIsolatedGrowthDatabase();
  const growth = isolated.database;
  const hot = 4096 - 96 - Math.floor(Math.random() * 64);
  const consumerName = EFFECTS_CONSUMER;
  const consumer = { enqueue: async () => {} } as ReturnType<typeof registerEffects>;
  const relay = effectsRelay(growth.pool, consumer);
  const historyFirst = 1000;
  const historyLast = historyFirst + 39;
  const appendHot = async (db: GrowthDatabase) => {
    const id = crypto.randomUUID();
    await db.admin.query(
      `WITH next AS (
         UPDATE core.partition SET position=position+1 WHERE partition_no=$1
         RETURNING partition_no,epoch,position
       )
       INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data)
       SELECT partition_no,position,0,1,epoch,$2,$3,$4,jsonb_build_object('id',$4::text) FROM next`,
      [hot, Bun.randomUUIDv7(), CREATED, id],
    );
  };
  const consume = async (db: GrowthDatabase) => {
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
  };
  // Half a million settled originals put the next-envelope seek under
  // pressure. Only the hot partition has outstanding work during a read.
  try {
    await growth.admin.query(
      `WITH advanced AS (
        UPDATE core.partition SET position=position+$3::int
        WHERE partition_no BETWEEN $1 AND $2 RETURNING partition_no,position,epoch
      )
      INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data)
      SELECT partition_no,position-$3::int+step,0,1,epoch,gen_random_uuid(),$4,
        '00000000-0000-0000-0000-000000000000','{"id":"00000000-0000-0000-0000-000000000000"}'::jsonb
      FROM advanced CROSS JOIN generate_series(1,$3::int) AS step`,
      [historyFirst, historyLast, 12500, CREATED],
    );
    await growth.admin.query(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer,epoch,position,updated_at)
       SELECT partition_no,$1,CASE WHEN position>0 THEN epoch END,position,now() FROM core.partition
       ON CONFLICT(consumer,partition_no) DO UPDATE
       SET epoch=EXCLUDED.epoch,position=EXCLUDED.position,updated_at=EXCLUDED.updated_at`,
      [consumerName],
    );
    await checkGrowth(growth, {
      name: 'effects relay discovery',
      rule: 'series',
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      indexProbes: 1,
      grow: async (db, scale, previous) => {
        for (let offset = previous; offset < scale; offset++) {
          const partition = historyFirst + (offset % (historyLast - historyFirst + 1));
          await db.admin.query(
            `WITH next AS (
               UPDATE core.partition SET position=position+1 WHERE partition_no=$1
               RETURNING partition_no,epoch,position
             ), appended AS (
               INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data)
               SELECT partition_no,position,0,1,epoch,$2,$3,$4,jsonb_build_object('id',$4::text) FROM next
               RETURNING partition_no,epoch,position
             )
             UPDATE core.consumer_checkpoint c SET position=a.position,epoch=a.epoch,updated_at=now()
             FROM appended a WHERE c.consumer=$5 AND c.partition_no=a.partition_no`,
            [partition, Bun.randomUUIDv7(), CREATED, crypto.randomUUID(), consumerName],
          );
        }
      },
      warmup: async (db) => {
        await appendHot(db);
        await consume(db);
      },
      prepare: appendHot,
      operation: consume,
      async verify(_db, _scale, _repetition, _value, capture) {
        if (!('plans' in capture)) throw new Error('Expected raw next-envelope plans');
        const nodes: Record<string, unknown>[] = [];
        const visit = (value: unknown): void => {
          if (!value || typeof value !== 'object' || Array.isArray(value)) return;
          const node = value as Record<string, unknown>;
          nodes.push(node);
          if (Array.isArray(node.Plans)) for (const child of node.Plans) visit(child);
        };
        for (const plan of capture.plans) {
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
      repetitions: 1,
    });
  } finally {
    await isolated.close();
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
