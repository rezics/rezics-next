import { expect, spyOn, test } from 'bun:test';
import { Pool } from 'pg';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { randomBytes } from 'node:crypto';
import { fromPlainText } from '@rezics/document';
import { releaseDigest } from '@rezics/definitions';
import { bundledRelease } from '@rezics/definitions/bundled';
import { developmentEnv } from '../scripts/database.ts';
import { migrateExisting } from '../scripts/migrations.ts';
import { openIsolatedDatabase } from './support/isolated-database.ts';
import { closeDatabaseResources } from './support/drop-test-database.ts';
import { newId, partitionOf, routeOf } from '../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../src/semantic/definitions.ts';
import { verifiedBaseRelease } from '../src/semantic/definition-release-read.ts';
import { effectWorkflowId } from '../src/events/effect-workflow-id.ts';
import { planHttpListeners } from '../src/http/listeners.ts';
import { ConfigError, readConfig, startServer } from '../src/server.ts';
import { createContentSystem } from './content/support/system.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');

const key = (bytes = 32) => randomBytes(bytes).toString('base64url');
const routeKey = key();
const current = key();
const previous = key(48);
const env = {
  DATABASE_URL: databaseUrl,
  KERNEL_ROUTE_KEY: routeKey,
  KERNEL_SESSION_KEYS: `7:${current},3:${previous}`,
  KERNEL_RECEIPT_KEYS: `1:${key()}`,
  KERNEL_WRITE_RATE_SECRET: 'server-test-write-rate-secret-with-at-least-32-bytes',
};
const parse = (text: string) =>
  Object.fromEntries(
    text
      .trim()
      .split('\n')
      .map((line) => line.split(/=(.*)/s).slice(0, 2)),
  );

