import {
  allowedWebsiteScope,
  isSignInAuthenticationMethods,
  LAUNCHER_DEVICE_SCOPES,
  WEBSITE_CLIENT_ID,
} from '@rezics/auth-contract';
import { WEBSITE_ORIGIN_LIMIT } from '../../../packages/auth-contract/src/website-origins.ts';
import { nativeProtocolClient } from './erasure-attribution.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { compactVerify, createLocalJWKSet, decodeProtectedHeader, errors, jwtVerify } from 'jose';
import type { JWTPayload } from 'jose';
import type { Pool, PoolClient } from 'pg';
import type { BetterAuthPlugin } from 'better-auth';
import { APIError } from 'better-auth/api';
import type { AuthServiceOptions, PublicJwks, SessionProof, WebsiteClientRegistration } from './index.ts';
import { publicCredential } from './key-credentials.ts';
import { issuerOrigin, readOAuthForm } from './issuer.ts';
import type { deviceAuthorization } from './device-authorization.ts';

export { WEBSITE_CLIENT_ID };
export const VAULT_WEB_CLIENT_ID = 'rezics-vault-web';
type WebClientId = typeof WEBSITE_CLIENT_ID | typeof VAULT_WEB_CLIENT_ID;
const protocolScopes = ['openid', 'offline_access'];
const hash = (value: string) => createHash('sha256').update(value).digest('base64url');
const assertionType = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';
type RefusalCode =
  | 'invalid_request'
  | 'invalid_client'
  | 'invalid_grant'
  | 'unsupported_grant_type'
  | 'invalid_scope'
  | 'invalid_target'
  | 'authorization_pending'
  | 'slow_down'
  | 'access_denied'
  | 'expired_token';
class ProtocolRefused extends Error {
  constructor(readonly code: RefusalCode) {
    super(code);
  }
}
function deny(code: RefusalCode): never {
  throw new ProtocolRefused(code);
}
async function jsonRecord(response: Response): Promise<Record<string, unknown> | undefined> {
  return protocolRecord(await response.clone().json());
}
const authorizationParameters = new Set([
  'client_id',
  'redirect_uri',
  'response_type',
  'scope',
  'state',
  'nonce',
  'code_challenge',
  'code_challenge_method',
  'resource',
  'prompt',
  'max_age',
]);
function asksForLogin(prompt: string | null) {
  return (prompt ?? '').split(' ').includes('login');
}
/** OIDC max_age is the elapsed seconds since auth_time. Zero is never fresh. */
function authenticationIsStale(authTime: number, maxAge: string | null) {
  if (maxAge === null || !/^(0|[1-9]\d*)$/.test(maxAge)) return false;
  const seconds = Number(maxAge);
  if (!Number.isSafeInteger(seconds)) return false;
  if (seconds === 0) return true;
  return Math.floor(Date.now() / 1000) - authTime > seconds;
}
/** Keep the provider's signed query bytes. Re-encoding would change the signature. */
function stepUpLocation(location: string, issuer: string) {
  const login = '/login';
  const absolute = `${issuer}${login}`;
  if (location === absolute || location.startsWith(`${absolute}?`)) return `/step-up${location.slice(absolute.length)}`;
  if (location === login || location.startsWith(`${login}?`)) return `/step-up${location.slice(login.length)}`;
  return undefined;
}
function invalidJwt(error: unknown) {
  return (
    error instanceof errors.JOSEError &&
    !(error instanceof errors.JWKInvalid) &&
    !(error instanceof errors.JWKSInvalid) &&
    !(error instanceof errors.JWKSMultipleMatchingKeys) &&
    !(error instanceof errors.JWKSTimeout)
  );
}
function failure(code: RefusalCode | 'temporarily_unavailable') {
  return Response.json(
    { error: code },
    {
      status: code === 'temporarily_unavailable' ? 503 : code === 'invalid_client' ? 401 : 400,
      headers: { 'cache-control': 'no-store' },
    },
  );
}
function protocolRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}
function protocolErrorCode(value: unknown): RefusalCode | undefined {
  const error = protocolRecord(value)?.error;
  if (typeof error !== 'string') return;
  switch (error) {
    case 'invalid_request':
    case 'invalid_client':
    case 'invalid_grant':
    case 'unsupported_grant_type':
    case 'invalid_scope':
    case 'invalid_target':
    case 'authorization_pending':
    case 'slow_down':
    case 'access_denied':
    case 'expired_token':
      return error;
  }
}

type WebsiteRevocationStage =
  | 'issuer'
  | 'form'
  | 'fields'
  | 'client-proof'
  | 'resource'
  | 'refresh-lookup'
  | 'native-assertion'
  | 'session-read'
  | 'session-remember'
  | 'access-floor'
  | 'native-family';
type WebsiteRevocationObservation = {
  stage: WebsiteRevocationStage;
  nativeStatus?: number;
  nativeCode?: RefusalCode | 'unsupported_token_type';
};
const revocationObservation = new AsyncLocalStorage<WebsiteRevocationObservation>();

/** Used by the isolated loopback walk to correlate closed values with its exact response. */
export async function observeWebsiteRevocation<T>(run: () => Promise<T>) {
  const observation: WebsiteRevocationObservation = { stage: 'issuer' };
  const response = await revocationObservation.run(observation, run);
  return { response, observation };
}
async function protocolResponse(run: () => Promise<Response>, token: boolean) {
  try {
    const response = await run();
    if (response.status >= 500) return failure('temporarily_unavailable');
    if (response.status >= 400) {
      if (!token) return failure('invalid_request');
      const error = protocolErrorCode(await jsonRecord(response));
      return failure(error ?? 'temporarily_unavailable');
    }
    const headers = new Headers(response.headers);
    headers.set('cache-control', 'no-store');
    return new Response(response.body, { status: response.status, headers });
  } catch (error) {
    return failure(
      error instanceof ProtocolRefused ? (token ? error.code : 'invalid_request') : 'temporarily_unavailable',
    );
  }
}

