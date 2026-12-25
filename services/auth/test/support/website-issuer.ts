import { expect } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Pool } from 'pg';
import { testDatabase } from '../../scripts/database.ts';
import {
  createAuthService,
  WEBSITE_CLIENT_ID,
  type AccessAccount,
  type AuthService,
  type AuthServiceOptions,
  type PublicJwks,
  type WebsiteClientRegistration,
} from '../../src/index.ts';
import { trustedAccessPorts } from './trusted-access.ts';

export const scopes = ['openid', 'offline_access', 'media:create', 'media:read', 'media:complete'];
export const audience = 'https://api.rezics.test';
export const mediaActions = new Map(
  scopes.filter((scope) => scope.includes(':')).map((scope) => [scope, { anonymous: false }]),
);
export type WebsiteIssuer = Awaited<ReturnType<typeof createWebsiteIssuer>>;

/** Each suite owns the issuer, signing keys and migrated database across its service restarts. */
export async function createWebsiteIssuer({
  max = 10,
  beforeRead,
  readChooserProfiles,
  ...options
}: Pick<AuthServiceOptions, 'siteActions'> & {
  max?: number;
  beforeRead?(): void;
  readChooserProfiles?: AuthServiceOptions['trustedAccess']['readChooserProfiles'];
} = {}) {
  const accounts = new Map<string, AccessAccount>();
  const approvals = new Set<string>();
  const invalidations: string[] = [];
  const password = 'correct horse battery staple';
  let person = 100;
  let service: AuthService;
  const clientKey = await generateKeyPair('ES256', { extractable: true });
  const signingKey = await generateKeyPair('ES256', { extractable: true });
  const publicJwks = {
    keys: [{ ...(await exportJWK(clientKey.publicKey)), kid: 'website-client', alg: 'ES256', use: 'sig' }],
  } as PublicJwks;
  const signing = {
    activeKid: 'issuer',
    privateKeys: [{ ...(await exportJWK(signingKey.privateKey)), kid: 'issuer', alg: 'ES256' }],
  };
  const fixture = testDatabase();
  const pool = new Pool({ connectionString: fixture.url, max });
  let server: ReturnType<typeof Bun.serve> | undefined;
  async function close() {
    try {
      await server?.stop(true);
    } finally {
      try {
        await pool.end();
      } finally {
        fixture.close();
      }
    }
  }
  try {
    server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: (request) => service.handler(request) });
    const issuer = 'http://127.0.0.1:' + server.port;
    const callback = issuer + '/website/callback';
    const config: AuthServiceOptions = {
      ...options,
      database: pool,
      issuer,
      audience,
      signing,
      secret: 'website-security-test-persistent-secret-32-bytes',
      vaultSessionSecret: randomBytes(32).toString('base64url'),
      trustedAccess: trustedAccessPorts({
        ...(readChooserProfiles ? { readChooserProfiles } : {}),
        async readAccount(id) {
          beforeRead?.();
          return accounts.get(id) ?? null;
        },
        async authorizeProvisioning(id) {
          if (!approvals.delete(id)) throw new Error('Missing trusted provisioning approval');
          return { accountId: id };
        },
        async invalidateAccount(proof) {
          const { accountId, previousEpoch, reason, websiteSessionId } = proof;
          if (reason !== 'consent-reduction') {
            expect(websiteSessionId).toBeString();
            expect(service.internal.verifyWebsiteSessionInvalidation(proof)).toBe(true);
            expect(service.internal.verifyWebsiteSessionInvalidation({ ...proof })).toBe(false);
          }
          invalidations.push(accountId);
          const account = accounts.get(accountId)!;
          account.authnEpoch = Math.max(account.authnEpoch, previousEpoch) + 1;
          return { accountId, minimumAuthnEpoch: account.authnEpoch, receiptId: `floor-${account.authnEpoch}` };
        },
      }),
    };
    async function restart(installedWebClients?: AuthServiceOptions['installedWebClients']) {
      service = await createAuthService({ ...config, ...(installedWebClients && { installedWebClients }) });
    }
    service = await createAuthService(config);
    await register();
    await service.internal.registerClient({ clientId: 'login', firstParty: true, scopes: ['media:read'] });

    function register(overrides: Partial<WebsiteClientRegistration> = {}) {
      return service.internal.registerWebsiteClient({
        publicJwks,
        redirectUris: [callback],
        postLogoutRedirectUris: [`${issuer}/`],
        scopes,
        ...overrides,
      });
    }
    async function login(id = `00000000-0000-7000-8000-${(++person).toString(16).padStart(12, '0')}`) {
      const account: AccessAccount = {
        accountId: id,
        kind: 'actor',
        state: 'pending',
        authnEpoch: 1,
        automated: false,
      };
      accounts.set(id, account);
      approvals.add(id);
      await service.internal.provisionPassword({ authorization: id, email: `${id}@example.test`, password });
      account.state = 'active';
      return { id, cookie: await sessionCookie(id) };
    }
    async function sessionCookie(id: string, profile = { client_id: 'login', scope: ['media:read'] }) {
      const response = await fetch(`${issuer}/signin`, {
        method: 'POST',
        headers: { origin: issuer, 'content-type': 'application/json' },
        body: JSON.stringify({ email: `${id}@example.test`, password, ...profile }),
      });
      expect(response.status).toBe(200);
      return response.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; ');
    }
    function authorization(cookie: string, overrides: Record<string, string | null> = {}) {
      const verifier = randomBytes(48).toString('base64url');
      const url = new URL(`${issuer}/authorize`);
      url.search = new URLSearchParams({
        client_id: WEBSITE_CLIENT_ID,
        redirect_uri: callback,
        response_type: 'code',
        scope: scopes.join(' '),
        state: randomBytes(24).toString('base64url'),
        nonce: randomBytes(24).toString('base64url'),
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        resource: audience,
      }).toString();
      for (const [key, value] of Object.entries(overrides))
        value === null ? url.searchParams.delete(key) : url.searchParams.set(key, value);
      return { url, verifier, response: () => fetch(url, { headers: { cookie }, redirect: 'manual' }) };
    }
    async function grant(cookie: string) {
      const auth = authorization(cookie);
      const response = await auth.response();
      if (response.status !== 302) {
        const [body, transitions, dependencies, consent] = await Promise.all([
          response
            .clone()
            .json()
            .catch(() => undefined) as Promise<{ error?: unknown } | undefined>,
          pool.query<{ state: string }>(
            'SELECT state FROM auth_kind_consent_transition WHERE client_id=$1 ORDER BY updated_at DESC LIMIT 3',
            [WEBSITE_CLIENT_ID],
          ),
          pool.query<{ count: string }>(
            'SELECT count(*)::text AS count FROM auth_kind_consent_dependency WHERE client_id=$1 AND active',
            [WEBSITE_CLIENT_ID],
          ),
          pool.query<{ count: string }>('SELECT count(*)::text AS count FROM auth_consent WHERE client_id=$1', [
            WEBSITE_CLIENT_ID,
          ]),
        ]);
        const code = typeof body?.error === 'string' ? body.error : 'absent';
        throw new Error(
          `website authorize expected 302, received ${response.status} (${code}); consent rows=${consent.rows[0]?.count}; transitions=${transitions.rows.map((row) => row.state).join(',')}; active dependencies=${dependencies.rows[0]?.count}`,
        );
      }
      return {
        code: new URL(response.headers.get('location')!).searchParams.get('code')!,
        verifier: auth.verifier,
        url: auth.url,
      };
    }
    async function assertion(
      overrides: Record<string, unknown> = {},
      key = clientKey.privateKey,
      kid = 'website-client',
    ) {
      const now = Math.floor(Date.now() / 1000);
      return new SignJWT({
        iss: WEBSITE_CLIENT_ID,
        sub: WEBSITE_CLIENT_ID,
        aud: issuer,
        iat: now,
        exp: now + 120,
        jti: randomBytes(24).toString('base64url'),
        ...overrides,
      })
        .setProtectedHeader({ alg: 'ES256', kid })
        .sign(key);
    }
    async function fields(values: Record<string, string>, proof = assertion()) {
      return new URLSearchParams({
        client_id: WEBSITE_CLIENT_ID,
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        client_assertion: await proof,
        resource: audience,
        ...values,
      });
    }
    function post(path: string, body: URLSearchParams, headers: Record<string, string> = {}) {
      return fetch(`${issuer}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
        body,
        redirect: 'manual',
      });
    }
    function exchange(code: string, verifier: string) {
      return token({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: callback });
    }
    async function issue(cookie: string) {
      const code = await grant(cookie);
      const response = await exchange(code.code, code.verifier);
      expect(response.status).toBe(200);
      return response.json();
    }
    function refresh(refreshToken: string) {
      return token({ grant_type: 'refresh_token', refresh_token: refreshToken });
    }

    async function token(values: Record<string, string>) {
      return post('/token', await fields(values));
    }
    return {
      accounts,
      vaultSessionSecret: config.vaultSessionSecret!,
      invalidations,
      pool,
      issuer,
      callback,
      clientKey,
      signingKey,
      publicJwks,
      get service() {
        return service;
      },
      close,
      restart,
      register,
      login,
      sessionCookie,
      authorization,
      grant,
      assertion,
      fields,
      post,
      exchange,
      issue,
      refresh,
      token,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