function refusal(variable: string, value: string | undefined) {
  const changed = { ...env, [variable]: value };
  if (value === undefined) delete changed[variable as keyof typeof env];
  let error: unknown;
  try {
    readConfig(changed);
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(ConfigError);
  expect((error as Error).message).toContain(variable);
  if (value) expect((error as Error).message).not.toContain(value);
}

test('the server reads its configuration from the environment and names, never echoes, what is wrong', () => {
  const config = readConfig(env);
  expect(config).toMatchObject({ databaseUrl, hostname: '127.0.0.1', port: 4100 });
  expect(Buffer.from(config.routeKey).toString('base64url')).toBe(routeKey);
  expect(config.tokens.current).toBe(7);
  expect([...config.tokens.keys.keys()]).toEqual([7, 3]);
  expect(Buffer.from(config.tokens.keys.get(3)!).toString('base64url')).toBe(previous);
  expect(readConfig({ ...env, KERNEL_HOSTNAME: '0.0.0.0', KERNEL_PORT: '0' })).toMatchObject({
    hostname: '0.0.0.0',
    port: 0,
  });

  expect(config.httpPoolPolicy).toBe('shared');
  refusal('KERNEL_HTTP_POOL_POLICY', 'invalid-policy');
  const separate = { ...env, KERNEL_HTTP_POOL_POLICY: 'separate' };
  expect(readConfig({ ...separate, KERNEL_HTTP_POOL_SIZE: '4' }).httpPoolPolicy).toBe('separate');
  expect(() => readConfig({ ...separate, KERNEL_HTTP_POOL_SIZE: '3' })).toThrow('KERNEL_HTTP_POOL_SIZE');

  expect(config.normalQueueLimit).toBeUndefined();
  for (const limit of [0, 2, 32]) {
    expect(readConfig({ ...env, KERNEL_NORMAL_QUEUE_LIMIT: String(limit) }).normalQueueLimit).toBe(limit);
  }
  for (const value of ['-1', '33', '1.5', 'two', '']) refusal('KERNEL_NORMAL_QUEUE_LIMIT', value);

  expect(config.httpSearchPermits).toBeUndefined();
  expect(readConfig({ ...env, KERNEL_HTTP_SEARCH_PERMITS: '2' }).httpSearchPermits).toBe(2);
  for (const value of ['0', '1.5', '8']) refusal('KERNEL_HTTP_SEARCH_PERMITS', value);

  refusal('DATABASE_URL', undefined);
  refusal('KERNEL_ROUTE_KEY', undefined);
  refusal('KERNEL_ROUTE_KEY', key(31));
  refusal('KERNEL_ROUTE_KEY', `${routeKey}=`);
  refusal('KERNEL_SESSION_KEYS', undefined);
  refusal('KERNEL_SESSION_KEYS', `1:${key(31)}`);
  refusal('KERNEL_SESSION_KEYS', `1:${current},1:${previous}`);
  refusal('KERNEL_SESSION_KEYS', `256:${current}`);
  refusal('KERNEL_SESSION_KEYS', `one:${current}`);
  refusal('KERNEL_SESSION_KEYS', `1:${current},`);
  refusal('KERNEL_PORT', '65536');
  refusal('KERNEL_PORT', '80a');
  refusal('KERNEL_HTTP_HEALTH_PERMITS', '0');
  refusal('KERNEL_HTTP_BEARER_PERMITS', '33');
});

test.skipIf(process.platform !== 'linux')('Search and ordinary budgets both cover every listener', () => {
  const workers = { KERNEL_HTTP_WORKERS: '2' };
  const totals = { permits: 7, connections: 8, reserved: 2, bearer: 4, searchPermits: 3 };
  const separate = { ...workers, KERNEL_HTTP_POOL_POLICY: 'separate' };
  expect(() => planHttpListeners(separate, { ...totals, connections: 7 })).toThrow('KERNEL_HTTP_POOL_SIZE');
  expect(planHttpListeners(separate, totals).map(({ limits }) => limits.connections)).toEqual([4, 4]);
  const plan = planHttpListeners(workers, totals);
  expect(plan.map(({ limits }) => [limits.permits, limits.searchPermits])).toEqual([
    [4, 2],
    [3, 1],
  ]);
  for (const searchPermits of [1, 6])
    expect(() => planHttpListeners(workers, { ...totals, searchPermits })).toThrow('KERNEL_HTTP_SEARCH_PERMITS');
  expect(() => planHttpListeners(workers, { ...totals, bearer: 3 })).toThrow('KERNEL_HTTP_BEARER_PERMITS');
});

test('an occupied API port fails before opening the server database pool', async () => {
  const occupied = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
  const checkout = spyOn(Pool.prototype, 'connect');
  try {
    const config = readConfig({ ...env, KERNEL_PORT: String(occupied.port) });
    expect(() => startServer(config)).toThrow(/in use/i);
    expect(checkout).toHaveBeenCalledTimes(0);
  } finally {
    checkout.mockRestore();
    await occupied.stop(true);
  }
});

test.skipIf(process.env.KERNEL_CHECK_DURABLE_DATABASE !== '1')(
  'a fresh split Main installs exactly four fixed grants before enforcing the private route boundary',
  async () => {
    const source = new URL(env.DATABASE_URL);
    source.pathname = '/template0';
    const db = await openIsolatedDatabase(source);
    const pool = new Pool({ connectionString: db.url, max: 1 });
    let server: Awaited<ReturnType<typeof startServer>> | undefined;
    try {
      migrateExisting(db.url);
      const config = readConfig({
        ...env,
        DATABASE_URL: db.url,
        KERNEL_PORT: '0',
        MAIN_AUTHORITY_URL: 'http://127.0.0.1:1',
        MAIN_AUTHORITY_SECRET: key(),
        MAIN_AUTHORITY_REVISION: 'a'.repeat(40),
      });
      for (let boot = 0; boot < 2; boot++) {
        server = await startServer(config);
        const health = await fetch(new URL('/health', server.url));
        expect(await health.json()).toEqual({ status: 'ok' });
        const closed = await fetch(new URL('/v1/subjects/' + newId(0x0042), server.url));
        expect(await closed.json()).toMatchObject({ code: 'platform_closed' });
        const installed = await pool.query(
          `SELECT r.principal_id FROM core.receipt r
             JOIN access.standing_parent_installation g USING(transaction_id)
            WHERE r.command_kind='access.standing-parent.setup' AND r.history_kind_id=6249
              AND r.history_roles=0 AND g.route=0 ORDER BY r.principal_id LIMIT 5`,
        );
        expect(installed.rows.map((row) => row.principal_id)).toEqual(
          [1, 2, 3, 4].map((n) => '00000000-0000-8000-8000-00000000000' + n),
        );
        await server.stop();
        server = undefined;
      }
    } finally {
      await closeDatabaseResources(() => server?.stop(), () => pool.end(), () => db.close());
    }
  },
  180_000,
);

test('a started server answers health and the subject routes over HTTP, then stops', async () => {
  const server = await startServer(readConfig({ ...env, KERNEL_PORT: '0' }));
  const origin = server.url.href.replace(/\/$/, '');
  try {
    expect(server.url.hostname).toBe('127.0.0.1');
    expect(DBOS.isInitialized()).toBe(false);
    // Even the first caller of a new listener can use its verified immutable body.
    const ready = verifiedBaseRelease(releaseDigest(bundledRelease));
    expect(ready).toBeDefined();
    expect(Object.isFrozen(ready)).toBe(true);
    const health = await fetch(`${origin}/health`);
    expect([health.status, await health.json()]).toEqual([200, { status: 'ok' }]);
    const missing = await fetch(`${origin}/v1/subjects/${newId(0x0042)}`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('content-type')).toBe('application/problem+json');
    const anonymous = await fetch(`${origin}/v1/subjects`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': '"k-1"' },
      body: JSON.stringify({ type: 'schema:Book', labels: { en: 'Kokoro' } }),
    });
    expect(anonymous.status).toBe(401);
  } finally {
    await server.stop();
  }
  await expect(fetch(`${origin}/health`)).rejects.toThrow();
});

