import { afterAll, expect, test } from 'bun:test';
import { randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';
import { beginIdentityBirthTransaction } from '../../src/command/gate.ts';
import {
  createPool,
  withBoundedCommandConnection,
  withBoundedReadConnection,
  withConnection,
  withPretransactionReads,
  withQueryAccounting,
} from '../../src/database/pool.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the test database');
const pool = createPool(url);
afterAll(() => pool.end());

test('a prepared writer waits on its exact birth home before starting a bounded serializable snapshot', async () => {
  const first = await pool.connect();
  const second = await pool.connect();
  const observer = await pool.connect();
  const home = randomInt(0, 64);
  let waiting: ReturnType<typeof beginIdentityBirthTransaction> | undefined;
  try {
    const deadline = Date.now() + 10_000;
    const secondPid = (await second.query('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
    expect(await beginIdentityBirthTransaction(first, home)).toBe('writer');
    const { xid, pid } = (await first.query('SELECT pg_current_xact_id()::text AS xid, pg_backend_pid() AS pid'))
      .rows[0]!;
    let prepared = false;
    waiting = beginIdentityBirthTransaction(
      second,
      home,
      {
        deadline,
        prepare: async () => {
          prepared = true;
        },
      },
      () => {
        expect(prepared).toBe(true);
        return 731;
      },
      'keyed',
    );
    // A historical sibling has a different true home. Its writer must stay independent.
    expect(await beginIdentityBirthTransaction(observer, home + 64)).toBe('writer');
    await observer.query('ROLLBACK');
    expect(await beginIdentityBirthTransaction(observer, home)).toBe('receipt');
    await observer.query('ROLLBACK');
    let blocked = false;
    while (!blocked && Date.now() < deadline) {
      blocked = (await observer.query('SELECT $1::integer = ANY(pg_blocking_pids($2)) AS blocked', [pid, secondPid]))
        .rows[0]!.blocked;
      if (!blocked) await Bun.sleep(10);
    }
    expect(blocked).toBe(true);
    expect(prepared).toBe(false);
    await first.query('COMMIT');
    expect(await waiting).toBe('writer');
    expect(
      (
        await second.query(
          "SELECT current_setting('lock_timeout') AS lock, current_setting('statement_timeout') AS statement, current_setting('enable_seqscan') AS scans",
        )
      ).rows,
    ).toEqual([{ lock: '200ms', statement: '731ms', scans: 'off' }]);
    expect((await second.query('SHOW transaction_isolation')).rows[0]).toEqual({
      transaction_isolation: 'serializable',
    });
    expect(
      (await second.query('SELECT pg_visible_in_snapshot($1::xid8, pg_current_snapshot()) AS visible', [xid])).rows[0],
    ).toEqual({ visible: true });
  } finally {
    await first.query('ROLLBACK');
    await waiting?.catch(() => {});
    await second.query('ROLLBACK');
    await observer.query('ROLLBACK');
    first.release();
    second.release();
    observer.release();
  }
});

test('preparation keeps local bounded reads on the writer lease and a different pool on its own backend', async () => {
  const remote = createPool(url!);
  const deadline = Date.now() + 5_000;
  const home = randomInt(0, 64);
  try {
    await withBoundedCommandConnection(pool, deadline, async (client) => {
      const { pid } = (await client.query('SELECT pg_backend_pid() AS pid')).rows[0]!;
      const read = (source: typeof pool) =>
        withBoundedReadConnection(source, deadline, async (connection) => {
          const row = (
            await connection.query(
              "SELECT pg_backend_pid() AS pid, current_setting('transaction_isolation') AS isolation",
            )
          ).rows[0]!;
          return row;
        });
      expect(
        await beginIdentityBirthTransaction(client, home, {
          deadline,
          prepare: () =>
            withPretransactionReads(pool, client, async () => {
              const [local, second, other] = await Promise.all([read(pool), read(pool), read(remote)]);
              expect(local).toEqual({ pid, isolation: 'read committed' });
              expect(second).toEqual(local);
              expect(other.pid).not.toBe(pid);
              await expect(pool.connect()).rejects.toThrow('second connection');
            }),
        }),
      ).toBe('writer');
      expect((await client.query('SHOW transaction_isolation')).rows[0]!.transaction_isolation).toBe('serializable');
      await client.query('ROLLBACK');
    });
  } finally {
    await remote.end();
  }
});

test('a rejected preparation releases its confirmed native lease and preserves the rejection', async () => {
  const home = randomInt(0, 64);
  const deadline = Date.now() + 5_000;
  await withBoundedCommandConnection(pool, deadline, async (client) => {
    await expect(
      beginIdentityBirthTransaction(client, home, {
        deadline,
        prepare: async () => {
          throw new Error('Revoked original grant');
        },
      }),
    ).rejects.toThrow('Revoked original grant');
    expect(
      (await client.query("SELECT count(*)::int AS n FROM pg_locks WHERE pid=pg_backend_pid() AND locktype='advisory'"))
        .rows[0],
    ).toEqual({ n: 0 });
  });
});

// The original deadline retires the local checkout. PostgreSQL can still
// be serving its blocked lock request while the socket closes. Observe
// that exact backend's exit before the one independent writer probe.
async function expectBackendRetired(observer: PoolClient, retired: number) {
  expect(retired).toBeGreaterThan(0);
  const until = Date.now() + 2_000;
  for (;;) {
    const { rows } = await observer.query(
      `SELECT pg_backend_pid() AS observer,
              EXISTS (SELECT FROM pg_stat_activity WHERE pid=$1) AS connected,
              EXISTS (SELECT FROM pg_locks WHERE pid=$1 AND locktype='advisory') AS locked`,
      [retired],
    );
    expect(rows[0]!.observer).not.toBe(retired);
    if (rows[0]!.connected === false && rows[0]!.locked === false) return;
    if (Date.now() >= until) throw new Error('Retired birth checkout still owns a backend or advisory lock');
    await Bun.sleep(10);
  }
}

test('the original deadline retires a blocked checkout before its preparation can run', async () => {
  const blocker = await pool.connect();
  const home = randomInt(0, 64);
  let prepared = false;
  let retiring = 0;
  const deadline = Date.now() + 200;
  try {
    expect(await beginIdentityBirthTransaction(blocker, home)).toBe('writer');
    await expect(
      withBoundedCommandConnection(pool, deadline, async (client) => {
        retiring = (await client.query('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
        return beginIdentityBirthTransaction(client, home, {
          deadline,
          prepare: async () => {
            prepared = true;
          },
        });
      }),
    ).rejects.toThrow();
    expect(prepared).toBe(false);
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
  }
  await withConnection(pool, async (client) => {
    await expectBackendRetired(client, retiring);
    expect(prepared).toBe(false);
    expect(await beginIdentityBirthTransaction(client, home)).toBe('writer');
    await client.query('ROLLBACK');
  });
});

test.each(['pg_try_advisory_lock(', 'pg_advisory_lock(', 'pg_advisory_xact_lock('])(
  'a lost %s reply discards the physical backend and its lock',
  async (boundary) => {
    const home = randomInt(0, 64);
    let lostPid = 0;
    await expect(
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, _values, dispatch) {
            const result = await dispatch();
            if (sql.includes(boundary)) throw new Error('Lost native birth lock reply');
            return result;
          },
        },
        () =>
          withBoundedCommandConnection(pool, Date.now() + 5_000, async (client) => {
            lostPid = (await client.query('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
            const wait =
              boundary === 'pg_advisory_lock(' ? { deadline: Date.now() + 4_000, prepare: async () => {} } : undefined;
            await beginIdentityBirthTransaction(client, home, wait);
          }),
      ),
    ).rejects.toThrow('Lost native birth lock reply');
    await withConnection(pool, async (client) => {
      await expectBackendRetired(client, lostPid);
      expect(await beginIdentityBirthTransaction(client, home)).toBe('writer');
      await client.query('ROLLBACK');
      expect(
        (await client.query("SELECT count(*)::int AS n FROM pg_locks WHERE pid=$1 AND locktype='advisory'", [lostPid]))
          .rows[0],
      ).toEqual({ n: 0 });
    });
  },
);

test('the HTTP writer drains a failed installation before releasing its only checkout', async () => {
  const data = createPool(url!, { max: 1, pipeline: true });
  try {
    const first = await data.connect();
    try {
      expect(first.pipeline).toBe(true);
      const portal = { text: 'SELECT 1', rows: 1 };
      await expect(first.query(portal)).rejects.toThrow('not supported in pipeline mode');
      await first.query('CREATE TEMP TABLE ordered_birth_check (k integer PRIMARY KEY)');
    } finally {
      first.release();
    }
    await withBoundedCommandConnection(data, Date.now() + 5000, async (client) => {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const statements = [
        client.query('INSERT INTO ordered_birth_check VALUES(1)'),
        client.query('INSERT INTO ordered_birth_check VALUES(1)'),
        client.query('INSERT INTO ordered_birth_check VALUES(2)'),
      ];
      const premature = client.query('COMMIT');
      await expect(premature).rejects.toThrow('cannot follow unsettled SQL');
      const [first, conflict, skipped] = await Promise.allSettled(statements);
      expect(first).toMatchObject({ status: 'fulfilled', value: { rowCount: 1 } });
      expect(conflict).toMatchObject({ status: 'rejected', reason: { code: '23505' } });
      expect(skipped).toMatchObject({ status: 'rejected', reason: { code: '25P02' } });
      expect((await client.query('ROLLBACK')).command).toBe('ROLLBACK');
    });
    expect((await data.query('SELECT * FROM ordered_birth_check')).rows).toEqual([]);
    const prior = await data.query('SELECT pg_backend_pid() AS pid');
    await expect(
      withBoundedCommandConnection(data, Date.now() + 200, async (client) => {
        await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        const pending = await Promise.allSettled([client.query('SELECT pg_sleep(3)'), client.query('SELECT 1')]);
        if (pending[0].status === 'rejected') throw pending[0].reason;
      }),
    ).rejects.toThrow();
    const next = await data.connect();
    try {
      expect(next.getTransactionStatus()).toBe('I');
      expect((await next.query('SELECT pg_backend_pid() AS pid')).rows).not.toEqual(prior.rows);
    } finally {
      next.release();
    }
  } finally {
    await data.end();
  }
});

test('an immediate ordered birth confirms both sides of the transfer and never grants a busy writer', async () => {
  const data = createPool(url!, { max: 2, pipeline: true });
  try {
    const home = randomInt(0, 64);
    const first = await data.connect();
    const second = await data.connect();
    try {
      const scans = async (client: typeof first) => (await client.query('SHOW enable_seqscan')).rows[0]!.enable_seqscan;
      await first.query('SET enable_seqscan = on');
      await second.query('SET enable_seqscan = on');
      const enter = (client: typeof first) =>
        beginIdentityBirthTransaction(client, home, undefined, () => 603, 'keyed');
      expect(await enter(first)).toBe('writer');
      expect(await scans(first)).toBe('off');
      expect(await enter(second)).toBe('receipt');
      expect(await scans(second)).toBe('on');
      await second.query('COMMIT');
      expect(await enter(second)).toBe('receipt');
      await second.query('ROLLBACK');
      await first.query('COMMIT');
      expect(await scans(first)).toBe('on');
      expect(await enter(second)).toBe('writer');
      expect(await scans(second)).toBe('off');
      const row = await second.query(
        "SELECT current_setting('transaction_isolation') AS isolation, current_setting('statement_timeout') AS timeout",
      );
      expect(row.rows).toEqual([{ isolation: 'serializable', timeout: '603ms' }]);
      await second.query('ROLLBACK');
      expect(await scans(second)).toBe('on');
      expect(await beginIdentityBirthTransaction(first, home, undefined, () => 603)).toBe('writer');
      expect(await scans(first)).toBe('on');
      await first.query('ROLLBACK');
    } finally {
      second.release(true);
      first.release(true);
    }
  } finally {
    await data.end();
  }
});
