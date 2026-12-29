import { afterAll, expect, test } from 'bun:test';
import pg from 'pg';
import { createPool, withoutQueryAccounting, withQueryAccounting } from '../src/database/pool.ts';
import advance from '../src/events/advance-scheduled-checkpoints.sql';
import { settleChangePage } from '../src/events/change-page.ts';
import { createRelayDiscovery } from '../src/events/relay-discovery.ts';
import {
  createProjectionIntake,
  projectBatch,
  readBatch,
  type ProjectionTrace,
  type RelayIntake,
} from '../src/events/log.ts';
import { advanceProjectedCheckpoint } from '../src/events/scheduled-checkpoints.ts';
import { withScheduledRelay } from '../src/events/relay-context.ts';
import { SEARCH_IDENTITY_WRITER_CHANGED } from '../src/search/identity-epoch-participant-events.ts';
import { createBookBirthAdmission, type BookBirthWrite } from '../src/search/discovery-book-dispatch.ts';
import { awaitRelayTransport } from '../src/events/relay-inputs.ts';
import { startRelays, type Relay, type RelayScheduleObservation } from '../src/events/relays.ts';
import { costOfPlanEvidence } from './support/growth-cost.ts';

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

/** Appends one envelope as the fence does. */
async function append(partition: number, type: string | null = CREATED): Promise<bigint> {
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    const position = await appendInTransaction(client, partition, type);
    await client.query('COMMIT');
    return position;
  } finally {
    client.release();
  }
}

async function appendInTransaction(
  client: pg.PoolClient,
  partition: number,
  type: string | null = CREATED,
): Promise<bigint> {
  const { rows } = await client.query<{ epoch: number; position: string }>(
    'UPDATE core.partition SET position = position + 1 WHERE partition_no = $1 RETURNING epoch, position::text',
    [partition],
  );
  const { epoch, position } = rows[0]!;
  if (type !== null) {
    const id = type === CREATED ? crypto.randomUUID() : null;
    await client.query(
      `INSERT INTO core.outbox (partition_no, position, event_seq, event_count, epoch, id, type, subject, data)
         VALUES ($1, $2, 0, 1, $3, $4, $5, $6, $7)`,
      [partition, position, epoch, Bun.randomUUIDv7(), type, id, JSON.stringify(id ? { id } : {})],
    );
  }
  return BigInt(position);
}

/** A consumer that starts at every partition's head, so only envelopes appended later are ahead of it. */
async function consumerAtHead(): Promise<string> {
  const consumer = freshConsumer();
  await admin.query(
    `INSERT INTO core.consumer_checkpoint (partition_no, consumer, epoch, position)
     SELECT partition_no, $1, CASE WHEN position = 0 THEN NULL ELSE epoch END, position FROM core.partition`,
    [consumer],
  );
  return consumer;
}

async function checkpoint(consumer: string, partition: number): Promise<string | undefined> {
  const { rows } = await admin.query<{ position: string }>(
    'SELECT position::text FROM core.consumer_checkpoint WHERE consumer = $1 AND partition_no = $2',
    [consumer, partition],
  );
  return rows[0]?.position;
}

test('one change page shares 32 actual originals between independent consumers without certifying gaps or visible work', async () => {
  const a = await consumerAtHead();
  // A new source home has no consumer row. Enroll zero on the same intake,
  // including affected or malformed homes which must remain exactly there.
  const b = freshConsumer();
  const homes: { partition_no: number; position: bigint }[] = [];
  for (let partition = 3400; partition < 3432; partition++) {
    if (partition === 3401) await append(partition, null);
    if (partition === 3403) await append(partition, 'com.rezics.unknown.v1');
    homes.push({ partition_no: partition, position: await append(partition) });
  }
  const statements: string[] = [];
  const settled = await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query(sql, _, dispatch) {
        statements.push(sql);
        return dispatch();
      },
    },
    () =>
      settleChangePage(pool, [
        {
          consumer: a,
          homes,
          projection: { unaffected: (envelopes) => envelopes.every((e) => e.partition !== 3402) },
        },
        {
          consumer: b,
          homes,
          projection: {
            unaffected: () => true,
            async pending() {
              return new Set([3404]);
            },
          },
        },
      ]),
  );
  expect(statements).toHaveLength(2);
  for (const consumer of [a, b]) {
    expect(settled.get(consumer)?.size).toBe(29);
    const { rows } = await admin.query<{ partition_no: number; position: string }>(
      `SELECT partition_no,position::text
      FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no BETWEEN 3400 AND 3431 ORDER BY partition_no`,
      [consumer],
    );
    expect(rows).toHaveLength(32);
    for (const row of rows) {
      const refused = [3401, 3403, consumer === a ? 3402 : 3404].includes(row.partition_no);
      const head = homes[row.partition_no - 3400]!;
      expect(settled.get(consumer)?.has(row.partition_no)).toBe(!refused);
      expect(BigInt(row.position)).toBe(
        head.position - (refused ? (row.partition_no === 3401 || row.partition_no === 3403 ? 2n : 1n) : 0n),
      );
    }
  }
}, 30_000);

test('page intake skips locked and raced checkpoints and never advances beyond its observed cut', async () => {
  const consumer = await consumerAtHead();
  const homes: { partition_no: number; position: bigint }[] = [];
  for (let partition = 3432; partition < 3436; partition++)
    homes.push({ partition_no: partition, position: await append(partition) });
  const held = await admin.connect();
  try {
    await held.query('BEGIN');
    const lock = async (partition: number) =>
      held.query('SELECT FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2 FOR UPDATE', [
        consumer,
        partition,
      ]);
    await lock(3432);
    const done = await settleChangePage(pool, [
      {
        consumer,
        homes,
        projection: {
          unaffected: () => true,
          async pending() {
            await lock(3433);
            await append(3435);
            await admin.query(
              `UPDATE core.consumer_checkpoint c SET epoch=p.epoch,position=p.position
          FROM core.partition p WHERE c.consumer=$1 AND c.partition_no=p.partition_no AND p.partition_no=3434`,
              [consumer],
            );
            return new Set<number>();
          },
        },
      },
    ]);
    expect([...(done.get(consumer) ?? [])]).toEqual([3435]);
    expect(await checkpoint(consumer, 3435)).toBe(String(homes[3]!.position));
    expect(await checkpoint(consumer, 3432)).toBe(String(homes[0]!.position - 1n));
    expect(await checkpoint(consumer, 3433)).toBe(String(homes[1]!.position - 1n));
  } finally {
    await held.query('ROLLBACK');
    held.release();
  }
});