test.skipIf(process.platform !== 'linux')(
  'the CLI refuses a listener-only configuration error before announcing the group',
  async () => {
    const invalid = key(31);
    const child = Bun.spawn({
      cmd: [process.execPath, new URL('../src/server.ts', import.meta.url).pathname],
      cwd: new URL('..', import.meta.url).pathname,
      env: { ...process.env, ...env, KERNEL_PORT: '0', KERNEL_HTTP_WORKERS: '2', KERNEL_ROUTE_KEY: invalid },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const timeout = setTimeout(() => child.kill('SIGTERM'), 65_000);
    try {
      const [code, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      expect(code).toBe(1);
      expect(stdout).not.toContain('http://');
      expect(stderr).toContain('KERNEL_ROUTE_KEY');
      expect(stderr).not.toContain(invalid);
    } finally {
      clearTimeout(timeout);
      if (child.exitCode === null) child.kill('SIGTERM');
      await child.exited;
    }
  },
  90_000,
);

test.skipIf(process.platform !== 'linux').each([
  ['shared', 11, 'shared'],
  ['separate', 17, 'shared'],
  ['shared', 16, 'subjects'],
] as const)(
  'four CLI workers share one port and the configured database budget with %s pool of %i and %s placement',
  async (policy, sessions, placement) => {
    const observer = new Pool({ connectionString: databaseUrl, max: 1 });
    const connections = async () => {
      const { rows } = await observer.query<{ count: number }>(`
      SELECT count(*)::int AS count FROM pg_stat_activity
      WHERE datname=current_database() AND backend_type='client backend' AND pid<>pg_backend_pid()
    `);
      return rows[0]!.count;
    };
    let child: ReturnType<typeof Bun.spawn> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let startupExpired = false;
    try {
      const before = await connections();
      const running = Bun.spawn({
        cmd: [
          process.execPath,
          '--preload',
          new URL('./support/http-supervisor.ts', import.meta.url).pathname,
          new URL('../src/server.ts', import.meta.url).pathname,
        ],
        cwd: new URL('..', import.meta.url).pathname,
        env: {
          ...process.env,
          ...env,
          KERNEL_PORT: '0',
          KERNEL_HTTP_WORKERS: '4',
          KERNEL_HTTP_PLACEMENT: placement,
          KERNEL_HTTP_PERMITS: '13',
          KERNEL_HTTP_POOL_SIZE: String(sessions),
          KERNEL_HTTP_POOL_POLICY: policy,
          KERNEL_HTTP_HEALTH_PERMITS: '5',
          KERNEL_HTTP_BEARER_PERMITS: '4',
        },
        stdout: 'pipe',
        stderr: 'inherit',
      });
      child = running;
      timeout = setTimeout(() => {
        startupExpired = true;
        running.kill('SIGTERM');
      }, 65_000);
      const reader = running.stdout.getReader();
      const decoder = new TextDecoder();
      let stdout = '';
      let origin: URL;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done)
            throw new Error(
              startupExpired
                ? 'Kernel listener group startup timed out'
                : 'Kernel listener group exited before readiness',
            );
          stdout += decoder.decode(value, { stream: true });
          const address = /^http:\/\/127\.0\.0\.1:\d+\/\r?$/m.exec(stdout);
          if (address) {
            origin = new URL(address[0]);
            break;
          }
        }
      } finally {
        reader.releaseLock();
      }
      clearTimeout(timeout);
      expect(await connections()).toBe(before + sessions + 5);
      const health = await fetch(new URL('/health', origin));
      expect([health.status, await health.json()]).toEqual([200, { status: 'ok' }]);
      const missing = await fetch(new URL(`/v1/subjects/${newId(0x0042)}`, origin));
      expect(missing.status).toBe(404);
      await missing.body?.cancel();
      // All three public POSTs must reach the original parser even when
      // this socket is attached to a different executor.
      for (const action of ['', ':facets', ':search']) {
        const invalid = await fetch(new URL('/v1/subjects' + action, origin), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{',
          signal: AbortSignal.timeout(5000),
        });
        expect(invalid.status).toBe(400);
        expect(await invalid.json()).toMatchObject({ code: 'invalid_request' });
      }
      const unauthenticated = await fetch(new URL('/v1/subjects', origin), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
        body: JSON.stringify({ type: 'schema:Book', labels: { en: 'Private executor' }, statements: {} }),
        signal: AbortSignal.timeout(5000),
      });
      expect(unauthenticated.status).toBe(401);
      await unauthenticated.body?.cancel();
      running.kill('SIGTERM');
      expect(await running.exited).toBe(0);
      expect(await connections()).toBe(before);
      await expect(fetch(new URL('/health', origin))).rejects.toThrow();
    } finally {
      if (timeout) clearTimeout(timeout);
      if (child && child.exitCode === null) {
        child.kill('SIGTERM');
        await child.exited;
      }
      await observer.end();
    }
  },
  90_000,
);

