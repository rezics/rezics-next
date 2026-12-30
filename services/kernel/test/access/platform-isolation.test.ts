import { expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { VAULT_WEB_CLIENT_ID, type PublicJwks } from '@rezics/auth';
import { createLocalJWKSet, exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { Client } from 'pg';
import { migratePlatform } from '../../scripts/migrations.ts';
import { changeVaultGrant } from '../../scripts/vault-grant.ts';
import { vaultGrantorRegistration, withVaultGrantor } from '../../scripts/vault-grantor.ts';
import { bootstrapGovernance } from '../../src/access/bootstrap-governance.ts';
import { readVaultGeneration } from '../../src/access/gates/vault-admission.ts';
import { createPool } from '../../src/database/pool.ts';
import { vaultAccessHandler } from '../../src/vault-access.ts';
import { cloneAuthDatabase } from '../support/auth-database.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { actionDeclarations, cookies, issuer, nativeFixture, password } from './native-account-bindings-fixture.ts';

const vaultOrigin = 'https://vault.rezics.test';
const callback = vaultOrigin + '/auth/callback';
const secret = () => randomBytes(32).toString('base64url');
type Fixture = Awaited<ReturnType<typeof nativeFixture>>;

async function vaultLogin(f: Fixture, accountId: string, key: CryptoKey) {
  const signed = await f.request('/signin', { account_id: accountId, password, client_id: 'login', scope: [] });
  expect(signed.status).toBe(200);
  const verifier = secret();
  const state = secret();
  const nonce = secret();
  const query = new URLSearchParams({
    client_id: VAULT_WEB_CLIENT_ID,
    redirect_uri: callback,
    response_type: 'code',
    scope: 'openid',
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  const granted = await f.host.handler(new Request(issuer + '/authorize?' + query, { headers: cookies(signed) }));
  expect(granted.status).toBe(302);
  const target = new URL(granted.headers.get('location')!);
  expect(target.origin + target.pathname).toBe(callback);
  expect(target.searchParams.get('state')).toBe(state);
  const assertion = await new SignJWT({})
    .setIssuer(VAULT_WEB_CLIENT_ID)
    .setSubject(VAULT_WEB_CLIENT_ID)
    .setAudience(issuer)
    .setJti(secret())
    .setIssuedAt()
    .setExpirationTime('60s')
    .setProtectedHeader({ alg: 'ES256', kid: 'vault' })
    .sign(key);
  const tokens = await f.host.handler(
    new Request(issuer + '/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: VAULT_WEB_CLIENT_ID,
        grant_type: 'authorization_code',
        code: target.searchParams.get('code')!,
        code_verifier: verifier,
        redirect_uri: callback,
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        client_assertion: assertion,
      }),
    }),
  );
  expect(tokens.status).toBe(200);
  const keys = createLocalJWKSet(await (await f.request('/.well-known/jwks.json')).json());
  const { payload } = await jwtVerify((await tokens.json()).id_token, keys, {
    algorithms: ['ES256'],
    issuer,
    audience: VAULT_WEB_CLIENT_ID,
  });
  expect(payload).toMatchObject({ sub: accountId, nonce, sid: expect.any(String) });
  return payload.sid;
}

function privateRequest(url: string, token: string, body: object) {
  return new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  });
}

