import { configureTestReceiptKeys, testReceiptKeys } from './receipt-keys.ts';
import type { AuthService } from '@rezics/auth';
import { randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import type { AccessConfig } from '../../src/access/index.ts';
import type { AuthenticationConfig } from '../../src/access/authenticate.ts';
import type { ResourceRoleCatalogue } from '../../src/access/resource-roles.ts';
import type { WriteRateLimiter } from '../../src/access/write-rate.ts';
import type { WriteRateStageOptions } from '../../src/access/write-rate-stage.ts';
import type { CommerceDependencies } from '../../src/commerce/routes.ts';
import type { Access, AccessRealmRoleReader, ActionCatalogue } from '../../src/request/access.ts';
import type { KeyRing } from '../../src/tokens/seal.ts';
import type { WorkClient } from '../../src/work/client.ts';
import type { ContentRuntime } from '../../src/content/runtime.ts';
import type { ContentBoardDependencies } from '../../src/content/boards.ts';
import { composeLibraryDomain } from '../../src/composition/library.ts';
import { createKernelRuntimeDefaults, type KernelRuntimeOverrides } from '../../src/server.ts';
import { createApp } from '../../src/http/app.ts';
import {
  createKernel,
  createKernelAccessResolver,
  type Kernel,
  type KernelDependencies,
} from '../../src/http/kernel.ts';
import { actionCatalogue } from '../../src/http/request.ts';

const TEST_KEY = 0x6b;
const testIssuer = 'https://test-auth.example.test';
const testAudience = 'https://test-api.example.test';

export const TEST_REQUEST_DEADLINE_MS = 30_000;

export const testAuth: AuthenticationConfig = {
  issuer: testIssuer,
  audience: testAudience,
  jwksUrl: `${testIssuer}/.well-known/jwks.json`,
  fetch: async () =>
    new Response(JSON.stringify({ keys: [] }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' },
    }),
};

export function testTokens(): KeyRing {
  return { current: 1, keys: new Map([[1, new Uint8Array(32).fill(TEST_KEY)]]) };
}

export function testRouteKey(): Uint8Array {
  return new Uint8Array(32).fill(TEST_KEY);
}

export type TestAccessOptions = Pick<AccessConfig, 'actions' | 'resourceRoles' | 'realmRoleReader' | 'clock'> & {
  pool: Pool;
  auth?: AuthenticationConfig;
};

function authConfig(options: TestAccessOptions): AuthenticationConfig {
  return options.auth ?? testAuth;
}

/** Compatibility host: the shared runtime installs native Rating before Kernel construction. */
function runtimeDefaults(options: KernelRuntimeOverrides & { auth: AuthenticationConfig }) {
  return createKernelRuntimeDefaults({
    ...options,
    tokens: options.tokens ?? testTokens(),
    receiptKeys: testReceiptKeys(),
  });
}

export function testAccess(options: TestAccessOptions): Access {
  configureTestReceiptKeys(options.pool);
  const defaults = runtimeDefaults({ auth: authConfig(options), ...(options.clock ? { clock: options.clock } : {}) });
  const accessFactory = (config: AccessConfig) =>
    defaults.access!({
      ...config,
      ...(options.resourceRoles === undefined ? {} : { resourceRoles: options.resourceRoles }),
    }) as Access;
  const composition = createKernelAccessResolver({
    pool: options.pool,
    tokens: defaults.tokens,
    clock: defaults.clock,
    deadlineNow: defaults.deadlineNow,
    access: accessFactory,
    ...(options.realmRoleReader === undefined ? {} : { realmRoleReader: options.realmRoleReader }),
  });
  return composition.resolveAccess({ actions: options.actions });
}

type TestRuntimeOptions = {
  clock?: () => Date;
  auth?: AuthenticationConfig;
  tokens?: KeyRing;
  writeRate?: WriteRateLimiter;
  rateAttribution?: WriteRateStageOptions;
  actions?: ActionCatalogue;
  resourceRoles?: ResourceRoleCatalogue;
  realmRoleReader?: AccessRealmRoleReader;
  ratePeer?: (request: Request) => string | undefined;
};

export type TestAppOptions = TestRuntimeOptions & { pool: Pool };

export function testApp(options: TestAppOptions): ReturnType<typeof createApp> {
  configureTestReceiptKeys(options.pool);
  const defaults = runtimeDefaults({
    auth: options.auth ?? testAuth,
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    ...(options.tokens === undefined ? {} : { tokens: options.tokens }),
    ...(options.writeRate === undefined ? {} : { writeRate: options.writeRate }),
    ...(options.rateAttribution === undefined ? {} : { rateAttribution: options.rateAttribution }),
  });
  const accessFactory = (config: AccessConfig) =>
    defaults.access!({
      ...config,
      ...(options.actions === undefined ? {} : { actions: options.actions }),
      ...(options.resourceRoles === undefined ? {} : { resourceRoles: options.resourceRoles }),
      clock: options.clock ?? config.clock ?? defaults.clock,
    }) as Access;
  const accessComposition = createKernelAccessResolver({
    pool: options.pool,
    tokens: defaults.tokens,
    clock: defaults.clock,
    deadlineNow: defaults.deadlineNow,
    access: accessFactory,
    ...(options.realmRoleReader === undefined ? {} : { realmRoleReader: options.realmRoleReader }),
  });
  return createApp({
    requestDeadlineMs: TEST_REQUEST_DEADLINE_MS,
    pool: options.pool,
    tokens: defaults.tokens,
    writeRate: defaults.writeRate,
    rateAttribution: defaults.rateAttribution,
    clock: defaults.clock,
    ...(options.ratePeer === undefined ? {} : { ratePeer: options.ratePeer }),
    access: accessComposition.resolveAccess,
  });
}

export type TestKernelOptions = TestRuntimeOptions & {
  pool: Pool;
  admission?: KernelDependencies['admission'];
  viewerActionResources?: KernelDependencies['viewerActionResources'];
  requestDeadlineMs?: number;
  workClient?: WorkClient;
  content?: ContentRuntime & Partial<Pick<ContentBoardDependencies, 'cursorNow'>>;
  commerce?: CommerceDependencies;
  search?: KernelDependencies['search'];
  reports?: { anonymousVerifier?: NonNullable<ContentRuntime['anonymousVerifier']> };
};

export type TestKernel = Kernel & { readonly testAccess: Access };

export function testKernel(options: TestKernelOptions): TestKernel {
  configureTestReceiptKeys(options.pool);
  const defaults = runtimeDefaults({
    auth: options.auth ?? testAuth,
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    ...(options.tokens === undefined ? {} : { tokens: options.tokens }),
    ...(options.writeRate === undefined ? {} : { writeRate: options.writeRate }),
    ...(options.rateAttribution === undefined ? {} : { rateAttribution: options.rateAttribution }),
  });
  const accessFactory = (config: AccessConfig) =>
    defaults.access!({
      ...config,
      ...(options.actions === undefined ? {} : { actions: options.actions }),
      ...(options.resourceRoles === undefined ? {} : { resourceRoles: options.resourceRoles }),
      ...(options.realmRoleReader === undefined ? {} : { realmRoleReader: options.realmRoleReader }),
      clock: options.clock ?? config.clock ?? defaults.clock,
    });
  const accessComposition = createKernelAccessResolver({
    pool: options.pool,
    tokens: defaults.tokens,
    clock: defaults.clock,
    deadlineNow: defaults.deadlineNow,
    access: accessFactory,
    ...(options.realmRoleReader === undefined ? {} : { realmRoleReader: options.realmRoleReader }),
  });
  const routeKey = testRouteKey();
  composeLibraryDomain({
    pool: options.pool,
    routeKey,
    clock: defaults.clock,
    ...(options.search === undefined ? {} : { search: options.search }),
  });
  const kernel = createKernel({
    requestDeadlineMs: options.requestDeadlineMs ?? TEST_REQUEST_DEADLINE_MS,
    ...(options.admission && { admission: options.admission }),
    pool: options.pool,
    routeKey,
    subjectReading: defaults.subjectReading,
    receiptKeys: defaults.receiptKeys,
    tokens: defaults.tokens,
    clock: defaults.clock,
    writeRate: defaults.writeRate,
    rateAttribution: defaults.rateAttribution,
    ...(options.ratePeer === undefined ? {} : { ratePeer: options.ratePeer }),
    ...(options.workClient === undefined ? {} : { workClient: options.workClient }),
    ...(options.content === undefined ? {} : { content: options.content }),
    ...(options.commerce === undefined ? {} : { commerce: options.commerce }),
    ...(options.search === undefined ? {} : { search: options.search }),
    ...(options.reports === undefined ? {} : { reports: options.reports }),
    ...(options.viewerActionResources === undefined ? {} : { viewerActionResources: options.viewerActionResources }),
    access: accessComposition.resolveAccess,
    onAccessReady(access) {
      composeLibraryDomain({
        pool: options.pool,
        access,
        routeKey,
        clock: defaults.clock,
        ...(options.search === undefined ? {} : { search: options.search }),
      });
    },
  });
  const composed = kernel as TestKernel;
  let composedAccess: Access | undefined;
  Object.defineProperty(composed, 'testAccess', {
    enumerable: false,
    get: () => (composedAccess ??= accessComposition.resolveAccess({ actions: actionCatalogue(kernel) })),
  });
  return composed;
}

let mountedActions: ActionCatalogue | undefined;

function productionActions(): ActionCatalogue {
  mountedActions ??= actionCatalogue(
    testKernel({
      pool: new Pool({ connectionString: 'postgres://kernel.invalid/test-catalogue' }),
    }),
  );
  return mountedActions;
}

/** Select fixture actions from the mounted kernel catalogue and optional native declarations. */
export function testActionSubset(actions: readonly string[], nativeActions?: ActionCatalogue): ActionCatalogue {
  const available = new Map(productionActions());
  for (const [action, declaration] of nativeActions ?? []) available.set(action, declaration);
  return new Map(
    actions.map((action) => {
      const declaration = available.get(action);
      if (!declaration) throw new Error(`Native test action is not declared: ${action}`);
      return [action, declaration] as const;
    }),
  );
}

export async function registerTestClient(
  service: AuthService,
  options: {
    clientId: string;
    firstParty: boolean;
    actions?: ActionCatalogue;
    scopes?: readonly string[];
    displayName?: string;
  },
): Promise<void> {
  const scopes = options.scopes ?? [...(options.actions ?? productionActions()).keys()].sort();
  await service.internal.registerClient({
    clientId: options.clientId,
    firstParty: options.firstParty,
    scopes: [...scopes],
    ...(options.displayName === undefined ? {} : { displayName: options.displayName }),
  });
}

/** Fixture-only query evidence, bounded in memory and emitted at an explicit lifecycle boundary.
 * No timer, connection, transaction or growth capture is introduced by this observer. */
export function traceTestPool(pool: Pool, phase: () => string | undefined): () => void {
  type Entry = {
    id: number;
    phase: string;
    backend: number | undefined;
    sql: string | undefined;
    started: number;
    elapsed?: number;
    error?: string;
  };
  let sequence = 0;
  const pending = new Map<number, Entry>();
  const recent: Entry[] = [];
  const observed = new WeakSet<PoolClient>();
  const backend = (client: PoolClient) => (client as PoolClient & { processID?: number }).processID;
  const observe = (client: PoolClient) => {
    if (observed.has(client)) return;
    observed.add(client);
    const query = client.query;
    client.query = ((...args: unknown[]) => {
      const current = phase();
      if (current === undefined) return Reflect.apply(query, client, args);
      const statement = args[0] as string | { text?: string };
      const entry: Entry = {
        id: ++sequence,
        phase: current,
        backend: backend(client),
        started: performance.now(),
        sql: (typeof statement === 'string' ? statement : statement.text)?.replace(/\s+/g, ' ').slice(0, 180),
      };
      // Fixture operations are sequential; retain a bounded first set if a producer fans out unexpectedly.
      if (pending.size < 16) pending.set(entry.id, entry);
      const done = (error?: unknown) => {
        pending.delete(entry.id);
        entry.elapsed = Math.round(performance.now() - entry.started);
        if (error) entry.error = String(error).slice(0, 240);
        recent.push(entry);
        if (recent.length > 16) recent.shift();
      };
      const callback = args.at(-1);
      if (typeof callback === 'function') {
        args[args.length - 1] = (...result: unknown[]) => {
          done(result[0]);
          return Reflect.apply(callback, undefined, result);
        };
      }
      try {
        const result = Reflect.apply(query, client, args);
        if (typeof callback !== 'function' && result instanceof Promise)
          return result.then(
            (value) => {
              done();
              return value;
            },
            (error) => {
              done(error);
              throw error;
            },
          );
        return result;
      } catch (error) {
        done(error);
        throw error;
      }
    }) as typeof client.query;
  };
  pool.on('connect', observe);
  // Also observe connections opened by growth's own startup probe before the fixture installed this observer.
  pool.on('acquire', observe);
  return () =>
    console.error(
      '[fixture-pool]',
      JSON.stringify({
        phase: phase(),
        total: pool.totalCount,
        idle: pool.idleCount,
        waiting: pool.waitingCount,
        pending: [...pending.values()].map((entry) => ({
          ...entry,
          elapsed: Math.round(performance.now() - entry.started),
        })),
        recent,
      }),
    );
}

type TestReceiptPrincipal =
  | { kind: 'account'; id: string; clientId: string; requestedBy?: string | null }
  | { kind: 'anonymous' };

export type TestReceiptOptions = {
  pool: Pick<Pool, 'query'>;
  partitionNo: number;
  principal: TestReceiptPrincipal;
  commandKind?: string;
  idempotencyKey?: string;
  requestDigest?: Uint8Array;
  epoch?: number;
  position?: number;
  transactionId?: string;
  response?: unknown;
  writeBasis?: boolean;
};

/** Inserts a production-shaped receipt and, when requested, its write basis. */
export async function writeTestReceipt(options: TestReceiptOptions) {
  const transactionId = options.transactionId ?? randomUUID();
  const principalId =
    options.principal.kind === 'account' ? options.principal.id : '00000000-0000-0000-0000-000000000000';
  const commandKind = options.commandKind ?? 'test.fixture';
  const idempotencyKey = options.idempotencyKey ?? randomUUID();
  const requestDigest = options.requestDigest ?? new Uint8Array(32);
  const epoch = options.epoch ?? 1;
  const position = options.position ?? 1;
  const response = options.response ?? {};
  const clientId = options.principal.kind === 'account' ? options.principal.clientId : null;
  const requestedBy = options.principal.kind === 'account' ? (options.principal.requestedBy ?? null) : null;
  await options.pool.query(
    `WITH inserted_receipt AS (
      INSERT INTO core.receipt
        (partition_no,principal_kind,principal_id,command_kind,idempotency_key,request_digest,epoch,position,transaction_id,response)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING partition_no,principal_kind,principal_id,epoch,position,transaction_id
    ), inserted_basis AS (
      INSERT INTO editorial.write_basis
        (partition_no,transaction_id,epoch,position,principal_kind,principal_id,client_id,requested_by)
      SELECT partition_no,transaction_id,epoch,position,principal_kind,principal_id,$11,$12
      FROM inserted_receipt
      WHERE $13::boolean
      RETURNING 1
    )
    SELECT (SELECT count(*) FROM inserted_receipt), (SELECT count(*) FROM inserted_basis)`,
    [
      options.partitionNo,
      options.principal.kind,
      principalId,
      commandKind,
      idempotencyKey,
      requestDigest,
      epoch,
      position,
      transactionId,
      response,
      clientId,
      requestedBy,
      options.writeBasis ?? false,
    ],
  );
  return {
    partitionNo: options.partitionNo,
    principalKind: options.principal.kind,
    principalId,
    commandKind,
    idempotencyKey,
    requestDigest,
    epoch,
    position,
    transactionId,
    response,
  };
}
