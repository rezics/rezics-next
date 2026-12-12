import { expect, test } from 'bun:test';
import pg from 'pg';
import type { QueryConfig } from 'pg';
import { boundedReadCoversDeadline } from '../../src/database/bounded-read-lifetime.ts';
import { markQueryAccountedPool } from '../../src/database/pool.ts';
import {
  currentReadSnapshot,
  withReadStatement,
  withReadTransaction,
  withStaticReadStatement,
} from '../../src/semantic/read.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the migrated test database');

test('a chained read retains the lease deadline and discards the first snapshot identity', async () => {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const options = { batchTransactionSetup: true };
  const deadline = Date.now() + 5000;
  const failure = new Error('Discard this reference');
  let visits = 0;
  const run = () =>
    withReadTransaction(
      pool,
      async (first) => {
        expect(currentReadSnapshot(pool)).toBe(first);
        const { rows } = await first.query("SELECT pg_backend_pid() AS pid, set_config('application_name','phase1',true)");
        return { first, pid: rows[0].pid };
      },
      deadline,
      {
        ...options,
        chain: ({ first, pid }) => async (second) => {
          visits++;
          expect(second).not.toBe(first);
          expect(currentReadSnapshot(pool)).toBe(second);
          expect(boundedReadCoversDeadline(second, deadline)).toBeTrue();
          const { rows } = await second.query(
            "SELECT pg_backend_pid() AS pid, current_setting('application_name') AS name, " +
              "current_setting('transaction_read_only') AS mode, current_setting('transaction_isolation') AS level",
          );
          expect(rows[0]).toMatchObject({ pid, mode: 'on', level: 'repeatable read' });
          expect(rows[0].name).not.toBe('phase1');
          throw failure;
        },
      },
    );
  try {
    await expect(run()).rejects.toBe(failure);
    expect(currentReadSnapshot(pool)).toBeUndefined();
    await withReadTransaction(pool, async (outer) => {
      expect((await run()).first).toBe(outer);
    }, deadline);
    markQueryAccountedPool(pool);
    await run();
    expect(visits).toBe(1);
    expect((await pool.query('SHOW transaction_read_only')).rows[0].transaction_read_only).toBe('off');
  } finally {
    await pool.end();
  }
});

test('a combined transaction setup preserves native custody and individually metered setup', async () => {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const statements: string[] = [];
  let invalidSetup = false;
  pool.on('connect', (client) => {
    const query = client.query;
    client.query = ((input: string | QueryConfig, ...args: unknown[]) => {
      const sql = typeof input === 'string' ? input : input.text;
      statements.push(sql);
      if (invalidSetup && typeof input !== 'string' && sql.includes('; SET LOCAL statement_timeout')) {
        input = { ...input, text: sql.replace(/'\d+ms'/, "'invalid-value'") };
      }
      return Reflect.apply(query, client, [input, ...args]);
    }) as typeof client.query;
  });
  const session = async () =>
    (await pool.query("SELECT pg_backend_pid() AS pid, current_setting('statement_timeout') AS timeout")).rows[0];
  const setup = 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY';
  const options = { batchTransactionSetup: true };
  try {
    await pool.query("SET statement_timeout = '17s'");
    const initial = await session();
    statements.length = 0;
    await withReadTransaction(
      pool,
      async (client) => {
        const {
          rows: [state],
        } = await client.query(
          `SELECT pg_backend_pid() AS pid, current_setting('transaction_isolation') AS isolation,
            current_setting('transaction_read_only') AS access, setting::int AS timeout
            FROM pg_settings WHERE name = 'statement_timeout'`,
        );
        expect(state).toMatchObject({ pid: initial.pid, isolation: 'repeatable read', access: 'on' });
        expect(state.timeout).toBeGreaterThan(0);
        expect(state.timeout).toBeLessThanOrEqual(800);
      },
      Date.now() + 800,
      options,
    );
    expect(statements).toHaveLength(3);
    expect(statements[0]).toStartWith(`${setup}; SET LOCAL statement_timeout`);
    expect(statements[2]).toBe('COMMIT');
    expect(await session()).toEqual(initial);

    statements.length = 0;
    invalidSetup = true;
    const unreachable = () => Promise.reject(new Error('Failed setup admitted callback work'));
    await expect(withReadTransaction(pool, unreachable, Date.now() + 800, options)).rejects.toMatchObject({
      code: '22023',
    });
    expect(statements).toHaveLength(2);
    expect(statements[1]).toBe('ROLLBACK');
    expect(await session()).toEqual(initial);

    statements.length = 0;
    markQueryAccountedPool(pool);
    await withReadTransaction(pool, async () => {}, Date.now() + 800, options);
    expect(statements).toHaveLength(3);
    expect(statements[0]).toBe(setup);
    expect(statements[1]).toStartWith('SET LOCAL statement_timeout');
    expect(statements[2]).toBe('COMMIT');
    expect(await session()).toEqual(initial);
  } finally {
    await pool.end();
  }
});

test('the static exchange enforces a shorter native timeout and returns the original idle session', async () => {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const unexpected = () => Promise.reject(new Error('The standalone statement must use one exchange'));
  const read = (sql: string) => withStaticReadStatement(pool, sql, (rows) => rows, unexpected, Date.now() + 1000);
  const state = async () =>
    (await pool.query("SELECT pg_backend_pid() AS pid,current_setting('statement_timeout') AS timeout")).rows;
  try {
    await pool.query("SET statement_timeout='70ms'");
    const initial = await state();
    expect(await read("SELECT current_setting('statement_timeout')")).toEqual([['70ms']]);
    await expect(read('SELECT pg_sleep(2)')).rejects.toMatchObject({ reason: 'deadline' });
    expect(await state()).toEqual(initial);
    await expect(read('SELECT * FROM pg_catalog.semantic_read_missing_static_source')).rejects.toMatchObject({
      code: '42P01',
    });
    expect(await state()).toEqual(initial);
  } finally {
    await pool.end();
  }
});

