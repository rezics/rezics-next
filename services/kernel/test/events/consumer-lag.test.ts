import { afterAll, expect, spyOn, test } from 'bun:test';
import pg from 'pg';
import { createPool, withConnection, withoutQueryAccounting, withQueryAccounting } from '../../src/database/pool.ts';
import { consumerReady, readConsumerLag } from '../../src/events/consumer-lag.ts';
import { createRelayDiscovery } from '../../src/events/relay-discovery.ts';
import { startRelays } from '../../src/events/relays.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(databaseUrl);
const admin = new pg.Pool({ connectionString: databaseUrl, max: 4 });
afterAll(async () => {
  await pool.end();
  await admin.end();
});

const CREATED = 'com.rezics.subject.created.v1';
const freshConsumer = () => `test_${crypto.randomUUID().replaceAll('-', '')}`;

async function consumerAtHead(): Promise<string> {
  const consumer = freshConsumer();
  await admin.query(
    `INSERT INTO core.consumer_checkpoint (partition_no, consumer, epoch, position)
     SELECT partition_no, $1, CASE WHEN position = 0 THEN NULL ELSE epoch END, position FROM core.partition`,
    [consumer],
  );
  return consumer;
}

async function append(partition: number): Promise<void> {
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
      [partition, position, epoch, Bun.randomUUIDv7(), CREATED, crypto.randomUUID(), JSON.stringify({})],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

async function beforeLagWrite(
  scan: ReturnType<typeof createRelayDiscovery>,
  consumer: string,
  interleave: () => Promise<void>,
) {
  let raced = false;
  const found = await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      async query(sql, _operands, dispatch) {
        if (!raced && sql.includes('INSERT INTO core.consumer_lag')) {
          raced = true;
          await withoutQueryAccounting(interleave);
        }
        return dispatch();
      },
    },
    () => scan([consumer]),
  );
  expect(raced).toBe(true);
  return found.get(consumer)!;
}

async function until(
  condition: () => boolean | Promise<boolean>,
  timeoutMs = 10_000,
  errors: unknown[][] = [],
  message = 'condition not reached',
): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    if (errors.length > 0) throw new Error(`relay logged an error: ${errors[0]!.map(String).join(': ')}`);
    if (await condition()) {
      if (errors.length > 0) throw new Error(`relay logged an error: ${errors[0]!.map(String).join(': ')}`);
      return;
    }
    if (performance.now() > deadline) throw new Error(message);
    await Bun.sleep(10);
  }
}

