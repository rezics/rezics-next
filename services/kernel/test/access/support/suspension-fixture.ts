import { expect } from 'bun:test';
import { Pool } from 'pg';
import { createAuthHost } from '@rezics/auth';
import { exportJWK, generateKeyPair } from 'jose';
import { cloneAuthDatabase } from '../../support/auth-database.ts';
import { closeDatabaseResources } from '../../support/drop-test-database.ts';
import { createAccess } from '../../../src/access/index.ts';
import { createLifecycleInternals } from '../../../src/access/lifecycle.ts';
import { createRegistrationPorts } from '../../support/registration-ports.ts';
import { createAuthBindings } from '../../../src/access/auth-bindings.ts';
import { createRegistrationProofBindings } from '../../../src/access/registration-proof.ts';
import { createWriteRateLimiter } from '../../../src/access/write-rate.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { openGrowthDatabase } from '../../support/growth.ts';
import { createKernel } from '../../../src/http/kernel.ts';
import { actionCatalogue } from '../../../src/http/request.ts';
import { configureTestReceiptKeys } from '../../support/receipt-keys.ts';

export const seedConcurrency = 8;
type Scenario =
  | 'suspension'
  | 'suspension-coordination'
  | 'reinstatement'
  | 'suspension-growth'
  | 'reinstatement-growth';

