import { afterEach, expect } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { beforeNativeKernelTests, nativeKernelSetupTimeout, preloadNativeKernel } from './native-kernel.ts';
import { Pool, type PoolClient } from 'pg';
import { exportJWK, generateKeyPair } from 'jose';
import { kernelTestDatabase, testDatabase } from '../../scripts/database.ts';
import { configureTestReceiptKeys } from '../../../kernel/test/support/receipt-keys.ts';
import { workerTestEnv } from '../../../kernel/test/support/worker-env.ts';
import { installNativeRoleProducer } from '../../src/erasure-coverage.ts';
import { createAuthHost } from '../../src/index.ts';
import type {
  AuthRestoredGeneration,
  AuthRestoreInventory,
  AuthRestoreNativeProgress,
} from '../../src/restore-admission.ts';
import { createNativeWorkflowProofPorts } from '../../src/native-workflow-proofs.ts';
import { createProvisioningEvidenceVerifier } from '../../src/provisioning-evidence.ts';
import { createBarrierProofVerifier } from '../../src/barrier-proofs.ts';

export const issuer = 'https://native-erasure.auth.test';
export const password = 'native erasure acceptance password';
export const scopes = ['account:read', 'account:update', 'account:delete', 'account:manage'];
export type Person = { accountId: string; cookie: string; email: string; bearer: string };

type NativeResourceFailure = { phase: string; cause: unknown };

/** Lifecycle errors name the phase without formatting a driver error or its connection details. */
export class NativeFixtureLifecycleError extends Error {
  override readonly name = 'NativeFixtureLifecycleError';
  constructor(
    readonly phase: string,
    cause: unknown,
    readonly releaseFailures: readonly NativeResourceFailure[] = [],
  ) {
    super(`Native fixture lifecycle failed during ${phase}`, { cause });
  }
}

/** Own resources as soon as they exist and settle every release in reverse acquisition order. */
export function nativeFixtureResources() {
  const entries: {
    phase: string;
    release: () => Promise<void>;
    skip: boolean;
    failure?: unknown;
  }[] = [];
  let closing: Promise<void> | undefined;
  const own = (phase: string, release: () => void | Promise<void>) => {
    let pending: Promise<void> | undefined;
    const entry: (typeof entries)[number] = {
      phase,
      skip: false,
      release: () =>
        (pending ??= Promise.resolve()
          .then(release)
          .catch((cause: unknown) => {
            entry.failure = cause;
            throw cause;
          })),
    };
    entries.push(entry);
    return {
      release: entry.release,
      skip() {
        entry.skip = true;
      },
    };
  };
  const close = (primary?: NativeResourceFailure): Promise<void> =>
    (closing ??= (async () => {
      for (const entry of [...entries].reverse()) {
        if (entry.skip) continue;
        try {
          await entry.release();
        } catch {
          // Collect after all owned releases have been attempted.
        }
      }
      const releaseFailures = [...entries]
        .reverse()
        .filter((entry) => entry.failure !== undefined)
        .map(({ phase, failure }) => ({ phase, cause: failure }));
      if (primary) throw new NativeFixtureLifecycleError(primary.phase, primary.cause, releaseFailures);
      if (releaseFailures.length)
        throw new NativeFixtureLifecycleError(releaseFailures[0]!.phase, releaseFailures[0]!.cause, releaseFailures);
    })());
  return { own, close };
}

export function ownNativePool(pool: Pool, resources: ReturnType<typeof nativeFixtureResources>, phase: string) {
  const end = pool.end.bind(pool);
  let ending: Promise<void> | undefined;
  const endOnce = () => (ending ??= Promise.resolve().then(() => end()));
  // createAuthHost and the fixture share ownership after construction. One end
  // promise lets either unwind path settle the same pool without ending twice.
  pool.end = endOnce as Pool['end'];
  return resources.own(phase, endOnce);
}