test('uncommitted checkpoint enrollment leaves peer checkpoints and individual dispatch live', async () => {
  const consumer = await consumerAtHead();
  const [blocked, passive, missing, affected] = [3436, 3437, 3438, 3439] as const;
  await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=ANY($2::integer[])', [
    consumer,
    [blocked, missing],
  ]);
  const through = new Map<number, string>();
  for (const home of [blocked, passive, missing, affected]) through.set(home, String(await append(home)));
  const caughtUp = async (home: number) => (await checkpoint(consumer, home)) === through.get(home);
  const applied: number[] = [];
  let busy = false;
  const relay: Relay = {
    consumer,
    projectionPage: { unaffected: (envelopes) => envelopes[0]!.partition === passive },
    async run(partition) {
      const result = await projectBatch(pool, {
        consumer,
        partition,
        async apply() {
          applied.push(partition);
        },
      });
      if (partition === blocked && result.status === 'busy') busy = true;
      return result;
    },
  };
  const held = await admin.connect();
  let runner: ReturnType<typeof startRelays> | undefined;
  try {
    try {
      await held.query('BEGIN');
      await held.query('INSERT INTO core.consumer_checkpoint (partition_no, consumer) VALUES ($1, $2)', [
        blocked,
        consumer,
      ]);
      // The oldest home must release the only grant while its competing insert is still invisible.
      runner = startRelays(pool, [relay], { concurrency: 1, intervalMs: 15 });
      await until(async () => busy && (await caughtUp(missing)) && (await caughtUp(affected)), 3_000);
      expect(await caughtUp(passive)).toBe(true);
      expect(await checkpoint(consumer, blocked)).toBeUndefined();
      expect(applied).toEqual([missing, affected]);
    } finally {
      await held.query('ROLLBACK');
      held.release();
    }
    await until(() => caughtUp(blocked), 3_000);
    expect(applied).toEqual([missing, affected, blocked]);
  } finally {
    await runner?.stop();
  }
}, 10_000);

test('receiver loss preserves the source cut and partial replay advances only accepted homes', async () => {
  const consumer = await consumerAtHead();
  const homes: { partition_no: number; position: bigint }[] = [];
  for (let home = 3420; home < 3424; home++) homes.push({ partition_no: home, position: await append(home) });
  const projection = {
    unaffected: () => false,
    async receive(sources: ReadonlyMap<number, unknown>) {
      expect([...sources.keys()]).toEqual(homes.map((h) => h.partition_no));
      if (lost) throw new Error('receiver acknowledgement lost');
      return new Set([3420, 3422, 4095]);
    },
  };
  let lost = true;
  const deliver = () => settleChangePage(pool, [{ consumer, homes, projection }]);
  await expect(deliver()).rejects.toThrow('receiver acknowledgement lost');
  for (const home of homes) expect(await checkpoint(consumer, home.partition_no)).toEqual(String(home.position - 1n));
  lost = false;
  expect((await deliver()).get(consumer)).toEqual(new Set([3420, 3422]));
  for (const home of homes)
    expect(await checkpoint(consumer, home.partition_no)).toEqual(
      String(home.position - BigInt(home.partition_no % 2)),
    );
});

test('the scheduled change page dispatches only the affected origins and retains actual recovery positions', async () => {
  const consumer = await consumerAtHead();
  // A fully affected first page, followed by a control-only tail longer
  // than one scheduler pass. The final original must also get its turn.
  const homes = Array.from({ length: 320 }, (_, i) => 3440 + i);
  const changed = [...homes.slice(0, 32), homes.at(-1)!];
  const through = new Map<number, bigint>();
  for (const home of homes)
    through.set(home, await append(home, changed.includes(home) ? CREATED : SEARCH_IDENTITY_WRITER_CHANGED));
  const requests: number[] = [];
  const applied: number[] = [];
  const runner = startRelays(
    pool,
    [
      {
        consumer,
        projectionPage: {
          unaffected: (envelopes) =>
            envelopes.every((e) => e.events.every((event) => event.type === SEARCH_IDENTITY_WRITER_CHANGED)),
        },
        run(partition) {
          requests.push(partition);
          return projectBatch(pool, {
            consumer,
            partition,
            async apply() {
              applied.push(partition);
            },
          });
        },
      },
    ],
    { intervalMs: 15 },
  );
  try {
    await until(async () => (await checkpoint(consumer, homes.at(-1)!)) === String(through.get(homes.at(-1)!)));
    await runner.pause();
    for (const home of homes) expect(await checkpoint(consumer, home)).toBe(String(through.get(home)));
    expect(requests.sort((a, b) => a - b)).toEqual(changed);
    expect(applied.sort((a, b) => a - b)).toEqual(changed);
  } finally {
    await runner.stop();
  }
}, 15_000);

test('only the immediate grant consumes the shared read and queued grants observe later changes', async () => {
  const consumer = await consumerAtHead();
  const homes = [3270, 3271, 3272, 3273];
  const initial = new Map<number, bigint>();
  for (const home of homes) initial.set(home, await append(home));
  const reread: number[] = [];
  const received = new Map<number, bigint[]>();
  const normal = createProjectionIntake(pool, consumer);
  const intake: RelayIntake = (home, limit) => {
    reread.push(home);
    return normal(home, limit);
  };
  const runner = startRelays(
    pool,
    [
      {
        consumer,
        projectionPage: { intake, unaffected: () => false },
        run(partition) {
          return projectBatch(pool, {
            consumer,
            partition,
            intake,
            async apply(envelopes) {
              if (!received.size) await append(homes[1]!);
              received.set(
                partition,
                envelopes.map(({ position }) => position),
              );
            },
          });
        },
      },
    ],
    { concurrency: 1, intervalMs: 1000 },
  );
  try {
    await until(() => received.size === homes.length);
    await runner.pause();
    expect(reread).toEqual(homes.slice(1));
    for (const home of homes) {
      const start = initial.get(home)!;
      const expected = home === homes[1] ? [start, start + 1n] : [start];
      expect(received.get(home)).toEqual(expected);
      expect(await checkpoint(consumer, home)).toBe(String(expected.at(-1)));
    }
  } finally {
    await runner.stop();
  }
});