type Session = {
  id: string;
  userId: string;
  clientId: string;
  grantedScope: string;
  authnEpoch: number;
  authTime: number;
  authMethods: string;
  expiresAt: Date;
};
type Client = { scopes: string[]; jwks: string; redirectUris: string[]; postLogoutRedirectUris: string[] };
interface NativePort {
  handler(request: Request): Promise<Response>;
  api: {
    getSession(input: {
      headers: Headers;
      query: { disableCookieCache: true; disableRefresh: true };
    }): Promise<{ session: Session } | null>;
  };
}
export function websiteRoutes(input: {
  options: AuthServiceOptions;
  scopeLimit: number;
  database: Pool;
  materialize(accountId: string, clientId: string, scopes: string[], firstParty: boolean): Promise<void>;
  native: () => NativePort;
  withIssuance<T>(clientId: string, run: () => Promise<T>): Promise<T>;
  sessionProof(headers: Headers): Promise<SessionProof>;
  getJwks(): Promise<PublicJwks>;
  device?: Pick<ReturnType<typeof deviceAuthorization>, 'discovery' | 'protocol'>;
}) {
  const { options, database } = input;
  const issuance = new AsyncLocalStorage<{ clientId: WebClientId; session: Session; scopes: string[] }>();
  const assertionAdmission = new AsyncLocalStorage<() => Promise<void>>();
  const logoutAdmission = new AsyncLocalStorage<boolean>();
  const invalidationProof = new AsyncLocalStorage<{ input: unknown; live: boolean }>();
  async function nativeToken(
    clientId: WebClientId,
    request: Request,
    fields: URLSearchParams,
    selected?: { session: Session; scopes: string[] },
  ) {
    return input.withIssuance(clientId, async () => {
      const code = fields.get('grant_type') === 'authorization_code' ? fields.get('code') : null;
      const lock = code ? `auth-website-code:${hash(code)}` : null;
      // The provider establishes a family before consuming the code. Serialize
      // that whole native operation so a replay observes the consumed code and
      // revokes the family instead of colliding on its PostgreSQL primary key.
      // The issuance connection holds this lock across native transactions.
      if (lock) await database.query('SELECT pg_advisory_lock(hashtextextended($1,0))', [lock]);
      try {
        const run = () =>
          nativeProtocolClient.run(clientId, () =>
            input.native().handler(nativeRequest(request, '/oauth2/token', fields)),
          );
        return await (selected ? issuance.run({ ...selected, clientId }, run) : run());
      } finally {
        if (lock) await database.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [lock]);
      }
    });
  }
  async function findClient(clientId: WebClientId): Promise<Client | undefined> {
    const installed = options.installedWebClients;
    if (installed && !(clientId === VAULT_WEB_CLIENT_ID ? installed.vault : installed.website)) return;
    const row = (
      await database.query<Client>(
        `SELECT scopes,jwks,"redirectUris","postLogoutRedirectUris"
      FROM auth_client WHERE client_id=$1 AND first_party AND "tokenEndpointAuthMethod"='private_key_jwt'
      AND NOT disabled AND NOT erasure_fenced AND metadata IS NULL AND "referenceId" IS NULL
      AND NOT EXISTS (SELECT 1 FROM auth_client_reduction WHERE client_id=$1)
      AND ($1=$3 OR EXISTS (SELECT 1 FROM "oauthResource" WHERE identifier=$2 AND "customClaims" IS NULL))`,
        [clientId, options.audience, VAULT_WEB_CLIENT_ID],
      )
    ).rows[0];
    return row;
  }
  async function client(clientId: WebClientId = WEBSITE_CLIENT_ID): Promise<Client> {
    return (await findClient(clientId)) ?? deny('invalid_client');
  }
  async function proof(clientId: WebClientId, session: Session, scopes: string[], initialAuthorization = false) {
    const account = await options.trustedAccess.readAccount(session.userId);
    if (
      !account ||
      account.accountId !== session.userId ||
      account.kind !== 'actor' ||
      account.state !== 'active' ||
      account.automated ||
      account.fenced ||
      !Number.isSafeInteger(account.authnEpoch) ||
      session.authnEpoch !== account.authnEpoch ||
      session.expiresAt <= new Date() ||
      !Number.isSafeInteger(session.authTime) ||
      session.authTime > Math.floor(Date.now() / 1000) ||
      !isSignInAuthenticationMethods(session.authMethods.split(' '))
    )
      deny('invalid_grant');
    const protectedSession = await database.query<{ temporary: boolean | null }>(
      `
      SELECT s.temporary FROM auth_device_policy p LEFT JOIN auth_installation_session s ON s.session_id=$2
      WHERE p.account_id=$1`,
      [session.userId, session.id],
    );
    const device = protectedSession.rows[0];
    if (
      device &&
      (device.temporary === null ||
        (device.temporary && (clientId === VAULT_WEB_CLIENT_ID || scopes.includes('offline_access'))))
    )
      deny('invalid_grant');
    const registered = await client(clientId);
    if (scopes.some((scope) => !registered.scopes.includes(scope))) deny('invalid_scope');
    // The existing first-party consent projection is also the reduction index.
    // Its current contents never supply resource or principal grants.
    const consent = (
      await database.query<{ scopes: string[]; pending_scopes: string[] | null }>(
        'SELECT scopes,pending_scopes FROM auth_consent WHERE account_id=$1 AND client_id=$2',
        [session.userId, clientId],
      )
    ).rows[0];
    if (
      (!consent && !initialAuthorization) ||
      (consent &&
        scopes.some(
          (scope) =>
            !consent.scopes.includes(scope) || (consent.pending_scopes && !consent.pending_scopes.includes(scope)),
        ))
    )
      deny('invalid_grant');
    return session;
  }
  /** Issuance hooks run inside the native token endpoint. A concurrent Access
   * invalidation or revocation is a refused grant there, never a server error. */
  async function recheck(clientId: WebClientId, session: Session, scopes: string[]) {
    try {
      await proof(clientId, session, scopes);
    } catch (error) {
      if (error instanceof ProtocolRefused)
        throw new APIError(error.code === 'invalid_client' ? 'UNAUTHORIZED' : 'BAD_REQUEST', { error: error.code });
      throw error;
    }
  }
  async function nativeSession(id: string): Promise<Session> {
    return (await database.query<Session>('SELECT * FROM session WHERE id=$1', [id])).rows[0] ?? deny('invalid_grant');
  }
  async function assertion(fields: URLSearchParams, clientId: WebClientId = WEBSITE_CLIENT_ID) {
    if (
      fields.get('client_id') !== clientId ||
      fields.get('client_assertion_type') !== assertionType ||
      fields.has('client_secret')
    )
      deny('invalid_client');
    const value = fields.get('client_assertion') ?? deny('invalid_client');
    const keys: PublicJwks = JSON.parse((await client(clientId)).jwks);
    let header;
    try {
      header = decodeProtectedHeader(value);
    } catch {
      deny('invalid_client');
    }
    try {
      if (
        header.alg !== 'ES256' ||
        typeof header.kid !== 'string' ||
        !header.kid ||
        header.jwk ||
        header.jku ||
        header.x5u
      )
        deny('invalid_client');
      const { payload } = await jwtVerify(value, createLocalJWKSet(keys), {
        issuer: clientId,
        subject: clientId,
        audience: options.issuer,
        algorithms: ['ES256'],
        requiredClaims: ['iss', 'sub', 'aud', 'iat', 'exp', 'jti'],
        maxTokenAge: 120,
      });
      const now = Math.floor(Date.now() / 1000);
      if (
        payload.aud !== options.issuer ||
        !Number.isSafeInteger(payload.iat) ||
        !Number.isSafeInteger(payload.exp) ||
        payload.iat! > now ||
        payload.exp! <= payload.iat! ||
        payload.exp! - payload.iat! > 120 ||
        typeof payload.jti !== 'string' ||
        !payload.jti ||
        payload.jti.length > 128
      )
        deny('invalid_client');
    } catch (error) {
      if (invalidJwt(error)) deny('invalid_client');
      throw error;
    }
    // Native oauthClientAssertion consumes jti once, including across restarts.
  }
  async function invalidate(session: Session, reason: 'session-revocation' | 'logout' | 'refresh-replay') {
    const port = options.trustedAccess.invalidateAccount;
    if (!port) throw new Error('Access invalidation unavailable');
    const account = await options.trustedAccess.readAccount(session.userId);
    if (!account || account.accountId !== session.userId || account.authnEpoch < session.authnEpoch)
      deny('invalid_grant');
    // A different command has already retired the JWTs from this session.
    if (account.authnEpoch > session.authnEpoch) return;
    const proof = {
      input: Object.freeze({
        accountId: session.userId,
        previousEpoch: session.authnEpoch,
        reason,
        websiteSessionId: session.id,
      }),
      live: true,
    };
    const receipt = await invalidationProof
      .run(proof, async () => {
        try {
          return await port(proof.input);
        } finally {
          proof.live = false;
        }
      })
      .catch(async (error) => {
        const current = await options.trustedAccess.readAccount(session.userId).catch(() => null);
        if (current?.accountId === session.userId && current.authnEpoch > session.authnEpoch) return null;
        throw error;
      });
    if (!receipt) return;
    if (
      receipt.accountId !== session.userId ||
      !receipt.receiptId ||
      !Number.isSafeInteger(receipt.minimumAuthnEpoch) ||
      receipt.minimumAuthnEpoch <= session.authnEpoch
    )
      deny('invalid_grant');
    const current = await options.trustedAccess.readAccount(session.userId);
    if (!current || current.authnEpoch < receipt.minimumAuthnEpoch) deny('invalid_grant');
    // No Auth transaction is held across Access. The durable floor now denies
    // every older signed JWT, code and refresh even if physical cleanup fails.
  }
  const form = (request: Request) => readOAuthForm(request, () => deny('invalid_request'));
  function unique(fields: URLSearchParams) {
    const seen = new Set<string>();
    for (const [key, value] of fields) {
      if (seen.has(key) || value.length > 8192) deny('invalid_request');
      seen.add(key);
    }
    return fields;
  }
  function only(fields: URLSearchParams, allowed: string[]) {
    for (const key of fields.keys()) if (!allowed.includes(key)) deny('invalid_request');
  }
  function authorizationQuery(search: URLSearchParams) {
    const fields = new URLSearchParams();
    const seen = new Set<string>();
    for (const [key, value] of search) {
      if (value.length > 8192) deny('invalid_request');
      if (!authorizationParameters.has(key)) continue;
      if (seen.has(key)) deny('invalid_request');
      seen.add(key);
      fields.append(key, value);
    }
    return fields;
  }
  function resource(fields: URLSearchParams) {
    if (!fields.get('resource')) deny('invalid_request');
    if (fields.get('resource') !== options.audience) deny('invalid_target');
  }
  function nativeRequest(request: Request, path: string, fields?: URLSearchParams) {
    const url = new URL(`${options.issuer}/api/auth${path}`);
    const headers = new Headers(request.headers);
    if (request.method === 'GET') url.search = (fields ?? new URL(request.url).searchParams).toString();
    return new Request(url, {
      method: request.method,
      headers,
      ...(request.method === 'POST' ? { body: fields?.toString() ?? '' } : {}),
    });
  }
  async function familyActive(id: string) {
    return (
      (await database.query<{ revoked: boolean }>('SELECT revoked FROM "oauthRefreshFamily" WHERE id=$1', [id])).rows[0]
        ?.revoked === false
    );
  }
  async function remember(session: Session) {
    await database.query(
      `INSERT INTO auth_recent_oidc_session (session_id,account_id,expires_at) VALUES ($1,$2,statement_timestamp()+interval '10 minutes')
      ON CONFLICT (session_id) DO UPDATE SET expires_at=EXCLUDED.expires_at`,
      [session.id, session.userId],
    );
  }
  async function prepareRegistration(clientId: WebClientId, registration: WebsiteClientRegistration) {
    const scopes = [...new Set(registration.scopes)].sort();
    if (
      scopes.length > input.scopeLimit ||
      scopes.some((s) => typeof s !== 'string' || s.length > 128 || !/^[\x21\x23-\x5b\x5d-\x7e]+$/.test(s)) ||
      (clientId === VAULT_WEB_CLIENT_ID
        ? scopes.length !== 1 || scopes[0] !== 'openid'
        : !scopes.every(allowedWebsiteScope) || ![...protocolScopes, 'media:complete'].every((s) => scopes.includes(s)))
    )
      deny('invalid_request');
    if (options.siteActions && scopes.some((s) => !protocolScopes.includes(s) && !options.siteActions!.has(s)))
      deny('invalid_request');
    const keys = registration.publicJwks?.keys;
    if (!Array.isArray(keys) || !keys.length || keys.length > 3 || new Set(keys.map((k) => k.kid)).size !== keys.length)
      deny('invalid_request');
    const publicKeys = [];
    for (const key of keys) {
      if (typeof key.kid !== 'string' || !key.kid || key.kid.length > 128 || key.alg !== 'ES256' || key.use !== 'sig')
        deny('invalid_request');
      publicKeys.push(await publicCredential(key, key.kid));
    }
    function uris(values: string[]) {
      const limit = clientId === WEBSITE_CLIENT_ID ? WEBSITE_ORIGIN_LIMIT : 8;
      if (!Array.isArray(values) || !values.length || values.length > limit || new Set(values).size !== values.length)
        deny('invalid_request');
      for (const value of values) {
        const url = new URL(value);
        if (url.hash || url.username || url.password || url.search || url.href !== value) deny('invalid_request');
        const origin = issuerOrigin(url.origin);
        if (new URL(options.issuer).protocol === 'https:' && new URL(origin).protocol !== 'https:')
          deny('invalid_request');
      }
      return values;
    }
    const redirects = uris(registration.redirectUris),
      logout = clientId === VAULT_WEB_CLIENT_ID ? [] : uris(registration.postLogoutRedirectUris);
    return { clientId, scopes, publicKeys, redirects, logout };
  }
  return {
    plugin: {
      id: 'website-native-boundaries',
      init(context) {
        const adapter = context.adapter;
        return {
          context: {
            adapter: new Proxy(adapter, {
              get(target, key) {
                if (key === 'create')
                  return async (data: Parameters<typeof adapter.create>[0]) => {
                    const result = await adapter.create(data);
                    if (data.model === 'oauthClientAssertion') await assertionAdmission.getStore()?.();
                    return result;
                  };
                const value = Reflect.get(target, key);
                return typeof value === 'function' ? value.bind(target) : value;
              },
            }),
          },
        };
      },
    } satisfies BetterAuthPlugin,
    verifySessionInvalidation(input: unknown): boolean {
      const proof = invalidationProof.getStore();
      return proof?.live === true && proof.input === input;
    },
    async invalidateReviewedSession(id: string, account: string, epoch: number) {
      const session = await nativeSession(id);
      if (session.userId !== account || session.authnEpoch !== epoch || session.expiresAt <= new Date())
        deny('invalid_grant');
      await invalidate(session, 'session-revocation');
    },
    async vaultSession(account: string, id: string) {
      try {
        const session = await nativeSession(id);
        if (session.userId !== account) return false;
        await proof(VAULT_WEB_CLIENT_ID, session, ['openid']);
        return true;
      } catch (error) {
        if (error instanceof ProtocolRefused) return false;
        throw error;
      }
    },
    async beforeDeleteSession(deleted: { id: string }) {
      if (!logoutAdmission.getStore()) return;
      const session = await nativeSession(deleted.id);
      await remember(session);
      await invalidate(session, 'logout');
    },
    async claims() {
      const selected = issuance.getStore();
      if (!selected) throw new Error('Missing issuance context');
      await recheck(selected.clientId, selected.session, selected.scopes);
      return { authn_epoch: selected.session.authnEpoch };
    },
    async idClaims(payload: JWTPayload) {
      const selected = issuance.getStore();
      // Vault receives an opaque access token, so no API signing hook runs.
      if (selected?.clientId === VAULT_WEB_CLIENT_ID) {
        if (payload.sub !== selected.session.userId || payload.aud !== selected.clientId)
          throw new Error('Inconsistent Vault identity');
        await recheck(selected.clientId, selected.session, selected.scopes);
        return { ...payload, sid: selected.session.id };
      }
      return payload;
    },
    async accessClaims(payload: JWTPayload) {
      const selected = issuance.getStore();
      if (!selected) throw new Error('Missing issuance context');
      if (
        payload.sub !== selected.session.userId ||
        selected.clientId !== WEBSITE_CLIENT_ID ||
        payload.client_id !== WEBSITE_CLIENT_ID ||
        payload.sid !== selected.session.id
      )
        throw new Error('Inconsistent issuance claims');
      await recheck(selected.clientId, selected.session, selected.scopes);
      return {
        ...payload,
        aud: options.audience,
        authn_epoch: selected.session.authnEpoch,
        auth_time: selected.session.authTime,
        amr: selected.session.authMethods.split(' '),
      };
    },
    prepareRegistration,
    async register(registration: Awaited<ReturnType<typeof prepareRegistration>>, suppliedConnection?: PoolClient) {
      const { clientId, scopes, publicKeys, redirects, logout } = registration;
      const apiClient = clientId === WEBSITE_CLIENT_ID;
      const connection = suppliedConnection ?? (await database.connect());
      const ownsTransaction = suppliedConnection === undefined;
      try {
        if (ownsTransaction) {
          await connection.query('BEGIN');
          await connection.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`auth-client:${clientId}`]);
        }
        if ((await connection.query('SELECT 1 FROM auth_client_reduction WHERE client_id=$1', [clientId])).rowCount)
          deny('invalid_request');
        const prior = (
          await connection.query<{ scopes: string[] }>('SELECT scopes FROM auth_client WHERE client_id=$1 FOR UPDATE', [
            clientId,
          ])
        ).rows[0];
        if (prior?.scopes.some((s) => !scopes.includes(s))) deny('invalid_request');
        await connection.query("SELECT set_config('auth.configuration_client',$1,true)", [clientId]);
        await connection.query(
          `INSERT INTO auth_client (client_id,first_party,scopes,jwks,"redirectUris","postLogoutRedirectUris","tokenEndpointAuthMethod","requirePKCE","enableEndSession","grantTypes","responseTypes","applicationType")
          VALUES ($1,true,$2,$3,$4,$5,'private_key_jwt',true,$6,$7::jsonb,'["code"]'::jsonb,'web')
          ON CONFLICT (client_id) DO UPDATE SET scopes=EXCLUDED.scopes,jwks=EXCLUDED.jwks,"redirectUris"=EXCLUDED."redirectUris","postLogoutRedirectUris"=EXCLUDED."postLogoutRedirectUris",metadata=NULL`,
          [
            clientId,
            scopes,
            JSON.stringify({ keys: publicKeys }),
            JSON.stringify(redirects),
            JSON.stringify(logout),
            apiClient,
            JSON.stringify(apiClient ? ['authorization_code', 'refresh_token'] : ['authorization_code']),
          ],
        );
        if (apiClient) {
          // This existing source command replaces the exact configured audience;
          // the scrub itself never clears claims consumed by token issuance.
          const resourceKey = await connection.query<{ id: string }>(
            'SELECT id FROM "oauthResource" WHERE identifier=$1',
            [options.audience],
          );
          await connection.query("SELECT set_config('auth.configuration_resource',$1,true)", [
            resourceKey.rows[0]?.id ?? options.audience,
          ]);
          await connection.query(
            `INSERT INTO "oauthResource" (id,identifier,name,"allowedScopes","accessTokenTtl") VALUES ($1,$1,'REZICS API',$2,300)
            ON CONFLICT (identifier) DO UPDATE SET name='REZICS API',"allowedScopes"=EXCLUDED."allowedScopes","accessTokenTtl"=300,metadata=NULL,"customClaims"=NULL`,
            [options.audience, JSON.stringify(scopes)],
          );
          await connection.query(
            `INSERT INTO "oauthClientResource" (id,"clientId","resourceId") VALUES ($1,$2,$3) ON CONFLICT ("clientId","resourceId") DO NOTHING`,
            [hash(`${clientId}:${options.audience}`), clientId, options.audience],
          );
        }
        const coverage = await connection.query('SELECT 1 FROM auth_client_coverage WHERE client_id=$1', [clientId]);
        if (!coverage.rowCount)
          await connection.query(
            'INSERT INTO auth_client_coverage (client_id,ready,ready_after) VALUES ($1,true,CURRENT_TIMESTAMP)',
            [clientId],
          );
        if (ownsTransaction) await connection.query('COMMIT');
      } catch (error) {
        if (ownsTransaction) await connection.query('ROLLBACK');
        throw error;
      } finally {
        if (ownsTransaction) connection.release();
      }
    },
    async handler(request: Request, deadline = Date.now() + 3000): Promise<Response | undefined> {
      const url = new URL(request.url);
      if (
        ![
          '/.well-known/openid-configuration',
          '/.well-known/oauth-authorization-server',
          '/authorize',
          '/logout',
          '/logout/confirm',
          '/revoke',
          '/token',
          '/login',
        ].includes(url.pathname)
      )
        return;
      if (
        url.pathname === '/token' &&
        request.headers.get('content-type')?.split(';')[0]?.trim() === 'application/json'
      )
        return;
      const revocation = url.pathname === '/revoke' ? revocationObservation.getStore() : undefined;
      const revocationStage = (stage: WebsiteRevocationStage) => {
        if (revocation) revocation.stage = stage;
      };
      return protocolResponse(async () => {
        if (url.origin !== options.issuer) deny('invalid_request');
        if (url.pathname.startsWith('/.well-known/')) {
          if (request.method !== 'GET' || url.search) deny('invalid_request');
          const response = await input.native().handler(request);
          if (!response.ok) return response;
          const metadata = await jsonRecord(response);
          // Native discovery is third-party JSON; only records can supply website metadata.
          if (!metadata) return failure('temporarily_unavailable');
          const device = await input.device?.discovery();
          const website = await findClient(WEBSITE_CLIENT_ID);
          const scopes = (website ?? (await findClient(VAULT_WEB_CLIENT_ID)))?.scopes ?? [];
          return Response.json(
            {
              ...metadata,
              issuer: options.issuer,
              authorization_endpoint: `${options.issuer}/authorize`,
              token_endpoint: `${options.issuer}/token`,
              revocation_endpoint: website ? `${options.issuer}/revoke` : undefined,
              end_session_endpoint: website ? `${options.issuer}/logout` : undefined,
              ...(!website && { grant_types_supported: scopes.length ? ['authorization_code'] : [] }),
              jwks_uri: `${options.issuer}/.well-known/jwks.json`,
              token_endpoint_auth_methods_supported: ['private_key_jwt'],
              token_endpoint_auth_signing_alg_values_supported: ['ES256'],
              scopes_supported: device ? [...new Set([...scopes, ...LAUNCHER_DEVICE_SCOPES])] : scopes,
              ...(device && {
                device_authorization_endpoint: device.endpoint,
                dpop_signing_alg_values_supported: ['ES256'],
                grant_types_supported: [
                  ...new Set([
                    ...(Array.isArray(metadata.grant_types_supported) ? metadata.grant_types_supported : []),
                    device.grantType,
                    'refresh_token',
                  ]),
                ],
                token_endpoint_auth_methods_supported: ['private_key_jwt', 'none'],
              }),
            },
            { headers: { 'cache-control': 'no-store' } },
          );
        }
        if (url.pathname === '/authorize') {
          if (request.method !== 'GET') deny('invalid_request');
          const fields = authorizationQuery(url.searchParams);
          const clientId = fields.get('client_id');
          if (clientId !== WEBSITE_CLIENT_ID && clientId !== VAULT_WEB_CLIENT_ID) deny('invalid_request');
          const registered = await client(clientId);
          if (
            !registered.redirectUris.includes(fields.get('redirect_uri') ?? '') ||
            fields.get('response_type') !== 'code' ||
            !fields.get('state') ||
            fields.get('code_challenge_method') !== 'S256' ||
            !/^[A-Za-z0-9_-]{43}$/.test(fields.get('code_challenge') ?? '')
          )
            deny('invalid_request');
          const scopes = (fields.get('scope') ?? '').split(' ');
          if (clientId === VAULT_WEB_CLIENT_ID) {
            if (fields.has('resource') || fields.get('scope') !== 'openid' || !fields.get('nonce'))
              deny('invalid_request');
          } else {
            resource(fields);
            if (!protocolScopes.every((s) => scopes.includes(s)) || scopes.some((s) => !registered.scopes.includes(s)))
              deny('invalid_request');
          }
          const current = await input
            .native()
            .api.getSession({ headers: request.headers, query: { disableCookieCache: true, disableRefresh: true } });
          if (current) {
            await input.sessionProof(request.headers);
            await proof(clientId, current.session, scopes, true);
          }
          // The session above is the one already loaded for this request.
          const stepUp =
            current !== null &&
            (asksForLogin(fields.get('prompt')) ||
              authenticationIsStale(current.session.authTime, fields.get('max_age')));
          // Native max_age follows session creation, not auth_time. prompt=login
          // makes an aged auth_time take the same login redirect, which we rewrite.
          if (stepUp && !asksForLogin(fields.get('prompt'))) {
            const prompt = fields.get('prompt');
            fields.set('prompt', prompt ? `${prompt} login` : 'login');
          }
          if (current && !stepUp) {
            // Materialization commits after its issuance barrier is released.
            // Complete that phase before requiring the actual consent row.
            await input.withIssuance(clientId, () =>
              input.materialize(current.session.userId, clientId, registered.scopes, true),
            );
          }
          return input.withIssuance(clientId, async () => {
            if (current && !stepUp) {
              await input.sessionProof(request.headers);
              await proof(clientId, current.session, scopes);
            }
            const response = await input.native().handler(nativeRequest(request, '/oauth2/authorize', fields));
            if (!stepUp) return response;
            const rewritten = stepUpLocation(response.headers.get('location') ?? '', options.issuer);
            if (!rewritten) return response;
            const headers = new Headers(response.headers);
            headers.set('location', rewritten);
            return new Response(response.body, { status: response.status, headers });
          });
        }
        if (url.pathname === '/token' || url.pathname === '/revoke') {
          if (request.method !== 'POST' || url.search) deny('invalid_request');
          revocationStage('form');
          const fields = await form(request);
          const device = input.device?.protocol(request, url.pathname, fields, deadline);
          if (device) return device;
          const base = ['client_id', 'client_assertion_type', 'client_assertion', 'resource'];
          if (url.pathname === '/revoke') {
            revocationStage('fields');
            only(fields, [...base, 'token', 'token_type_hint']);
            revocationStage('client-proof');
            await assertion(fields);
            revocationStage('resource');
            resource(fields);
            revocationStage('refresh-lookup');
            let row = (
              await database.query<{ sessionId: string; clientId: string }>(
                'SELECT "sessionId","clientId" FROM "oauthRefreshToken" WHERE token=$1',
                [hash(fields.get('token') ?? '')],
              )
            ).rows[0];
            if (!row && fields.get('token_type_hint') !== 'refresh_token') {
              const keys = createLocalJWKSet(await input.getJwks());
              try {
                const { payload } = await jwtVerify(fields.get('token') ?? '', keys, {
                  issuer: options.issuer,
                  audience: options.audience,
                  algorithms: ['ES256'],
                  typ: 'at+jwt',
                });
                if (payload.client_id === WEBSITE_CLIENT_ID && typeof payload.sid === 'string')
                  row = { sessionId: payload.sid, clientId: WEBSITE_CLIENT_ID };
              } catch (error) {
                if (!invalidJwt(error)) throw error;
                // RFC 7009: an unknown or expired token is a successful no-op.
              }
            }
            // Revocation cannot issue authority. Do not hold the issuance
            // connection while native JWT verification fetches public JWKS.
            let invalidated = false;
            revocationStage('native-assertion');
            const response = await assertionAdmission.run(
              async () => {
                revocationStage('session-read');
                // An ended session was already invalidated Access-first by logout or
                // revocation; the native family revocation still follows.
                const session =
                  row && row.clientId === WEBSITE_CLIENT_ID && row.sessionId
                    ? (await database.query<Session>('SELECT * FROM session WHERE id=$1', [row.sessionId])).rows[0]
                    : undefined;
                if (session) {
                  revocationStage('session-remember');
                  await remember(session);
                  revocationStage('access-floor');
                  await invalidate(session, 'session-revocation');
                  invalidated = true;
                }
                revocationStage('native-family');
              },
              () =>
                nativeProtocolClient.run(WEBSITE_CLIENT_ID, () =>
                  input.native().handler(nativeRequest(request, '/oauth2/revoke', fields)),
                ),
            );
            if (revocation) {
              revocation.nativeStatus = response.status;
              if (response.status >= 400) {
                const rejection = await jsonRecord(response).catch(() => undefined);
                const nativeCode =
                  rejection?.error === 'unsupported_token_type'
                    ? 'unsupported_token_type'
                    : protocolErrorCode(rejection);
                if (nativeCode === undefined) delete revocation.nativeCode;
                else revocation.nativeCode = nativeCode;
              }
            }
            // Native RFC 7009 cannot revoke self-contained JWTs. Our existing
            // Access floor does, after native confidential proof admission.
            if (
              invalidated &&
              response.status === 400 &&
              (await jsonRecord(response))?.error === 'unsupported_token_type'
            )
              return Response.json(null, { headers: { 'cache-control': 'no-store' } });
            return response;
          }
          const grant = fields.get('grant_type');
          if (!grant) deny('invalid_request');
          only(fields, [
            ...base,
            'grant_type',
            ...(grant === 'authorization_code'
              ? ['code', 'redirect_uri', 'code_verifier']
              : grant === 'refresh_token'
                ? ['refresh_token', 'scope']
                : []),
          ]);
          const clientId = fields.get('client_id');
          if (clientId !== WEBSITE_CLIENT_ID && clientId !== VAULT_WEB_CLIENT_ID) deny('invalid_client');
          await assertion(fields, clientId);
          if (clientId === VAULT_WEB_CLIENT_ID) {
            if (grant !== 'authorization_code') deny('unsupported_grant_type');
            if (fields.has('resource')) deny('invalid_target');
          } else resource(fields);
          let sessionId: string, scopes: string[], family: string | undefined;
          if (grant === 'authorization_code') {
            if (!fields.get('code') || !fields.get('redirect_uri') || !fields.get('code_verifier'))
              deny('invalid_request');
            if (!/^[A-Za-z0-9._~-]{43,128}$/.test(fields.get('code_verifier')!)) deny('invalid_grant');
            const record = (
              await database.query<{ value: string }>(
                'SELECT value FROM verification WHERE identifier=$1 ORDER BY "createdAt" DESC,id DESC LIMIT 1',
                [hash(fields.get('code') ?? '')],
              )
            ).rows[0];
            if (!record) return nativeToken(clientId, request, fields);
            const verification = JSON.parse(record.value);
            if (verification.query?.client_id !== clientId) deny('invalid_grant');
            sessionId = verification.sessionId;
            scopes = verification.query.scope.split(' ');
          } else if (grant === 'refresh_token') {
            if (!fields.get('refresh_token')) deny('invalid_request');
            const record = (
              await database.query<{
                sessionId: string;
                clientId: string;
                scopes: string[];
                authorizationCodeId: string | null;
              }>('SELECT "sessionId","clientId",scopes,"authorizationCodeId" FROM "oauthRefreshToken" WHERE token=$1', [
                hash(fields.get('refresh_token') ?? ''),
              ])
            ).rows[0];
            if (!record || record.clientId !== WEBSITE_CLIENT_ID || !record.authorizationCodeId) deny('invalid_grant');
            // A revoked family is final; refuse before any native issuance work.
            if (!(await familyActive(record.authorizationCodeId))) deny('invalid_grant');
            sessionId = record.sessionId;
            if (
              (
                await database.query('SELECT 1 FROM auth_installation_session WHERE session_id=$1 AND temporary', [
                  sessionId,
                ])
              ).rowCount
            )
              deny('invalid_grant');
            scopes = fields.has('scope') ? fields.get('scope')!.split(' ') : record.scopes;
            if (scopes.some((scope) => !record.scopes.includes(scope))) deny('invalid_scope');
            family = record.authorizationCodeId;
          } else deny('unsupported_grant_type');
          const session = await proof(clientId, await nativeSession(sessionId), scopes);
          const response = await nativeToken(clientId, request, fields, { session, scopes });
          // The native guard revokes a family on reuse, including a replay that
          // raced a rotation. That transition also ends minted JWT authority.
          if (family && response.status !== 200 && !(await familyActive(family))) {
            await remember(session);
            await invalidate(session, 'refresh-replay');
          }
          return response;
        }
        if (url.pathname === '/logout' || url.pathname === '/logout/confirm') {
          if (!['GET', 'POST'].includes(request.method)) deny('invalid_request');
          const fields = request.method === 'GET' ? unique(url.searchParams) : await form(request);
          if (request.method === 'POST' && url.search) deny('invalid_request');
          if (url.pathname === '/logout/confirm') {
            if (request.method !== 'POST') deny('invalid_request');
            only(fields, ['action']);
          }
          if (url.pathname === '/logout') {
            only(fields, ['client_id', 'id_token_hint', 'post_logout_redirect_uri', 'state']);
            const registered = await client();
            if (
              fields.has('post_logout_redirect_uri') &&
              !registered.postLogoutRedirectUris.includes(fields.get('post_logout_redirect_uri')!)
            )
              deny('invalid_request');
            if (fields.has('id_token_hint')) {
              const keys = createLocalJWKSet(await input.getJwks());
              let payload: Uint8Array;
              try {
                ({ payload } = await compactVerify(fields.get('id_token_hint')!, keys, { algorithms: ['ES256'] }));
              } catch (error) {
                if (invalidJwt(error)) deny('invalid_request');
                throw error;
              }
              const hint = JSON.parse(new TextDecoder().decode(payload)) as JWTPayload;
              if (
                hint.iss !== options.issuer ||
                hint.aud !== WEBSITE_CLIENT_ID ||
                typeof hint.sid !== 'string' ||
                typeof hint.sub !== 'string' ||
                (fields.has('client_id') && fields.get('client_id') !== WEBSITE_CLIENT_ID)
              )
                deny('invalid_request');
              const current = await input.native().api.getSession({
                headers: request.headers,
                query: { disableCookieCache: true, disableRefresh: true },
              });
              const recent = (
                await database.query<{ account_id: string }>(
                  'SELECT account_id FROM auth_recent_oidc_session WHERE session_id=$1 AND expires_at>statement_timestamp()',
                  [hint.sid],
                )
              ).rows[0];
              const hinted = (await database.query<Session>('SELECT * FROM session WHERE id=$1', [hint.sid])).rows[0];
              if ((hinted?.userId ?? recent?.account_id) !== hint.sub) deny('invalid_request');
              if (current?.session.id === hint.sid && hinted && current.session.userId !== hint.sub)
                deny('invalid_request');
            }
          }
          const response = await logoutAdmission.run(true, () =>
            input
              .native()
              .handler(
                nativeRequest(
                  request,
                  url.pathname === '/logout' ? '/oauth2/end-session' : '/oauth2/end-session/confirm',
                  fields,
                ),
              ),
          );
          // Keep the provider's signed, session-bound confirmation state and
          // HTML form, adapting only its private endpoint path to the alias.
          const headers = new Headers(response.headers);
          headers.delete('set-cookie');
          for (const cookie of response.headers.getSetCookie())
            headers.append(
              'set-cookie',
              cookie.replace('Path=/api/auth/oauth2/end-session/confirm', 'Path=/logout/confirm'),
            );
          const location = headers.get('location');
          if (
            url.pathname === '/logout/confirm' &&
            request.headers.get('sec-fetch-mode') === 'navigate' &&
            response.status === 302 &&
            location
          ) {
            const target = new URL(location, options.issuer);
            if (target.origin !== options.issuer && (target.protocol === 'https:' || target.protocol === 'http:')) {
              // Chromium applies the confirmation page's form-action policy through redirects.
              // Start a new navigation only after the provider confirms logout and validates the return URI.
              headers.delete('location');
              headers.delete('content-length');
              headers.set('content-type', 'text/html; charset=utf-8');
              headers.set(
                'content-security-policy',
                "default-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
              );
              headers.set('referrer-policy', 'no-referrer');
              headers.set('x-content-type-options', 'nosniff');
              const href = target.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
              return new Response(
                '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Signed out</title>' +
                  `<meta http-equiv="refresh" content="0; url=${href}"></head>` +
                  `<body><main><h1>Signed out</h1><a href="${href}">Continue to the website</a></main></body></html>`,
                { headers },
              );
            }
          }
          if (response.headers.get('content-type')?.startsWith('text/html')) {
            headers.delete('content-length');
            return new Response(
              (await response.text()).replaceAll(
                `${options.issuer}/api/auth/oauth2/end-session/confirm`,
                `${options.issuer}/logout/confirm`,
              ),
              { status: response.status, headers },
            );
          }
          return new Response(response.body, { status: response.status, headers });
        }
        // Browser login uses the public signin alias, whose real Better Auth
        // credential/session hooks retain their origin and rate protections.
        if (url.pathname === '/login' && request.method === 'GET')
          return new Response(
            'Sign in at /signin using the registered login client, then resume the authorization URL.',
            { headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } },
          );
        deny('invalid_request');
      }, url.pathname === '/token');
    },
  };
}