test('a pool that admits each statement keeps the static read under individual query accounting', async () => {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  markQueryAccountedPool(pool);
  const sql = "SELECT current_setting('statement_timeout') AS timeout";
  try {
    await pool.query("SET statement_timeout='70ms'");
    const result = await withStaticReadStatement(
      pool,
      sql,
      () => {
        throw new Error('A metered pool cannot admit a combined native reply');
      },
      async (client) => (await client.query(sql)).rows,
      Date.now() + 1000,
    );
    expect(result).toEqual([{ timeout: '70ms' }]);
    expect((await pool.query(sql)).rows).toEqual(result);
  } finally {
    await pool.end();
  }
});

test('a native statement restores the checked-out session timeout and preserves a settled source error', async () => {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    await pool.query("SET statement_timeout = '17s'");
    const session = async () =>
      (await pool.query("SELECT pg_backend_pid() AS pid, current_setting('statement_timeout') AS timeout")).rows[0];
    const before = await session();
    await withReadStatement(
      pool,
      async (client) => {
        const {
          rows: [state],
        } = await client.query(
          "SELECT pg_backend_pid() AS pid, setting::int AS ms FROM pg_settings WHERE name = 'statement_timeout'",
        );
        expect(state.pid).toBe(before.pid);
        expect(state.ms).toBeGreaterThan(0);
        expect(state.ms).toBeLessThanOrEqual(500);
      },
      Date.now() + 500,
    );
    expect(await session()).toEqual(before);
    await expect(
      withReadStatement(pool, (c) => c.query('SELECT * FROM pg_catalog.semantic_read_missing_source')),
    ).rejects.toMatchObject({ code: '42P01' });
    expect(await session()).toEqual(before);
    await withReadTransaction(pool, async (outer) => {
      const current = await outer.query('SHOW statement_timeout');
      await withReadStatement(pool, async (inner) => {
        expect(inner).toBe(outer);
        expect((await inner.query('SHOW statement_timeout')).rows).toEqual(current.rows);
      });
    });
    expect(await session()).toEqual(before);
    await pool.query("SET statement_timeout = '120ms'");
    const short = await withReadStatement(pool, (client) => client.query('SHOW statement_timeout'), Date.now() + 1500);
    expect(short.rows).toEqual([{ statement_timeout: '120ms' }]);
    expect((await session()).timeout).toBe('120ms');
  } finally {
    await pool.end();
  }
});

test('an expired native statement stops on the original PostgreSQL backend', async () => {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const observer = new pg.Client({ connectionString: url });
  await observer.connect();
  try {
    const {
      rows: [session],
    } = await pool.query('SELECT pg_backend_pid() AS pid');
    const end = Date.now() + 750;
    const sleep = withReadStatement(
      pool,
      async (client) => {
        await client.query('SELECT 1');
        await Bun.sleep(430);
        return client.query('SELECT pg_sleep(5)');
      },
      end,
    );
    const failure = sleep.catch((error: unknown) => error);
    let active = false;
    while (Date.now() < end) {
      const state = await observer.query(
        "SELECT state FROM pg_stat_activity WHERE pid=$1 AND query='SELECT pg_sleep(5)'",
        [session.pid],
      );
      if (state.rows[0]?.state === 'active') {
        active = true;
        break;
      }
      await Bun.sleep(5);
    }
    expect(active).toBe(true);
    expect(await failure).toMatchObject({ reason: 'deadline' });
    let stillRunning = true;
    for (let i = 0; i < 9 && stillRunning; i++) {
      const state = await observer.query(
        "SELECT state FROM pg_stat_activity WHERE pid=$1 AND query='SELECT pg_sleep(5)'",
        [session.pid],
      );
      stillRunning = state.rows[0]?.state === 'active';
      if (stillRunning) await Bun.sleep(20);
    }
    expect(stillRunning).toBe(false);
    expect((await pool.query('SELECT 1 AS ok')).rows).toEqual([{ ok: 1 }]);
  } finally {
    await observer.end();
    await pool.end();
  }
});

test('an expired callback cannot return a session with its temporary timeout to another reader', async () => {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  let resume!: () => void;
  const wait = new Promise<void>((resolve) => (resume = resolve));
  try {
    const {
      rows: [state],
    } = await pool.query("SELECT pg_backend_pid() AS pid, current_setting('statement_timeout') AS timeout");
    let entered = false;
    const visit = withReadStatement(
      pool,
      async (client) => {
        await client.query('SELECT 1');
        entered = true;
        await wait;
        await client.query('SELECT 2');
      },
      Date.now() + 180,
    );
    await expect(visit).rejects.toMatchObject({ reason: 'deadline' });
    expect(entered).toBe(true);
    const {
      rows: [next],
    } = await pool.query("SELECT pg_backend_pid() AS pid, current_setting('statement_timeout') AS timeout");
    expect(next.pid).not.toBe(state.pid);
    expect(next.timeout).toBe(state.timeout);
  } finally {
    resume();
    await pool.end();
  }
});
