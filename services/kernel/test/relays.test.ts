import { afterAll, expect, test } from 'bun:test';
import pg from 'pg';
import { walkProcessEnvironment } from '../../../scripts/walk-stack.ts';
import { createPool, withQueryAccounting } from '../src/database/pool.ts';
import ensureCheckpoint from '../src/events/ensure-checkpoint.sql';
import { projectBatch, readBatch, type Envelope } from '../src/events/log.ts';
import { relayConcurrencyForPool, startRelays, type Relay } from '../src/events/relays.ts';
import scanPartitions from '../src/events/scan-partitions.sql';
import { advanceScheduledCheckpoint } from '../src/events/scheduled-checkpoints.ts';
import { withScheduledRelay } from '../src/events/relay-context.ts';
import { readWorkerConfig } from '../src/worker.ts';
import { workerTestEnv } from './support/worker-env.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(databaseUrl);
const admin = new pg.Pool({ connectionString: databaseUrl, max: 4 });
afterAll(async () => {
  await pool.end();
  await admin.end();
});

const CREATED = 'com.rezics.subject.created.v1';
let nextPartition = 1024 + Math.floor(Math.random() * 2048);
const freshPartition = () => nextPartition++;
const freshConsumer = () => `test_${crypto.randomUUID().replaceAll('-', '')}`;

test('scheduled consumers share a commit only on one partition and skip locked or stale checkpoints', async () => {
  const home = freshPartition();
  const partitions = [home, home, home, home, freshPartition()];
  const consumers = partitions.map(freshConsumer);
  await admin.query(
    'INSERT INTO core.consumer_checkpoint(partition_no,consumer) SELECT * FROM unnest($1::integer[], $2::text[])',
    [partitions, consumers],
  );
  const blocker = await admin.connect();
  try {
    await blocker.query('BEGIN');
    await blocker.query('SELECT 1 FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2 FOR UPDATE', [
      consumers[2],
      home,
    ]);
    const advance = (i: number, previous: bigint) =>
      advanceScheduledCheckpoint(pool, {
        partition: partitions[i]!,
        consumer: consumers[i]!,
        previous: { epoch: null, position: previous },
        next: { epoch: 1, position: 1n },
      });
    expect(
      await withScheduledRelay(pool, () => Promise.all(consumers.map((_, i) => advance(i, i === 3 ? 2n : 0n)!))),
    ).toEqual([true, true, false, false, true]);
    // A single applied prefix uses a point update without maintenance lookahead.
    // It must skip the same lock and reject a matching position with the old epoch.
    expect(await withScheduledRelay(pool, async () => advance(2, 0n))).toBe(false);
    expect(await withScheduledRelay(pool, async () => advance(0, 1n))).toBe(false);
    const committed = await admin.query<{ consumer: string; tx: string }>(
      'SELECT consumer, xmin::text AS tx FROM core.consumer_checkpoint WHERE consumer=ANY($1::text[]) AND position=1',
      [consumers],
    );
    const transactions = new Map(committed.rows.map((row) => [row.consumer, row.tx]));
    expect(transactions.size).toBe(3);
    expect(transactions.get(consumers[0]!)).toBe(transactions.get(consumers[1]!));
    expect(transactions.get(consumers[0]!)).not.toBe(transactions.get(consumers[4]!));
    await blocker.query('ROLLBACK');
    expect(await withScheduledRelay(pool, async () => advance(2, 0n))).toBe(true);
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
    await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=ANY($1::text[])', [consumers]);
  }
});

