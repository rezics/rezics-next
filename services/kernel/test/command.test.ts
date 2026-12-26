import { afterAll, expect, test } from 'bun:test';
import pg from 'pg';
import {
  authoritativeTimeValue,
  CommandUnavailableError,
  runCommand,
  runCommandWithPreparation,
  type CommandEvent,
} from '../src/command/command.ts';
import { createPool, NestedPoolCheckoutError, withQueryAccounting } from '../src/database/pool.ts';
import { observeSql } from './content/support/sql-observer.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const { pool, secondPool } = withoutPoolAcquireTimeout(() => ({
  pool: createPool(databaseUrl),
  secondPool: createPool(databaseUrl),
}));
const admin = new pg.Pool({ connectionString: databaseUrl, max: 2 });
afterAll(async () => {
  await Promise.all([pool.end(), secondPool.end()]);
  await admin.end();
});

const event = (n: number): CommandEvent => ({ type: 'com.rezics.test.happened.v1', subject: `s${n}`, data: { n } });
const failure = (code: string) => Object.assign(new Error(`failure ${code}`), { code });
function withoutPoolAcquireTimeout<T>(use: () => T): T {
  const previous = process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS;
  delete process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS;
  try {
    return use();
  } finally {
    if (previous !== undefined) process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS = previous;
  }
}

async function position(partition: number): Promise<number> {
  const { rows } = await admin.query('SELECT position::int FROM core.partition WHERE partition_no = $1', [partition]);
  return rows[0].position;
}

test('a command runs serializable with its timeouts, takes the next position and appends one envelope', async () => {
  const first = await runCommand(pool, { maintenance: true, partition: 7 }, async (tx, { time }) => {
    const { rows } =
      await tx.query(`SELECT transaction_timestamp()::text AS at, current_setting('transaction_isolation') AS isolation,
      (SELECT setting::int FROM pg_settings WHERE name = 'lock_timeout') AS lock,
      (SELECT setting::int FROM pg_settings WHERE name = 'statement_timeout') AS statement,
      (SELECT setting::int FROM pg_settings WHERE name = 'idle_in_transaction_session_timeout') AS idle`);
    expect(authoritativeTimeValue(time)).toBe(rows[0].at);
    return { value: rows[0], events: [event(1), event(2)] };
  });
  expect(first).toMatchObject({ value: { isolation: 'serializable', lock: 200, idle: 5000 }, partition: 7, epoch: 1 });
  expect(first.position).toBe(1n);
  expect(first.value.statement).toBeGreaterThan(1500);
  expect(first.value.statement).toBeLessThanOrEqual(2000);
  const fixed = new Date('2026-01-31T11:12:13.456Z');
  const second = await runCommand(
    pool,
    { maintenance: true, partition: 7, clock: () => fixed },
    async (_tx, { time }) => {
      expect(new Date(authoritativeTimeValue(time))).toEqual(fixed);
      return { value: null, events: [event(3)] };
    },
  );
  expect(second).toEqual({
    value: null,
    partition: 7,
    epoch: 1,
    position: 2n,
    transactionId: expect.any(String),
    replayed: false,
  });
  expect(await position(7)).toBe(2);
  const { rows } = await admin.query(`SELECT position::int, event_seq, event_count, epoch, id::text, type, subject, data
    FROM core.outbox WHERE partition_no = 7 ORDER BY position, event_seq`);
  const type = 'com.rezics.test.happened.v1';
  expect(rows.map(({ id: _, ...row }) => row)).toEqual([
    { position: 1, event_seq: 0, event_count: 2, epoch: 1, type, subject: 's1', data: { n: 1 } },
    { position: 1, event_seq: 1, event_count: 2, epoch: 1, type, subject: 's2', data: { n: 2 } },
    { position: 2, event_seq: 0, event_count: 1, epoch: 1, type, subject: 's3', data: { n: 3 } },
  ]);
  for (const { id } of rows)
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(new Set(rows.map(({ id }) => id)).size).toBe(3);
});