/** Fault a native transaction, preserving both pg checkout overloads. Restoring
 * the hook never changes product state or manufactures a completion marker. */
export function failNativeQueries(pool: Pool, fails: (sql: string) => boolean, timing: 'before' | 'after' = 'before') {
  const connect = pool.connect;
  const wrap = (client: PoolClient) =>
    new Proxy(client, {
      get(target, property) {
        const value = Reflect.get(target, property);
        if (property === 'query')
          return (...args: unknown[]) => {
            const failure = () => {
              if (fails(String(args[0]))) throw new Error('Injected native consumer interruption');
            };
            if (timing === 'before') failure();
            const result = Reflect.apply(value, target, args);
            return timing === 'after'
              ? Promise.resolve(result).then((reply) => {
                  failure();
                  return reply;
                })
              : result;
          };
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  pool.connect = new Proxy(connect, {
    apply(target, thisArg, args) {
      const callback = args[0];
      if (typeof callback === 'function')
        return Reflect.apply(target, thisArg, [
          (error: Error | null, client: PoolClient | undefined, release: (error?: Error | boolean) => void) =>
            callback(error, client && wrap(client), release),
        ]);
      return (Reflect.apply(target, thisArg, args) as Promise<PoolClient>).then(wrap);
    },
  });
  return () => {
    pool.connect = connect;
  };
}

/** Bind operating-session evidence in the session's current producer transaction.
 * A later INSERT cannot rewrite session role custody from another xid. */
export async function attachOperatingOpening(
  pool: Pool,
  input: {
    sessionId: string;
    subjectAccountId: string;
    actingHumanId: string;
    operatorAccountId: string;
    receiptId: string;
  },
) {
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');
    await connection.query('UPDATE session SET erasure_role_xid=txid_current() WHERE id=$1', [input.sessionId]);
    await connection.query(
      `INSERT INTO auth_session_opening (session_id,subject_account_id,acting_human_id,operator_account_id,receipt_id)
      VALUES ($1,$2,$3,$4,$5)`,
      [input.sessionId, input.subjectAccountId, input.actingHumanId, input.operatorAccountId, input.receiptId],
    );
    await connection.query('COMMIT');
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
  }
}

async function loadNativeAccess() {
  const previousReceiptKeys = process.env.KERNEL_RECEIPT_KEYS;
  process.env.KERNEL_RECEIPT_KEYS ??= workerTestEnv().KERNEL_RECEIPT_KEYS!;
  try {
    // Register Reylo before evaluating the SQL-backed Access and History modules.
    await preloadNativeKernel();
    return {
      ...(await import('../../../kernel/src/access/index.ts')),
      ...(await import('../../../kernel/src/access/native-account-bindings.ts')),
      ...(await import('../../../kernel/src/access/auth-bindings.ts')),
      ...(await import('../../../kernel/src/access/workflow-approvals.ts')),
      ...(await import('../../../kernel/src/access/lifecycle.ts')),
      ...(await import('../../../kernel/src/access/bootstrap-governance.ts')),
      ...(await import('../../../kernel/src/route/route.ts')),
    };
  } finally {
    if (previousReceiptKeys === undefined) delete process.env.KERNEL_RECEIPT_KEYS;
    else process.env.KERNEL_RECEIPT_KEYS = previousReceiptKeys;
  }
}

/** Analyze cold Kernel SQL during file setup and join timed-out acquisitions before the next case. */
export function nativeErasureFixtures() {
  beforeNativeKernelTests(async () => {
    await loadNativeAccess();
  });
  let pending: ReturnType<typeof nativeFixture> | undefined;
  afterEach(async () => {
    const fixture = await pending?.catch(() => undefined);
    pending = undefined;
    await fixture?.close();
  }, nativeKernelSetupTimeout);
  return (options?: Parameters<typeof nativeFixture>[0]) => {
    if (pending) throw new Error('Native erasure fixture already acquired for this case');
    return (pending = nativeFixture(options));
  };
}

/** Real Access composition is test-only. Production Auth receives ports and an
 * Auth-only pool, never a kernel module, pool, key or credential. */
export async function nativeFixture(
  options: {
    restartable?: boolean;
    issuer?: string;
    turnstile?: import('../../src/turnstile.ts').TurnstileConfiguration;
    openPool?: (url: string) => Promise<Pool>;
    startHost?: (host: Awaited<ReturnType<typeof createAuthHost>>) => Promise<void>;
  } = {},
) {
  const selectedIssuer = options.issuer ?? issuer;
  const resources = nativeFixtureResources();
  let phase = 'Auth test database acquisition';
  try {
    const fixture = testDatabase();
    resources.own('Auth test database', () => fixture.close());
    phase = 'Kernel test database acquisition';
    const kernelFixture = kernelTestDatabase();
    resources.own('Kernel test database', () => kernelFixture.close());
    phase = 'Kernel pool acquisition';
    const kernel = new Pool({ connectionString: kernelFixture.url });
    ownNativePool(kernel, resources, 'Kernel pool');
    configureTestReceiptKeys(kernel);
    phase = 'Auth pool acquisition';
    const openPool = async () =>
      options.openPool ? options.openPool(fixture.url) : new Pool({ connectionString: fixture.url });
    let pool = await openPool();
    let poolRelease = ownNativePool(pool, resources, 'Auth pool');
    // Proof bindings survive executor replacement and never query a stopped host's pool.
    const proofPool = options.restartable ? await openPool() : pool;
    if (proofPool !== pool) {
      ownNativePool(proofPool, resources, 'Auth proof pool');
      installNativeRoleProducer(proofPool);
    }
    const previousDatabaseUrl = process.env.DATABASE_URL;
    const restoreDatabaseUrl = resources.own('DATABASE_URL restoration', () => {
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseUrl;
    });
    process.env.DATABASE_URL = kernelFixture.url;
    let modules;
    try {
      phase = 'Native Access module loading';
      modules = await loadNativeAccess();
    } finally {
      await restoreDatabaseUrl.release();
    }
    phase = 'Native Auth composition';
    const actions = new Map(modules.LIFECYCLE_ACTIONS);
    actions.set('account:manage', { anonymous: false });
    actions.set('access:grant', { anonymous: false });
    actions.set('client:manage', { anonymous: false });
    let host: Awaited<ReturnType<typeof createAuthHost>>;
    const access = modules.createAccess({
      actions,
      auth: {
        issuer: selectedIssuer,
        audience: 'https://native-erasure.api.test',
        jwksUrl: `${selectedIssuer}/.well-known/jwks.json`,
        fetch: async () => host.service.handler(new Request(`${selectedIssuer}/.well-known/jwks.json`)),
      },
    });
    const proofs = createNativeWorkflowProofPorts({ database: proofPool });
    const referenceKeys = { current: 1, keys: new Map([[1, randomBytes(32)]]) };
    const bindings = modules.createNativeAccountBindings({
      pool: kernel,
      access,
      actions,
      routeKey: randomBytes(32),
      referenceKeys,
      auth: () => host.service,
      proofs: {
        workflow: proofs,
        provisioning: createProvisioningEvidenceVerifier({ database: proofPool }),
        barriers: createBarrierProofVerifier({ database: proofPool }),
      },
    });
    const approvals = modules.createWorkflowApprovals({
      pool: kernel,
      access,
      actions,
      referenceKeys,
      creationBinding: proofs.creationBinding,
    });
    const context = bindings.accountManagementReads.context;
    const deliveries: { accountId: string; token: string }[] = [];
    const key = {
      ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)),
      kid: 'native-erasure',
      alg: 'ES256',
    };
    phase = 'Auth host construction';
    const secret = randomBytes(48).toString('hex');
    const stagingKey = randomBytes(32);
    // DBOS recovers this replica's pending maintenance under the same executor.
    const executorId = `erasure-${randomUUID()}`;
    const createHost = () =>
      createAuthHost({
        database: pool,
        systemDatabasePool: pool,
        issuer: selectedIssuer,
        audience: 'https://native-erasure.api.test',
        secret,
        signing: { activeKid: key.kid, privateKeys: [key] },
        trustedAccess: bindings.trustedAccess,
        access: bindings.workflowPorts,
        accountOperations: bindings.accountOperations,
        accountManagementReads: bindings.accountManagementReads,
        recoveryDelivery: {
          async deliver(message) {
            deliveries.push(message);
          },
        },
        ...(options.turnstile ? { turnstile: options.turnstile } : {}),
        stagingKey,
        executorId,
        maintenanceSchedule: '* * * * * *',
      });
    const ownHost = (generation: typeof host) => resources.own('Auth workflow host', () => generation.stop());
    host = await createHost();
    let hostRelease = ownHost(host);
    phase = 'Auth host startup';
    await (options.startHost ? options.startHost(host) : host.start());
    phase = 'Auth fixture client setup';
    await host.service.internal.registerClient({ clientId: 'erasure-web', firstParty: true, scopes });
    const call = (path: string, body: unknown, cookie = '') =>
      host.handler(
        new Request(`${selectedIssuer}${path}`, {
          method: 'POST',
          headers: { origin: selectedIssuer, 'content-type': 'application/json', cookie },
          body: JSON.stringify(body),
        }),
      );
    return {
      fixture,
      get pool() {
        return pool;
      },
      kernel,
      get host() {
        return host;
      },
      async restart(beforeStart?: (replacement: typeof host) => void) {
        if (!options.restartable) throw new Error('Restart requires independent fixture proof bindings');
        await hostRelease.release();
        pool = await openPool();
        poolRelease = ownNativePool(pool, resources, 'Auth pool');
        host = await createHost();
        hostRelease = ownHost(host);
        beforeStart?.(host);
        await host.start();
      },
      key,
      bindings,
      access,
      bootstrapGovernance: (accountId: string) => modules.bootstrapGovernance(kernel, accountId),
      approvals,
      deliveries,
      context,
      call,
      async login(
        person: Pick<Person, 'accountId' | 'email'>,
        clientId = 'erasure-web',
        requested = scopes,
        secret = password,
      ): Promise<Person> {
        const response = await call('/signin', {
          email: person.email,
          password: secret,
          client_id: clientId,
          scope: requested,
        });
        expect(response.status).toBe(200);
        const cookie = response.headers
          .getSetCookie()
          .map((value) => value.split(';')[0])
          .join('; ');
        const token = await call('/token', {}, cookie);
        expect(token.status).toBe(200);
        return { ...person, cookie, bearer: ((await token.json()) as { access_token: string }).access_token };
      },
      /** Controlled old-image fixture with independently surviving native Auth
       * progress and the actual Access producer. This implements no production
       * backup verification or physical receiving installation. */
      restoredGeneration(database: Pool, generation: string): AuthRestoredGeneration {
        const inventory: AuthRestoreInventory = {
          generation,
          databaseIdentity: 'isolated-native-auth-fixture',
          inventoryEntry: generation,
          inventoryVersion: 'one',
          sourceCluster: 'native-fixture-cluster',
          sourceTimeline: 'native-fixture-timeline',
          sourceLineage: 'independent-current-access',
          capturePoint: 'before-confirmations',
          committedNativeTail: 'surviving-native-auth-database',
        };
        const recovered = new Map<string, AuthRestoreNativeProgress>();
        return {
          kind: 'RESTORED',
          generation,
          obligations: modules.createAuthBindings({ pool: kernel }),
          receiving: bindings.trustedAccess,
          live: (receiver) => modules.createAuthBindings({ pool: kernel, authErasureLiveReceiver: receiver }),
          databaseOwner: {
            async verifyRestoredDatabase(input) {
              expect(input.database).toBe(database);
              expect(input.generation).toBe(generation);
              expect(database.idleCount).toBe(database.totalCount);
              return inventory;
            },
            async recoverCommittedNativeProgress({ accountId }) {
              expect(database.idleCount).toBe(database.totalCount);
              if (recovered.has(accountId)) return recovered.get(accountId)!;
              const row = (await pool.query('SELECT * FROM auth_erasure WHERE account_id=$1', [accountId])).rows[0];
              if (!row) return { pending: 'original-progress-unavailable' };
              const progress: AuthRestoreNativeProgress = {
                source: {
                  accountId,
                  route: modules.routeOf(accountId)!,
                  version: row.kernel_version,
                  at: row.kernel_at,
                },
                originalNativeId: row.id,
                checkpoint: inventory.committedNativeTail,
                floor: row.barrier,
                acceptedAt: row.accepted_at.toISOString(),
                applicable: row.applicable,
                userDeletion: row.user_deleted_at
                  ? {
                      state: 'established',
                      deletedAt: row.user_deleted_at.toISOString(),
                      consentDueAt: row.consent_due_at.toISOString(),
                      consentCompletedAt: row.consent_completed_at?.toISOString() ?? null,
                    }
                  : { state: 'never-established' },
                consumer: row.source_accepted_at
                  ? {
                      state: 'accepted',
                      workflowId: row.source_workflow_id,
                      continuationId: row.source_continuation_id,
                      receiptId: row.source_receipt_id,
                      acceptedAt: row.source_accepted_at.toISOString(),
                      dischargedAt: row.source_discharged_at?.toISOString() ?? null,
                      publishedAt: row.source_published_at?.toISOString() ?? null,
                    }
                  : { state: 'pending' },
              };
              recovered.set(accountId, progress);
              return progress;
            },
          },
        };
      },
      routeOf: modules.routeOf,
      async person(name: string): Promise<Person> {
        const id = randomUUID();
        const requestKey = `${name}-${id}`;
        const email = `${requestKey}@native-erasure.test`;
        const { accountId } = await host.workflows.register({
          key: requestKey,
          handle: `native_${id.replaceAll('-', '')}`,
          email,
          password,
        });
        const response = await call('/signin', { email, password, client_id: 'erasure-web', scope: scopes });
        expect(response.status).toBe(200);
        const cookie = response.headers
          .getSetCookie()
          .map((value) => value.split(';')[0])
          .join('; ');
        const token = await call('/token', {}, cookie);
        expect(token.status).toBe(200);
        return { accountId, email, cookie, bearer: ((await token.json()) as { access_token: string }).access_token };
      },
      async delete(person: Person, key = randomUUID()) {
        const operation = { kind: 'delete', accountId: person.accountId };
        const approval = await call('/account-operations/approve', { operationKey: key, operation }, person.cookie);
        expect(approval.status).toBe(200);
        const { reference } = (await approval.json()) as { reference: string };
        const handle = (
          await kernel.query<{ handle: string | null }>(
            'SELECT handle FROM access.account WHERE route=$1 AND account_id=$2',
            [modules.routeOf(person.accountId), person.accountId],
          )
        ).rows[0]?.handle;
        return call(
          '/account-operations/execute',
          { operationKey: key, operation, reference, ...(handle ? { confirmation: handle } : {}) },
          person.cookie,
        );
      },
      async close(options: { keepPool?: boolean } = {}) {
        if (options.keepPool) {
          hostRelease.skip();
          poolRelease.skip();
          resources.own('Auth workflows with retained pool', () => host.workflows.close());
        }
        await resources.close();
      },
    };
  } catch (cause) {
    try {
      await resources.close({ phase, cause });
    } catch (error) {
      throw error;
    }
    throw new NativeFixtureLifecycleError(phase, cause);
  }
}