test('scheduled checkpoints wait behind the active home commit without taking another connection', async () => {
  const home = freshPartition();
  const other = freshPartition();
  const consumers = [freshConsumer(), freshConsumer(), freshConsumer(), freshConsumer()];
  const url = new URL(databaseUrl!);
  const name = `relay_${crypto.randomUUID()}`;
  url.searchParams.set('application_name', name);
  const workers = createPool(url.href, { max: 4 });
  const blocker = await admin.connect();
  const submit = (partition: number, consumer: string) =>
    withScheduledRelay(workers, () =>
      advanceScheduledCheckpoint(workers, {
        partition,
        consumer,
        previous: { epoch: null, position: 0n },
        next: { epoch: 1, position: 1n },
      })!,
    );
  const pending: Promise<boolean>[] = [];
  try {
    await blocker.query(
      'INSERT INTO core.consumer_checkpoint(partition_no,consumer) SELECT * FROM unnest($1::int[], $2::text[])',
      [[home, home, home, other], consumers],
    );
    await append(home, null);
    await append(other, null);
    await blocker.query('BEGIN');
    // Hold exactly the native home every advancing checkpoint on this partition needs.
    await blocker.query('SELECT FROM search.freshness_home WHERE partition_no=$1 FOR NO KEY UPDATE', [home]);
    pending.push(submit(home, consumers[0]!));
    const waiters = async () =>
      (
        await admin.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND application_name=$1 AND wait_event_type='Lock'",
          [name],
        )
      ).rows[0]!.n;
    const deadline = Date.now() + 3000;
    while ((await waiters()) === 0 && Date.now() < deadline) await Bun.sleep(5);
    expect(await waiters()).toBe(1);
    pending.push(submit(home, consumers[1]!), submit(home, consumers[2]!), submit(home, consumers[1]!));
    // This independent native write also gives the queued submissions time to dispatch.
    expect(await submit(other, consumers[3]!)).toBe(true);
    expect(await waiters()).toBe(1);
    await blocker.query('COMMIT');
    expect(await Promise.all(pending)).toEqual([true, true, true, false]);
    const txs = await admin.query<{ tx: string }>(
      'SELECT xmin::text AS tx FROM core.consumer_checkpoint WHERE consumer=ANY($1::text[]) ORDER BY array_position($1::text[],consumer)',
      [consumers.slice(0, 3)],
    );
    expect(txs.rows[0]!.tx).not.toBe(txs.rows[1]!.tx);
    expect(txs.rows[1]!.tx).toBe(txs.rows[2]!.tx);
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
    await Promise.allSettled(pending);
    await workers.end();
    await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=ANY($1::text[])', [consumers]);
  }
});

/** Appends one envelope as the fence does, or only advances the head when `type` is null. */
async function append(partition: number, type: string | null = CREATED): Promise<bigint> {
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ epoch: number; position: string }>(
      'UPDATE core.partition SET position = position + 1 WHERE partition_no = $1 RETURNING epoch, position::text',
      [partition],
    );
    const { epoch, position } = rows[0]!;
    if (type) {
      const id = crypto.randomUUID();
      await client.query(
        `INSERT INTO core.outbox (partition_no, position, event_seq, event_count, epoch, id, type, subject, data)
         VALUES ($1, $2, 0, 1, $3, $4, $5, $6, $7)`,
        [partition, position, epoch, Bun.randomUUIDv7(), type, id, JSON.stringify({ id })],
      );
    }
    await client.query('COMMIT');
    return BigInt(position);
  } finally {
    client.release();
  }
}

async function checkpoint(consumer: string, partition: number): Promise<string | undefined> {
  const { rows } = await admin.query<{ position: string }>(
    'SELECT position::text FROM core.consumer_checkpoint WHERE consumer = $1 AND partition_no = $2',
    [consumer, partition],
  );
  return rows[0]?.position;
}

async function drain(consumer: string, partition: number): Promise<bigint> {
  for (;;) {
    const result = await projectBatch(pool, { consumer, partition, apply: async () => {} });
    if (result.status !== 'read') throw new Error(`could not drain partition ${partition}: ${result.status}`);
    if (result.envelopes === 0) return result.position;
  }
}

async function until(condition: () => boolean | Promise<boolean>, ms = 10_000): Promise<void> {
  const deadline = performance.now() + ms;
  while (!(await condition())) {
    if (performance.now() > deadline) throw new Error('condition not reached');
    await Bun.sleep(10);
  }
}

const projecting = (
  consumer: string,
  apply: (partition: number, envelopes: readonly Envelope[]) => Promise<void>,
): Relay => ({
  consumer,
  run: (partition) => projectBatch(pool, { consumer, partition, apply: (envelopes) => apply(partition, envelopes) }),
});

