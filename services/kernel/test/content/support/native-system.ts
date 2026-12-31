import { memoryFileStore } from '../../support/file-store.ts';
import { retainedReactionSetEnabled } from '../../support/retained-reaction-policy.ts';
import { configureTestReceiptKeys, testReceiptKeys } from '../../support/receipt-keys.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../../support/test-kernel.ts';
import { registerAccountDeletionRuntime, type AccountDeletionRuntime } from '../../support/account-deletion.ts';
import {
  createAuthHost,
  createBarrierProofVerifier,
  createNativeWorkflowProofPorts,
  createProvisioningEvidenceVerifier,
  WEBSITE_CLIENT_ID,
  type PublicJwks,
  type AuthService,
  type AccountOperationAccess,
} from '@rezics/auth';
import { allowedWebsiteScope } from '@rezics/auth-contract';
import { createHash, randomBytes } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Pool } from 'pg';
import { createWorkflowApprovals } from '../../../src/access/workflow-approvals.ts';
import { createAccess } from '../../../src/access/index.ts';
import { bootstrapGovernance, PLATFORM_RESOURCE } from '../../../src/access/bootstrap-governance.ts';
import { createNativeAccountBindings } from '../../../src/access/native-account-bindings.ts';
import { LIFECYCLE_ACTIONS } from '../../../src/access/lifecycle.ts';
import { createWriteRateLimiter } from '../../../src/access/write-rate.ts';
import { createRealmMembership } from '../../../src/community/membership.ts';
import { createKernel, createKernelAccessResolver } from '../../../src/http/kernel.ts';
import { actionCatalogue } from '../../../src/http/request.ts';
import { accessCheck, type AccessRealmRoleReader } from '../../../src/request/access.ts';
import { createAuthDatabase } from '../../support/auth-database.ts';
import { dropTestDatabase } from '../../support/drop-test-database.ts';
import { assertSetupResponse } from './setup-response.ts';
import { grantNativeCreationAuthority } from './native-board-host.ts';
import {
  closeNativeContentPhases,
  type NativeContentCloseObserver,
  type NativeContentClosePhase,
} from './native-system-cleanup.ts';
import type { ContentActors, ContentCredential, ContentSystem, ContentSystemOptions } from './system.ts';

export type NativeContentSystem = Omit<ContentSystem, 'actors' | 'auth' | 'close'> & {
  close(observe?: NativeContentCloseObserver): Promise<void>;
  readonly actors: Omit<ContentActors, 'worker' | 'otherWorker'>;
  readonly auth: Omit<ContentSystem['auth'], 'websiteClient'>;
  /** Both fixtures use the single Website registration on this real Auth service. */
  readonly nativeAuth: AuthService;
  readonly interactiveStore: import('../../../src/content/interactive/objects.ts').InteractiveStore;
};

type NativeRegistration = { key: string; handle: string; email: string; password: string };
// Wrapping a native system adds website credentials but preserves its database owner.
const nativeRegistrations = new WeakMap<
  ContentSystem['database'],
  (input: NativeRegistration) => Promise<{ accountId: string }>
>();
const nativeOperators = new WeakMap<NativeContentSystem, ContentCredential>();
const nativeGrantors = new WeakMap<NativeContentSystem, ContentCredential>();
const nativeAuthHandlers = new WeakMap<NativeContentSystem, (request: Request) => Promise<Response>>();

type WebsiteCredentials = {
  issue(input: Omit<Parameters<ContentSystem['auth']['issue']>[0], 'clientId'>): Promise<ContentCredential>;
  refresh(refreshToken: string): Promise<ContentCredential>;
};
const websites = new WeakMap<NativeContentSystem, WebsiteCredentials>();

/** The wrapper must not replace the callback and key used by the account-deletion fixture. */
export function nativeWebsiteCredentials(system: NativeContentSystem): WebsiteCredentials {
  const website = websites.get(system);
  if (!website) throw new TypeError('Native content system has no Website client');
  return website;
}