test('a failed command leaves no position and no events', async () => {
  const thrown = new Error('domain rule');
  await expect(
    runCommand(pool, { maintenance: true, partition: 8 }, async (tx) => {
      await tx.query('SELECT 1');
      throw thrown;
    }),
  ).rejects.toBe(thrown);
  await expect(
    runCommand(pool, { maintenance: true, partition: 8 }, async () => ({ value: null, events: [] })),
  ).rejects.toThrow(TypeError);
  let called = false;
  await expect(
    runCommand(pool, { maintenance: true, partition: 4096 }, async () => {
      called = true;
      return { value: null, events: [event(1)] };
    }),
  ).rejects.toThrow(RangeError);
  expect(called).toBe(false);
  expect(await position(8)).toBe(0);
  expect((await admin.query('SELECT count(*)::int AS n FROM core.outbox WHERE partition_no = 8')).rows).toEqual([
    { n: 0 },
  ]);
});

test('commands in one partition from one pool run one at a time and never collide', async () => {
  let active = 0;
  let peak = 0;
  let bodyCalls = 0;
  const commands = Array.from({ length: 16 }, (_, n) =>
    runCommand(pool, { maintenance: true, partition: 9, deadline: Date.now() + 60_000 }, async () => {
      bodyCalls++;
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active--;
      return { value: n, events: [event(n)] };
    }),
  );
  const results = await Promise.all(commands);
  expect(results.map((result) => result.position)).toEqual(Array.from({ length: 16 }, (_, n) => BigInt(n + 1)));
  expect(results.map((result) => result.value).toSorted((left, right) => left - right)).toEqual(
    Array.from({ length: 16 }, (_, n) => n),
  );
  expect(bodyCalls).toBe(16);
  expect(peak).toBe(1);
  expect(await position(9)).toBe(16);
});

test('commands that collide at the fence from two pools retry and both commit', async () => {
  let started = 0;
  let release!: () => void;
  const bothStarted = new Promise<void>((resolve) => (release = resolve));
  const command = (commandPool: typeof pool, n: number) =>
    runCommand(commandPool, { maintenance: true, partition: 13 }, async (tx) => {
      await tx.query('SELECT position FROM core.partition WHERE partition_no = 13');
      if (++started === 2) release();
      await bothStarted;
      return { value: n, events: [event(n)] };
    });
  const results = await Promise.all([command(pool, 1), command(secondPool, 2)]);
  expect(started).toBe(3);
  expect(results.map((result) => result.position).sort()).toEqual([1n, 2n]);
  expect(await position(13)).toBe(2);
});

test('contention is retried with backoff until the deadline and other failures are not retried', async () => {
  let calls = 0;
  const deadline = Date.now() + 300;
  const error = await runCommand(pool, { maintenance: true, partition: 10, deadline }, async () => {
    calls++;
    throw failure('40001');
  }).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(CommandUnavailableError);
  expect(error).toMatchObject({ reason: 'contention', partition: 10 });
  expect(calls).toBeGreaterThan(3);
  calls = 0;
  const recovered = await runCommand(pool, { maintenance: true, partition: 10 }, async () => {
    const codes = ['40001', '40P01', '55P03', '40001', '40P01'];
    if (++calls <= codes.length) throw failure(codes[calls - 1]!);
    return { value: calls, events: [event(1)] };
  });
  expect(recovered).toMatchObject({ value: 6, position: 1n });
  calls = 0;
  const unique = failure('23505');
  await expect(
    runCommand(pool, { maintenance: true, partition: 10 }, async () => {
      calls++;
      throw unique;
    }),
  ).rejects.toBe(unique);
  expect(calls).toBe(1);
});