test('an awaited entry, another intake and a smaller batch each require an independent read', async () => {
  const consumer = await consumerAtHead();
  const homes = [3280, 3281, 3282, 3283];
  for (const home of homes) {
    await append(home);
    if (home === homes[2]) await append(home);
  }
  const reread = new Set<number>();
  const received = new Map<number, number>();
  const normal = createProjectionIntake(pool, consumer);
  const intake: RelayIntake = (home, limit) => {
    reread.add(home);
    return normal(home, limit);
  };
  const runner = startRelays(
    pool,
    [
      {
        consumer,
        projectionPage: { intake, unaffected: () => false },
        async run(partition) {
          if (partition === homes[0]) await Promise.resolve();
          return projectBatch(pool, {
            consumer,
            partition,
            envelopes: 1,
            intake: partition === homes[1] ? (home, limit) => intake(home, limit) : intake,
            async apply(envelopes) {
              received.set(partition, (received.get(partition) ?? 0) + envelopes.length);
            },
          });
        },
      },
    ],
    { concurrency: 4, intervalMs: 1000 },
  );
  try {
    await until(() => received.size === 4 && received.get(homes[2]!) === 2);
    await runner.pause();
    expect(reread).toEqual(new Set(homes.slice(0, 3)));
  } finally {
    await runner.stop();
  }
});

test('projectBatch reads an affected suffix without a transaction wrapper', async () => {
  const partition = 977;
  const consumer = await consumerAtHead();
  const position = await append(partition);
  const statements: string[] = [];
  const result = await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query(sql, _operands, dispatch) {
        statements.push(sql);
        return dispatch();
      },
    },
    () =>
      projectBatch(pool, {
        consumer,
        partition,
        noEffects: () => false,
        async apply(envelopes) {
          expect(envelopes.map((envelope) => envelope.position)).toEqual([position]);
          expect(await checkpoint(consumer, partition)).toBe(String(position - 1n));
        },
      }),
  );
  expect(result).toEqual({ status: 'read', envelopes: 1, position });
  expect(await checkpoint(consumer, partition)).toBe(String(position));
  expect(statements.filter((text) => /^(?:BEGIN|COMMIT|ROLLBACK)\b/i.test(text))).toEqual([]);
});

test('releasing checkpoint locks keeps enrollment, receiving and progress synchronous on a reused session', async () => {
  const worker = createPool(databaseUrl!, { max: 1 });
  const consumer = freshConsumer();
  const homes = [988, 989];
  const intake = createProjectionIntake(worker, consumer);
  let active: pg.PoolClient | undefined;
  worker.on('acquire', (client) => {
    active = client;
  });
  worker.on('release', () => {
    active = undefined;
  });
  const captures: string[] = [];
  const monitor = {
    connection: <T>(run: () => Promise<T>) => run(),
    async query<T>(sql: string, args: readonly unknown[], run: () => Promise<T>) {
      if (sql.includes("set_config('synchronous_commit'")) captures.push(String(args.at(-1)));
      return run();
    },
  };
  try {
    await worker.query("SET synchronous_commit = 'on'");
    const current = async () => (await worker.query('SHOW synchronous_commit')).rows[0].synchronous_commit;
    for (const partition of homes) {
      const position = await append(partition);
      const result = await withQueryAccounting(monitor, () =>
        projectBatch(worker, {
          consumer,
          partition,
          apply: async () => {
            expect(await current()).toBe('on');
          },
        }),
      );
      expect(result).toEqual({ status: 'read', envelopes: Number(position), position });
      expect(await current()).toBe('on');
    }
    // Missing checkpoint followed by enrollment and a fresh capture on each home.
    expect(captures.splice(0)).toEqual(['true', 'true', 'true', 'true']);
    for (const partition of homes) await append(partition);
    const selected = await withQueryAccounting(monitor, () =>
      withScheduledRelay(worker, () => Promise.all(homes.map((home) => intake(home, 4)))),
    );
    expect(selected.map((page) => page?.envelopes.length)).toEqual([1, 1]);
    expect(await current()).toBe('on');
    expect(captures.splice(0)).toEqual(['true']);
    const received = await withQueryAccounting(monitor, () =>
      readBatch(worker, {
        consumer,
        partition: homes[0]!,
        async apply() {
          // The receiver still owns the only backend inside its write transaction.
          expect(active?.getTransactionStatus()).toBe('T');
          expect((await active!.query('SHOW synchronous_commit')).rows[0].synchronous_commit).toBe('on');
        },
      }),
    );
    expect(received.status).toBe('read');
    expect(captures).toEqual(['false']);
    expect(await current()).toBe('on');
  } finally {
    await worker.end();
  }
});

test('the projection checkpoint covers only the applied prefix before paused work', async () => {
  const partition = 979;
  const consumer = await consumerAtHead();
  const first = await append(partition);
  const second = await append(partition, SEARCH_IDENTITY_WRITER_CHANGED);
  const third = await append(partition);
  const options = { consumer, partition, checkpointMaintenanceEvent: SEARCH_IDENTITY_WRITER_CHANGED };
  expect(await projectBatch(pool, { ...options, apply: async () => ({ appliedEnvelopes: 0 }) })).toEqual({
    status: 'busy',
  });
  expect(await checkpoint(consumer, partition)).toBe(String(first - 1n));
  expect(
    await projectBatch(pool, {
      ...options,
      async apply(envelopes) {
        expect(envelopes.map(({ position }) => position)).toEqual([first, second, third]);
        return { appliedEnvelopes: 1 };
      },
    }),
  ).toEqual({ status: 'read', envelopes: 1, position: first });
  expect(await checkpoint(consumer, partition)).toBe(String(first));
  expect(
    await projectBatch(pool, {
      ...options,
      async apply(envelopes) {
        expect(envelopes.map(({ position }) => position)).toEqual([second, third]);
      },
    }),
  ).toEqual({ status: 'read', envelopes: 2, position: third });
});