test('the catalogue worker initializes a scanned nonroot checkpoint during Search publication', async () => {
  const env = walkProcessEnvironment('reviewed-catalogue', 1, {
    REZICS_WALK_IMPORT_CATALOGUE: '1',
    REZICS_WALK_DEFER_FRONTENDS: '0',
  });
  const config = readWorkerConfig({ ...workerTestEnv(), ...env, DATABASE_URL: databaseUrl });
  const worker = createPool(config.databaseUrl);
  worker.options.max = config.poolSize;
  const partition = freshPartition();
  const consumer = freshConsumer();
  const head = await append(partition);
  const held: pg.PoolClient[] = [];
  try {
    // DBOS's listener and background job already own two sessions at scan time.
    held.push(await worker.connect());
    held.push(await worker.connect());
    const pending = await scanPartitions.run(worker, { consumer });
    expect(pending.some((row) => row.partition_no === partition && BigInt(row.position) === head)).toBe(true);
    held.push(await worker.connect()); // Publication keeps this session through its owner reads.
    const applied: bigint[] = [];
    const result = await projectBatch(worker, {
      partition,
      consumer,
      apply: async (envelopes) => {
        applied.push(...envelopes.map((envelope) => envelope.position));
      },
    });
    expect(result.status).toBe('read');
    expect(applied[0]).toBe(1n);
    expect(applied.at(-1)).toBe(head);
    expect(await checkpoint(consumer, partition)).toBe(String(head));
  } finally {
    for (const client of held) client.release();
    await worker.end();
  }
});

test('projectBatch applies with no connection held and advances only from the position it read', async () => {
  const partition = freshPartition();
  const consumer = freshConsumer();
  const start = await drain(consumer, partition);
  await append(partition);
  await append(partition);
  const outer: bigint[] = [];
  const inner: bigint[] = [];
  const result = await projectBatch(pool, {
    consumer,
    partition,
    apply: async (envelopes) => {
      outer.push(...envelopes.map((envelope) => envelope.position));
      expect(pool.totalCount - pool.idleCount).toBe(0);
      // Nothing is locked while the batch applies, so a concurrent run of the same consumer reads and advances it.
      expect(
        await projectBatch(pool, {
          consumer,
          partition,
          apply: async (again) => void inner.push(...again.map((envelope) => envelope.position)),
        }),
      ).toEqual({ status: 'read', envelopes: 2, position: start + 2n });
    },
  });
  expect(result).toEqual({ status: 'busy' });
  expect(outer).toEqual([start + 1n, start + 2n]);
  expect(inner).toEqual([start + 1n, start + 2n]);
  expect(await checkpoint(consumer, partition)).toBe(String(start + 2n));
  expect(await projectBatch(pool, { consumer, partition, apply: async () => {} })).toEqual({
    status: 'read',
    envelopes: 0,
    position: start + 2n,
  });
});

test('projectBatch keeps the checkpoint when apply fails and stops where readBatch stops', async () => {
  const partition = freshPartition();
  const consumer = freshConsumer();
  const start = await drain(consumer, partition);
  const position = await append(partition);
  const failure = new Error('projection failed');
  await expect(
    projectBatch(pool, {
      consumer,
      partition,
      apply: async () => {
        throw failure;
      },
    }),
  ).rejects.toBe(failure);
  expect(await checkpoint(consumer, partition)).toBe(String(start));
  expect(await projectBatch(pool, { consumer, partition, apply: async () => {} })).toEqual({
    status: 'read',
    envelopes: 1,
    position,
  });
  await append(partition, null);
  await append(partition);
  const gap = await projectBatch(pool, { consumer, partition, apply: async () => {} });
  expect(gap).toEqual({ status: 'stopped', reason: 'gap', envelopes: 0, position });
  expect(await readBatch(pool, { consumer, partition, apply: async () => {} })).toEqual(gap);
  expect(await checkpoint(consumer, partition)).toBe(String(position));
});

