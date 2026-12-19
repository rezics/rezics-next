import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { exportJWK, generateKeyPair } from 'jose';
import { Pool } from 'pg';
import {
  createAuthService,
  WEBSITE_CLIENT_ID,
  type AuthService,
  type AccessAccount,
  type PublicJwks,
} from '../../../../services/auth/src/index.ts';
import { migrate } from '../../../../services/auth/scripts/database.ts';
import { trustedAccessPorts } from '../../../../services/auth/test/support/trusted-access.ts';
import { startDevServer } from './dev-server.ts';

type Authority = { workspace: string; sync: string; key: string; env: NodeJS.ProcessEnv };

// Run the production Website session routes and Auth issuer with a synthetic Access account.
// Both databases live in the private cluster that the Vault journey owns.
export async function startWebsite({ workspace, sync, key, env }: Authority) {
  if (env.PGHOST !== workspace || env.PGUSER !== 'fixture') throw Error('Expected a private Vault fixture.');
  execFileSync('createdb', ['account'], { cwd: workspace, env, stdio: 'pipe' });
  const url = 'postgres://fixture@localhost/account?sslmode=disable&host=' + encodeURIComponent(workspace);
  migrate(url);
  const database = new Pool({ connectionString: url, max: 6 });
  const audience = 'https://api.example.invalid';
  const scopes = ['openid', 'offline_access', 'media:read'];
  const password = randomBytes(32).toString('base64url');
  const email = 'pairing@example.invalid';
  const subject: AccessAccount = {
    accountId: '00000000-0000-7000-8000-123400000091',
    kind: 'actor',
    state: 'pending',
    authnEpoch: 1,
    automated: false,
  };
  let web: Awaited<ReturnType<typeof startDevServer>> | undefined;
  let service: AuthService;
  const auth = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: (request) => service.handler(request) });
  const issuer = 'http://127.0.0.1:' + auth.port;
  async function close() {
    try {
      await web?.stop();
    } finally {
      await auth.stop(true);
      await database.end();
    }
  }
  try {
    const signing = {
      ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)),
      kid: 'account',
      alg: 'ES256',
    };
    const client = await generateKeyPair('ES256', { extractable: true });
    const jwk = { kid: 'vault-website', alg: 'ES256', use: 'sig' };
    const privateJwk = { ...(await exportJWK(client.privateKey)), ...jwk };
    const publicJwks = { keys: [{ ...(await exportJWK(client.publicKey)), ...jwk }] } as PublicJwks;
    service = await createAuthService({
      database,
      issuer,
      audience,
      secret: randomBytes(48).toString('base64url'),
      signing: { activeKid: signing.kid, privateKeys: [signing] },
      trustedAccess: trustedAccessPorts({
        async readAccount(id) {
          return id === subject.accountId ? subject : null;
        },
        async authorizeProvisioning(id) {
          if (subject.state !== 'pending' || id !== subject.accountId) throw Error('Unknown fixture account');
          return { accountId: id };
        },
      }),
    });
    await service.internal.registerClient({ clientId: 'login', firstParty: true, scopes: ['media:read'] });
    await service.internal.provisionPassword({ authorization: subject.accountId, email, password });
    subject.state = 'active';
    const state = join(workspace, 'web-state');
    const cache = join(workspace, 'web-cache');
    mkdirSync(state);
    mkdirSync(cache);
    web = await startDevServer({
      cwd: join(import.meta.dir, '../..'),
      exclusive: true,
      firstPath: '/@vite/client',
      warmUpPaths: [],
      env: {
        WEB_TEST_STATE_DIR: state,
        WEB_VITE_CACHE_DIR: cache,
        WORKER_INSPECTOR_PORT: '0',
        PUBLIC_ORIGIN: 'http://127.0.0.1:0',
        SITE_ORIGINS: 'http://127.0.0.1:0',
        AUTH_ISSUER: issuer,
        API_RESOURCE: audience,
        WEBSITE_CLIENT_ID,
        WEBSITE_CLIENT_KEY: JSON.stringify(privateJwk),
        WEBSITE_SCOPES: scopes.join(' '),
        VAULT_ORIGIN: sync,
        VAULT_PAIRING_SECRET: key,
      },
    });
    await service.internal.registerWebsiteClient({
      publicJwks,
      redirectUris: [web.origin + '/auth/callback'],
      postLogoutRedirectUris: [web.origin + '/'],
      scopes,
    });
    return {
      env: { VAULT_WEBSITE: web.origin, VAULT_PAIRING_SECRET: key },
      issuer,
      site: web.origin,
      id: subject.accountId,
      login: { email, password, client_id: 'login', scope: ['media:read'] },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