test('production Economy starts closed and configured routes still require admission', async () => {
  const previousEnvironment = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const repairPath = `/v1/economy/market/trades/${'a'.repeat(64)}:repair`;
  const requestRepair = (origin: URL) =>
    fetch(new URL(repairPath, origin), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
      body: '{}',
    });

  try {
    const unconfigured = await startServer(readConfig({ ...env, KERNEL_PORT: '0', NODE_ENV: 'production' }));
    try {
      const wallet = await fetch(new URL('/v1/economy/wallets', unconfigured.url));
      expect(wallet.status).toBe(403);
      expect(await wallet.json()).toMatchObject({ code: 'platform_closed' });
      expect((await requestRepair(unconfigured.url)).status).toBe(404);
    } finally {
      await unconfigured.stop();
    }

    const configured = readConfig({
      ...env,
      KERNEL_PORT: '0',
      NODE_ENV: 'development',
      KERNEL_ECONOMY_BOOK_ID: 'server-economy-book',
      KERNEL_ECONOMY_NODE: 'server-economy-node',
      KERNEL_ECONOMY_MARKET_ITEM_HOME_ID: 'server-economy-items',
      KERNEL_ECONOMY_MARKET_FEE_ACCOUNT_ID: '00000000-0000-0000-0000-000000000001',
      KERNEL_ECONOMY_MARKET_FEE_BPS: '100',
      KERNEL_ECONOMY_MARKET_POLICY_VERSION: '1',
      KERNEL_ECONOMY_TEST_FUNDING_MODE: 'test',
      KERNEL_ECONOMY_TEST_FUNDING_ASSET_ID: 'server-test-credit',
      KERNEL_ECONOMY_TEST_FUNDING_NAMESPACE: 'server-funding-fixture',
    });
    expect(configured.economyTestFunding).toBeDefined();
    const server = await startServer(configured);
    try {
      const wallet = await fetch(new URL('/v1/economy/wallets', server.url));
      expect(wallet.status).toBe(403);
      const repair = await requestRepair(server.url);
      expect(repair.status).toBe(403);
      expect(await repair.json()).toMatchObject({ code: 'platform_closed' });
      expect((await fetch(new URL('/v1/economy/test-funding/intents/fixture', server.url))).status).toBe(404);
      const discovery = await fetch(new URL('/v1/openapi.json', server.url));
      expect(discovery.status).toBe(200);
      const { paths } = (await discovery.json()) as { paths: Record<string, unknown> };
      expect(Object.keys(paths).filter((path) => path.startsWith('/v1/economy/'))).toEqual([]);
    } finally {
      await server.stop();
    }
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }
});

test('a server with a missing Turnstile secret serves public reads while reports fail closed', async () => {
  const server = await startServer(readConfig({ ...env, KERNEL_PORT: '0' }));
  const origin = server.url.href.replace(/\/$/, '');
  try {
    const publicRead = await fetch(`${origin}/v1/subjects/${newId(0x0042)}`);
    expect(publicRead.status).toBe(404);
    const report = await fetch(`${origin}/v1/reports`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
      },
      body: JSON.stringify({
        target: { kind: 'thread', id: newId(0x0042) },
        reason: 'spam',
        botToken: 'cannot-pass-without-a-provider-secret',
      }),
    });
    expect(report.status).toBe(404);
  } finally {
    await server.stop();
  }
});

test('a failed server startup closes its listener and pool without initializing DBOS', async () => {
  const initialized = DBOS.isInitialized();
  const server = startServer(
    readConfig({
      ...env,
      DATABASE_URL: 'postgres://rezics:rezics@127.0.0.1:1/unavailable',
      KERNEL_PORT: '0',
    }),
  );
  const origin = server.url.href.replace(/\/$/, '');
  await expect(server).rejects.toThrow();
  await server.stop();
  await expect(fetch(`${origin}/health`)).rejects.toThrow();
  expect(DBOS.isInitialized()).toBe(initialized);
});