test('projectBatch reads progress from a competing checkpoint insert', async () => {
  const partition = freshPartition();
  const consumer = freshConsumer();
  const first = await append(partition);
  const second = await append(partition);
  const locker = await admin.connect();
  try {
    await locker.query('BEGIN');
    await locker.query(
      `INSERT INTO core.consumer_checkpoint (partition_no, consumer, epoch, position)
       SELECT partition_no, $2, epoch, $3 FROM core.partition WHERE partition_no = $1`,
      [partition, consumer, first],
    );
    // An uncommitted peer must yield busy. Racing its 1 ms enrollment
    // timeout by polling pg_locks can miss the entire wait.
    const applied: bigint[] = [];
    const options = {
      consumer,
      partition,
      async apply(envelopes: readonly Envelope[]) {
        applied.push(...envelopes.map((event) => event.position));
      },
    };
    expect(await projectBatch(pool, options)).toEqual({ status: 'busy' });
    expect(applied).toEqual([]);
    let raced = false;
    const batch = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _, dispatch) {
          // Commit after the empty observation and before INSERT ON CONFLICT.
          if (sql === ensureCheckpoint['~standard'].query.text) {
            expect(raced).toBe(false);
            await locker.query('COMMIT');
            raced = true;
          }
          return dispatch();
        },
      },
      () => projectBatch(pool, options),
    );
    expect(raced).toBe(true);
    expect(batch).toEqual({ status: 'read', envelopes: 1, position: second });
    expect(applied).toEqual([second]);
    expect(await checkpoint(consumer, partition)).toBe(String(second));
  } finally {
    await locker.query('ROLLBACK');
    locker.release();
  }
});

test('relays run every partition past its checkpoint until it is caught up', async () => {
  const consumer = freshConsumer();
  const [long, short] = [freshPartition(), freshPartition()];
  let longHead = 0n;
  for (let n = 0; n < 70; n++) longHead = await append(long);
  const shortHead = await append(short);
  const seen = new Map<number, Set<bigint>>();
  const relays = startRelays(
    pool,
    [
      projecting(consumer, async (partition, envelopes) => {
        const positions = seen.get(partition) ?? new Set<bigint>();
        for (const envelope of envelopes) positions.add(envelope.position);
        seen.set(partition, positions);
      }),
    ],
    { intervalMs: 20 },
  );
  try {
    await until(
      async () =>
        (await checkpoint(consumer, long)) === String(longHead) &&
        (await checkpoint(consumer, short)) === String(shortHead),
    );
  } finally {
    await relays.stop();
  }
  expect(seen.get(long)?.size).toBe(70);
  expect([...(seen.get(short) ?? [])]).toEqual([shortHead]);
});

test('relays run at most their concurrency at once and pause waits for the runs in flight', async () => {
  const partitions = Array.from({ length: 6 }, freshPartition);
  for (const partition of partitions) await append(partition);
  for (const [concurrency, expected] of [
    [2, 2],
    [undefined, 4],
  ] as const) {
    let inFlight = 0;
    let peak = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const applied = new Set<number>();
    const relays = startRelays(
      pool,
      [
        projecting(freshConsumer(), async (partition) => {
          inFlight++;
          peak = Math.max(peak, inFlight);
          await gate;
          inFlight--;
          applied.add(partition);
        }),
      ],
      concurrency === undefined ? { intervalMs: 20 } : { intervalMs: 20, concurrency },
    );
    try {
      await until(() => inFlight === expected);
      await Bun.sleep(200);
      expect(peak).toBe(expected);
      let paused = false;
      const pausing = relays.pause().then(() => {
        paused = true;
      });
      await Bun.sleep(100);
      expect(paused).toBe(false);
      release();
      await pausing;
      expect(inFlight).toBe(0);
      const count = applied.size;
      await Bun.sleep(200);
      expect(applied.size).toBe(count);
      relays.resume();
      await until(() => partitions.every((partition) => applied.has(partition)));
    } finally {
      release();
      await relays.stop();
    }
  }
});

test('a stopped partition is retried on later ticks without holding back the others, and stop ends the loop', async () => {
  const consumer = freshConsumer();
  const [broken, healthy] = [freshPartition(), freshPartition()];
  await append(broken, null);
  await append(broken);
  const head = await append(healthy);
  const runs = new Map<number, number>();
  const inner = projecting(consumer, async () => {});
  const relays = startRelays(
    pool,
    [
      {
        consumer,
        run: (partition) => {
          runs.set(partition, (runs.get(partition) ?? 0) + 1);
          return inner.run(partition);
        },
      },
    ],
    { intervalMs: 20 },
  );
  try {
    await until(async () => (runs.get(broken) ?? 0) >= 3 && (await checkpoint(consumer, healthy)) === String(head));
  } finally {
    await relays.stop();
  }
  expect((await checkpoint(consumer, broken)) ?? '0').toBe('0');
  const total = () => [...runs.values()].reduce((sum, count) => sum + count, 0);
  const stopped = total();
  await append(healthy);
  await Bun.sleep(200);
  expect(total()).toBe(stopped);
});