test('relay ticks record the oldest pending envelope across partitions and a caught-up observation', async () => {
  const errors: unknown[][] = [];
  const consumer = await consumerAtHead();
  const partitions = (
    await admin.query<{ partition_no: number }>('SELECT partition_no FROM core.partition ORDER BY partition_no LIMIT 2')
  ).rows.map((row) => row.partition_no);
  expect(partitions).toHaveLength(2);

  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let running = false;
  let relayCheckouts = 0;
  const countRelayCheckout = () => relayCheckouts++;
  pool.on('acquire', countRelayCheckout);
  const errorSpy = spyOn(console, 'error').mockImplementation((...args: unknown[]) => errors.push(args));
  const relay = startRelays(
    pool,
    [
      {
        consumer,
        async run() {
          running = true;
          await held;
          return { status: 'read' as const, envelopes: 0, position: 0n };
        },
      },
    ],
    { intervalMs: 20, concurrency: 1 },
  );
  try {
    await until(
      async () => (await readConsumerLag(admin, consumer)) !== null,
      10_000,
      errors,
      'relay did not record its first lag observation',
    );
    const caughtUp = await readConsumerLag(admin, consumer);
    expect(caughtUp?.oldestPendingAt).toBeNull();
    expect(caughtUp?.observedAt).toBeInstanceOf(Date);
    expect(consumerReady(caughtUp, { maxLagMs: 5_000, now: new Date() })).toBe(true);
    const idleCheckouts = relayCheckouts;
    await Bun.sleep(120);
    expect(relayCheckouts - idleCheckouts).toBeGreaterThan(1);
    expect((await readConsumerLag(admin, consumer))?.observedAt).toEqual(caughtUp?.observedAt);

    // A separate relay process can update the shared row; the next scan must repair from DB state, not a local cache.
    await relay.pause();
    const externalLag = new Date('2000-01-01T00:00:00.000Z');
    await admin.query(
      'UPDATE core.consumer_lag SET oldest_pending_at=$2, observed_at=clock_timestamp() WHERE consumer=$1',
      [consumer, externalLag],
    );
    expect((await readConsumerLag(admin, consumer))?.oldestPendingAt).toEqual(externalLag);
    relay.resume();
    await until(
      async () => (await readConsumerLag(admin, consumer))?.oldestPendingAt === null,
      10_000,
      errors,
      'relay did not repair shared lag state',
    );

    // An unchanged observation still gets a bounded heartbeat inside the existing freshness window.
    await relay.pause();
    const beforeHeartbeat = await readConsumerLag(admin, consumer);
    await admin.query(
      "UPDATE core.consumer_lag SET observed_at=clock_timestamp()-interval '61 seconds' WHERE consumer=$1",
      [consumer],
    );
    const staleHeartbeat = await readConsumerLag(admin, consumer);
    relay.resume();
    await until(
      async () => {
        const lag = await readConsumerLag(admin, consumer);
        return lag !== null && lag.observedAt.getTime() > staleHeartbeat!.observedAt.getTime();
      },
      10_000,
      errors,
      'relay did not refresh the lag heartbeat',
    );
    expect(beforeHeartbeat?.oldestPendingAt).toBeNull();

    await append(partitions[0]!);
    await Bun.sleep(10);
    await append(partitions[1]!);
    const expected = await admin.query<{ oldest: Date }>(
      'SELECT min(recorded_at) AS oldest FROM core.outbox WHERE partition_no = ANY($1::integer[])',
      [partitions],
    );
    await until(() => running, 10_000, errors, 'relay did not start pending work');
    await until(
      async () => {
        const lag = await readConsumerLag(admin, consumer);
        return lag?.oldestPendingAt?.getTime() === expected.rows[0]?.oldest.getTime();
      },
      10_000,
      errors,
      'relay did not record the oldest pending envelope',
    );
    const pending = await readConsumerLag(admin, consumer);
    expect(pending?.oldestPendingAt).toEqual(expected.rows[0]?.oldest);
    expect(pending?.observedAt).toBeInstanceOf(Date);

    release();
    await admin.query(
      `UPDATE core.consumer_checkpoint AS checkpoint
       SET epoch = CASE WHEN partition.position = 0 THEN NULL ELSE partition.epoch END,
           position = partition.position
       FROM core.partition AS partition
       WHERE checkpoint.partition_no = partition.partition_no AND checkpoint.consumer = $1`,
      [consumer],
    );
    await until(
      async () => (await readConsumerLag(admin, consumer))?.oldestPendingAt === null,
      10_000,
      errors,
      'relay did not record that pending work was caught up',
    );
    await relay.stop();
    expect(errors).toEqual([]);
    const stopped = await readConsumerLag(admin, consumer);
    expect(stopped).not.toBeNull();
    const maxLagMs = 5 * 60_000;
    const expiresAt = stopped!.observedAt.getTime() + maxLagMs;
    expect(consumerReady(stopped, { maxLagMs, now: new Date(expiresAt) })).toBe(true);
    expect(consumerReady(stopped, { maxLagMs, now: new Date(expiresAt + 1) })).toBe(false);
  } finally {
    release();
    await relay.stop();
    pool.off('acquire', countRelayCheckout);
    errorSpy.mockRestore();
  }
}, 50_000);

test('a delayed first scan cannot mark a newer peer backlog as caught up', async () => {
  const consumer = await consumerAtHead();
  const peer = createRelayDiscovery(admin);
  const idle = await beforeLagWrite(createRelayDiscovery(pool), consumer, async () => {
    await append(1001);
    await peer([consumer]);
  });
  expect(idle).toHaveLength(0);
  expect((await readConsumerLag(admin, consumer))?.oldestPendingAt).toBeInstanceOf(Date);
});

test('a warm scan compares exact versions even when the competing clock sorts earlier', async () => {
  const consumer = await consumerAtHead();
  const scan = createRelayDiscovery(pool);
  await scan([consumer]);
  await append(1002);
  await admin.query("UPDATE core.consumer_lag SET observed_at='2000-01-01T00:00:00.000001Z' WHERE consumer=$1", [
    consumer,
  ]);
  const pending = await beforeLagWrite(scan, consumer, async () => {
    // A peer committed a heartbeat after the read, one microsecond beyond the prior version.
    await admin.query(
      "UPDATE core.consumer_lag SET observed_at=observed_at+interval '1 microsecond' WHERE consumer=$1",
      [consumer],
    );
  });
  expect(pending.map((home) => home.partition_no)).toEqual([1002]);
  expect((await readConsumerLag(admin, consumer))?.oldestPendingAt).toBeNull();

  let afterScan: string;
  await beforeLagWrite(scan, consumer, async () => {
    afterScan = (await admin.query<{ at: string }>('SELECT statement_timestamp()::text AS at')).rows[0]!.at;
  });
  const { rows } = await admin.query<{ sampled: boolean }>(
    'SELECT observed_at <= $2::timestamptz AS sampled FROM core.consumer_lag WHERE consumer=$1',
    [consumer, afterScan!],
  );
  expect(rows[0]!.sampled).toBe(true);
  expect((await readConsumerLag(admin, consumer))?.oldestPendingAt).toBeInstanceOf(Date);
});