test('the production API admits trusted content and leaves effects to the native worker', async () => {
  const system = await createContentSystem({ databaseUrl });
  const originalFetch = globalThis.fetch;
  const authNames = ['AUTH_ISSUER', 'AUTH_AUDIENCE', 'AUTH_JWKS_URL'] as const;
  const oldAuth = Object.fromEntries(authNames.map((name) => [name, process.env[name]]));
  const turnstileSecret = 'production-content-turnstile-test-secret';
  const providerCalls: string[] = [];
  const caller = system.actors.worker;
  const tokenClaims = JSON.parse(Buffer.from(caller.bearer.split('.')[1]!, 'base64url').toString()) as {
    iss: string;
    aud: string;
  };
  const issuer = tokenClaims.iss;
  const audience = tokenClaims.aud;
  const jwksResult = await system.database.authPool.query<{ public_jwk: Record<string, string> }>(`
    SELECT private_jwk - 'd' AS public_jwk
    FROM auth_signing_key
    WHERE kid IN (
      SELECT current_kid FROM auth_signing_generation WHERE singleton = true
      UNION
      SELECT retiring_kid FROM auth_signing_generation WHERE singleton = true
    )`);
  const jwks = { keys: jwksResult.rows.map((row) => row.public_jwk) };
  expect(jwks.keys.length).toBeGreaterThan(0);

  const appName = await system.database.pool.query<{ name: string }>('SELECT current_database() AS name');
  const apiDatabaseUrl = new URL(databaseUrl);
  apiDatabaseUrl.pathname = `/${appName.rows[0]!.name}`;
  const runtimeEnv = {
    ...env,
    DATABASE_URL: apiDatabaseUrl.href,
    KERNEL_PORT: '0',
    KERNEL_ROUTE_KEY: Buffer.from(system.routeKey).toString('base64url'),
    KERNEL_SESSION_KEYS: [...system.tokenKeys.keys.entries()]
      .map(([id, value]) => `${id}:${Buffer.from(value).toString('base64url')}`)
      .join(','),
    CONTENT_SOURCE_HOSTS: 'images.example.test',
  };
  const remoteAuth = {
    AUTH_ISSUER: issuer,
    AUTH_AUDIENCE: audience,
    AUTH_JWKS_URL: `${issuer}/.well-known/jwks.json`,
  };
  for (const [name, value] of Object.entries(remoteAuth)) process.env[name] = value;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === remoteAuth.AUTH_JWKS_URL) return Response.json(jwks);
    if (url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
      const form = new URLSearchParams(String(init?.body ?? ''));
      const proof = form.get('response') ?? '';
      providerCalls.push(proof);
      expect(form.get('secret')).toBe(turnstileSecret);
      return Response.json(
        proof === 'valid-one-use-proof'
          ? { success: true, hostname: 'reports.content.example.test', action: 'report' }
          : { success: false, hostname: 'reports.content.example.test', action: 'report' },
      );
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  let api: Awaited<ReturnType<typeof startServer>> | undefined;
  let worker: Awaited<ReturnType<typeof nativeWorker>> | undefined;
  const origin = () => api!.url.href.replace(/\/$/, '');
  const call = async (
    path: string,
    options: { method?: string; bearer?: string; body?: unknown; headers?: Record<string, string> } = {},
  ) => {
    const response = await fetch(`${origin()}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(options.method === 'GET' || options.method === undefined
          ? {}
          : { 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
        ...(options.bearer === undefined ? {} : { authorization: `Bearer ${options.bearer}` }),
        ...options.headers,
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
    const text = await response.text();
    return { response, value: text ? (JSON.parse(text) as Record<string, any>) : {} };
  };
  const eventually = async (check: () => Promise<boolean>, timeoutMs = 15_000) => {
    const deadline = Date.now() + timeoutMs;
    while (!(await check())) {
      if (Date.now() >= deadline) throw new Error('Native worker did not settle production content work');
      await Bun.sleep(25);
    }
  };
  const prepare = async (path: string, method: string, body: unknown, headers: Record<string, string> = {}) => {
    const { response } = await system.transport.capture(
      new Request(`https://content.test${path}`, {
        method,
        headers: {
          authorization: `Bearer ${caller.bearer}`,
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
          ...headers,
        },
        body: JSON.stringify(body),
      }),
    );
    const text = await response.text();
    const value = text ? (JSON.parse(text) as Record<string, any>) : {};
    if (!response.ok) throw new Error(`Native fixture ${path} failed (${response.status}): ${JSON.stringify(value)}`);
    return { response, value };
  };
  const dbosBeforeApi = DBOS.isInitialized();

  try {
    api = await startServer(readConfig(runtimeEnv));
    expect(DBOS.isInitialized()).toBe(dbosBeforeApi);

    const realmResponse = await prepare('/v1/realms', 'POST', {
      title: 'Production API realm',
      summary: 'Content composition fixture',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
    const schemeResponse = await prepare('/v1/subjects', 'POST', {
      type: 'skos:ConceptScheme',
      labels: { en: 'Production API scheme' },
    });
    const conceptResponse = await prepare('/v1/subjects', 'POST', {
      type: 'skos:Concept',
      labels: { en: 'Production API concept' },
      statements: {
        'skos:inScheme': [
          { property: { id: 'skos:inScheme' }, value: { type: 'value', content: schemeResponse.value.subject.id } },
        ],
      },
    });
    const placeId = realmResponse.value.realm.realmId as string;
    const threadResponse = await call('/v1/threads', {
      method: 'POST',
      bearer: caller.bearer,
      body: {
        placeId,
        kind: 'discussion',
        subjectId: conceptResponse.value.subject.id,
        title: 'Production API thread',
        licence: 'CC-BY-SA-4.0',
        visibility: 'published',
        body: fromPlainText('Created over the production HTTP server'),
      },
    });
    expect(threadResponse.response.status).toBe(201);
    const thread = threadResponse.value.thread as {
      id: string;
      firstPost: { id: string; revisionId: string };
    };

    const threadEvent = await system.database.pool.query<{
      partition_no: number;
      epoch: number;
      position: string;
    }>(
      `SELECT partition_no, epoch, position::text
       FROM core.outbox
       WHERE type='com.rezics.content.thread.created.v1' AND data->>'threadId'=$1
       ORDER BY position DESC LIMIT 1`,
      [thread.id],
    );
    expect(threadEvent.rows).toHaveLength(1);
    expect(threadEvent.rows[0]!.partition_no).toBe(partitionOf(routeOf(thread.id)!));
    const eventPosition = BigInt(threadEvent.rows[0]!.position);
    const effectsCheckpoint = await system.database.pool.query<{ position: string }>(
      'SELECT position::text FROM core.consumer_checkpoint WHERE consumer = $1 AND partition_no = $2',
      ['effects', threadEvent.rows[0]!.partition_no],
    );
    expect(effectsCheckpoint.rows.length === 0 || BigInt(effectsCheckpoint.rows[0]!.position) < eventPosition).toBe(
      true,
    );
    const threadRead = await call(`/v1/threads/${thread.id}`);
    expect(threadRead.response.status).toBe(200);
    const anonymousReportUnavailable = await call('/v1/reports', {
      method: 'POST',
      body: { target: { kind: 'thread', id: thread.id }, reason: 'spam', botToken: 'without-provider-secret' },
    });
    expect(anonymousReportUnavailable.response.status).toBe(404);
    const authenticatedReport = await call('/v1/reports', {
      method: 'POST',
      bearer: system.actors.other.bearer,
      body: { target: { kind: 'thread', id: thread.id }, reason: 'spam' },
    });
    expect(authenticatedReport.response.status).toBe(201);

    const noSecretServer = api;
    await noSecretServer.stop();
    await noSecretServer.stop();
    expect(DBOS.isInitialized()).toBe(dbosBeforeApi);

    api = await startServer(
      readConfig({
        ...runtimeEnv,
        CONTENT_TURNSTILE_SECRET: turnstileSecret,
        CONTENT_TURNSTILE_HOSTNAME: 'reports.content.example.test',
      }),
    );
    expect(DBOS.isInitialized()).toBe(dbosBeforeApi);
    worker = await nativeWorker(apiDatabaseUrl.href, runtimeEnv.KERNEL_ROUTE_KEY);

    const reportCounts = await system.database.pool.query<{ reports: string; receipts: string }>(`
      SELECT (SELECT count(*)::text FROM content.report) AS reports,
             (SELECT count(*)::text FROM core.receipt) AS receipts`);
    const invalidProof = await call('/v1/reports', {
      method: 'POST',
      body: { target: { kind: 'thread', id: thread.id }, reason: 'spam', botToken: 'invalid-one-use-proof' },
    });
    expect(invalidProof.response.status).toBe(403);
    const afterInvalid = await system.database.pool.query<{ reports: string; receipts: string }>(`
      SELECT (SELECT count(*)::text FROM content.report) AS reports,
             (SELECT count(*)::text FROM core.receipt) AS receipts`);
    expect(afterInvalid.rows[0]).toEqual(reportCounts.rows[0]);

    const validProof = await call('/v1/reports', {
      method: 'POST',
      body: { target: { kind: 'thread', id: thread.id }, reason: 'spam', botToken: 'valid-one-use-proof' },
    });
    expect(validProof.response.status).toBe(201);
    expect(providerCalls).toEqual(['invalid-one-use-proof', 'valid-one-use-proof']);
    await eventually(async () => {
      const projection = await system.database.pool.query(
        'SELECT 1 FROM content.report_target WHERE route=$1 AND report_id=$2 AND target_id=$3',
        [routeOf(thread.id), validProof.value.reportId, thread.id],
      );
      return projection.rows.length === 1;
    });

    await eventually(async () => {
      const link = await system.database.pool.query(
        `SELECT 1 FROM semantic.inbound_link
         WHERE route=$1 AND subject_id=$2 AND property='skos:inScheme' AND source_subject_id=$3 AND present`,
        [routeOf(schemeResponse.value.subject.id), schemeResponse.value.subject.id, conceptResponse.value.subject.id],
      );
      return link.rows.length === 1;
    });
    const placeThreads = await call(`/v1/publication-places/${placeId}/threads?kind=discussion`);
    expect(placeThreads.response.status).toBe(200);
    expect(placeThreads.value).toMatchObject({ placeId, threads: [{ id: thread.id }] });

    const digest = 'a'.repeat(64);
    const reservation = await call('/v1/media', {
      method: 'POST',
      bearer: caller.bearer,
      body: {
        containerId: thread.firstPost.id,
        purpose: 'post-image',
        mediaType: 'image/png',
        byteCount: 256,
        sha256: digest,
      },
    });
    expect(reservation.response.status).toBe(201);
    const media = reservation.value.media as { id: string; reservationRequestId: string };
    const completion = await call(`/v1/media/${media.id}:complete`, {
      method: 'POST',
      bearer: caller.bearer,
      body: {
        containerId: thread.firstPost.id,
        reservationRequestId: media.reservationRequestId,
        byteCount: 256,
        sha256: digest,
      },
    });
    expect(completion.response.status).toBe(200);

    const uploadedEvent = await system.database.pool.query<{
      partition_no: number;
      epoch: number;
      position: string;
      event_seq: number;
    }>(
      `SELECT partition_no, epoch, position::text, event_seq
       FROM core.outbox
       WHERE type='com.rezics.content.media.uploaded.v1' AND subject=$1
       ORDER BY position DESC LIMIT 1`,
      [media.id],
    );
    expect(uploadedEvent.rows).toHaveLength(1);
    const source = uploadedEvent.rows[0]!;
    const workflowId = effectWorkflowId(
      { partition: source.partition_no, epoch: source.epoch, position: BigInt(source.position) },
      source.event_seq,
      'content_media_image',
    );
    await eventually(async () => {
      const durable = await system.database.pool.query<{ name: string; queue_name: string }>(
        `SELECT w.name, w.queue_name FROM dbos.workflow_status w
         JOIN core.history_event_consumer c ON c.workflow_id=w.workflow_uuid
         WHERE w.workflow_uuid=$1 AND w.status='SUCCESS' AND c.state='completed' AND c.coordinate_only`,
        [workflowId],
      );
      return durable.rows.length === 1;
    });
    const durableWork = await system.database.pool.query<{ name: string; queue_name: string }>(
      'SELECT name, queue_name FROM dbos.workflow_status WHERE workflow_uuid=$1',
      [workflowId],
    );
    expect(durableWork.rows[0]).toMatchObject({ name: 'effect', queue_name: 'media' });
    const stoppedWorker = worker;
    await stoppedWorker.stop();
    worker = undefined;
    const lastCheckpoint = await system.database.pool.query<{ position: string }>(
      'SELECT position::text FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2',
      ['effects', source.partition_no],
    );
    await api.stop();
    await api.stop();
    await Bun.sleep(150);
    const finalCheckpoint = await system.database.pool.query<{ position: string }>(
      'SELECT position::text FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2',
      ['effects', source.partition_no],
    );
    expect(finalCheckpoint.rows).toEqual(lastCheckpoint.rows);
    expect(DBOS.isInitialized()).toBe(dbosBeforeApi);
  } finally {
    if (worker) await worker.stop();
    if (api) await api.stop();
    globalThis.fetch = originalFetch;
    for (const name of authNames) {
      const value = oldAuth[name];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await system.close();
  }
}, 180_000);

async function nativeWorker(databaseUrl: string, routeKey: string) {
  const workerEntry = new URL('../src/worker.ts', import.meta.url).href;
  const mediaEntry = new URL('../src/content/work.ts', import.meta.url).href;
  const relayEntry = new URL('../src/content/relays.ts', import.meta.url).href;
  const links = new URL('../src/semantic/links.ts', import.meta.url).href;
  const relays = new URL('../src/events/relays.ts', import.meta.url).href;
  const identityReaderEntry = new URL('./content/realm-identity-reader.ts', import.meta.url).href;
  const source = `
    import { startWorker } from ${JSON.stringify(workerEntry)};
    import { createMediaWorkEffects } from ${JSON.stringify(mediaEntry)};
    import { contentEffects } from ${JSON.stringify(relayEntry)};
    import { linkProjection, contextRelationRepair } from ${JSON.stringify(links)};
    import { startRelays, relayConcurrencyForPool } from ${JSON.stringify(relays)};
    import { readTestRealmSubjectIdentityMappings } from ${JSON.stringify(identityReaderEntry)};
    console.log('starting');
    const worker = await startWorker(
      { databaseUrl: process.env.DATABASE_URL, executorId: 'server-content-test', poolSize: 5 },
      [{ name: 'content-effects', register(context) {
        const { pool, client } = context;
        context.addEffects(contentEffects(pool, client, readTestRealmSubjectIdentityMappings));
        // The fixture reports a synthetic digest. Exercise production rejection
        // and its committed cleanup fence against isolated object bytes.
        const objects = new Map();
        context.addEffects(createMediaWorkEffects(pool, {
          async get(key) {
            if (!objects.has(key)) objects.set(key, new Uint8Array(256));
            return objects.get(key);
          },
          async put() { throw new Error('Invalid fixture image produced a variant'); },
          async deletePrefix(prefix) {
            for (const key of objects.keys()) if (key.startsWith(prefix)) objects.delete(key);
          },
        }));
        // The Semantic module now owns the independent inbound link relay.
        const routeKey = Buffer.from(process.env.KERNEL_ROUTE_KEY, 'base64url');
        context.addService(async () => startRelays(pool, [
          linkProjection(pool, contextRelationRepair(pool, routeKey), { repairSteps: 8 }),
        ], { concurrency: relayConcurrencyForPool(pool) }));
      } }],
    );
    console.log('ready');
    for await (const line of console) {
      if (line === 'stop') { await worker.stop(); console.log('stopped'); break; }
    }
  `;
  const child = Bun.spawn([process.execPath, '-e', source], {
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      KERNEL_ROUTE_KEY: routeKey,
      KERNEL_RECEIPT_KEYS: env.KERNEL_RECEIPT_KEYS,
    },
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  let output = '';
  const stdout = (async () => {
    for await (const chunk of child.stdout) output += new TextDecoder().decode(chunk);
  })();
  const stderr = new Response(child.stderr).text();
  const waitReady = async () => {
    const deadline = Date.now() + 60_000;
    while (!output.includes('ready')) {
      if (child.exitCode !== null) throw new Error(`Native worker failed to start: ${await stderr}`);
      if (Date.now() >= deadline) throw new Error(`Native worker startup timed out: ${output}`);
      await Bun.sleep(20);
    }
  };
  try {
    await waitReady();
  } catch (error) {
    child.kill('SIGKILL');
    await child.exited;
    await stdout;
    throw new Error(`${String(error)}\n${await stderr}`);
  }
  return {
    async stop() {
      child.stdin.write('stop\n');
      child.stdin.end();
      const deadline = Date.now() + 20_000;
      while (child.exitCode === null && Date.now() < deadline) await Bun.sleep(20);
      if (child.exitCode === null) {
        child.kill('SIGKILL');
        await child.exited;
        await stdout;
        throw new Error(`Native worker did not stop: ${await stderr}`);
      }
      expect(await child.exited).toBe(0);
      await stdout;
      expect(output).toContain('stopped');
      expect(await stderr).not.toContain('AssertionError');
    },
  };
}

test('db up writes development secrets once and keeps them across restarts', () => {
  const first = developmentEnv('', 'postgres://rezics:rezics@127.0.0.1:54329/rezics');
  const values = parse(first);
  expect(Object.keys(values).sort()).toEqual([
    'AUTH_AUDIENCE',
    'AUTH_ISSUER',
    'AUTH_JWKS_URL',
    'DATABASE_URL',
    'KERNEL_POOL_ACQUIRE_TIMEOUT_MS',
    'KERNEL_RATING_COUNTER_SECRET',
    'KERNEL_RECEIPT_KEYS',
    'KERNEL_ROUTE_KEY',
    'KERNEL_SEARCH_PREFIX',
    'KERNEL_SESSION_KEYS',
    'KERNEL_WRITE_RATE_OVERRIDES',
    'KERNEL_WRITE_RATE_SECRET',
  ]);
  expect(values.AUTH_ISSUER).toBe('http://127.0.0.1:4200');
  expect(values.AUTH_JWKS_URL).toBe(`${values.AUTH_ISSUER}/.well-known/jwks.json`);
  expect(values.KERNEL_RECEIPT_KEYS).not.toBe(values.KERNEL_SESSION_KEYS);
  expect(values.KERNEL_RECEIPT_KEYS).toMatch(/^1:[A-Za-z0-9_-]{43}$/);
  expect(values.KERNEL_RATING_COUNTER_SECRET).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const fresh = parse(developmentEnv('', 'postgres://rezics:rezics@127.0.0.1:54329/rezics'));
  expect(fresh.KERNEL_RATING_COUNTER_SECRET).not.toBe(values.KERNEL_RATING_COUNTER_SECRET);
  expect(readConfig(values).databaseUrl).toBe('postgres://rezics:rezics@127.0.0.1:54329/rezics');
  expect(developmentEnv('', values.DATABASE_URL!)).not.toBe(first);

  const edited = `${first}KERNEL_PORT=4200\n`;
  const again = parse(developmentEnv(edited, 'postgres://rezics:rezics@127.0.0.1:54330/rezics'));
  expect(again).toEqual({
    ...values,
    DATABASE_URL: 'postgres://rezics:rezics@127.0.0.1:54330/rezics',
    KERNEL_PORT: '4200',
  });
});