test('a max-one pool shares its only connection and does not queue behind a held command lease', async () => {
  const one = createPool(databaseUrl);
  one.options.max = 1;
  expect(relayConcurrencyForPool(one)).toBe(1);
  const held = await one.connect();
  const relays = startRelays(one, [projecting(freshConsumer(), async () => {})], { intervalMs: 20, concurrency: 1 });
  try {
    await Bun.sleep(50);
    expect(one.waitingCount).toBe(0);
    expect(one.idleCount).toBe(0);
  } finally {
    await relays.stop();
    held.release();
    await one.end();
  }
});

test('independently installed relays share the worker pool limit and serve waiting consumers', async () => {
  const worker = createPool(databaseUrl, { max: 3 });
  const partitions = [freshPartition(), freshPartition(), freshPartition(), freshPartition()];
  for (const partition of partitions) await append(partition);
  const gate = Promise.withResolvers<void>();
  const consumers = [freshConsumer(), freshConsumer()];
  const seen = new Map<string, Set<number>>(consumers.map((consumer) => [consumer, new Set()]));
  let active = 0;
  let peak = 0;
  const groups = consumers.map((consumer) => {
    const relay: Relay = {
      consumer,
      run: (partition) =>
        projectBatch(worker, {
          consumer,
          partition,
          async apply() {
            active++;
            peak = Math.max(peak, active);
            try {
              await gate.promise;
              seen.get(consumer)!.add(partition);
            } finally {
              active--;
            }
          },
        }),
    };
    return startRelays(worker, [relay], { concurrency: 2, intervalMs: 10, paused: true });
  });
  try {
    groups[0]!.resume();
    await until(() => active === 2);
    groups[1]!.resume();
    await until(
      async () =>
        (await admin.query('SELECT 1 FROM core.consumer_lag WHERE consumer=$1', [consumers[1]])).rowCount === 1,
    );
    expect(active).toBe(2);
    await groups[1]!.pause();
    groups[1]!.resume();
    gate.resolve();
    await until(() =>
      consumers.every((consumer) => partitions.every((partition) => seen.get(consumer)!.has(partition))),
    );
    expect(peak).toBe(2);
  } finally {
    gate.resolve();
    await Promise.all(groups.map((group) => group.stop()));
    await worker.end();
  }
});

test('a locked lag observation does not delay the durable relay checkpoint', async () => {
  const consumer = freshConsumer();
  const partition = freshPartition();
  await admin.query(
    `INSERT INTO core.consumer_checkpoint(partition_no, consumer, epoch, position)
     SELECT partition_no,$1,CASE WHEN position>0 THEN epoch END,position FROM core.partition`,
    [consumer],
  );
  const head = await append(partition);
  await admin.query(
    `INSERT INTO core.consumer_lag(consumer,oldest_pending_at,observed_at)
     VALUES ($1,NULL,statement_timestamp()-interval '2 minutes')`,
    [consumer],
  );
  const locker = await admin.connect();
  let running: ReturnType<typeof startRelays> | undefined;
  try {
    await locker.query('BEGIN');
    await locker.query('SELECT 1 FROM core.consumer_lag WHERE consumer=$1 FOR UPDATE', [consumer]);
    running = startRelays(pool, [projecting(consumer, async () => {})], { intervalMs: 20 });
    await until(async () => (await checkpoint(consumer, partition)) === String(head));
    const locked = await locker.query<{ stale: boolean }>(
      `SELECT observed_at<statement_timestamp()-interval '60 seconds' AS stale
       FROM core.consumer_lag WHERE consumer=$1`,
      [consumer],
    );
    expect(locked.rows).toEqual([{ stale: true }]);
    await locker.query('COMMIT');
    await until(
      async () =>
        (
          await admin.query(
            `SELECT 1 FROM core.consumer_lag WHERE consumer=$1 AND oldest_pending_at IS NULL
       AND observed_at>=statement_timestamp()-interval '60 seconds'`,
            [consumer],
          )
        ).rowCount === 1,
    );
  } finally {
    await locker.query('ROLLBACK');
    locker.release();
    await running?.stop();
    await admin.query('DELETE FROM core.consumer_lag WHERE consumer=$1', [consumer]);
    await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1', [consumer]);
  }
}, 20_000);