test('a partition refuses the sixty-fifth waiter and commits every admitted waiter', async () => {
  let entered!: () => void;
  let release!: () => void;
  const holding = new Promise<void>((resolve) => (entered = resolve));
  const held = new Promise<void>((resolve) => (release = resolve));
  const first = runCommand(pool, { maintenance: true, partition: 12, deadline: Date.now() + 60_000 }, async () => {
    entered();
    await held;
    return { value: -1, events: [event(-1)] };
  });
  await holding;
  const waiters = Array.from({ length: 64 }, (_, n) =>
    runCommand(pool, { maintenance: true, partition: 12, deadline: Date.now() + 60_000 }, async () => ({
      value: n,
      events: [event(n)],
    })),
  );
  const refusedAt = Date.now();
  const refused = await runCommand(
    pool,
    { maintenance: true, partition: 12, deadline: Date.now() + 60_000 },
    async () => ({
      value: 65,
      events: [event(65)],
    }),
  ).catch((caught: unknown) => caught);
  expect(refused).toBeInstanceOf(CommandUnavailableError);
  expect(refused).toMatchObject({ reason: 'overloaded', partition: 12 });
  expect(Date.now() - refusedAt).toBeLessThan(150);
  release();
  const [firstResult, ...waiterResults] = await Promise.all([first, ...waiters]);
  expect(firstResult.position).toBe(1n);
  expect(waiterResults.map((result) => result.position)).toEqual(Array.from({ length: 64 }, (_, n) => BigInt(n + 2)));
  expect(await position(12)).toBe(65);
});

test('a fenced partition is retried until it opens or the deadline passes', async () => {
  await admin.query("UPDATE core.partition SET write_state = 'fenced' WHERE partition_no = 11");
  const started = Date.now();
  const error = await runCommand(pool, { maintenance: true, partition: 11, deadline: started + 300 }, async () => ({
    value: null,
    events: [event(1)],
  })).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(CommandUnavailableError);
  expect(error).toMatchObject({ reason: 'fenced', partition: 11, movedTo: null });
  expect(Date.now() - started).toBeLessThan(1000);
  setTimeout(() => void admin.query("UPDATE core.partition SET write_state = 'active' WHERE partition_no = 11"), 150);
  const opened = await runCommand(pool, { maintenance: true, partition: 11 }, async () => ({
    value: 'done',
    events: [event(2)],
  }));
  expect(opened).toMatchObject({ value: 'done', position: 1n });
});

test('a moved partition fails at once and names its new node', async () => {
  await admin.query("UPDATE core.partition SET write_state = 'moved', moved_to = 'a' WHERE partition_no = 14");
  let calls = 0;
  const error = await runCommand(pool, { maintenance: true, partition: 14 }, async () => {
    calls++;
    return { value: null, events: [event(1)] };
  }).catch((caught: unknown) => caught);
  expect(error).toMatchObject({ reason: 'moved', partition: 14, movedTo: 'a' });
  expect(calls).toBe(1);
  expect(await position(14)).toBe(0);
});

test('a statement still running at the deadline is cancelled', async () => {
  const started = Date.now();
  const error = await runCommand(pool, { maintenance: true, partition: 8, deadline: started + 300 }, async (tx) => {
    await tx.query('SELECT pg_sleep(2)');
    return { value: null, events: [event(1)] };
  }).catch((caught: unknown) => caught);
  expect(error).toMatchObject({ reason: 'deadline', partition: 8 });
  expect(Date.now() - started).toBeLessThan(1000);
  expect(await position(8)).toBe(0);
});