test('ready writer checkpoints share the same turn without holding their grants for another timer', async () => {
  const partition = 969;
  const consumers = [freshConsumer(), freshConsumer()];
  const applied = await append(partition);
  const through = await append(partition, SEARCH_IDENTITY_WRITER_CHANGED);
  await admin.query(
    `INSERT INTO core.consumer_checkpoint(partition_no,consumer,position)
     SELECT $1,consumer,0 FROM unnest($2::text[]) consumer`,
    [partition, consumers],
  );
  let checkouts = 0;
  const statements: string[] = [];
  const pending = withQueryAccounting(
    {
      connection(dispatch) {
        checkouts++;
        return dispatch();
      },
      query(sql, _, dispatch) {
        statements.push(sql);
        return dispatch();
      },
    },
    () =>
      withScheduledRelay(pool, () =>
        Promise.all(
          consumers.map((consumer) =>
            advanceProjectedCheckpoint(pool, {
              partition,
              consumer,
              previous: { epoch: null, position: 0n },
              next: { epoch: 1, position: applied },
              maintenance: { event: SEARCH_IDENTITY_WRITER_CHANGED, limit: 4 },
            }),
          ),
        ),
      ),
  );
  // Check dispatch order, never elapsed wall time. No checkout while collecting peers.
  expect(checkouts).toBe(0);
  await Promise.resolve();
  const opened = checkouts;
  expect(await pending).toEqual([through, through]);
  expect(opened).toBe(1);
  expect(statements.filter((text) => text.includes('FOR NO KEY UPDATE OF checkpoint SKIP LOCKED'))).toHaveLength(1);
  for (const consumer of consumers) expect(await checkpoint(consumer, partition)).toBe(String(through));
});

