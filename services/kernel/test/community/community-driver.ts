import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { parseItem } from 'structured-headers';
import type {
  Account,
  Command,
  CommunityDriver,
  CommunityGrowth,
  Fixture,
  Subject,
} from '../../../../specs/community-driver.ts';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import fence from '../../src/command/fence.sql';
import noEffectFence from '../../src/command/no-effect-fence.sql';
import readReceipt from '../../src/command/read-receipt.sql';
import { nativeReceiptKeyCandidates } from '../../src/command/receipt-key.ts';
import { refreshBoardRankBatch } from '../../src/content/board-rank.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { createCurrentConsentReader } from '../../../auth/src/current-consent.ts';
import type { QueryResultRow } from 'pg';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createKernel, type Kernel } from '../../src/http/kernel.ts';
import { IDEMPOTENCY_HEADER } from '../../src/http/request.ts';
import { requireFollowCountHealth } from '../../src/library/adapters/follow-count-health.ts';
import { FollowCountUnavailableError } from '../../src/library/contract/index.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import type { WorkClient } from '../../src/work/client.ts';
import { createNativeLibraryWorkClient } from '../library/support/native-library-fixture-binding.ts';
import { erasureRelayCut, pendingSemanticErasure } from './support/erasure-settlement.ts';
import { communityFollowCountsReady, prepareCommunityFollowCounts } from './support/follow-count-readiness.ts';
import {
  contentGovernanceCredential,
  createContentSystemWithOrdinaryScopes,
  type ContentCredential,
  type ContentSystem,
  type ContentSystemOptions,
} from '../content/support/system.ts';
import { observeSql, type SqlExecution, type SqlObserver } from '../content/support/sql-observer.ts';
import { assertSetupResponse } from '../content/support/setup-response.ts';
import { discussionThreadsPath } from '../content/support/discussion-place-seed.ts';
import { openGrowthDatabase, seed, type GrowthDatabase, type Population } from '../support/growth.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../support/test-kernel.ts';
import { configureTestReceiptKeys, testReceiptKeys } from '../support/receipt-keys.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { productionActions } from '../support/production-actions.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';
import { startConsentServer } from './membership-fixture.ts';
import {
  REALM_MEMBERSHIP_RECONCILIATION_WORKFLOW_NAME,
  type RealmMembershipReconciliationInput,
  type RealmMembershipReconciliationResult,
} from '../../src/access/realm-membership-transition-legacy.ts';

const AUDIENCE = 'https://content.test';

type JsonObject = Record<string, unknown>;

function accountOf(credential: ContentCredential): Account {
  return { id: credential.actor.accountId, bearer: credential.bearer };
}

function workerStream(stream: ReadableStream<Uint8Array> | number | undefined): ReadableStream<Uint8Array> {
  if (typeof stream === 'number' || stream === undefined) throw new Error('Kernel worker pipes are not readable');
  return stream;
}