test('a checkpoint reset between discovery and publication invalidates the idle sample', async () => {
  await append(1003);
  const consumer = await consumerAtHead();
  const scan = createRelayDiscovery(pool);
  const idle = await beforeLagWrite(scan, consumer, async () => {
    await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=1003', [consumer]);
  });
  expect(idle).toHaveLength(0);
  expect(await readConsumerLag(admin, consumer)).toBeNull();
  const refreshed = await scan([consumer]);
  expect(refreshed.get(consumer)?.map((home) => home.partition_no)).toEqual([1003]);
  expect((await readConsumerLag(admin, consumer))?.oldestPendingAt).toBeInstanceOf(Date);
});

test('an admitted last home does not hide later discoveries while its turn is held', async () => {
  const consumer = await consumerAtHead();
  const [first, later] = (
    await admin.query<{ partition_no: number }>('SELECT partition_no FROM core.partition ORDER BY partition_no LIMIT 2')
  ).rows.map((row) => row.partition_no);
  if (first === undefined || later === undefined) throw new Error('Consumer lag requires two partitions');
  const firstStarted = Promise.withResolvers<void>();
  const releaseFirst = Promise.withResolvers<void>();
  const runs: number[] = [];
  let checkouts = 0;
  const checkout = () => checkouts++;
  const checkpoint = async (home: number) =>
    BigInt(
      (
        await admin.query<{ position: string }>(
          `UPDATE core.consumer_checkpoint c SET epoch=p.epoch, position=p.position
           FROM core.partition p
           WHERE c.partition_no=p.partition_no AND c.consumer=$1 AND p.partition_no=$2
           RETURNING c.position::text`,
          [consumer, home],
        )
      ).rows[0]!.position,
    );

  await append(first!);
  pool.on('acquire', checkout);
  const relay = startRelays(
    pool,
    [
      {
        consumer,
        async run(home) {
          runs.push(home);
          if (home === first) {
            firstStarted.resolve();
            await releaseFirst.promise;
          }
          const position = await checkpoint(home);
          return { status: 'read', envelopes: 1, position };
        },
      },
    ],
    { intervalMs: 20, concurrency: 1 },
  );
  try {
    await until(() => runs.length > 0, 2_000, [], 'the first home did not start');
    await firstStarted.promise;
    const already = checkouts;
    // The still-uncommitted first home appears in this scan too. It must not be
    // requeued and suppress all subsequent scans while its sole grant is held.
    await until(() => checkouts >= already + 2, 2_000, [], 'the admitted home suppressed later native scans');
    await checkpoint(first!);
    await append(later!);
    const expected = (
      await admin.query<{ oldest: Date }>('SELECT max(recorded_at) AS oldest FROM core.outbox WHERE partition_no=$1', [
        later,
      ])
    ).rows[0]!.oldest;
    await until(
      async () => (await readConsumerLag(admin, consumer))?.oldestPendingAt?.getTime() === expected.getTime(),
      2_000,
      [],
      'the later home was not observed before the grant returned',
    );
    expect(runs).toEqual([first]);
    releaseFirst.resolve();
    await until(async () => (await readConsumerLag(admin, consumer))?.oldestPendingAt === null);
    expect(runs).toEqual([first, later]);
  } finally {
    releaseFirst.resolve();
    await relay.stop();
    pool.off('acquire', checkout);
  }
}, 20_000);

test('consumer readiness requires a row and fresh observation and pending time', () => {
  const now = new Date('2026-01-01T00:10:00.000Z');
  const maxLagMs = 5 * 60_000;
  expect(consumerReady(null, { maxLagMs, now })).toBe(false);
  expect(
    consumerReady({ oldestPendingAt: null, observedAt: new Date(now.getTime() - maxLagMs + 1) }, { maxLagMs, now }),
  ).toBe(true);
  expect(
    consumerReady({ oldestPendingAt: new Date(now.getTime() - maxLagMs - 1), observedAt: now }, { maxLagMs, now }),
  ).toBe(false);
  expect(
    consumerReady({ oldestPendingAt: null, observedAt: new Date(now.getTime() - maxLagMs - 1) }, { maxLagMs, now }),
  ).toBe(false);
});

test('readConsumerLag returns null for an unseen consumer', async () => {
  const consumer = freshConsumer();
  expect(await withConnection(pool, (client) => readConsumerLag(client, consumer))).toBeNull();
});

test('readConsumerLag returns the selected consumer row from a point read', async () => {
  const consumer = freshConsumer();
  const other = freshConsumer();
  const oldestPendingAt = new Date('2026-01-01T00:00:00.000Z');
  const observedAt = new Date('2026-01-01T00:01:00.000Z');
  await admin.query(
    `INSERT INTO core.consumer_lag (consumer, oldest_pending_at, observed_at)
     VALUES ($1, $3, $4), ($2, NULL, $4)`,
    [consumer, other, oldestPendingAt, observedAt],
  );
  expect(await withConnection(pool, (client) => readConsumerLag(client, consumer))).toEqual({
    oldestPendingAt,
    observedAt,
  });
  expect(await withConnection(pool, (client) => readConsumerLag(client, other))).toEqual({
    oldestPendingAt: null,
    observedAt,
  });
});