/** Send an exact request through the real Auth host, including its account workflows. */
export function callNativeContentAuth(system: NativeContentSystem, request: Request): Promise<Response> {
  const handler = nativeAuthHandlers.get(system);
  if (!handler) throw new TypeError('Native content system has no Auth host');
  return handler(request);
}

/** Platform governance credential used only by native fixture composition. */
export function nativeOperator(system: NativeContentSystem): ContentCredential {
  const operator = nativeOperators.get(system);
  if (!operator) throw new TypeError('Native content system has no governance operator');
  return operator;
}

/** Grantor client with `access:grant` on the same governance account. */
export function nativeGrantor(system: NativeContentSystem): ContentCredential {
  const grantor = nativeGrantors.get(system);
  if (!grantor) throw new TypeError('Native content system has no grantor');
  return grantor;
}

/** Register a test persona through the ordinary native Auth workflow. */
export async function registerNativeContentAccount(
  system: NativeContentSystem | ContentSystem,
  input: NativeRegistration,
): Promise<{ accountId: string }> {
  const register = nativeRegistrations.get(system.database);
  if (!register) throw new TypeError('Native content system has no account registration workflow');
  return register(input);
}

export class NativeContentSystemUnfinishedError extends Error {
  constructor() {
    super('Native content system is unfinished; actual native composition is required');
    this.name = 'NativeContentSystemUnfinishedError';
  }
}

/** Private ordinary identity composition. Namespace cloning and fixed native
 * provisioning precede measured API work; they make no runtime growth claim.
 * All account state and permission outcomes belong to the shared native APIs.
 * The full fixture uses the same registered Website client as the native deletion participant.
 */
export function createNativeContentSystem(options: ContentSystemOptions): Promise<NativeContentSystem> {
  return createNativeContentSystemWithWriteRateOverrides(options, '{}');
}

/** Request suite-specific ordinary scopes through Auth, preserving default fixture credentials. */
export function createNativeContentSystemWithOrdinaryScopes(
  options: ContentSystemOptions,
  ordinaryScopes?: readonly string[],
): Promise<NativeContentSystem> {
  return createNativeContentSystemWithOptions(options, '{}', ordinaryScopes);
}

/** Build a native system with a suite-specific limiter budget while preserving the public fixture options shape. */
export function createNativeContentSystemWithWriteRateOverrides(
  options: ContentSystemOptions,
  writeRateOverrides: string,
): Promise<NativeContentSystem> {
  return createNativeContentSystemWithOptions(options, writeRateOverrides);
}