test('a four-marker checkpoint tail stays a point probe on a crowded home', async () => {
  const client = await admin.connect();
  const home = 968;
  const marker = SEARCH_IDENTITY_WRITER_CHANGED;
  const owners = [freshConsumer(), freshConsumer()];
  try {
    await client.query('BEGIN');
    // Seed one busy home without refreshing statistics. A promoted plan
    // must not scan every marker twice to prove four positions per consumer.
    const total = 4096;
    await client.query(
      `WITH head AS (
         UPDATE core.partition SET position=$1 WHERE partition_no=$2 RETURNING partition_no,epoch
       )
       INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,subject,data)
       SELECT partition_no,n,0,1,epoch,gen_random_uuid(),$3,NULL,'{}'::jsonb
       FROM head CROSS JOIN generate_series(1::bigint,$1::bigint) n`,
      [total, home, marker],
    );
    await client.query(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer)
       SELECT $1,consumer FROM unnest($2::text[]) consumer`,
      [home, owners],
    );
    const statement = advance['~standard'].query;
    const params = statement.encode({
      partitions: [home, home],
      consumers: owners,
      expected_epochs: [-1, -1],
      expected_positions: [0n, 0n],
      next_epochs: [1, 1],
      next_positions: owners.map(() => BigInt(total - 4)),
      maintenance_events: [marker, marker],
      maintenance_limits: [4, 4],
    });
    const literals = [...params].map((value) => client.escapeLiteral(String(value))).join(', ');
    await client.query(`PREPARE tail_probe AS ${statement.text}`);
    for (const mode of ['auto', 'force_custom_plan', 'force_generic_plan']) {
      await client.query(`SET LOCAL plan_cache_mode = ${mode}`);
      for (let i = 0; i < (mode === 'auto' ? 7 : 1); i++) {
        await client.query('SAVEPOINT trial');
        const result = await client.query(
          `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON) EXECUTE tail_probe(${literals})`,
        );
        const { relationCosts } = costOfPlanEvidence(result.rows[0]['QUERY PLAN'][0].Plan, 'checkpoint tail');
        const outbox = relationCosts.find(({ identity }) => identity?.name === 'outbox');
        expect(outbox?.sequentialScans).toBe(0);
        expect(outbox!.rows).toBe(8);
        const { rows } = await client.query(
          'SELECT position::int AS at FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=ANY($2)',
          [home, owners],
        );
        expect(rows).toEqual([{ at: total }, { at: total }]);
        await client.query('ROLLBACK TO trial');
      }
    }
    // A corrupt extra slot after an apparently complete singleton
    // must leave that position and all later markers pending.
    await client.query(
      `INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,data)
       VALUES ($1,$2,1,2,1,gen_random_uuid(),$3,'{}'::jsonb)`,
      [home, total - 2, marker],
    );
    const partial = await client.query(`EXECUTE tail_probe(${literals})`);
    expect(partial.rows.map(({ position }) => Number(position))).toEqual([total - 3, total - 3]);
    await client.query('DEALLOCATE tail_probe');
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('the applied relay checkpoint includes only a contiguous bounded tail of its writer markers', async () => {
  const marker = SEARCH_IDENTITY_WRITER_CHANGED;
  const cases = [
    { events: [marker, marker, marker, marker], covered: 4 },
    { events: [marker, CREATED, marker, marker], covered: 1 },
    { events: [marker, null, marker, marker], covered: 1 },
    { events: [marker, marker, marker, marker], limit: 2, covered: 1 },
    { events: [marker, marker, marker, marker], fail: true, covered: -1 },
  ];
  for (const [index, fixture] of cases.entries()) {
    const partition = 970 + index;
    const consumer = await consumerAtHead();
    const applied = await append(partition);
    const trace: ProjectionTrace[] = [];
    const run = withScheduledRelay(pool, () =>
      projectBatch(pool, {
        consumer,
        partition,
        envelopes: fixture.limit ?? 64,
        checkpointMaintenanceEvent: marker,
        trace: (event) => trace.push(event),
        async apply(envelopes) {
          expect(envelopes.map(({ position }) => position)).toEqual([applied]);
          for (const type of fixture.events) await append(partition, type);
          if (fixture.fail) throw new Error('Lost bulk acknowledgement');
        },
      }),
    );
    const expected = applied + BigInt(fixture.covered);
    if (fixture.fail) {
      await expect(run).rejects.toThrow('Lost bulk acknowledgement');
    } else {
      expect(await run).toEqual({ status: 'read', envelopes: 1 + fixture.covered, position: expected });
      expect(trace.at(-1)).toEqual({ phase: 'checkpoint_advanced', committedThrough: String(expected) });
    }
    expect(await checkpoint(consumer, partition)).toBe(String(expected));
  }
});

test('projectBatch skips an unaffected suffix when its checkpoint was superseded', async () => {
  const partition = 978;
  const consumer = await consumerAtHead();
  await append(partition);
  const latest = await append(partition);
  const peer = createPool(databaseUrl!, { max: 1 });
  const options = {
    consumer,
    partition,
    noEffects: () => true,
    async apply() {
      throw new Error('An unaffected suffix must never be applied');
    },
  };
  try {
    let raced = false;
    const result = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _operands, dispatch) {
          if (!raced && sql.includes('FOR NO KEY UPDATE OF checkpoint SKIP LOCKED')) {
            raced = true;
            const committed = await withoutQueryAccounting(() => projectBatch(peer, options));
            expect(committed).toEqual({ status: 'read', envelopes: 2, position: latest });
          }
          return dispatch();
        },
      },
      () => projectBatch(pool, { ...options, envelopes: 1 }),
    );
    expect(raced).toBe(true);
    expect(result).toEqual({ status: 'busy' });
    expect(await checkpoint(consumer, partition)).toBe(String(latest));
  } finally {
    await peer.end();
  }
});

async function until(condition: () => boolean | Promise<boolean>, ms = 30_000): Promise<void> {
  const deadline = performance.now() + ms;
  while (!(await condition())) {
    if (performance.now() > deadline) throw new Error('condition not reached');
    await Bun.sleep(10);
  }
}

/** Records the first run that applies envelopes in each of `watched`. */
function recording(consumer: string, watched: ReadonlySet<number>, order: number[]): Relay {
  return {
    consumer,
    run: (partition) =>
      projectBatch(pool, {
        consumer,
        partition,
        apply: async (envelopes) => {
          if (envelopes.length > 0 && watched.has(partition) && !order.includes(partition)) order.push(partition);
        },
      }),
  };
}

test('one warm poll preserves different scheduler cuts and does not lend an idle result to a pending consumer', async () => {
  const left = await consumerAtHead();
  const right = await consumerAtHead();
  const a = createRelayDiscovery(pool, 100);
  const b = createRelayDiscovery(pool, 100);
  await a([left]);
  const first = 972,
    second = 973;
  await append(first);
  await admin.query(
    `UPDATE core.consumer_checkpoint c SET position=p.position, epoch=p.epoch
     FROM core.partition p WHERE p.partition_no=$2 AND c.partition_no=p.partition_no AND c.consumer=$1`,
    [right, first],
  );
  await b([right]);
  const poll = async () => {
    const statements: string[] = [];
    const [l, r] = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _, dispatch) {
          statements.push(sql);
          return dispatch();
        },
      },
      () => Promise.all([a([left]), b([right])]),
    );
    expect([...l.keys()]).toEqual([left]);
    expect([...r.keys()]).toEqual([right]);
    expect(statements.filter((sql) => sql.includes('pg_snapshot_xmax'))).toHaveLength(1);
    return {
      left: l.get(left)!.map((row) => row.partition_no),
      right: r.get(right)!.map((row) => row.partition_no),
      statements: statements.length,
    };
  };
  expect(await poll()).toEqual({ left: [first], right: [], statements: 2 });
  expect(await poll()).toEqual({ left: [first], right: [], statements: 1 });
  await append(second);
  expect(await poll()).toEqual({ left: [first, second], right: [second], statements: 2 });
  // The old snapshot can no longer prove the right home covered.
  await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2', [right, first]);
  expect((await poll()).right).toEqual([first, second]);
});

test('discovery rechecks pending homes and recovers a covered checkpoint after rewind or deletion', async () => {
  const home = 975;
  await append(home);
  const consumer = await consumerAtHead();
  const scan = createRelayDiscovery(pool);
  const pending = async () => (await scan([consumer])).get(consumer)!.map((row) => row.partition_no);
  expect(await pending()).toEqual([]);
  await append(home);
  expect(await pending()).toEqual([home]);
  expect(await pending()).toEqual([home]);
  const catchUp = () =>
    admin.query(
      `UPDATE core.consumer_checkpoint c SET position=p.position,epoch=p.epoch FROM core.partition p
     WHERE (c.partition_no,c.consumer)=(p.partition_no,$1) AND p.partition_no=$2`,
      [consumer, home],
    );
  await catchUp();
  expect(await pending()).toEqual([]);
  await admin.query('UPDATE core.consumer_checkpoint SET position=0,epoch=NULL WHERE consumer=$1 AND partition_no=$2', [
    consumer,
    home,
  ]);
  expect(await pending()).toEqual([home]);
  await catchUp();
  expect(await pending()).toEqual([]);
  await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2', [consumer, home]);
  expect(await pending()).toEqual([home]);
});

test('discovery observes a late lower transaction ID and ignores a rolled back write', async () => {
  const lateHome = 974;
  const immediateHome = 976;
  const consumer = await consumerAtHead();
  const scan = createRelayDiscovery(pool);
  const pending = async () => (await scan([consumer])).get(consumer)!.map((row) => row.partition_no);
  const writer = await admin.connect();
  try {
    await writer.query('BEGIN');
    await writer.query('SELECT pg_current_xact_id()');
    await writer.query('SAVEPOINT append_event');
    await appendInTransaction(writer, lateHome);
    expect(await pending()).toEqual([]);
    await append(immediateHome);
    expect(await pending()).toEqual([immediateHome]);
    await writer.query('COMMIT');
    expect((await pending()).sort()).toEqual([lateHome, immediateHome]);
    await writer.query('BEGIN');
    await appendInTransaction(writer, lateHome - 1);
    await writer.query('ROLLBACK');
    expect((await pending()).sort()).toEqual([lateHome, immediateHome]);
  } finally {
    await writer.query('ROLLBACK');
    writer.release();
  }
});

test('a relay starts the partition with the oldest pending envelope first, not the lowest partition number', async () => {
  const consumer = await consumerAtHead();
  const base = 3200 + Math.floor(Math.random() * 800);
  // Appended from the highest partition number down, so number order is the reverse of age order.
  const appended = [base + 30, base + 20, base + 10, base];
  for (const partition of appended) {
    await append(partition);
    await Bun.sleep(5);
  }
  const order: number[] = [];
  const relays = startRelays(pool, [recording(consumer, new Set(appended), order)], { intervalMs: 1, concurrency: 1 });
  try {
    await until(() => order.length === appended.length);
  } finally {
    await relays.stop();
  }
  expect(order).toEqual(appended);
});

test('a newer envelope in a low partition waits behind older pending envelopes when every slot is busy', async () => {
  const consumer = await consumerAtHead();
  const base = 3200 + Math.floor(Math.random() * 800);
  const older = [base + 45, base + 35, base + 25];
  const newer = base + 5;
  for (const partition of older) {
    await append(partition);
    await Bun.sleep(5);
  }
  await append(newer);
  const order: number[] = [];
  const relays = startRelays(pool, [recording(consumer, new Set([...older, newer]), order)], {
    intervalMs: 1,
    concurrency: 1,
  });
  try {
    await until(() => order.length === older.length + 1);
  } finally {
    await relays.stop();
  }
  expect(order.at(-1)).toBe(newer);
  expect(order.slice(0, older.length)).toEqual(older);
});

test('refreshing read demand gives a waiting home its turn before repeating a busy home', async () => {
  const consumer = await consumerAtHead();
  const homes = [3100, 3101].map((partition_no) => ({ partition_no, position: 1n }));
  const release = Promise.withResolvers<void>();
  const order: number[] = [];
  let scans = 0;
  const relay = startRelays(
    pool,
    [
      {
        consumer,
        async scanPriority() {
          scans++;
          return homes;
        },
        async run(partition) {
          order.push(partition);
          await release.promise;
          return { status: 'busy' };
        },
      },
    ],
    { intervalMs: 1, concurrency: 1 },
  );
  try {
    // The first batch still owns the only slot through two complete refreshes.
    await until(() => scans >= 3);
    release.resolve();
    await until(() => order.length >= 2);
    expect(order.slice(0, 2)).toEqual([3100, 3101]);
  } finally {
    release.resolve();
    await relay.stop();
  }
});

test('a Discovery bulk waiting peer returns its grant without advancing either home', async () => {
  const [leaderHome, peerHome, independentHome] = [928, 929, 930] as const;
  const workers = createPool(databaseUrl, { max: 3 });
  const consumer = await consumerAtHead();
  const leaderPosition = await append(leaderHome);
  const peerPosition = await append(peerHome);
  const independentConsumer = await consumerAtHead();
  const bothReady = Promise.withResolvers<void>();
  const leaderDispatched = Promise.withResolvers<void>();
  const releaseDispatch = Promise.withResolvers<void>();
  const observed: RelayScheduleObservation[] = [];
  let dispatchEntered = false;
  const admit = createBookBirthAdmission(
    async (writes) => {
      expect(writes.map(({ home }) => home)).toEqual([leaderHome, peerHome]);
      dispatchEntered = true;
      await releaseDispatch.promise;
      return [
        { status: 'fulfilled', value: 'covered' },
        { status: 'rejected', reason: new Error('Refused Discovery item') },
      ];
    },
    (result) => awaitRelayTransport(workers, () => result),
  );
  const members = new Map<number, ReturnType<typeof admit>>([leaderHome, peerHome].map((home) => [home, admit(home)]));
  let prepared = 0;
  let refused = false;
  const group = startRelays(
    workers,
    [
      {
        consumer,
        async run(partition) {
          const member = members.get(partition);
          if (!member || (partition === peerHome && refused)) return { status: 'busy' };
          try {
            return await projectBatch(workers, {
              consumer,
              partition,
              async apply() {
                if (++prepared === members.size) bothReady.resolve();
                await bothReady.promise;
                if (partition === peerHome) await leaderDispatched.promise;
                const id = crypto.randomUUID();
                const dispatched = member.dispatch({
                  action: { id } as BookBirthWrite['action'],
                  body: '',
                  intent: {
                    key: { route: partition * 16, id },
                    position: 1n,
                    rankFilter: { keywords: [], wordCount: [] },
                  },
                  async retain() {
                    return true;
                  },
                });
                if (partition === leaderHome) leaderDispatched.resolve();
                await dispatched;
              },
            });
          } catch (error) {
            if (partition !== peerHome || !(error instanceof Error) || error.message !== 'Refused Discovery item')
              throw error;
            refused = true;
            return { status: 'busy' };
          }
        },
      },
    ],
    { intervalMs: 5, concurrency: 2, maxTransportHomes: 2, observeSchedule: (edge) => observed.push(edge) },
  );
  let independent: ReturnType<typeof startRelays> | undefined;
  try {
    await until(() => dispatchEntered);
    const otherPosition = await append(independentHome);
    independent = startRelays(
      workers,
      [
        {
          consumer: independentConsumer,
          run: (partition) =>
            projectBatch(workers, {
              consumer: independentConsumer,
              partition,
              async apply() {},
            }),
        },
      ],
      { intervalMs: 5, concurrency: 1, maxTransportHomes: 1 },
    );
    await until(async () => (await checkpoint(independentConsumer, independentHome)) === String(otherPosition));
    expect(observed.filter((edge) => edge.kind === 'release' && edge.outcome === 'parked')).toMatchObject([
      { partition: peerHome },
    ]);
    expect(await checkpoint(consumer, leaderHome)).toBe(String(leaderPosition - 1n));
    expect(await checkpoint(consumer, peerHome)).toBe(String(peerPosition - 1n));
    releaseDispatch.resolve();
    await until(async () => refused && (await checkpoint(consumer, leaderHome)) === String(leaderPosition));
    expect(await checkpoint(consumer, peerHome)).toBe(String(peerPosition - 1n));
  } finally {
    bothReady.resolve();
    leaderDispatched.resolve();
    releaseDispatch.resolve();
    await Promise.all([group.stop(), independent?.stop()]);
    await workers.end();
    await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=ANY($1::text[])', [
      [consumer, independentConsumer],
    ]);
  }
});

test.each(['ordinary transport', 'visibility fallback'] as const)(
  'a visibility resumption lets %s finish and release its ordinary home during shutdown',
  async (mode) => {
    const consumer = await consumerAtHead();
    const [visibilityHome, otherHome, pendingHome] = [963, 964, 965] as const;
    const visibilityPosition = await append(visibilityHome);
    const otherPosition = await append(otherHome);
    const pendingPosition = await append(pendingHome);
    const refresh = Promise.withResolvers<void>();
    const other = Promise.withResolvers<void>();
    const refreshResponded = Promise.withResolvers<void>();
    const started: number[] = [];
    const completed: number[] = [];
    const observed: RelayScheduleObservation[] = [];
    const relay = startRelays(
      pool,
      [
        {
          consumer,
          run: (partition) =>
            projectBatch(pool, {
              consumer,
              partition,
              async apply() {
                started.push(partition);
                if (partition === visibilityHome) {
                  await awaitRelayTransport(
                    pool,
                    async () => {
                      await refresh.promise;
                      refreshResponded.resolve();
                    },
                    'visibility',
                  );
                } else if (partition === otherHome) {
                  await awaitRelayTransport(
                    pool,
                    () => other.promise,
                    mode === 'visibility fallback' ? 'visibility' : undefined,
                  );
                }
                completed.push(partition);
              },
            }),
        },
      ],
      {
        concurrency: 1,
        maxTransportHomes: 1,
        maxParkedVisibilityHomes: 1,
        intervalMs: 5,
        observeSchedule: (edge) => observed.push(edge),
      },
    );
    try {
      await until(() => observed.filter((edge) => edge.kind === 'release' && edge.outcome === 'parked').length === 2);
      expect(started).toEqual([visibilityHome, otherHome]);
      const laterVisibilityPosition = await append(visibilityHome);
      expect(laterVisibilityPosition).toBe(visibilityPosition + 1n);
      refresh.resolve();
      await refreshResponded.promise;
      expect(await checkpoint(consumer, visibilityHome)).toBe(String(visibilityPosition - 1n));
      expect(await checkpoint(consumer, otherHome)).toBe(String(otherPosition - 1n));
      expect(completed).toEqual([]);
      expect(started).toEqual([visibilityHome, otherHome]);

      const stopped = relay.stop();
      other.resolve();
      await until(() => completed.length === 2);
      await stopped;
      expect(completed).toEqual([otherHome, visibilityHome]);
      expect(await checkpoint(consumer, otherHome)).toBe(String(otherPosition));
      expect(await checkpoint(consumer, visibilityHome)).toBe(String(visibilityPosition));
      expect(await checkpoint(consumer, pendingHome)).toBe(String(pendingPosition - 1n));
      expect(started).toEqual([visibilityHome, otherHome]);
    } finally {
      refresh.resolve();
      other.resolve();
      await relay.stop();
      await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=$1', [consumer]);
    }
  },
);

test('a full local scheduler alternates a prepared receiver with scalar work and retries only refused homes', async () => {
  const [scalar, receiver] = await Promise.all([consumerAtHead(), consumerAtHead()]);
  const heads = new Map<number, bigint>();
  for (let home = 3260; home < 3296; home++) heads.set(home, await append(home));
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  let checked = 0,
    visits = 0;
  const order: string[] = [];
  const refused = new Set<number>();
  const applied: number[] = [];
  const scheduler = startRelays(
    pool,
    [
      {
        consumer: scalar!,
        async run() {
          order.push('scalar');
          if (++visits === 1) await first.promise;
          else if (visits === 2) await second.promise;
          return { status: 'busy' };
        },
      },
      {
        ...recording(receiver!, new Set(heads.keys()), applied),
        // Present the affected scan only after a scalar owns the sole seat
        // and its other 35 homes are waiting.
        async blockedHomes(_, homes) {
          return new Set(visits ? [] : homes);
        },
        projectionPage: {
          unaffected() {
            checked++;
            return false;
          },
          async receive(sources) {
            order.push(`page ${sources.size}`);
            if (sources.size === 32) return new Set(sources.keys());
            for (const home of sources.keys()) refused.add(home);
            return new Set<number>();
          },
        },
      },
    ],
    { concurrency: 1, intervalMs: 5 },
  );
  try {
    await until(() => checked >= 32);
    first.resolve();
    await until(() => checked >= 36 && visits >= 2);
    second.resolve();
    await until(() => applied.length >= 4);
    expect(order.slice(0, 4)).toEqual(['scalar', 'page 32', 'scalar', 'page 4']);
    expect(refused.size).toBe(4);
    expect(new Set(applied)).toEqual(refused);
    await scheduler.pause();
    for (const [home, through] of heads) {
      expect(await checkpoint(receiver!, home)).toBe(String(through));
      expect(await checkpoint(scalar!, home)).toBe(String(through - 1n));
    }
  } finally {
    first.resolve();
    second.resolve();
    await scheduler.stop();
    await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=ANY($1::text[])', [[scalar, receiver]]);
  }
}, 15_000);

test.each(['pause', 'stop', 'priority'] as const)(
  'a stalled local receiving turn yields to %s without claiming a checkpoint',
  async (mode) => {
    const [scalar, receiver] = await Promise.all([consumerAtHead(), consumerAtHead()]);
    const urgent = 3303;
    for (let home = urgent - 3; home < urgent; home++) await append(home);
    const position = await append(urgent);
    let held = false,
      checked = 0,
      pages = 0,
      requests = 0;
    const runs: number[] = [];
    const release = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const scheduler = startRelays(
      pool,
      [
        {
          consumer: scalar!,
          async run() {
            held = true;
            await release.promise;
            return { status: 'busy' };
          },
        },
        {
          consumer: receiver!,
          async blockedHomes(_, homes) {
            return new Set(held ? [] : homes);
          },
          async scanPriority() {
            if (mode !== 'priority' || checked < 4) return [];
            requests++;
            return [{ partition_no: urgent, position }];
          },
          projectionPage: {
            unaffected() {
              checked++;
              return false;
            },
            async receive(sources) {
              pages++;
              return new Set(sources.keys());
            },
          },
          async run(home) {
            runs.push(home);
            await finish.promise;
            return { status: 'busy' };
          },
        },
      ],
      { concurrency: 1, intervalMs: 5 },
    );
    try {
      await until(() => checked >= 4);
      if (mode === 'priority') {
        // The next priority scan must happen even with the sole seat held.
        await until(() => requests >= 2, 3000);
        release.resolve();
        await until(() => runs.length > 0);
      }
      const idle = mode === 'pause' ? scheduler.pause() : scheduler.stop();
      release.resolve();
      finish.resolve();
      await idle;
      expect(runs).toEqual(mode === 'priority' ? [urgent] : []);
      expect(pages).toBe(0);
      expect(await checkpoint(receiver!, urgent)).toBe(String(position - 1n));
    } finally {
      release.resolve();
      finish.resolve();
      await scheduler.stop();
      await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=ANY($1::text[])', [[scalar, receiver]]);
    }
  },
  15_000,
);

test('continuous urgent demand on one receiver leaves the other consumer ordinary scalar turns', async () => {
  const [ordinary, urgent] = await Promise.all([consumerAtHead(), consumerAtHead()]);
  const demand: { partition_no: number; position: bigint }[] = [];
  for (let home = 3320; home < 3328; home++) demand.push({ partition_no: home, position: await append(home) });
  const gate = Promise.withResolvers<void>();
  const order: string[] = [];
  const applied: number[] = [];
  const scalar = recording(ordinary!, new Set(demand.map(({ partition_no }) => partition_no)), applied);
  let scans = 0,
    pages = 0;
  const scheduler = startRelays(
    pool,
    [
      {
        consumer: ordinary!,
        async run(home) {
          order.push('ordinary');
          return scalar.run(home);
        },
      },
      {
        consumer: urgent!,
        async scanPriority() {
          scans++;
          return demand;
        },
        projectionPage: {
          unaffected: () => false,
          async receive(sources) {
            pages++;
            return new Set(sources.keys());
          },
        },
        async run() {
          order.push('urgent');
          await gate.promise;
          return { status: 'busy' };
        },
      },
    ],
    { concurrency: 1, intervalMs: 5 },
  );
  try {
    await until(() => scans >= 3);
    gate.resolve();
    await until(() => applied.length === demand.length);
    await scheduler.pause();
    expect(order.slice(0, 2)).toEqual(['urgent', 'ordinary']);
    // Two ordinary turns in rotation, each preceded by at most one urgent turn.
    expect(order.slice(0, 4 * demand.length).filter((owner) => owner === 'ordinary').length).toBeGreaterThanOrEqual(
      demand.length,
    );
    expect(pages).toBe(0);
    for (const { partition_no, position } of demand) {
      expect(await checkpoint(ordinary!, partition_no)).toBe(String(position));
      expect(await checkpoint(urgent!, partition_no)).toBe(String(position - 1n));
    }
  } finally {
    gate.resolve();
    await scheduler.stop();
    await admin.query('DELETE FROM core.consumer_checkpoint WHERE consumer=ANY($1::text[])', [[ordinary, urgent]]);
  }
}, 15_000);

test('a busy shared slot retains one receiving grant and a paused waiter gives it back', async () => {
  const consumers = await Promise.all([consumerAtHead(), consumerAtHead()]);
  const home = 3250;
  const through = await append(home);
  const shared = createPool(databaseUrl!, { max: 2 });
  const held = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const occupied = startRelays(
    shared,
    [
      {
        consumer: consumers[0]!,
        async run() {
          held.resolve();
          await resume.promise;
          return { status: 'busy' };
        },
      },
    ],
    { concurrency: 1, intervalMs: 5 },
  );
  let checks = 0,
    pages = 0,
    singles = 0;
  let waiting: ReturnType<typeof startRelays> | undefined;
  try {
    await held.promise;
    for (let k = 1; k < 6; k++) await append(home + k);
    waiting = startRelays(
      shared,
      [
        {
          consumer: consumers[1]!,
          projectionPage: {
            unaffected() {
              checks++;
              return false;
            },
            async receive(sources) {
              pages++;
              return new Set(sources.keys());
            },
          },
          async run() {
            singles++;
            return { status: 'busy' };
          },
        },
      ],
      { concurrency: 1, intervalMs: 5 },
    );
    await until(() => checks >= 6);
    await waiting.pause();
    expect(pages).toBe(0);
    expect(await checkpoint(consumers[1]!, home)).toBe(String(through - 1n));
    waiting.resume();
    await until(() => checks >= 12);
    const stop = occupied.stop();
    resume.resolve();
    await stop;
    await until(async () => (await checkpoint(consumers[1]!, home)) === String(through));
    expect([pages, singles]).toEqual([1, 0]);
  } finally {
    resume.resolve();
    await occupied.stop();
    await waiting?.stop();
    await shared.end();
  }
}, 30_000);

test('an unrelated scheduler can close a complete suffix while a receiver holds the only grant', async () => {
  const slow = await consumerAtHead();
  const fast = await consumerAtHead();
  const heads = new Map<number, bigint>();
  for (let home = 3240; home < 3246; home++) heads.set(home, await append(home));
  const shared = createPool(databaseUrl!, { max: 2 });
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let singles = 0;
  const start = (consumer: string, projectionPage: NonNullable<Relay['projectionPage']>) =>
    startRelays(
      shared,
      [
        {
          consumer,
          projectionPage,
          async run() {
            singles++;
            return { status: 'busy' };
          },
        },
      ],
      { concurrency: 1, intervalMs: 10 },
    );
  const receiving = start(slow, {
    unaffected: () => false,
    async receive(sources) {
      entered.resolve();
      await release.promise;
      return new Set(sources.keys());
    },
  });
  let sibling: ReturnType<typeof start> | undefined;
  try {
    await entered.promise;
    sibling = start(fast, { unaffected: () => true });
    await until(async () => (await checkpoint(fast, 3245)) === String(heads.get(3245)), 5000);
    await sibling.pause();
    for (const [home, position] of heads) {
      expect(await checkpoint(slow, home)).toBe(String(position - 1n));
      expect(await checkpoint(fast, home)).toBe(String(position));
    }
    const stopping = receiving.stop();
    release.resolve();
    await stopping;
    for (const [home, position] of heads) expect(await checkpoint(slow, home)).toBe(String(position));
    expect(singles).toBe(0);
  } finally {
    release.resolve();
    await receiving.stop();
    await sibling?.stop();
    await shared.end();
  }
}, 15_000);

test('a receiver waits for read demand and its last active priority grant', async () => {
  const consumer = await consumerAtHead();
  const urgent = 3180;
  const position = await append(urgent);
  for (let home = urgent + 1; home <= urgent + 5; home++) await append(home);
  let requested = true;
  let held = true;
  let visits = 0;
  const start = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const seen: boolean[] = [];
  const relay = startRelays(
    pool,
    [
      {
        consumer,
        async scanPriority() {
          visits++;
          return requested ? [{ partition_no: urgent, position }] : [];
        },
        projectionPage: {
          unaffected: () => false,
          async receive(sources) {
            seen.push(requested || held);
            return new Set(sources.keys());
          },
        },
        async run(home) {
          if (home === urgent && held) {
            start.resolve();
            await resume.promise;
          }
          return { status: 'busy' };
        },
      },
    ],
    { intervalMs: 5, concurrency: 2 },
  );
  try {
    await start.promise;
    await until(() => visits >= 2);
    requested = false;
    const firstIdle = visits;
    await until(() => visits >= firstIdle + 2);
    expect(seen).toEqual([]);
    held = false;
    resume.resolve();
    await until(() => seen.length > 0);
    expect(seen).toEqual([false]);
  } finally {
    resume.resolve();
    await relay.stop();
  }
}, 30_000);
