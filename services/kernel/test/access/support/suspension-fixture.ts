import { expect } from 'bun:test';
import { Pool } from 'pg';
import { closeDatabaseResources } from '../../support/drop-test-database.ts';
import { createAccess } from '../../../src/access/index.ts';
import { createLifecycleInternals } from '../../../src/access/lifecycle.ts';
import { createWriteRateLimiter } from '../../../src/access/write-rate.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { openGrowthDatabase } from '../../support/growth.ts';
import { createKernel } from '../../../src/http/kernel.ts';
import { actionCatalogue } from '../../../src/http/request.ts';
import { configureTestReceiptKeys } from '../../support/receipt-keys.ts';
import { registrationHost } from './registration-host.ts';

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
  const registration = registrationHost(scenario, keyBase);
  const { routeKey, tokens, issue, person, tokenFrom, establish, delegatedBearer } = registration;
  let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
  let access: ReturnType<typeof createAccess>;
  let kernel: ReturnType<typeof createKernel>;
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
    const scopes = [...actions.keys()].filter((action) => action !== 'media:complete');
    access = createAccess({ actions, auth: registration.auth });
    const lifecycle = await registration.start(db.pool, scopes);
    return { db, kernel, access, lifecycle };
  }

  async function close() {
    await closeDatabaseResources(
      registration.close,
      () => seedPool?.end(),
      () => db?.close(),
    );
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
    delegatedBearer,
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