/** Execute the registered retention workflow with an explicit foreground identity.
 * Polling uses the uncaptured assertion pool; the SDK result is read exactly once.
 * The host's own workflow and step SQL remain in the original growth context.
 */
export async function runNativeRetentionTick(admin: Pool, id: string): Promise<void> {
  const { DBOS } = await import('@dbos-inc/dbos-sdk');
  const { WORKFLOW_RETENTION_SCHEDULE } = await import('../../src/retention.ts');
  const schedule = (await DBOS.getSchedule(WORKFLOW_RETENTION_SCHEDULE))!;
  const handle = await DBOS.enqueueWorkflowWithOptions(
    { workflowName: schedule.workflowName, queueName: schedule.queueName!, workflowID: id },
    new Date(0),
    schedule.context,
  );
  for (;;) {
    const status = (await admin.query('SELECT status FROM auth_dbos.workflow_status WHERE workflow_uuid=$1', [id]))
      .rows[0]?.status;
    if (['SUCCESS', 'ERROR', 'CANCELLED', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED'].includes(status)) break;
    await Bun.sleep(10);
  }
  await handle.getResult();
}

/** Lose the caller's readiness write after a genuine registration committed its return.
 * Recovery must read that actual SDK result; no ready bit or commitment is fabricated.
 */
export async function unconsumedRegistration(f: Awaited<ReturnType<typeof nativeFixture>>, key: string) {
  let interrupted = false;
  const restore = failNativeQueries(f.pool, (sql) => {
    if (interrupted || !sql.includes('UPDATE auth_copy_work SET ready=true')) return false;
    interrupted = true;
    return true;
  });
  try {
    await expect(
      f.host.workflows.register({
        key,
        handle: `retained_${randomUUID().replaceAll('-', '')}`,
        email: `${key}@retention.test`,
        password,
      }),
    ).rejects.toThrow('Injected native consumer interruption');
  } finally {
    restore();
  }
  expect(interrupted).toBe(true);
  const work = (
    await f.pool.query<{ workflow_id: string; ready: boolean; result_finished_at: Date }>(
      `SELECT w.workflow_id,w.ready,w.result_finished_at FROM auth_copy_work w
     JOIN auth_registration_stage s ON s.registration_id=w.source_key WHERE s.request_key=$1`,
      [key],
    )
  ).rows[0]!;
  expect(work).toMatchObject({ ready: false, result_finished_at: expect.any(Date) });
  return work.workflow_id;
}

/** Produce an actual versioned request and its native terminal consumer through HTTP. */
export async function consumedRetentionRequest(f: Awaited<ReturnType<typeof nativeFixture>>, key: string) {
  const person = await f.person(key);
  const operation = { kind: 'revoke', accountId: person.accountId };
  const approval = await f.call('/account-operations/approve', { operationKey: key, operation }, person.cookie);
  expect(approval.status).toBe(200);
  const { reference } = (await approval.json()) as { reference: string };
  const response = await f.call(
    '/account-operations/execute',
    { operationKey: key, operation, reference },
    person.cookie,
  );
  expect(response.status).toBe(200);
  const rows = (
    await f.pool.query<{ workflow_id: string; name: string }>(
      `SELECT DISTINCT w.workflow_id,w.name FROM auth_copy_work w JOIN auth_copy_role r USING(workflow_id)
     WHERE r.account_id=$1 AND w.name IN ('accounts.registration','accounts.operation')`,
      [person.accountId],
    )
  ).rows;
  const request = rows.find((row) => row.name === 'accounts.operation')!.workflow_id;
  expect(
    (
      await f.pool.query(
        'SELECT request_party_version,request_context_version,terminal_at FROM auth_workflow_request WHERE workflow_id=$1',
        [request],
      )
    ).rows[0],
  ).toMatchObject({ request_party_version: 1, request_context_version: 1, terminal_at: expect.any(Date) });
  return { request, copies: rows.map((row) => row.workflow_id) };
}
