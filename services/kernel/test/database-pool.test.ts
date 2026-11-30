import { expect, test } from 'bun:test';
import { ConfigError, readConfig, startServer } from '../src/server.ts';
import {
  createPool,
  NestedPoolCheckoutError,
  withBoundedReadConnection,
  withConnection,
} from '../src/database/pool.ts';
import { newId } from '../src/route/route.ts';
import { testReceiptKeysEnv } from './support/receipt-keys.ts';
import { withIndependentReadSnapshots, withReadTransaction, withRequestDeadline } from '../src/semantic/read.ts';
import { AccessUnavailableError } from '../src/access/unavailable.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');

const routeKey = Buffer.alloc(32, 1).toString('base64url');
const sessionKey = Buffer.alloc(32, 2).toString('base64url');
const receiptKey = Buffer.alloc(32, 3).toString('base64url');
const baseEnv = {
  ...testReceiptKeysEnv(),
  DATABASE_URL: databaseUrl,
  KERNEL_ROUTE_KEY: routeKey,
  KERNEL_SESSION_KEYS: `1:${sessionKey}`,
  KERNEL_RECEIPT_KEYS: `1:${receiptKey}`,
};

function withPoolTimeout<T>(value: string | undefined, use: () => T): T {
  const previous = process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS;
  if (value === undefined) delete process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS;
  else process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS = value;
  try {
    return use();
  } finally {
    if (previous === undefined) delete process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS;
    else process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS = previous;
  }
}

async function poolTimeout(value?: string, explicit?: number): Promise<number> {
  const pool = withPoolTimeout(value, () =>
    createPool('postgres://kernel.invalid/pool-test', {
      ...(explicit === undefined ? {} : { connectionTimeoutMillis: explicit }),
    }),
  );
  try {
    return pool.options.connectionTimeoutMillis!;
  } finally {
    await pool.end();
  }
}