const workerIdentities = new WeakMap<ContentSystem, string>();
async function startWorker(
  system: ContentSystem,
  phase: 'initial' | 'restart',
  search?: { url: string; prefix: string },
  databaseUrl = system.database.pool.options.connectionString,
): Promise<{
  child: Bun.Subprocess;
  failure(): string | undefined;
  output(): string;
  stopped(): boolean;
  stop(): Promise<void>;
}> {
  const executorId = workerIdentities.get(system) ?? `community-${crypto.randomUUID()}`;
  workerIdentities.set(system, executorId);
  if (!databaseUrl) throw new Error('Content fixture database URL is missing');
  const routeKey = Buffer.from(system.routeKey).toString('base64url');
  const sessionKeys = [...system.tokenKeys.keys]
    .map(([id, value]) => `${id}:${Buffer.from(value).toString('base64url')}`)
    .join(',');
  // Auth's current consent over HTTPS from this process: the worker restores initiators from it.
  const consentReader = createCurrentConsentReader({ database: system.database.authPool });
  const consent = await startConsentServer(
    async (input) => (await consentReader.readCurrentConsent(input))?.scopes ?? null,
  );
  const options = {
    cwd: resolve(import.meta.dir, '../..'),
    env: workerTestEnv({
      ...process.env,
      DATABASE_URL: databaseUrl,
      KERNEL_ROUTE_KEY: routeKey,
      KERNEL_SESSION_KEYS: sessionKeys,
      KERNEL_EXECUTOR_ID: executorId,
      KERNEL_WORKER_POOL_SIZE: search ? undefined : '6',
      KERNEL_RATING_COUNTER_SECRET: Buffer.alloc(32, 43).toString('base64url'),
      AUTH_ISSUER: 'https://community-worker.auth.test',
      AUTH_AUDIENCE: AUDIENCE,
      AUTH_JWKS_URL: 'https://community-worker.auth.test/.well-known/jwks.json',
      STRIPE_SECRET_KEY: 'sk_test_community_outcomes',
      STRIPE_MANAGED_PAYMENTS: 'false',
      CHECKOUT_SUCCESS_URL: 'https://web.example.test/success',
      CHECKOUT_CANCEL_URL: 'https://web.example.test/cancel',
      CONTENT_R2_ENDPOINT: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`,
      CONTENT_R2_BUCKET: 'content-media',
      CONTENT_R2_ACCESS_KEY_ID: 'private-access-id',
      CONTENT_R2_SECRET_ACCESS_KEY: 'private-secret',
      CONTENT_SOURCE_HOSTS: 'images.example.org',
      ...consent.env,
      OPENSEARCH_URL: search?.url ?? '',
      ...(search && { KERNEL_SEARCH_PREFIX: search.prefix, KERNEL_SEARCH_PRIMARY_SHARDS: '1' }),
    }),
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  } as const;
  let child: Bun.Subprocess;
  try {
    child = Bun.spawn(['bun', 'src/worker.ts'], options);
  } catch (error) {
    await consent.close();
    throw error;
  }
  let output = '';
  let workerFailure: string | undefined;
  const pump = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder();
    for await (const chunk of stream) {
      output += decoder.decode(chunk, { stream: true });
      workerFailure ??= output.match(/Relay (?:effects|semantic_links) stopped[^\n]*/)?.[0];
    }
    output += decoder.decode();
  };
  const diagnostics = Promise.all([pump(workerStream(child.stdout)), pump(workerStream(child.stderr))]);
  const shutdown = () =>
    closeDatabaseResources(
      async () => {
        if (child.exitCode === null) child.kill();
        await child.exited;
      },
      () => diagnostics,
      () => consent.close(),
    );
  const deadline = Date.now() + 90_000;
  try {
    for (;;) {
      if (child.exitCode !== null) throw new Error(`Kernel worker exited ${child.exitCode}`);
      const ready = output.includes('Worker ready');
      if (Date.now() >= deadline)
        throw new Error(ready ? 'Private follow counts did not become ready' : 'Kernel worker did not become ready');
      if (ready && (phase === 'restart' || (await communityFollowCountsReady(system.database.pool, deadline)))) break;
      await Bun.sleep(20);
    }
  } catch (error) {
    await shutdown();
    throw new Error(search ? 'Product worker startup failed' : `Community worker startup failed: ${output}`, {
      cause: error,
    });
  }
  let stopping: Promise<void> | undefined;
  let stopped = false;
  return {
    child,
    failure: () => workerFailure,
    output: () => output,
    stopped: () => stopped,
    stop: () =>
      (stopping ??= (async () => {
        await shutdown();
        stopped = true;
      })()),
  };
}

let driverCount = 0;

function parsedKey(value: string): string {
  const [parsed] = parseItem(value);
  if (typeof parsed !== 'string') throw new TypeError('Community command key must be a structured field string');
  return parsed;
}

function responseDigest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function fixtureError(label: string, response: Response): Promise<never> {
  return response
    .clone()
    .text()
    .then((body) => {
      throw new Error(`${label} failed (${response.status}): ${body}`);
    });
}

/** What every test of one file shares: one system, one worker and one SQL observer. */
type SharedCommunity = {
  system: ContentSystem;
  kernel: Kernel;
  worker: Awaited<ReturnType<typeof startWorker>>;
  work: WorkClient;
  observer: SqlObserver;
  provisioned: { fixture: Fixture; governance: Account } | undefined;
  /** `contextId:accountId` pairs already granted the Context moderator role. */
  contextModerators: Set<string>;
  /** Latest scheduled rank refresh time shared by every driver in this file. */
  previousRankRefreshAt: Date | undefined;
  /** A suspension or a frozen population requires a fresh base for the next driver. */
  retired: boolean;
  template?: Awaited<ReturnType<typeof openIsolatedDatabase>>;
  clientsClosing?: Promise<void>;
  closing: Promise<void> | undefined;
};

let shared: SharedCommunity | undefined;

/** Await one actually returned native operation, including an expected failure.
 * Other operations in this world's history keep their original durable status. */
export async function waitCommunityWorkflow(workflowId: string): Promise<unknown> {
  if (!shared) throw new Error('Community driver is not open');
  return shared.work.retrieveWorkflow(workflowId).getResult({ pollingIntervalMs: 10 });
}

/** Deployment coordinator entry through the normally registered Accounts host. */
export async function reconcileCommunityMembership(
  input: RealmMembershipReconciliationInput,
): Promise<RealmMembershipReconciliationResult> {
  if (!shared) throw new Error('Community driver is not open');
  const handle = await shared.work.enqueue<
    (input: RealmMembershipReconciliationInput) => Promise<RealmMembershipReconciliationResult>
  >(
    {
      queueName: 'workflows',
      workflowName: REALM_MEMBERSHIP_RECONCILIATION_WORKFLOW_NAME,
      workflowID: crypto.randomUUID(),
    },
    input,
  );
  const result = await handle.getResult({ pollingIntervalMs: 10 });
  if (!result) throw new Error('Native reconciliation result is missing');
  return result;
}

/** Pause this file's worker without changing its HTTP application or database. */
export const worker = {
  /** Test-local process death, scoped to this fixture's own child only. */
  async crash(): Promise<void> {
    if (!shared) throw new Error('Community driver is not open');
    shared.worker.child.kill('SIGKILL');
    await shared.worker.stop();
  },
  async stop(): Promise<void> {
    if (!shared) throw new Error('Community driver is not open');
    await shared.worker.stop();
  },
};

/** Resume native workflows, preserving the worker handle held by existing drivers. */
export async function restartWorker(): Promise<void> {
  if (!shared) throw new Error('Community driver is not open');
  if (!shared.worker.stopped()) throw new Error('Community worker is still running');
  Object.assign(shared.worker, await startWorker(shared.system, 'restart'));
}

/**
 * Clone the settled population once. Auth can still consult the original Kernel
 * accounts on later sign-ins, while every arm copies the same sealed database.
 * closeCommunityDrivers releases the template and both original databases.
 */
export async function freezeCommunityTemplate() {
  if (!shared || shared.retired) throw new Error('Community driver is not available for cloning');
  const base = shared;
  const { pool, admin } = base.system.database;
  const address = pool.options.connectionString;
  if (!address) throw new Error('Content fixture database URL is missing');
  const source = new URL(address);
  base.retired = true;

  await closeCommunityClients(base);

  // Auth's trusted Access reader retains this Pool. Retire idle sockets without
  // ending the pool, and wait for PostgreSQL to finish closing the last client.
  const database = decodeURIComponent(source.pathname.slice(1));
  const deadline = Date.now() + 10_000;
  for (;;) {
    for (let idle = pool.idleCount; idle > 0; idle--) {
      const client = await pool.connect();
      client.release(true);
    }
    const connections = await admin.query(
      "SELECT 1 FROM pg_stat_activity WHERE datname = $1 AND backend_type = 'client backend' LIMIT 1",
      [database],
    );
    if (!connections.rowCount) break;
    if (Date.now() >= deadline) throw new Error('Community template still has connected clients');
    await Bun.sleep(50);
  }
  base.template = await openIsolatedDatabase(source, { templateOnly: true });
  return {
    source: new URL(base.template.url),
    startWorker: (databaseUrl: string, search: { url: string; prefix: string }) =>
      startWorker(base.system, 'restart', search, databaseUrl),
  };
}

async function buildShared(
  databaseUrl = process.env.DATABASE_URL,
  authPoolFactory?: ContentSystemOptions['authPoolFactory'],
  sharedSubject = false,
  atlas = false,
): Promise<SharedCommunity> {
  if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
  // Durable operations preserve the exact authenticated scope ceiling. Request
  // this fixture's product scopes through Auth rather than every unrelated action
  // mounted on Kernel. Parent fixture grants install as trusted rows; gate:any
  // stays on the token because platform.governance expands to that covering action.
  const ordinaryScopes = [
    ...new Set([
      'access:grant',
      'gate:any',
      'realm:create',
      'subject:create',
      'account:suspend',
      'account:manage',
      'viewer_actions:read',
      ...(atlas ? ['atlas:read', 'atlas:write'] : []),
      ...(sharedSubject ? ['feed_item:list', 'progress_session:list', 'progress_session:update'] : []),
      ...[...productionActions().keys()].filter((action) =>
        /^(account|access|realm|board|thread|post|subject|context|definitions|statement|document|copy|moderation|exposure|report|rating|follow|reaction|openapi):/.test(
          action,
        ),
      ),
    ]),
  ];
  const system = await createContentSystemWithOrdinaryScopes(
    { databaseUrl, ...(authPoolFactory === undefined ? {} : { authPoolFactory }) },
    ordinaryScopes,
  );
  let worker: Awaited<ReturnType<typeof startWorker>> | undefined;
  let work: WorkClient | undefined;
  let observer: SqlObserver | undefined;
  try {
    work = await createNativeLibraryWorkClient(system.database.pool);
    const kernel = createKernel({
      requestDeadlineMs: TEST_REQUEST_DEADLINE_MS,
      pool: system.database.pool,
      routeKey: system.routeKey,
      tokens: system.tokenKeys,
      receiptKeys: testReceiptKeys(),
      content: { cursorNow: () => Date.now() },
      access: system.access,
      workClient: work,
      writeRate: createWriteRateLimiter({
        secret: crypto.randomUUID() + crypto.randomUUID(),
        // The tests of a file share one set of accounts, so none of them may spend another's budget.
        overrides: JSON.stringify(
          Object.fromEntries(
            ['anonymous', 'new-account', 'member', 'trusted', 'service'].map((name) => [
              name,
              { write: { maximum: 1_000_000, seconds: 86_400 } },
            ]),
          ),
        ),
      }),
      ratePeer: () => '127.0.0.1',
    });
    await prepareCommunityFollowCounts({ pool: system.database.pool, client: work });
    worker = await startWorker(system, 'initial');
    observer = observeSql(system.database.pool);
    return {
      system,
      kernel,
      worker,
      work,
      observer,
      provisioned: undefined,
      contextModerators: new Set(),
      previousRankRefreshAt: undefined,
      retired: false,
      closing: undefined,
    };
  } catch (error) {
    const errors: unknown[] = [error];
    for (const release of [() => observer?.close(), () => work?.close(), () => worker?.stop(), () => system.close()]) {
      try {
        await release();
      } catch (cleanup) {
        errors.push(cleanup);
      }
    }
    if (errors.length > 1) throw new AggregateError(errors, 'Community driver construction failed');
    throw error;
  }
}

function closeCommunityClients(base: SharedCommunity) {
  return (base.clientsClosing ??= closeDatabaseResources(
    () => base.observer.close(),
    () => base.worker.stop(),
    () => base.work.close(),
  ));
}

/** Even a failed client drain must release every owned database. */
function closeShared(base: SharedCommunity): Promise<void> {
  if (shared === base) shared = undefined;
  return (base.closing ??= closeDatabaseResources(
    () => closeCommunityClients(base),
    () => base.template?.close(),
    () => base.system.close(),
  ));
}

/** A test file builds its system and worker once; each test gets its own driver state over them. */
export async function createCommunityDriver(
  options: {
    databaseUrl?: string;
    settleTimeoutMs?: number;
    /** Only the Community erasure companion expects independent, unresolved Semantic custody. */
    erasureRequests?: ReadonlyMap<string, string>;
    authPoolFactory?: ContentSystemOptions['authPoolFactory'];
    /** Request Following and progress consent in a shared Subject session. Access and exposure are independent. */
    sharedSubject?: boolean;
    atlas?: boolean;
  } = {},
): Promise<CommunityDriver> {
  if (shared?.retired) await closeShared(shared);
  const base = (shared ??= await buildShared(
    options.databaseUrl,
    options.authPoolFactory,
    options.sharedSubject,
    options.atlas,
  ));
  if (
    base.system.auth.ordinaryScopes.includes('progress_session:list') !== Boolean(options.sharedSubject) ||
    base.system.auth.ordinaryScopes.includes('atlas:read') !== Boolean(options.atlas)
  )
    throw new Error('Close the current Community driver before changing the registered client scopes');
  return bindDriver(base, options.settleTimeoutMs ?? 30_000, options.erasureRequests);
}

/** Ends the system and worker the file's drivers share. Call it once when the file is done. */
export async function closeCommunityDrivers(): Promise<void> {
  if (shared) await closeShared(shared);
}

/** Shared native composition for companion fixtures that need Auth-issued accounts and instrumented reads. */
export function communityFixtureRuntime(): Pick<SharedCommunity, 'system' | 'kernel' | 'observer'> {
  if (!shared) throw new Error('Community driver is not open');
  return { system: shared.system, kernel: shared.kernel, observer: shared.observer };
}

/** Native worker diagnostics for a companion fixture's failed durable operation. */
export function communityWorkerOutput(): string {
  return shared?.worker.output() ?? '';
}

/** Read the isolated fixture database from a companion integration test. */
export async function queryCommunityDatabase<T extends QueryResultRow>(
  statement: string,
  values?: unknown[],
): Promise<T[]> {
  if (!shared) throw new Error('Community driver is not open');
  return (await shared.system.database.pool.query<T>(statement, values)).rows;
}

function bindDriver(
  base: SharedCommunity,
  settleTimeoutMs: number,
  erasureRequests?: ReadonlyMap<string, string>,
): CommunityDriver {
  const { system, kernel, worker, work, observer } = base;
  const pending = new Set<string>();
  let fixture: Fixture | undefined;
  let governanceAccount: Account | undefined;
  let trace: readonly SqlExecution[] = [];
  let serial = 0;
  let growthKernel: Kernel | undefined;
  let growthDatabase: GrowthDatabase | undefined;
  const nextKey = () => JSON.stringify(`driver-${++serial}-${crypto.randomUUID()}`);
  // The spec numbers its keys from one in every test, but the tests share one database: a key
  // is scoped to its driver so one test never replays another's receipt.
  const scope = `t${++driverCount}`;
  const scopedKey = (key: string) => JSON.stringify(`${scope}-${parsedKey(key)}`);

  async function request(command: Command, setup = false): Promise<Response> {
    const mark = observer.records.length;
    const headers = new Headers();
    if (command.actor) headers.set('authorization', `Bearer ${command.actor.bearer}`);
    if (command.key !== undefined) headers.set(IDEMPOTENCY_HEADER, scopedKey(command.key));
    else if (setup && !['GET', 'HEAD'].includes(command.method)) {
      headers.set(IDEMPOTENCY_HEADER, JSON.stringify(crypto.randomUUID()));
    }
    if (command.ifMatch !== undefined) headers.set('if-match', command.ifMatch);
    const init: RequestInit = { method: command.method, headers };
    if (command.body !== undefined) {
      headers.set('content-type', 'application/json');
      init.body = JSON.stringify(command.body);
    }
    const input = new Request(`${AUDIENCE}${command.path}`, init);
    const response = await (growthKernel ?? kernel).handle(input);
    if (setup) await assertSetupResponse(response, input);
    trace = observer.records.slice(mark);
    const body = (await response
      .clone()
      .json()
      .catch(() => null)) as JsonObject | null;
    const direct = body?.workflowId;
    const nested =
      body?.ban && typeof body.ban === 'object' ? (body.ban as Record<string, unknown>).workflowId : undefined;
    if (typeof direct === 'string') pending.add(direct);
    if (typeof nested === 'string') pending.add(nested);
    return response;
  }

  async function checked(
    label: string,
    command: Command,
    statuses: readonly number[] = [200, 201, 202, 204],
  ): Promise<Response> {
    const response = await request(command, true);
    if (!statuses.includes(response.status)) return fixtureError(label, response);
    return response;
  }

  async function settle(): Promise<void> {
    if (worker.failure()) throw new Error(`Production community worker failed: ${worker.failure()}`);
    const result = async (id: string) => {
      try {
        await work.retrieveWorkflow(id).getResult({ pollingIntervalMs: 10 });
      } catch (cause) {
        throw new Error(`Production community workflow ${id} failed:\n${worker.output()}`, { cause });
      }
    };
    for (const id of pending) await result(id);
    pending.clear();
    const deadline = Date.now() + settleTimeoutMs;
    const cut = erasureRequests?.size ? await erasureRelayCut(system.database.pool, erasureRequests) : undefined;
    for (;;) {
      if (worker.failure()) throw new Error(`Production community worker failed: ${worker.failure()}`);
      // Check relay progress first so a just-enqueued effect is visible to the workflow scan.
      const behind = await system.database.pool.query(`
        SELECT partition.partition_no, partition.position, consumers.name, checkpoint.position AS checkpoint
          FROM core.partition AS partition
          CROSS JOIN (VALUES ('effects'::text), ('semantic_links'::text)) AS consumers(name)
          LEFT JOIN core.consumer_checkpoint AS checkpoint
            ON checkpoint.partition_no = partition.partition_no AND checkpoint.consumer = consumers.name
         WHERE partition.position > COALESCE(checkpoint.position, 0)
         LIMIT 1`);
      // Periodic maintenance can enqueue its next sweep before the previous one finishes.
      // Its direct sweep children have no queue. Keep terminal failures and all requested operations visible.
      // A long native cleanup can retain thousands of completed steps. Keep
      // those rows out of the scan limit without hiding failures or parked work.
      const workList = await work.listWorkflows({
        limit: 10_000,
        ...(erasureRequests?.size && {
          status: ['PENDING', 'ENQUEUED', 'ERROR', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED', 'CANCELLED', 'SUSPENDED'],
        }),
      });
      const workflows = workList.filter((row) => {
        if (row.status === 'SUCCESS' || row.status === 'DELAYED') return false;
        const maintenance = row.queueName === 'maintenance' || row.workflowName === 'library.followCountSweepBatch';
        return !maintenance || (row.status !== 'PENDING' && row.status !== 'ENQUEUED');
      });
      let busy = false;
      const owners: string[] = [];
      for (const workflow of workflows) {
        const hold = erasureRequests?.size
          ? await pendingSemanticErasure(system.database.pool, erasureRequests, workflow)
          : undefined;
        if (hold === 'local-cleanup' || hold === 'pending-shared-custody') {
          owners.push(workflow.workflowID);
          continue;
        }
        busy = true;
        if (hold !== 'waiting') await result(workflow.workflowID);
      }
      if (!busy && (!behind.rowCount || (cut && (await cut(owners))))) return;
      if (Date.now() >= deadline)
        throw new Error(
          `Production community worker did not settle: ${JSON.stringify({ behind: behind.rows, workflows, exitCode: worker.child.exitCode })}`,
        );
      await Bun.sleep(10);
    }
  }

  async function createSubject(actor: Account, body: unknown): Promise<Subject> {
    const response = await checked('Fixture subject creation', {
      actor,
      method: 'POST',
      path: '/v1/subjects',
      key: nextKey(),
      body,
    });
    return ((await response.clone().json()) as { subject: Subject }).subject;
  }

  async function wipeCommunity(pool: { query: (text: string) => Promise<unknown> }) {
    // Keep the reset atomic. The Realm FK cascades TRUNCATE to the two Global policies,
    // and the inverse table also contains organization memberships.
    await pool.query(`
      CREATE TEMP TABLE growth_global_policies ON COMMIT DROP AS
        SELECT * FROM content.publication_policy WHERE realm_id IS NULL;
      CREATE TEMP TABLE growth_other_memberships ON COMMIT DROP AS
        SELECT * FROM access.membership_inverse WHERE kind <> 'realm';
      CREATE TEMP TABLE growth_resources ON COMMIT DROP AS
        SELECT route, realm_id AS resource_id FROM community.realm
        UNION ALL SELECT route, board_id FROM content.publication_policy WHERE realm_id IS NOT NULL
        UNION ALL SELECT route, thread_id FROM content.thread
        UNION ALL SELECT route, post_id FROM content.post;

      DELETE FROM access.resource_role_grant g USING growth_resources r
        WHERE (g.route, g.resource_id) = (r.route, r.resource_id);
      DELETE FROM access.resource_grant g USING growth_resources r
        WHERE (g.route, g.resource_id) = (r.route, r.resource_id);
      DELETE FROM access.resource_denial d USING growth_resources r
        WHERE (d.route, d.resource_id) = (r.route, r.resource_id);
      DELETE FROM access.resource_initialization i USING growth_resources r
        WHERE (i.route, i.resource_id) = (r.route, r.resource_id);

      -- The membership count guard requires covered row removals before clearing its controls.
      DELETE FROM community.realm_member;
      TRUNCATE community.realm_ban, community.realm_member_terminal, community.realm_membership_proof,
        community.realm_member_count, community.realm_revision, community.realm,
        content.reaction_total, content.publication_policy_thread, content.revision, content.post,
        content.thread, content.publication_policy, access.membership_inverse CASCADE;
      INSERT INTO content.publication_policy SELECT * FROM growth_global_policies;
      INSERT INTO access.membership_inverse SELECT * FROM growth_other_memberships;
    `);
  }

  const driver: CommunityDriver = {
    async close() {
      // The growth fixture owns its own pool; the shared base outlives the test unless a suspension retired it.
      try {
        if (growthDatabase) await growthDatabase.close();
      } finally {
        growthDatabase = undefined;
        growthKernel = undefined;
        if (base.retired) await closeShared(base);
      }
    },
    async provision() {
      if (base.provisioned) {
        governanceAccount = base.provisioned.governance;
        const previous = base.provisioned.fixture;
        const response = await checked('Fixture Context creation', {
          actor: previous.owner,
          method: 'POST',
          path: '/v1/contexts',
          key: nextKey(),
          body: { labels: { en: 'Community outcome Context' } },
        });
        const contextId = ((await response.clone().json()) as { context: { id: string } }).context.id;
        const author = await createSubject(previous.subjectOwner, {
          type: 'schema:Person',
          labels: { en: 'Fixture subject author' },
        });
        const subject = await createSubject(previous.subjectOwner, {
          type: 'schema:Book',
          labels: { en: 'Fixture subject' },
          descriptions: { en: 'A globally owned fixture subject' },
          aliases: { en: ['Fixture book'] },
          statements: {
            'schema:author': [{ property: { id: 'schema:author' }, value: { type: 'value', content: author.id } }],
            'schema:inLanguage': [{ property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'en' } }],
          },
        });
        const candidateId = subject.statements['schema:author']?.[0]?.id;
        if (!candidateId) throw new Error('Fixture subject author candidate is missing');
        fixture = {
          ...previous,
          contextId,
          subject: {
            ...previous.subject,
            id: subject.id,
            authorId: author.id,
            candidateId,
          },
        };
        return fixture;
      }
      // The worker announces startup before its cold Follow sweep finishes. Require the
      // same current health and effects watermark that native publication fanout uses.
      const readyBy = Date.now() + 60_000;
      for (;;) {
        if (worker.failure()) throw new Error(`Production community worker failed: ${worker.failure()}`);
        try {
          await requireFollowCountHealth(system.database.pool, readyBy);
          break;
        } catch (cause) {
          if (!(cause instanceof FollowCountUnavailableError) || Date.now() >= readyBy) throw cause;
          await Bun.sleep(100);
        }
      }
      const owner = accountOf(system.actors.author);
      const member = accountOf(system.actors.other);
      const moderator = accountOf(system.actors.moderator);
      governanceAccount = accountOf(await contentGovernanceCredential(system));
      await checked('Fixture outsider reinstatement', {
        actor: governanceAccount,
        method: 'POST',
        path: `/v1/accounts/${system.actors.suspended.actor.accountId}:reinstate`,
        key: nextKey(),
        body: { reason: 'Active independent community outsider' },
      });
      const outsider = accountOf(
        await system.auth.issue({
          accountId: system.actors.suspended.actor.accountId,
          clientId: system.auth.ordinaryClient.id,
          scopes: system.actors.author.actor.scopes,
        }),
      );
      const subjectOwner = governanceAccount;
      const published = await checked('Fixture definitions publication', {
        actor: governanceAccount,
        method: 'POST',
        path: '/v1/definitions/releases',
        key: nextKey(),
        body: { release: bundledRelease },
      });
      const { digest } = (await published.clone().json()) as { digest: string };
      await checked('Fixture definitions activation', {
        actor: governanceAccount,
        method: 'POST',
        path: `/v1/definitions/releases/${digest}:activate`,
        key: nextKey(),
        body: { expected_head: null },
      });
      await checked('Fixture personal library exposure', {
        actor: governanceAccount,
        method: 'POST',
        path: '/v1/platform/exposure/personal_library:open',
        key: nextKey(),
      });
      await installIdentityGrants(system.database.pool, PLATFORM_RESOURCE.id, owner.id, ['context:create']);
      const contextResponse = await checked('Fixture Context creation', {
        actor: owner,
        method: 'POST',
        path: '/v1/contexts',
        key: nextKey(),
        body: { labels: { en: 'Community outcome Context' } },
      });
      const contextId = ((await contextResponse.clone().json()) as { context: { id: string } }).context.id;
      const author = await createSubject(subjectOwner, {
        type: 'schema:Person',
        labels: { en: 'Fixture subject author' },
      });
      const subject = await createSubject(subjectOwner, {
        type: 'schema:Book',
        labels: { en: 'Fixture subject' },
        descriptions: { en: 'A globally owned fixture subject' },
        aliases: { en: ['Fixture book'] },
        statements: {
          'schema:author': [{ property: { id: 'schema:author' }, value: { type: 'value', content: author.id } }],
          'schema:inLanguage': [{ property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'en' } }],
        },
      });
      const candidateId = subject.statements['schema:author']?.[0]?.id;
      if (!candidateId) throw new Error('Fixture subject author candidate is missing');
      fixture = {
        owner,
        member,
        moderator,
        outsider,
        subjectOwner,
        contextId,
        subject: {
          id: subject.id,
          authorId: author.id,
          candidateId,
          property: 'schema:author',
          fallback: 'schema:inLanguage',
        },
        unknown: { realm: newId(0x7101), thread: newId(0x7103) },
      };
      base.provisioned = { fixture, governance: governanceAccount };
      return fixture;
    },
    request,
    settle,
    async grantModerator(realmId, account) {
      if (!fixture) throw new Error('Community fixture is not provisioned');
      const route = routeOf(realmId);
      if (route === null) throw new TypeError('Realm id is not routed');
      const grant = (resource: { route: number; id: string }, role: string) =>
        request({
          actor: fixture!.owner,
          method: 'POST',
          path: '/v1/roleGrants',
          key: nextKey(),
          body: { resource, subject: { kind: 'account', id: account.id }, role, valid: '(,)' },
        });
      const realmGrant = await grant({ route, id: realmId }, 'community.realm.moderator');
      if (realmGrant.status >= 300) return realmGrant;
      // A Context can serve several Realms, so moderating a Realm never implies authority over its Context.
      const realmRead = await request({
        actor: fixture.owner,
        method: 'GET',
        path: `/v1/realms/${realmId}`,
      });
      if (realmRead.status !== 200) return realmRead;
      const contextId = ((await realmRead.json()) as { realm: { contextId: string | null } }).realm.contextId;
      if (contextId === null) return realmGrant;
      const contextRoute = routeOf(contextId);
      if (contextRoute === null) throw new TypeError('Realm Context id is not routed');
      // The Context is shared by every Realm of the fixture; an identical active role grant is refused as a duplicate.
      const key = `${contextId}:${account.id}`;
      if (base.contextModerators.has(key)) return realmGrant;
      const contextGrant = await grant({ route: contextRoute, id: contextId }, 'semantic.context.moderator');
      if (contextGrant.status < 300) base.contextModerators.add(key);
      return contextGrant;
    },
    async suspend(account) {
      if (!governanceAccount) throw new Error('Community governance credential is missing');
      base.retired = true;
      return request({
        actor: governanceAccount,
        method: 'POST',
        path: `/v1/accounts/${account.id}:suspend`,
        key: nextKey(),
        body: { reason: 'Community outcome suspension' },
      });
    },
    async refreshRanks() {
      await settle();
      const now = await system.database.pool.query<{ now: Date }>('SELECT clock_timestamp() AS now');
      const at = new Date(
        Math.max(now.rows[0]!.now.getTime(), base.previousRankRefreshAt?.getTime() ?? Number.NEGATIVE_INFINITY) +
          10 * 60_000 +
          ++serial,
      );
      base.previousRankRefreshAt = at;
      while ((await refreshBoardRankBatch(system.database.pool, at)) > 0) {}
    },
    async commandEvidence(actor, commandKey) {
      // The driver accepts any command. Discover its possible kinds from this account's
      // committed receipts, independently of whether the last attempt reached receipt lookup.
      const rawKey = parsedKey(scopedKey(commandKey));
      const kinds = await system.database.pool.query<{ command_kind: string }>(
        `SELECT DISTINCT command_kind FROM core.receipt WHERE principal_kind='account' AND principal_id=$1`,
        [actor.id],
      );
      const storedKeys = kinds.rows.flatMap(({ command_kind }) =>
        nativeReceiptKeyCandidates(system.database.pool, command_kind, actor.id, rawKey),
      );
      const receipts = await system.database.pool.query<{
        key: string;
        response: unknown;
        transactionId: string;
      }>(
        `SELECT idempotency_key AS key, response, transaction_id::text AS "transactionId"
           FROM core.receipt
          WHERE principal_kind='account' AND principal_id=$1 AND idempotency_key=ANY($2::text[])
          ORDER BY partition_no, command_kind`,
        [actor.id, storedKeys],
      );
      const transactions = receipts.rows.map((row) => row.transactionId);
      const posts =
        transactions.length === 0
          ? []
          : (
              await system.database.pool.query<{ id: string }>(
                `SELECT post_id::text AS id FROM content.post
                  WHERE recorded_transaction_id = ANY($1::uuid[])
                  ORDER BY post_id`,
                [transactions],
              )
            ).rows.map((row) => row.id);
      const receiptRead = trace.some((record) => record.statement === readReceipt['~standard'].query.text);
      const committed = trace.some(
        ({ statement }) =>
          statement === fence['~standard'].query.text || statement === noEffectFence['~standard'].query.text,
      );
      return {
        posts,
        receipts: receipts.rows.map((row) => ({ key: row.key, responseDigest: responseDigest(row.response) })),
        lastAttempt: {
          authorized: receiptRead,
          receiptRead,
          storedResponseReturned: receiptRead && !committed,
        },
      };
    },
    async growthFixture(): Promise<CommunityGrowth> {
      if (!fixture) throw new Error('Community fixture is not provisioned');
      if (growthDatabase) throw new Error('Community growth fixture is already open');
      // Populations are counted over the whole database, so earlier tests' communities must not be in it.
      await settle();
      await wipeCommunity(system.database.pool);
      const owner = fixture.owner;
      const member = fixture.member;
      const realmResponse = await checked('Growth Realm creation', {
        actor: owner,
        method: 'POST',
        path: '/v1/realms',
        key: nextKey(),
        body: {
          title: 'Growth probe Realm',
          visibility: 'public',
          contextId: fixture.contextId,
        },
      });
      const { realm } = (await realmResponse.clone().json()) as { realm: { realmId: string } };
      const policyId = await readPublicationPolicy(
        system.database.pool,
        { placeId: realm.realmId, kind: 'discussion' },
        Date.now() + TEST_REQUEST_DEADLINE_MS,
      );
      if (!policyId) throw new Error('Growth Realm has no discussion policy');
      await checked('Growth member join', {
        actor: member,
        method: 'POST',
        path: `/v1/realms/${realm.realmId}/membership`,
        key: nextKey(),
      });
      await settle();
      const createdThreads: string[] = [];
      for (const title of ['Growth probe first', 'Growth probe second']) {
        const response = await checked('Growth thread creation', {
          actor: owner,
          method: 'POST',
          path: '/v1/threads',
          key: nextKey(),
          body: {
            placeId: realm.realmId,
            kind: 'discussion',
            title,
            body: fromPlainText(title),
            licence: 'CC-BY-4.0',
            visibility: 'published',
          },
        });
        const { thread } = (await response.clone().json()) as {
          thread: { id: string; placeId: string; boardId: string };
        };
        if (thread.placeId !== realm.realmId || thread.boardId !== policyId)
          throw new Error('Growth thread used a different Realm discussion policy');
        createdThreads.push(thread.id);
      }
      await settle();
      const firstRefresh = new Date(Date.now() + 11 * 60_000);
      while ((await refreshBoardRankBatch(system.database.pool, firstRefresh)) > 0) {}
      const initialPage = await request({
        actor: member,
        method: 'GET',
        path: discussionThreadsPath(realm, { sort: 'hot', limit: '2' }),
      });
      if (initialPage.status !== 200) return fixtureError('Growth hot probe read', initialPage);
      const threadIds = (
        (await initialPage.clone().json()) as {
          threads: { id: string }[];
        }
      ).threads.map((thread) => thread.id);
      if (
        threadIds.length !== 2 ||
        new Set(threadIds).size !== 2 ||
        threadIds.some((id) => !createdThreads.includes(id))
      )
        throw new Error('Growth hot probe did not expose exactly its two real threads');

      const isolatedUrl = system.database.pool.options.connectionString;
      if (!isolatedUrl) throw new Error('Content fixture database URL is missing');
      const database = await openGrowthDatabase(isolatedUrl);
      growthDatabase = database;
      configureTestReceiptKeys(database.pool);
      growthKernel = createKernel({
        pool: database.pool,
        routeKey: system.routeKey,
        tokens: system.tokenKeys,
        receiptKeys: testReceiptKeys(),
        content: { cursorNow: () => Date.now() + 60 * 60_000 },
        access: system.access,
        workClient: work,
        writeRate: createWriteRateLimiter({
          secret: crypto.randomUUID() + crypto.randomUUID(),
          overrides: '{}',
        }),
        ratePeer: () => '127.0.0.1',
      });

      const realmRoute = routeOf(realm.realmId);
      if (realmRoute === null || realmRoute !== routeOf(policyId))
        throw new Error('Growth Realm and discussion policy are not colocated');
      const hotPartition = partitionOf(realmRoute);
      const at = '2020-01-01T00:00:00.000Z';
      const body = Buffer.from(JSON.stringify(fromPlainText('Unrelated growth thread')));
      const bodyDigest = createHash('sha256').update(body).digest();
      const population: Population = {
        name: `community-outcomes-${crypto.randomUUID()}`,
        hotPartition,
        hotShare: 1,
        rows({ route, ordinal }) {
          const accountId = newId(route);
          const terminalAccountId = newId(route);
          const secondTerminalAccountId = newId(route);
          const realmId = newId(route);
          const realmRevisionId = newId(route);
          const discussionId = newId(route);
          const threadId = newId(route);
          const postId = newId(route);
          const revisionId = newId(route);
          const reservationId = newId(route);
          const terminalReservationId = newId(route);
          const secondTerminalReservationId = newId(route);
          const transactionId = crypto.randomUUID();
          const realmRows =
            ordinal === 0
              ? {}
              : {
                  'community.realm': [
                    {
                      route,
                      realm_id: realmId,
                      state: 'active',
                      visibility: 'public',
                      context_id: fixture!.contextId,
                      head_revision_id: realmRevisionId,
                      created_at: at,
                      creator: accountId,
                    },
                  ],
                  'community.realm_revision': [
                    {
                      route,
                      realm_id: realmId,
                      revision_id: realmRevisionId,
                      predecessor: null,
                      title: 'Unrelated growth Realm',
                      summary: '',
                      visibility: 'public',
                      context_id: fixture!.contextId,
                      created_at: at,
                      author: accountId,
                    },
                  ],
                  'content.publication_policy': ['discussion', 'reviews'].map((purpose) => ({
                    route,
                    board_id: purpose === 'discussion' ? discussionId : newId(route),
                    realm_id: realmId,
                    purpose,
                    title: 'Unrelated growth Realm',
                    visibility: 'published',
                    security_revision: 1,
                    recorded_transaction_id: transactionId,
                    created_at: at,
                  })),
                  'community.realm_member': [
                    {
                      route,
                      realm_id: realmId,
                      account_id: accountId,
                      role: 'member',
                      valid: '[2020-01-01 00:00:00+00,)',
                      reservation_id: reservationId,
                      transaction_id: transactionId,
                    },
                  ],
                  'community.realm_member_terminal': [
                    {
                      route,
                      realm_id: realmId,
                      account_id: terminalAccountId,
                      reservation_id: terminalReservationId,
                      transaction_id: transactionId,
                      at,
                    },
                    ...(ordinal === 1
                      ? [
                          {
                            route,
                            realm_id: realmId,
                            account_id: secondTerminalAccountId,
                            reservation_id: secondTerminalReservationId,
                            transaction_id: transactionId,
                            at,
                          },
                        ]
                      : []),
                  ],
                  'community.realm_ban': [
                    {
                      route,
                      realm_id: realmId,
                      account_id: terminalAccountId,
                      valid: '[2020-01-01 00:00:00+00,)',
                      reason: 'Unrelated growth ban',
                      actor: accountId,
                      transaction_id: transactionId,
                    },
                    ...(ordinal === 1
                      ? [
                          {
                            route,
                            realm_id: realmId,
                            account_id: secondTerminalAccountId,
                            valid: '[2020-01-01 00:00:00+00,)',
                            reason: 'Second unrelated growth ban',
                            actor: accountId,
                            transaction_id: transactionId,
                          },
                        ]
                      : []),
                  ],
                  'access.membership_inverse': [
                    {
                      route,
                      account_id: accountId,
                      kind: 'realm',
                      group_id: realmId,
                      reservation_id: reservationId,
                      transaction_id: transactionId,
                      source_transaction_id: transactionId,
                    },
                  ],
                  'access.resource_role_grant': [
                    {
                      route,
                      resource_id: realmId,
                      subject_kind: 'identity',
                      subject_id: accountId,
                      subject_role: '',
                      grant_role: 'community.realm.member',
                      valid: '[2020-01-01 00:00:00+00,)',
                      transaction_id: transactionId,
                    },
                    {
                      route,
                      resource_id: realmId,
                      subject_kind: 'identity',
                      subject_id: accountId,
                      subject_role: '',
                      grant_role: 'community.realm.owner',
                      valid: '[2020-01-01 00:00:00+00,)',
                      transaction_id: transactionId,
                    },
                  ],
                  'access.resource_grant': [
                    {
                      route,
                      resource_id: realmId,
                      subject_kind: 'identity',
                      subject_id: accountId,
                      subject_role: '',
                      action: 'realm:read',
                      valid: '[2020-01-01 00:00:00+00,)',
                      transaction_id: transactionId,
                    },
                  ],
                  'access.resource_denial': [
                    {
                      route,
                      resource_id: realmId,
                      subject_id: terminalAccountId,
                      subject_role: '',
                      action: 'realm:join',
                      reason: 'realm_ban',
                      valid: '[2020-01-01 00:00:00+00,)',
                      transaction_id: transactionId,
                    },
                    ...(ordinal === 1
                      ? [
                          {
                            route,
                            resource_id: realmId,
                            subject_id: secondTerminalAccountId,
                            subject_role: '',
                            action: 'realm:join',
                            reason: 'realm_ban',
                            valid: '[2020-01-01 00:00:00+00,)',
                            transaction_id: transactionId,
                          },
                        ]
                      : []),
                  ],
                };
          const threadRows =
            ordinal < 2
              ? {}
              : {
                  'content.thread': [
                    {
                      route,
                      thread_id: threadId,
                      author_account_id: accountId,
                      board_id: discussionId,
                      publication_place_id: realmId,
                      published_at: at,
                      title: 'Unrelated growth thread',
                      visibility: 'published',
                      security_revision: 1,
                      recorded_transaction_id: transactionId,
                      created_at: at,
                      first_post_id: postId,
                      availability: 'available',
                    },
                  ],
                  'content.post': [
                    {
                      route,
                      thread_id: threadId,
                      post_id: postId,
                      reply_to_post_id: null,
                      author_account_id: accountId,
                      head_revision_id: revisionId,
                      visibility: 'published',
                      security_revision: 1,
                      recorded_transaction_id: transactionId,
                      created_at: at,
                      availability: 'available',
                    },
                  ],
                  'content.revision': [
                    {
                      route,
                      thread_id: threadId,
                      post_id: postId,
                      revision_id: revisionId,
                      body,
                      body_sha256: bodyDigest,
                      search_text: 'Unrelated growth thread',
                      licence: 'CC-BY-4.0',
                      subject_ids: [],
                      board_id: discussionId,
                      availability: 'available',
                      recorded_transaction_id: transactionId,
                      recorded_at: at,
                      media_ids: [],
                    },
                  ],
                  'content.publication_policy_thread': [
                    {
                      route,
                      board_id: discussionId,
                      thread_id: threadId,
                      created_at: at,
                      published_at: at,
                      last_activity_at: at,
                      source_epoch: 1,
                      source_position: ordinal + 1,
                      source_revision_id: revisionId,
                    },
                  ],
                  'content.reaction_total': [
                    {
                      route,
                      target_id: threadId,
                      kind: 'upvote',
                      count: 1,
                      source_epoch: 1,
                      source_position: ordinal + 1,
                    },
                  ],
                };
          return {
            'access.account': [
              { route, account_id: accountId, kind: 'actor', state: 'active', transaction_id: transactionId },
              {
                route,
                account_id: terminalAccountId,
                kind: 'actor',
                state: 'active',
                transaction_id: transactionId,
              },
              {
                route,
                account_id: secondTerminalAccountId,
                kind: 'actor',
                state: 'active',
                transaction_id: transactionId,
              },
            ],
            ...realmRows,
            ...threadRows,
          };
        },
      };
      let refreshAt = firstRefresh.getTime();
      let closed = false;
      return {
        database,
        actor: member,
        realmId: realm.realmId,
        threadIds: threadIds as [string, string],
        async grow(scale, previous) {
          await seed(database, population, { from: previous, to: scale });
          refreshAt += 11 * 60_000;
          while ((await refreshBoardRankBatch(system.database.pool, new Date(refreshAt))) > 0) {}
        },
        async populations() {
          const result = await database.admin.query<{
            realms: number;
            members: number;
            threads: number;
          }>(`SELECT
              (SELECT count(*)::integer FROM community.realm) AS realms,
              (SELECT count(*)::integer FROM community.realm_member) AS members,
              (SELECT count(*)::integer FROM content.thread) AS threads`);
          const row = result.rows[0];
          if (!row) throw new Error('Community growth populations are missing');
          return row;
        },
        async close() {
          if (closed) return;
          closed = true;
          growthKernel = undefined;
          growthDatabase = undefined;
          try {
            await wipeCommunity(database.admin);
          } finally {
            await database.close();
          }
        },
      };
    },
    async subjectCommand(kind, actor, subjectId, commandKey) {
      if (kind === 'edit') {
        return request({
          actor,
          method: 'POST',
          path: `/v1/subjects/${subjectId}/candidates`,
          key: commandKey,
          body: {
            statement: {
              property: { id: 'schema:inLanguage' },
              value: { type: 'value', content: 'fr' },
              references: [
                {
                  parts: [
                    { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.org/source' } },
                  ],
                },
              ],
            },
          },
        });
      }
      return request({
        actor,
        method: 'POST',
        path: `/v1/subjects/${subjectId}:takedown`,
        key: commandKey,
        body: {
          notice: {
            complaint: 'Community outcome fixture takedown',
            received_at: new Date().toISOString(),
          },
        },
      });
    },
  };
  return driver;
}