test('a prepared command reads once on its first writer checkout and retains the value through a write retry', async () => {
  const preparationSql = "SELECT pg_backend_pid() AS pid, current_setting('transaction_isolation') AS isolation";
  let checkouts = 0;
  let attempts = 0;
  const observer = observeSql(pool);
  try {
    const result = await withQueryAccounting(
      {
        query: (_sql, _operands, dispatch) => dispatch(),
        connection: (dispatch) => {
          checkouts++;
          return dispatch();
        },
      },
      () =>
        runCommandWithPreparation(
          pool,
          { maintenance: true, partition: 61 },
          async (client) => {
            const { rows } = await client.query<{ pid: number; isolation: string }>(preparationSql);
            return rows[0]!;
          },
          async (tx, _context, prepared) => {
            const { rows } = await tx.query<{ pid: number; isolation: string }>(preparationSql + ' /* writer */');
            expect(prepared.isolation).toBe('read committed');
            expect(rows[0]?.isolation).toBe('serializable');
            if (++attempts === 1) {
              expect(rows[0]?.pid).toBe(prepared.pid);
              throw failure('40001');
            }
            return { value: prepared.pid, events: [event(1)] };
          },
        ),
    );
    expect(result).toMatchObject({ position: 1n });
    const preparation = observer.records.findIndex(({ statement }) => statement === preparationSql);
    expect(observer.records.filter(({ statement }) => statement === preparationSql)).toHaveLength(1);
    expect(observer.records[preparation + 1]).toMatchObject({
      statement: 'BEGIN ISOLATION LEVEL SERIALIZABLE',
      connectionId: result.value,
    });
    expect(attempts).toBe(2);
    expect(checkouts).toBe(2);
  } finally {
    await observer.close();
  }
});

test('a failed or expired preparation leaves the command unopened and releases the checkout', async () => {
  const partition = 62;
  const observer = observeSql(pool);
  const forbidden = async () => {
    throw new Error('A failed preparation reached the write body');
  };
  try {
    const refusal = failure('40001');
    let preparationCalls = 0;
    await expect(
      runCommandWithPreparation(
        pool,
        { maintenance: true, partition },
        async () => {
          preparationCalls++;
          throw refusal;
        },
        forbidden,
      ),
    ).rejects.toBe(refusal);
    expect(preparationCalls).toBe(1);

    const pending = runCommandWithPreparation(
      pool,
      { maintenance: true, partition, deadline: Date.now() + 300 },
      async (client) => {
        await client.query('SELECT pg_sleep(1)');
      },
      forbidden,
    );
    await expect(pending).rejects.toMatchObject({ reason: 'deadline', partition });
    expect(observer.records.map(({ statement }) => statement)).toEqual(['SELECT pg_sleep(1)']);
    expect(await position(partition)).toBe(0);
    expect(
      (await runCommand(pool, { maintenance: true, partition }, async () => ({ value: null, events: [event(1)] })))
        .position,
    ).toBe(1n);
  } finally {
    await observer.close();
  }
});

test('a command cannot take a second connection from its pool', async () => {
  await expect(
    runCommand(pool, { maintenance: true, partition: 8 }, async () => {
      await pool.query('SELECT 1');
      return { value: null, events: [event(1)] };
    }),
  ).rejects.toBeInstanceOf(NestedPoolCheckoutError);
  await expect(
    runCommand(pool, { maintenance: true, partition: 8 }, async () => {
      await runCommand(pool, { maintenance: true, partition: 15 }, async () => ({ value: null, events: [event(1)] }));
      return { value: null, events: [event(2)] };
    }),
  ).rejects.toBeInstanceOf(NestedPoolCheckoutError);
  expect((await pool.query('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
  expect([await position(8), await position(15)]).toEqual([0, 0]);
  expect(pool.options).toMatchObject({ max: 10, connectionTimeoutMillis: 200, idleTimeoutMillis: 30_000 });
});

test('a command that cannot get a connection in time is refused as overloaded', async () => {
  let holding = 0;
  let allHolding!: () => void;
  const ready = new Promise<void>((resolve) => (allHolding = resolve));
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const holders = Array.from({ length: 10 }, (_, n) =>
    runCommand(pool, { maintenance: true, partition: 100 + n }, async () => {
      if (++holding === 10) allHolding();
      await held;
      return { value: n, events: [event(n)] };
    }),
  );
  await ready;
  const started = Date.now();
  const error = await runCommand(pool, { maintenance: true, partition: 110 }, async () => ({
    value: null,
    events: [event(0)],
  })).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(CommandUnavailableError);
  expect(error).toMatchObject({ reason: 'overloaded', partition: 110 });
  expect(Date.now() - started).toBeLessThan(1000);
  release();
  expect((await Promise.all(holders)).map((result) => result.position)).toEqual(Array(10).fill(1n));
});