test('an expired kernel read releases its PostgreSQL backend while its blocker still holds the lock', async () => {
  const pool = createPool(databaseUrl!, { max: 2 });
  const blocker = await pool.connect();
  try {
    const lock = (await blocker.query<{ key: number }>('SELECT pg_backend_pid() AS key')).rows[0]!.key;
    await blocker.query('SELECT pg_advisory_lock(184673, $1)', [lock]);
    // The blocker holds the other connection, so the timed read will receive this backend.
    const pid = (await pool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
    const outcome = withBoundedReadConnection(pool, Date.now() + 1000, (client) =>
      client.query('SELECT pg_advisory_xact_lock(184673, $1)', [lock]),
    ).catch((error: unknown) => error);
    const status = async () =>
      (
        await blocker.query<{ blocked: boolean }>(
          'SELECT $2::int = ANY(pg_blocking_pids(pid)) AS blocked FROM pg_stat_activity WHERE pid = $1',
          [pid, lock],
        )
      ).rows[0];
    const observe = async (until: () => Promise<boolean>, timeoutMs: number) => {
      const deadline = performance.now() + timeoutMs;
      do {
        if (await until()) return true;
        await Bun.sleep(20);
      } while (performance.now() < deadline);
      return false;
    };
    expect(await observe(async () => (await status())?.blocked === true, 900)).toBe(true);
    expect(await outcome).toBeInstanceOf(Error);
    expect(await observe(async () => (await status()) === undefined, 1500)).toBe(true);
  } finally {
    blocker.release(true);
    await pool.end();
  }
});

test('pool acquisition timeout defaults to 200 ms, accepts bounded integers, and allows explicit overrides', async () => {
  expect(readConfig(baseEnv).poolAcquireTimeoutMillis).toBe(200);
  expect(readConfig({ ...baseEnv, KERNEL_POOL_ACQUIRE_TIMEOUT_MS: '50' }).poolAcquireTimeoutMillis).toBe(50);
  expect(readConfig({ ...baseEnv, KERNEL_POOL_ACQUIRE_TIMEOUT_MS: '10000' }).poolAcquireTimeoutMillis).toBe(10000);
  expect(await poolTimeout()).toBe(200);
  expect(await poolTimeout('50')).toBe(50);
  expect(await poolTimeout('10000')).toBe(10000);
  expect(await poolTimeout('500', 125)).toBe(125);

  for (const value of ['49', '10001', '1.5', '1e2', 'not-a-number', '']) {
    const env = { ...baseEnv, KERNEL_POOL_ACQUIRE_TIMEOUT_MS: value };
    let error: unknown;
    try {
      readConfig(env);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message).toContain('KERNEL_POOL_ACQUIRE_TIMEOUT_MS');
  }
});

test('a started server fills its pool before serving and retains every connection while idle', async () => {
  const env = { ...baseEnv, KERNEL_PORT: '0', KERNEL_HTTP_POOL_SIZE: '12', KERNEL_HTTP_PERMITS: '16' };
  expect(() => readConfig({ ...env, KERNEL_HTTP_POOL_SIZE: '101' })).toThrow('KERNEL_HTTP_POOL_SIZE');
  expect(() => readConfig({ ...env, KERNEL_HTTP_PERMITS: '0' })).toThrow('KERNEL_HTTP_PERMITS');
  const config = { ...readConfig(env), poolIdleTimeoutMillis: 50 };
  const server = await startServer(config);

  const pool = server.pool;
  const origin = server.url.href.replace(/\/$/, '');
  try {
    expect(pool.max).toBe(12);
    expect(pool.totalCount).toBe(pool.max);
    const totalBeforeRequest = pool.totalCount;
    const firstRequest = await fetch(`${origin}/v1/subjects/${newId(0x0042)}`);
    expect(firstRequest.status).toBe(404);
    expect(pool.totalCount).toBe(totalBeforeRequest);

    await Bun.sleep(pool.idleTimeoutMillis + 50);
    expect(pool.totalCount).toBe(pool.max);
    expect(pool.idleCount).toBe(pool.max);
  } finally {
    await server.stop();
  }
});

test('serialized writers leave a pool slot for other targets and continue after a failed writer', async () => {
  const pool = createPool(databaseUrl!, { max: 2 });
  const acquired = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const failure = new Error('writer failed');
  const first = withConnection(
    pool,
    async () => {
      acquired.resolve();
      await finish.promise;
      throw failure;
    },
    'one',
  ).catch((error: unknown) => error);
  try {
    await acquired.promise;
    const read = (client: import('pg').PoolClient) => client.query('SELECT 1 AS value');
    const second = withConnection(pool, read, 'one');
    expect((await withConnection(pool, read, 'two')).rows).toEqual([{ value: 1 }]);
    await withConnection(pool, async () => {
      await expect(withConnection(pool, read, 'one')).rejects.toBeInstanceOf(NestedPoolCheckoutError);
    });
    finish.resolve();
    expect(await first).toBe(failure);
    expect((await second).rows).toEqual([{ value: 1 }]);
  } finally {
    finish.resolve();
    await pool.end();
  }
});

test('independent read snapshots keep one backend and observe a concurrent commit between cuts', async () => {
  const reader = createPool(databaseUrl!);
  const writer = createPool(databaseUrl!);
  const client = await writer.connect();
  let leased = 0;
  reader.on('acquire', () => {
    leased++;
  });
  try {
    await client.query('BEGIN');
    const { xid } = (await client.query<{ xid: string }>('SELECT pg_current_xact_id()::text AS xid')).rows[0]!;
    const observe = () =>
      withReadTransaction(reader, async (tx) => {
        const row = (
          await tx.query<{ pid: number; visible: boolean; mode: string; timeout_ms: number }>(
            `SELECT pg_backend_pid() AS pid, pg_visible_in_snapshot($1::xid8, pg_current_snapshot()) AS visible,
                current_setting('transaction_isolation') AS mode, setting::integer AS timeout_ms
         FROM pg_settings WHERE name='statement_timeout'`,
            [xid],
          )
        ).rows[0]!;
        expect(row.mode).toBe('repeatable read');
        expect(row.timeout_ms).toBeGreaterThan(0);
        return row;
      });
    await withIndependentReadSnapshots(reader, observe, async (first) => {
      await client.query('COMMIT');
      const second = await observe();
      expect(first.visible).toBe(false);
      expect(second.visible).toBe(true);
      expect(first.pid).toBe(second.pid);
    });
    expect(leased).toBe(1);
  } finally {
    client.release(true);
    await Promise.all([reader.end(), writer.end()]);
  }
});

test('independent snapshots preserve per-step background deadlines and the shared request deadline', async () => {
  const pool = createPool(databaseUrl!);
  try {
    const observe = (duration: number) =>
      withReadTransaction(
        pool,
        async (tx) =>
          (await tx.query<{ pid: number }>('SELECT pg_backend_pid() AS pid, pg_sleep($1)', [duration])).rows[0]!.pid,
      );
    await withIndependentReadSnapshots(
      pool,
      () => observe(1.05),
      async (first) => {
        expect(await observe(1.05)).toBe(first);
      },
    );
    let activeBackend: number | undefined;
    const bounded = withRequestDeadline(Date.now() + 150, () =>
      withIndependentReadSnapshots(
        pool,
        () => observe(0),
        async (first) => {
          activeBackend = first;
          return observe(1);
        },
      ),
    );
    await expect(bounded).rejects.toBeInstanceOf(AccessUnavailableError);
    expect(activeBackend).toBeDefined();
    expect(
      (await pool.query("SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND wait_event='PgSleep'", [activeBackend]))
        .rowCount,
    ).toBe(0);
    expect(await observe(0)).toBeGreaterThan(0);
  } finally {
    await pool.end();
  }
});

test('replicas divide the existing deployment budgets, including uneven queues', async () => {
  const { httpReplicaCapacity } = await import('../src/http/replicas.ts');
  const plans = Array.from({ length: 3 }, (_, i) =>
    httpReplicaCapacity(3, i, { pool: 10, health: 4, permits: 11, normalQueue: 5 }),
  );
  expect(plans.map((p) => p.pool)).toEqual([4, 3, 3]);
  expect(plans.map((p) => p.admission)).toEqual([
    { permits: 4, reserved: 2, bearer: 2, queue: 11, normalQueue: 2 },
    { permits: 4, reserved: 1, bearer: 1, queue: 11, normalQueue: 2 },
    { permits: 3, reserved: 1, bearer: 1, queue: 10, normalQueue: 1 },
  ]);
  const total = { pool: 4, permits: 4, health: 4 };
  for (const [count, index] of [
    [0, 0],
    [5, 0],
    [2, 2],
    [2, -1],
    [2, 0.5],
  ] as const)
    expect(() => httpReplicaCapacity(count, index, total)).toThrow('KERNEL_HTTP_PROCESSES');
  for (const key of ['pool', 'permits', 'health'] as const)
    expect(() => httpReplicaCapacity(4, 0, { ...total, [key]: 3 })).toThrow(ConfigError);
  expect(() => readConfig({ ...baseEnv, KERNEL_PORT: '0', KERNEL_HTTP_PROCESSES: '2' })).toThrow(
    'KERNEL_HTTP_PROCESSES',
  );
});

test.skipIf(process.platform !== 'linux')(
  'the normal HTTP entry point serves with shared listeners and drains its peers on failure',
  async () => {
    const reserve = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } });
    const port = reserve.port;
    reserve.stop();
    const processGroup = Bun.spawn([process.execPath, '--no-env-file', 'src/server.ts'], {
      cwd: `${import.meta.dir}/..`,
      env: {
        ...process.env,
        ...baseEnv,
        KERNEL_HOSTNAME: '127.0.0.1',
        KERNEL_PORT: String(port),
        KERNEL_HTTP_PROCESSES: '2',
        KERNEL_HTTP_POOL_SIZE: '7',
        KERNEL_HTTP_PERMITS: '5',
        OPENSEARCH_URL: '',
        REZICS_KERNEL_TELEMETRY: '0',
      },
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'inherit',
    });
    let output = '';
    const pump = (async () => {
      const decoder = new TextDecoder();
      for await (const chunk of processGroup.stdout) output += decoder.decode(chunk, { stream: true });
    })();
    try {
      const until = Date.now() + 45_000;
      while (!output.includes('All 2 kernel HTTP processes ready')) {
        if (Date.now() >= until || processGroup.exitCode !== null)
          throw new Error('The two kernel listeners did not become ready');
        await Bun.sleep(30);
      }
      const address = `http://127.0.0.1:${port}/health`;
      for (let i = 0; i < 5; i++) {
        const response = await fetch(address, { headers: { connection: 'close' } });
        expect(response.status).toBe(200);
        await response.arrayBuffer();
      }
      const children = Bun.spawnSync(['ps', '--no-headers', '-o', 'pid,args', '--ppid', String(processGroup.pid)]);
      expect(children.exitCode).toBe(0);
      const pids = children.stdout
        .toString()
        .trim()
        .split('\n')
        .filter((line) => /--http-replica [01]$/.test(line))
        .map((line) => Number(line.trim().split(/\s+/)[0]));
      expect(pids).toHaveLength(2);
      process.kill(pids[0]!, 'SIGKILL');
      expect(await processGroup.exited).toBe(1);
      for (const pid of pids) expect(() => process.kill(pid, 0)).toThrow();
      await expect(fetch(address, { signal: AbortSignal.timeout(500) })).rejects.toThrow();
    } finally {
      if (processGroup.exitCode === null) processGroup.kill('SIGTERM');
      await processGroup.exited;
      await pump;
    }
  },
  90_000,
);