/** The measured pool has one client. Unrelated pending registrations use a separate native command pool. */
export function suspensionFixture(scenario: Scenario) {
  const reinstatement = scenario === 'reinstatement' || scenario === 'reinstatement-growth';
  const keyBase = scenario === 'suspension-coordination' ? 81 : 71;
  const issuer = `https://${scenario}.auth.test`;
  const audience = `https://${scenario}.api.test`;
  const clientId = `${scenario}-client`;
  const password = 'native grant routes registration password';
  const routeKey = new Uint8Array(32).fill(keyBase);
  const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(keyBase + 1)]]) };
  let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
  let authDatabase: Awaited<ReturnType<typeof cloneAuthDatabase>>;
  let authPool: Pool;
  let host: Awaited<ReturnType<typeof createAuthHost>>;
  let access: ReturnType<typeof createAccess>;
  let kernel: ReturnType<typeof createKernel>;
  let scopes: string[];
  // Reinstatement holds a single command instant between token refreshes. Suspension samples each call.
  let now = Date.now();
  let spends = 0;
  let seedPool: Pool | undefined;
  let seedLifecycle: ReturnType<typeof createLifecycleInternals>;

  async function start() {
    db = await openGrowthDatabase();
    db.pool.options.max = 1;
    const write = { maximum: 100000, seconds: 86400 };
    const limiter = createWriteRateLimiter({
      secret: `${scenario}-private-write-rate-secret-32bytes`,
      overrides: JSON.stringify({ 'new-account': { write }, ...(reinstatement ? { member: { write } } : {}) }),
    });
    kernel = createKernel({
      pool: db.pool,
      routeKey,
      tokens,
      clock: () => new Date(now),
      access: (config) => {
        expect(config.actions).toEqual(actionCatalogue(kernel));
        return access;
      },
      writeRate:
        scenario === 'suspension-coordination'
          ? limiter
          : {
              async spend(...args) {
                spends++;
                return limiter.spend(...args);
              },
            },
    });
    const actions = actionCatalogue(kernel);
    scopes = [...actions.keys()].filter((action) => action !== 'media:complete');
    authDatabase = await cloneAuthDatabase(scenario.replaceAll('-', '_'));
    authPool = new Pool({ connectionString: authDatabase.url });
    const signingKey = {
      ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)),
      kid: scenario,
    };
    access = createAccess({
      actions,
      auth: {
        issuer,
        audience,
        jwksUrl: `${issuer}/.well-known/jwks.json`,
        fetch: async () => host.service.handler(new Request(`${issuer}/.well-known/jwks.json`)),
      },
    });
    // Register through native human ports without adding unmounted operator actions.
    const registration = createRegistrationProofBindings({ pool: db.pool, referenceKeys: tokens });
    const { ports, internal: lifecycle } = createRegistrationPorts({
      pool: db.pool,
      authPool,
      routeKey,
      referenceKeys: tokens,
    });
    host = await createAuthHost({
      database: authPool,
      systemDatabasePool: authPool,
      issuer,
      audience,
      secret: `${scenario}-auth-persistent-secret-32bytes`,
      signing: { activeKid: signingKey.kid, privateKeys: [signingKey] },
      trustedAccess: createAuthBindings({
        pool: db.pool,
        ...registration,
        verifyPendingIdentity: registration.verifyNativePendingIdentity,
      }),
      access: ports,
      stagingKey: new Uint8Array(32).fill(keyBase + 2),
      maintenanceSchedule: '0 0 1 1 *',
      executorId: `${scenario}-executor`,
    });
    await host.service.internal.registerClient({ clientId, firstParty: true, scopes });
    await host.start();
    return { db, kernel, access, lifecycle, signingKey };
  }

  async function close() {
    await closeDatabaseResources(
      () => host?.stop(),
      async () => {
        if (authPool && !authPool.ending && !authPool.ended) await authPool.end();
      },
      () => authDatabase?.close(),
      () => seedPool?.end(),
      () => db?.close(),
    );
  }

  async function tokenFrom(cookie: string) {
    return host.service.handler(
      new Request(`${issuer}/token`, {
        method: 'POST',
        headers: { origin: issuer, 'content-type': 'application/json', cookie },
        body: '{}',
      }),
    );
  }

  async function establish(email: string, scope = scopes) {
    const signed = await host.service.handler(
      new Request(`${issuer}/signin`, {
        method: 'POST',
        headers: { origin: issuer, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password, client_id: clientId, scope }),
      }),
    );
    const cookie = signed.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    if (signed.status !== 200) return { status: signed.status, cookie, bearer: '' };
    const response = await tokenFrom(cookie);
    expect(response.status).toBe(200);
    return {
      status: signed.status,
      cookie,
      bearer: ((await response.json()) as { access_token: string }).access_token,
    };
  }

  async function issue(email: string, scope = scopes) {
    const session = await establish(email, scope);
    expect(session.status).toBe(200);
    return session.bearer;
  }

  async function person(name: string) {
    const email = `${name}@${scenario}.test`;
    const result = await host.workflows.register({ key: name, handle: name, email, password });
    return { accountId: result.accountId, bearer: await issue(email) };
  }

  async function refreshRoot() {
    now = Date.now();
    return issue(`grant_root@${scenario}.test`);
  }

  async function call(
    bearer: string,
    path: string,
    body: unknown,
    key = Bun.randomUUIDv7(),
    extra: Record<string, string> = {},
  ) {
    if (!reinstatement) now = Date.now();
    const response = await kernel.handle(
      new Request(`http://kernel.test${path}`, {
        method: 'POST',
        headers: {
          ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(key),
          ...extra,
        },
        body: JSON.stringify(body),
      }),
    );
    return { response, value: await response.json() };
  }
  const context = async (bearer: string) => {
    if (!reinstatement) now = Date.now();
    const boundary = { pool: db.pool, deadline: Date.now() + 10000 };
    return { ...boundary, actor: await access.authenticate(bearer, boundary) };
  };
  const effects = async () =>
    (
      await db.admin.query(`SELECT
  (SELECT count(*)::int FROM core.receipt) receipts,
  (SELECT count(*)::int FROM core.outbox) events,
  (SELECT count(*)::int FROM access.resource_grant) grants,
  (SELECT count(*)::int FROM access.resource_role_grant) roles`)
    ).rows;

  const account = async (accountId: string) =>
    (
      await db.admin.query('SELECT * FROM access.account WHERE route=$1 AND account_id=$2', [
        routeOf(accountId),
        accountId,
      ])
    ).rows[0]!;

  async function seedPendingAccounts(from: number, to: number) {
    if (!seedPool) {
      seedPool = new Pool({ connectionString: db.url, max: seedConcurrency });
      configureTestReceiptKeys(seedPool);
      seedLifecycle = createLifecycleInternals({
        pool: seedPool,
        routeKey,
        provisioningEvidence: async () => null,
        recoveryEvidence: async () => null,
      });
    }
    for (let start = from; start < to; start += seedConcurrency) {
      await Promise.all(
        Array.from({ length: Math.min(seedConcurrency, to - start) }, async (_, offset) => {
          const i = start + offset;
          const accountId = newId((i * 17) % 65536);
          const handle = `noise_${i}`;
          const reserved = await seedLifecycle.reserveHandle({ accountId, handle, key: `noise-reserve-${i}` });
          await seedLifecycle.createPending({
            accountId,
            handle,
            reservationId: reserved.value.reservationId,
            key: `noise-create-${i}`,
          });
        }),
      );
    }
  }

  return {
    start,
    close,
    establish,
    tokenFrom,
    issue,
    person,
    call,
    context,
    effects,
    account,
    refreshRoot,
    seedPendingAccounts,
    get now() {
      return now;
    },
    get spends() {
      return spends;
    },
  };
}
