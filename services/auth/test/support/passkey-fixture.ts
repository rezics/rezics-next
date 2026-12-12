import { authenticator } from './passkey-authenticator.ts';
import { configureTestReceiptKeys } from '../../../kernel/test/support/receipt-keys.ts';
import { trustedAccessPorts } from './trusted-access.ts';
import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { exportJWK, generateKeyPair } from 'jose';
import { kernelTestDatabase, migrate } from '../../scripts/database.ts';
import { newId, routeOf } from '../../../kernel/src/route/route.ts';
import { createAuthService, type AuthService, type CredentialAuthorizationInput } from '../../src/index.ts';
import { credentialEffectTransport } from '../../src/host.ts';

export const issuer = 'https://auth.rezics.com';
const password = 'correct horse battery staple';
export const cookies = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((s) => s.split(';')[0])
    .join('; ');

export function passkeyDatabase() {
  // Passkey operations span Auth and Access in the same database. Use a private
  // copy of the check's migrated Kernel template and add Auth to that copy.
  const db = kernelTestDatabase();
  try {
    migrate(db.url);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

type PasskeyStore = { pool: Pool; kernelPool: Pool; url: string };

export async function passkeyFixture(supplied?: PasskeyStore) {
  if (supplied) return preparePasskeys(supplied, async () => {});
  const database = passkeyDatabase();
  const pool = new Pool({ connectionString: database.url });
  const kernelPool = new Pool({ connectionString: database.url });
  async function close() {
    try {
      await Promise.all([pool.end(), kernelPool.end()]);
    } finally {
      database.close();
    }
  }
  try {
    return await preparePasskeys({ pool, kernelPool, url: database.url }, close);
  } catch (error) {
    await close();
    throw error;
  }
}

async function preparePasskeys({ pool, kernelPool, url }: PasskeyStore, close: () => Promise<void>) {
  configureTestReceiptKeys(kernelPool);
  const previousUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = url;
  let native;
  try {
    native = {
      ...(await import('../../../kernel/src/access/index.ts')),
      ...(await import('../../../kernel/src/access/auth-credential-capability.ts')),
      ...(await import('../../../kernel/src/access/workflow-approvals.ts')),
      ...(await import('../../../kernel/src/access/operator.ts')),
      ...(await import('../../../kernel/src/access/auth-bindings.ts')),
    };
  } finally {
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  }
  const {
    createAccess,
    createCredentialCapability,
    createWorkflowApprovals,
    createOperatorCommands,
    createAuthBindings,
  } = native;
  let service: AuthService;
  const actions = new Map([['account:manage', { anonymous: false }]]);
  const access = createAccess({
    actions,
    auth: {
      issuer,
      audience: 'https://api.rezics.com',
      jwksUrl: `${issuer}/.well-known/jwks.json`,
      fetch: async () => service.handler(new Request(`${issuer}/.well-known/jwks.json`)),
    },
  });
  const referenceKeys = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(27)]]) };
  const operators = createOperatorCommands({ pool: kernelPool, access, actions, managementAction: 'account:manage' });
  const capability = createCredentialCapability({
    pool: kernelPool,
    access,
    operators,
    workflowApprovals: createWorkflowApprovals({ pool: kernelPool, access, actions, referenceKeys }),
    referenceKeys,
    accessTokenForProof: (proof) => service.internal.accessTokenForProof(proof),
    verifyCredentialEffect: (reference, expected) => service.internal.verifyCredentialEffect(reference, expected),
  });
  const pair = await generateKeyPair('ES256', { extractable: true });
  const signing = { ...(await exportJWK(pair.privateKey)), kid: 'passkey-signer' };
  const options = {
    database: pool,
    issuer,
    audience: 'https://api.rezics.com',
    secret: 'passkey-fixture-persistent-secret-32-bytes',
    signing: { activeKid: signing.kid, privateKeys: [signing] },
    trustedAccess: trustedAccessPorts({
      ...createAuthBindings({
        pool: kernelPool,
        consumeAuthAuthorization: (input) => capability.consumeAuthAuthorization(input as CredentialAuthorizationInput),
      }),
      // Provisioning is fixture setup; all credential approvals, consumption and
      // floor changes below use the installed kernel capability.
      async readProvisioningAccount(id: string) {
        const row = (
          await kernelPool.query('SELECT state FROM access.account WHERE route=$1 AND account_id=$2', [routeOf(id), id])
        ).rows[0];
        return row
          ? {
              accountId: id,
              kind: 'actor' as const,
              state: row.state,
              authnEpoch: 1,
              automated: false,
              registrationId: id,
              expiresAt: new Date(Date.now() + 60000).toISOString(),
            }
          : null;
      },
      authorizeProvisioning: async (accountId: string) => ({ accountId }),
      approveCredentialEffect: capability.approveCredentialEffect,
      revalidateCredentialEffect: capability.revalidateCredentialEffect,
      advanceCredentialFloor: capability.advanceCredentialFloor,
    }),
  };
  service = await createAuthService(options);
  const handle = credentialEffectTransport(service, (r) => service.handler(r), options);
  const request = (path: string, body?: unknown, cookie = '') =>
    handle(
      new Request(`${issuer}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { origin: issuer, 'content-type': 'application/json', cookie },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  await service.internal.registerClient({ clientId: 'login', firstParty: true, scopes: ['account:manage'] });
  async function person() {
    const id = newId(0x9130);
    await kernelPool.query(
      `INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','pending',$3)`,
      [routeOf(id), id, newId(routeOf(id)!)],
    );
    await service.internal.provisionPassword({ authorization: id, email: `${id}@passkey.test`, password });
    await kernelPool.query(`UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2`, [
      routeOf(id),
      id,
    ]);
    await operators.provisionManagementDefaults({ operatorAccountId: id, key: randomUUID() });
    return id;
  }
  async function login(id: string) {
    const response = await request('/signin', {
      account_id: id,
      password,
      client_id: 'login',
      scope: ['account:manage'],
    });
    expect(response.status).toBe(200);
    return cookies(response);
  }
  async function register(cookie: string, device = authenticator()) {
    const options = await request('/passkeys/register/options', {}, cookie);
    expect(options.status).toBe(200);
    const creation = await options.json();
    expect(creation).toMatchObject({
      rp: { id: 'rezics.com', name: 'REZICS' },
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    const ceremonyCookie = `${cookie}; ${cookies(options)}`;
    const body = { response: device.registration(creation), name: 'My device' };
    const response = await request('/passkeys/register', body, ceremonyCookie);
    expect(response.status).toBe(201);
    return { device, passkey: await response.json(), body, cookie: ceremonyCookie };
  }
  return {
    pool,
    kernelPool,
    service,
    options,
    request,
    person,
    login,
    register,
    close,
  };
}