async function createNativeContentSystemWithOptions(
  options: ContentSystemOptions,
  writeRateOverrides: string,
  ordinaryScopes?: readonly string[],
): Promise<NativeContentSystem> {
  const source = new URL(options.databaseUrl);
  const template = decodeURIComponent(source.pathname.slice(1));
  if (!template) throw new Error('A migrated application template database is required');
  const namespace = options.namespace ?? `content_${crypto.randomUUID().replaceAll('-', '')}`;
  const appName = `${namespace}_app`;
  const authName = `${namespace}_auth`;
  const connection = (name: string) => {
    const url = new URL(source);
    url.pathname = `/${name}`;
    return url.href;
  };
  const admin = new Pool({ connectionString: connection('postgres') });
  const authAdmin = new Pool({ connectionString: connection('postgres') });
  // Keep the bounded application pool under fixture shutdown custody. Idle
  // eviction has left an ended pg client registered and prevented the drain.
  const pool = new Pool({ connectionString: connection(appName), idleTimeoutMillis: 0 });
  configureTestReceiptKeys(pool);
  let closeAuthPool: (() => Promise<void>) | undefined;
  let appCreated = false;
  let authCreated = false;
  let host: Awaited<ReturnType<typeof createAuthHost>> | undefined;
  let closing: Promise<void> | undefined;
  const close = (observe?: NativeContentCloseObserver) =>
    (closing ??= Promise.resolve().then(() => {
      const phases: NativeContentClosePhase[] = [];
      if (host) phases.push(['Auth host stop', () => host!.stop()]);
      if (closeAuthPool) phases.push(['Auth pool end', closeAuthPool]);
      phases.push(['app pool end', () => pool.end()]);
      // Only these randomly named databases were created by this invocation.
      // Do not terminate sessions or remove any caller-owned namespace.
      if (authCreated) phases.push(['owned Auth database drop', () => dropTestDatabase(authAdmin, authName)]);
      if (appCreated) phases.push(['owned app database drop', () => admin.query(`DROP DATABASE ${appName}`)]);
      phases.push(['Auth admin pool end', () => authAdmin.end()], ['app admin pool end', () => admin.end()]);
      return closeNativeContentPhases(phases, observe);
    }));

  try {
    // Inspect the source before cloning: an unmigrated caller database may have
    // live sessions, and is never ours to disconnect or migrate in place.
    const check = new Pool({ connectionString: source.href });
    try {
      const result = await check.query("SELECT to_regclass('access.account') AS account");
      if (!result.rows[0]?.account) throw new Error('Application template lacks account migrations');
    } finally {
      await check.end();
    }
    const quotedTemplate = `"${template.replaceAll('"', '""')}"`;
    await admin.query(`CREATE DATABASE ${appName} TEMPLATE ${quotedTemplate}`);
    appCreated = true;
    await createAuthDatabase(source.href, authName);
    authCreated = true;
    const authPoolOwner = options.authPoolFactory
      ? await options.authPoolFactory(connection(authName))
      : (() => {
          const authPool = new Pool({ connectionString: connection(authName) });
          return { pool: authPool, close: () => authPool.end() };
        })();
    const authPool = authPoolOwner.pool;
    // AuthHost owns this pool after handoff, including failed construction.
    // The fixture still releases its owner on partial setup and final cleanup.
    // Both paths must share the same physical close, preserving the setup error.
    const endAuthPool = authPool.end.bind(authPool);
    let poolEnding: Promise<void> | undefined;
    authPool.end = () => (poolEnding ??= endAuthPool());
    let authEnding: Promise<void> | undefined;
    closeAuthPool = () => (authEnding ??= authPoolOwner.close());

    const issuer = `https://${namespace.replaceAll('_', '-')}.auth.test`;
    const audience = 'https://content.test';
    const routeKey = crypto.getRandomValues(new Uint8Array(32));
    const tokenKeys = { current: 1, keys: new Map([[1, crypto.getRandomValues(new Uint8Array(32))]]) };
    const referenceKeys = { current: 1, keys: new Map([[1, crypto.getRandomValues(new Uint8Array(32))]]) };
    let instant: number | undefined;
    const clock = () => new Date(instant ?? Date.now());
    const setTime = async (value: string) => {
      const parsed = Date.parse(value);
      if (!Number.isFinite(parsed)) throw new TypeError('Invalid trusted command time');
      instant = parsed;
    };
    let nativeAuth: AuthService;
    let composedAccess: ReturnType<typeof createAccess> | undefined;
    let composedActions: ReturnType<typeof actionCatalogue> | undefined;
    const createFreshAccess = (observeJwks?: Parameters<ContentSystem['createFreshAccess']>[0], accessPool = pool) => {
      let fresh: ReturnType<typeof createAccess>;
      let realmMembership: ReturnType<typeof createRealmMembership> | undefined;
      const realmPorts = { deadlineNow: () => Date.now(), pool: accessPool, clock };
      const realmRoleReader: AccessRealmRoleReader = Object.assign(
        (client: Parameters<AccessRealmRoleReader>[0], input: Parameters<AccessRealmRoleReader>[1]) => {
          realmMembership ??= createRealmMembership({ ...realmPorts, access: fresh });
          return realmMembership.roleReader(client, input);
        },
        {
          batch: ((client, input) => {
            realmMembership ??= createRealmMembership({ ...realmPorts, access: fresh });
            return realmMembership.roleReader.batch!(client, input);
          }) as NonNullable<AccessRealmRoleReader['batch']>,
        },
      );
      Object.defineProperties(realmRoleReader, {
        work: {
          get: () => {
            realmMembership ??= createRealmMembership({ ...realmPorts, access: fresh });
            return realmMembership.roleReader.work;
          },
        },
        batchWork: {
          get: () => {
            realmMembership ??= createRealmMembership({ ...realmPorts, access: fresh });
            return realmMembership.roleReader.batchWork;
          },
        },
      });
      // The production resolver mounts Commerce's native current buyer-fact
      // reader. A prebuilt Access passed to Kernel must already contain it.
      // Auth JWKS fetch stays lazy: nativeAuth is installed after Kernel, before
      // any request. Catalogue comes from Kernel's access factory during mount,
      // or from the finished composition for a later cold verifier.
      if (composedActions === undefined) throw new NativeContentSystemUnfinishedError();
      fresh = createKernelAccessResolver({
        pool: accessPool,
        tokens: tokenKeys,
        clock,
        deadlineNow: () => Date.now(),
        realmRoleReader,
        access: (config) =>
          createAccess({
            ...config,
            auth: {
              issuer,
              audience,
              jwksUrl: `${issuer}/.well-known/jwks.json`,
              fetch: async (input, init) => {
                const request = new Request(input, init);
                const response = await nativeAuth.handler(request);
                await observeJwks?.(request, response.clone());
                return response;
              },
            },
          }),
      }).resolveAccess({ actions: composedActions });
      return fresh;
    };
    // Compile the shared Access instance from Kernel's completed native catalogue.
    // Route-only reconstruction omits internal actions referenced by owner roles.
    const fileStore = memoryFileStore();
    const kernel = createKernel({
      receiptKeys: testReceiptKeys(),
      requestDeadlineMs: TEST_REQUEST_DEADLINE_MS,
      pool,
      routeKey,
      tokens: tokenKeys,
      clock,
      content: {
        fileStore,
        interactiveStore: fileStore,
        cursorNow: () => clock().getTime(),
        ...(options.includeRetainedReactionSets ? { reactionSetEnabled: retainedReactionSetEnabled } : {}),
      },
      access: (config) => {
        if (!config.actions) throw new TypeError('Native content system requires the composed action catalogue');
        composedActions = config.actions;
        return createFreshAccess();
      },
      onAccessReady(ready) {
        composedAccess = ready;
      },
      writeRate: createWriteRateLimiter({
        secret: crypto.randomUUID() + crypto.randomUUID(),
        overrides: writeRateOverrides,
      }),
      ratePeer: () => '127.0.0.1',
    });
    const createKernelForPool: ContentSystem['createKernelForPool'] = (
      targetPool,
      targetAccess = createFreshAccess(undefined, targetPool),
    ) =>
      createKernel({
        receiptKeys: testReceiptKeys(),
        requestDeadlineMs: TEST_REQUEST_DEADLINE_MS,
        pool: targetPool,
        routeKey,
        tokens: tokenKeys,
        clock,
        content: {
          fileStore,
          interactiveStore: fileStore,
          cursorNow: () => clock().getTime(),
          ...(options.includeRetainedReactionSets ? { reactionSetEnabled: retainedReactionSetEnabled } : {}),
        },
        access: () => targetAccess,
        writeRate: createWriteRateLimiter({
          secret: crypto.randomUUID() + crypto.randomUUID(),
          overrides: writeRateOverrides,
        }),
        ratePeer: () => '127.0.0.1',
      });
    if (composedAccess === undefined || composedActions === undefined) {
      throw new NativeContentSystemUnfinishedError();
    }
    const access = composedAccess;
    const actions = composedActions;
    const proofs = createNativeWorkflowProofPorts({ database: authPool });
    const bindings = createNativeAccountBindings({
      pool,
      access,
      // Native operator commands are deliberately private application ports.
      // Their construction requires their internal management declaration. This
      // is not installed in HTTP Access, the returned catalogue or client scopes;
      // ordinary registration does not acquire operator authority from it.
      actions: new Map([...LIFECYCLE_ACTIONS, ['account:manage', { anonymous: false }], ...actions]),
      routeKey,
      clock,
      referenceKeys,
      auth: () => nativeAuth,
      proofs: {
        workflow: proofs,
        provisioning: createProvisioningEvidenceVerifier({ database: authPool }),
        barriers: createBarrierProofVerifier({ database: authPool }),
      },
    });
    const pair = await generateKeyPair('ES256', { extractable: true });
    const privateKey = { ...(await exportJWK(pair.privateKey)), kid: namespace };
    host = await createAuthHost({
      database: authPool,
      systemDatabasePool: authPool,
      issuer,
      audience,
      secret: crypto.randomUUID() + crypto.randomUUID(),
      signing: { activeKid: privateKey.kid, privateKeys: [privateKey] },
      trustedAccess: bindings.trustedAccess,
      access: bindings.workflowPorts,
      accountOperations: (() => {
        const approvals = createWorkflowApprovals({
          pool,
          access,
          actions: new Map([...LIFECYCLE_ACTIONS, ...actions]),
          referenceKeys,
          creationBinding: (input: { registrationId: string; operationKey: string }) => proofs.creationBinding(input),
        });
        const ports: AccountOperationAccess = {
          context: () => ({ pool, deadline: Date.now() + 10000 }),
          approve: (token, input, context) => approvals.approve(token, input as never, context as never),
          resolveForCaller: (token, reference, operation, context) =>
            approvals.resolveForCaller(token, reference, operation as never, context as never),
          admitGroup: async () => false,
        };
        return ports;
      })(),
      stagingKey: crypto.getRandomValues(new Uint8Array(32)),
      maintenanceSchedule: '0 0 1 1 *',
      executorId: namespace,
    });
    nativeAuth = host.service;
    const ordinaryClient = { id: `${namespace}_ordinary`, kind: 'first-party' as const };
    // Auth validates both the issued consent and the registered client ceiling
    // when a durable step restores its initiator.
    const ordinaryScopeList = ordinaryScopes
      ? [...ordinaryScopes]
      : [...new Set([...actions.keys(), ...LIFECYCLE_ACTIONS.keys()])]
          .filter((action) => action !== 'media:complete')
          .sort();
    await nativeAuth.internal.registerClient({
      clientId: ordinaryClient.id,
      firstParty: true,
      scopes: ordinaryScopeList,
    });
    const registeredOrdinaryScopes = Object.freeze(ordinaryScopeList);
    const websiteKeyPair = await generateKeyPair('ES256', { extractable: true });
    const websiteKeyId = `${namespace}_website`;
    const websiteCallback = `${issuer}/native-content/callback`;
    // This fixture registers only mounted Kernel actions on its Website client.
    const websiteScopes = ['openid', 'offline_access', ...[...actions.keys()].filter(allowedWebsiteScope).sort()];
    await nativeAuth.internal.registerWebsiteClient({
      publicJwks: {
        keys: [{ ...(await exportJWK(websiteKeyPair.publicKey)), kid: websiteKeyId, alg: 'ES256', use: 'sig' }],
      } as PublicJwks,
      redirectUris: [websiteCallback],
      postLogoutRedirectUris: [`${issuer}/`],
      scopes: websiteScopes,
    });
    await host.start();

    const requestAuth = async (path: string, body: unknown, cookie = '') => {
      const request = new Request(`${issuer}${path}`, {
        method: 'POST',
        headers: {
          origin: issuer,
          'content-type': 'application/json',
          cookie,
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
        body: JSON.stringify(body),
      });
      return assertSetupResponse(await nativeAuth.handler(request), request);
    };
    const verifiedCredential = async (bearer: string): Promise<ContentCredential> => {
      const actor = await access.authenticate(bearer, { pool, deadline: Date.now() + 10000 });
      if (actor.kind !== 'account') throw new Error('Native Auth did not authenticate an account');
      return { bearer, actor };
    };
    const credential = async (response: Response): Promise<ContentCredential> => {
      const { access_token: bearer } = (await response.json()) as { access_token: string };
      return verifiedCredential(bearer);
    };
    const websiteAssertion = async (): Promise<string> => {
      const now = Math.floor(Date.now() / 1000);
      return new SignJWT({})
        .setProtectedHeader({ alg: 'ES256', kid: websiteKeyId })
        .setIssuer(WEBSITE_CLIENT_ID)
        .setSubject(WEBSITE_CLIENT_ID)
        .setAudience(issuer)
        .setIssuedAt(now)
        .setExpirationTime(now + 120)
        .setJti(randomBytes(24).toString('base64url'))
        .sign(websiteKeyPair.privateKey);
    };
    const websiteTokenRequest = async (fields: Record<string, string>) => {
      const form = new URLSearchParams({
        client_id: WEBSITE_CLIENT_ID,
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        client_assertion: await websiteAssertion(),
        resource: audience,
        ...fields,
      });
      const response = await nativeAuth.handler(
        new Request(`${issuer}/token`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
        }),
      );
      if (!response.ok)
        throw new Error(`Website Auth token request denied (${response.status}): ${await response.text()}`);
      const tokens = (await response.json()) as { access_token?: unknown; refresh_token?: unknown };
      if (typeof tokens.access_token !== 'string' || typeof tokens.refresh_token !== 'string')
        throw new Error('Website Auth did not return access and refresh tokens');
      return { access_token: tokens.access_token, refresh_token: tokens.refresh_token };
    };
    const refreshWebsite = async (refreshToken: string): Promise<ContentCredential> => {
      const tokens = await websiteTokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
      return verifiedCredential(tokens.access_token);
    };
    const websiteGrant = async (scopes: readonly string[], signIn: () => Promise<Response>) => {
      const requested = [...new Set(scopes)].sort();
      if (requested.some((scope) => !websiteScopes.includes(scope)))
        throw new TypeError('Website OAuth scopes must be registered protocol scopes or mounted kernel actions');
      const signed = await signIn();
      if (!signed.ok) throw new Error(`Website Auth sign-in denied (${signed.status}): ${await signed.text()}`);
      const cookie = signed.headers
        .getSetCookie()
        .map((value) => value.split(';')[0])
        .join('; ');
      if (!cookie.includes('session_token=')) throw new Error('Website Auth sign-in did not issue a session cookie');
      const verifier = randomBytes(48).toString('base64url');
      const state = randomBytes(24).toString('base64url');
      const authorize = new URL(`${issuer}/authorize`);
      authorize.search = new URLSearchParams({
        client_id: WEBSITE_CLIENT_ID,
        redirect_uri: websiteCallback,
        response_type: 'code',
        scope: [...new Set(['openid', 'offline_access', ...requested])].sort().join(' '),
        state,
        nonce: state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        resource: audience,
      }).toString();
      const authorization = await nativeAuth.handler(new Request(authorize, { headers: { cookie } }));
      if (![302, 303].includes(authorization.status))
        throw new Error(`Website Auth authorization denied (${authorization.status}): ${await authorization.text()}`);
      const location = new URL(authorization.headers.get('location') ?? '');
      if (`${location.origin}${location.pathname}` !== websiteCallback || location.searchParams.get('state') !== state)
        throw new Error('Website Auth returned an invalid authorization redirect');
      const code = location.searchParams.get('code');
      if (!code) throw new Error('Website Auth did not return an authorization code');
      return websiteTokenRequest({
        grant_type: 'authorization_code',
        code,
        redirect_uri: websiteCallback,
        code_verifier: verifier,
      });
    };
    const issueWebsite = async (input: { email: string; password: string; scopes: readonly string[] }) => {
      const tokens = await websiteGrant(input.scopes, () =>
        requestAuth(
          '/signin',
          {
            email: input.email,
            password: input.password,
            client_id: ordinaryClient.id,
            scope: registeredOrdinaryScopes.includes('media:read') ? ['media:read'] : registeredOrdinaryScopes,
          },
          '',
        ),
      );
      return verifiedCredential(tokens.access_token);
    };
    const password = 'ordinary native registration password';
    const signIn = async (input: Parameters<NativeContentSystem['auth']['issue']>[0]) => {
      // Auth checks current identity, registered client and consent itself. The
      // supplied delegation reference is resolved by its native assignment reader.
      const signed = await requestAuth(
        '/signin',
        {
          account_id: input.accountId,
          password,
          client_id: input.clientId,
          scope: input.scopes,
        },
        '',
      );
      const cookie = signed.headers
        .getSetCookie()
        .map((value) => value.split(';')[0])
        .join('; ');
      const identity = await credential(
        await requestAuth('/token', input.requestedBy === undefined ? {} : { requested_by: input.requestedBy }, cookie),
      );
      return { signed, identity };
    };
    const issue: NativeContentSystem['auth']['issue'] = async (input) => (await signIn(input)).identity;
    const person = async (name: string) => {
      const { accountId } = await host!.workflows.register({
        key: name,
        handle: name,
        email: `${name}@content.test`,
        password,
      });
      return issue({ accountId, clientId: ordinaryClient.id, scopes: registeredOrdinaryScopes });
    };
    const governance = await person('governance');
    await bootstrapGovernance(pool, governance.actor.accountId);
    // Fixture provisioning uses its own native client, independent of the suite's
    // ordinary scope ceiling. Bootstrap installs grants, never client consent.
    const grantorClientId = `${namespace}_grantor`;
    const grantorScopes = [
      'access:grant',

      'realm:create',
      'realm:manage',
      'subject:create',
      'account:suspend',
      'account:read',
      'account:update',
      'board:read',
      'thread:create',
      'thread:read',
      'post:create',
      'post:read',
      'report:create',
      'moderation:hide',
      'moderation:takedown',
      'moderation:read_reports',
    ];
    await nativeAuth.internal.registerClient({ clientId: grantorClientId, firstParty: true, scopes: grantorScopes });
    const grantor = await issue({
      accountId: governance.actor.accountId,
      clientId: grantorClientId,
      scopes: grantorScopes,
    });
    const [author, other, moderator, suspended] = await Promise.all([
      person('author'),
      person('other'),
      person('content-moderator'),
      person('suspended'),
    ]);
    const capture = async (request: Request) => ({ request, response: await kernel.handle(request) });
    const command = async (path: string, body: unknown, status: number) => {
      const request = new Request(`${audience}${path}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${grantor.bearer}`,
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
        body: JSON.stringify(body),
      });
      const response = await kernel.handle(request);
      if (response.status === 403) {
        const context = { pool, deadline: Date.now() + 10_000 };
        const actor = await access.authenticate(grantor.bearer, context);
        const authority = [];
        for (const action of grantorScopes) {
          const check = await accessCheck(access, actor, action, PLATFORM_RESOURCE, context);
          authority.push({ action, allowed: await check(pool) });
        }
        throw new Error(
          `Native setup ${path} denied: ${await response.text()}; current grantor authority ${JSON.stringify(authority)}`,
        );
      }
      await assertSetupResponse(response, request, status);
    };
    // Ordinary grant receipts on the Global parent, issued with the grantor's access:grant
    // token. Governance bootstrap installs the platform role and organization:create only;
    // Realm and Subject creation are separate receipts for the operator who provisions
    // boards and for the ordinary personas who may author later. Whether Access admits those
    // rows for Realm creation is Access-owned.
    for (const actor of [governance, author, other, moderator, suspended])
      await grantNativeCreationAuthority(kernel, grantor, actor.actor.accountId);
    await command(`/v1/accounts/${suspended.actor.accountId}:suspend`, { reason: 'Native suspended persona' }, 200);

    const deletion: AccountDeletionRuntime = {
      auth: {
        authPool,
        host,
        request: (path, body, headers) => requestAuth(path, body, headers?.get('cookie') ?? ''),
      },
      async person() {
        const name = `erase_${crypto.randomUUID().replaceAll('-', '')}`;
        const clientId = `${name}_client`;
        const deletionScopes = [...new Set([...registeredOrdinaryScopes, 'account:delete'])];
        const personPassword = 'ordinary native registration password';
        const email = `${name}@content.test`;
        await nativeAuth.internal.registerClient({ clientId, firstParty: true, scopes: deletionScopes });
        const { accountId } = await host!.workflows.register({
          key: name,
          handle: name,
          email,
          password: personPassword,
        });
        const signed = await requestAuth('/signin', {
          account_id: accountId,
          password: personPassword,
          client_id: clientId,
          scope: deletionScopes,
        });
        const cookie = signed.headers
          .getSetCookie()
          .map((value) => value.split(';')[0])
          .join('; ');
        const token = await credential(await requestAuth('/token', {}, cookie));
        const website = await issueWebsite({
          email,
          password: personPassword,
          scopes: ['media:create', 'media:complete', 'media:read_reservation', 'media:delete', 'realm:participate'],
        });
        return { accountId, bearer: token.bearer, websiteBearer: website.bearer };
      },
    };
    const system: NativeContentSystem = {
      database: { pool, admin, authPool, authAdmin },
      interactiveStore: fileStore,
      kernel,
      routeKey,
      tokenKeys,
      actors: { anonymous: null, author, other, moderator, suspended },
      auth: {
        ordinaryClient,
        ordinaryScopes: registeredOrdinaryScopes,
        issue,
        // Ordinary Auth renews access via its signed native session cookie,
        // rather than the website-only OAuth refresh protocol. Pass that real
        // cookie unchanged; Auth rechecks session, state, client and scopes.
        refresh: async ({ refreshToken }) => credential(await requestAuth('/token', {}, refreshToken)),
      },
      nativeAuth,
      access,
      createFreshAccess,
      createKernelForPool,
      actions,
      clock: { setCommandTime: setTime, setCursorVerificationTime: setTime },
      transport: { capture },
      close,
    };
    nativeRegistrations.set(system.database, (input) => host!.workflows.register(input));
    nativeOperators.set(system, governance);
    nativeGrantors.set(system, grantor);
    nativeAuthHandlers.set(system, (request) => host!.handler(request));
    websites.set(system, {
      async issue(input) {
        if (input.requestedBy !== undefined) throw new TypeError('Website OAuth credentials do not carry requestedBy');
        const grant = await websiteGrant(input.scopes, async () => {
          // Keep each ordinary sign-in and its grant on the same request path.
          const { signed, identity } = await signIn({
            accountId: input.accountId,
            clientId: ordinaryClient.id,
            scopes: author.actor.scopes,
          });
          if (identity.actor.accountId !== input.accountId)
            throw new Error('Native Auth could not establish the requested Website identity');
          return signed;
        });
        // The full fixture exercises rotation before returning the verified credential.
        const rotated = await refreshWebsite(grant.refresh_token);
        if (rotated.actor.accountId !== input.accountId)
          throw new Error('Website Auth identity changed during rotation');
        return rotated;
      },
      refresh: refreshWebsite,
    });
    registerAccountDeletionRuntime(system, deletion);
    return system;
  } catch (error) {
    try {
      await close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Native content construction and cleanup failed');
    }
    throw error;
  }
}