async function exercise(main: Awaited<ReturnType<typeof openIsolatedDatabase>>, f: Fixture, sessionSecret: string) {
  const governor = await f.person('isolation_governor');
  const { accountId } = await f.person('isolation_reader');
  await bootstrapGovernance(f.pool, governor.accountId);
  const vault = await generateKeyPair('ES256', { extractable: true });
  await f.host.service.internal.registerVaultClient({
    origin: vaultOrigin,
    publicJwks: {
      keys: [{ ...(await exportJWK(vault.publicKey)), kid: 'vault', alg: 'ES256', use: 'sig' }],
    } as PublicJwks,
  });
  await f.host.service.internal.registerClient(vaultGrantorRegistration);
  const accessSecret = secret();
  const admission = vaultAccessHandler(accessSecret, (id, deadline) => readVaultGeneration(f.pool, id, deadline));
  const access = () =>
    admission(privateRequest('http://platform/internal/vault/access', accessSecret, { account: accountId }));
  const enter = async () => {
    const session = await vaultLogin(f, accountId, vault.privateKey);
    const [grant, live] = await Promise.all([
      access(),
      f.host.service.handler(
        privateRequest(issuer + '/internal/vault/session', sessionSecret, { account: accountId, session }),
      ),
    ]);
    expect(live.status).toBe(204);
    expect(grant.status).toBe(200);
    expect(await grant.json()).toEqual({ generation: expect.any(String) });
    return session;
  };
  const send = (request: Request) => f.host.service.handler(request);
  await withVaultGrantor(
    issuer,
    governor.accountId,
    password,
    async (bearer) => {
      const change = (operation: 'grant' | 'revoke') =>
        changeVaultGrant(f.pool, bearer, operation, accountId, crypto.randomUUID(), {
          issuer,
          audience: 'https://ordinary.api.test',
          jwksUrl: issuer + '/.well-known/jwks.json',
          fetch: () => f.request('/.well-known/jwks.json'),
        });
      await change('grant');
      const first = await enter();

      const name = new URL(main.url).pathname.slice(1);
      if (!/^kernel_test_[0-9a-f]{32}$/.test(name)) throw new Error('Expected a disposable Main clone');
      await main.admin.query(`ALTER DATABASE "${name}" SET lock_timeout = '250ms'`);
      await main.admin.query(`ALTER DATABASE "${name}" ALLOW_CONNECTIONS true`);
      const maintenance = new Client(main.url);
      await maintenance.connect();
      try {
        await maintenance.query('BEGIN');
        await maintenance.query("SET LOCAL idle_in_transaction_session_timeout = '60s'");
        await maintenance.query('ALTER TABLE library.progress_session ADD COLUMN isolation_probe boolean');
        await maintenance.query('ALTER TABLE access.account ADD COLUMN isolation_probe boolean');
        expect(await enter()).not.toBe(first);
        await change('revoke');
        expect((await access()).status).toBe(403);
        await maintenance.query('ROLLBACK');
      } finally {
        await maintenance.end();
      }
    },
    send,
  );
}

test('Account and both hosted Vault authorities work with Main offline and during Main DDL', async () => {
  const source = process.env.DATABASE_URL!;
  const empty = new URL(source);
  empty.pathname = '/template0';
  const platform = await openIsolatedDatabase(empty);
  const pool = createPool(platform.url);
  let main: Awaited<ReturnType<typeof openIsolatedDatabase>> | undefined;
  let fixture: Fixture | undefined;
  try {
    await migratePlatform(platform.url);
    const marker = await pool.query(`SELECT singleton FROM platform_control.installation
      WHERE to_regclass('library.progress_session') IS NULL AND to_regclass('semantic.subject') IS NULL`);
    expect(marker.rows).toEqual([{ singleton: true }]);
    main = await openIsolatedDatabase('DATABASE_URL', { templateOnly: true });
    // A fallback to the test process's usual Main connection must also fail.
    process.env.DATABASE_URL = main.url;
    const key = await generateKeyPair('ES256', { extractable: true });
    const privateKey = { ...(await exportJWK(key.privateKey)), kid: 'isolated-account' };
    const vaultSessionSecret = secret();
    fixture = await nativeFixture(pool, undefined, {
      database: await cloneAuthDatabase('isolated'),
      privateKey,
      actions: actionDeclarations(vaultGrantorRegistration.scopes),
      vaultSessionSecret,
    });
    await exercise(main, fixture, vaultSessionSecret);
  } finally {
    process.env.DATABASE_URL = source;
    await closeDatabaseResources(
      () => fixture?.close(),
      () => pool.end(),
      platform.close,
      () => main?.close(),
    );
  }
}, 180_000);
