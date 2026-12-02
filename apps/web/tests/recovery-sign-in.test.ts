import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { SessionEnv } from '../src/session/client';
import {
  LOGIN_COOKIE,
  LOGIN_SECONDS,
  RECOVERY_RETURN_COOKIE,
  RECOVERY_RETURN_SECONDS,
  SESSION_COOKIE,
} from '../src/session/cookies';
import { authRequest } from '../src/session/routes';
import type { Login, Session } from '../src/session/store';
import { LOGIN_RETURN_COOKIE } from '../src/session/unavailable';

const origin = 'https://site.example';
const resume = '/auth/sign-in?resume_recovery=1';
let issuer: ReturnType<typeof Bun.serve>;
let clientKey: string;
const issuerRequests: string[] = [];
const grants = new Map<string, { nonce: string; challenge: string }>();

beforeAll(async () => {
  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  clientKey = JSON.stringify({ ...(await exportJWK(privateKey)), alg: 'ES256', kid: 'website' });
  const signing = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(signing.publicKey)), alg: 'ES256', kid: 'issuer', use: 'sig' };
  issuer = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const { origin, pathname } = new URL(request.url);
      issuerRequests.push(pathname);
      if (pathname === '/jwks') return Response.json({ keys: [jwk] });
      if (pathname === '/token' && request.method === 'POST') {
        const body = new URLSearchParams(await request.text());
        const code = body.get('code') ?? '';
        const grant = grants.get(code);
        const challenge = createHash('sha256')
          .update(body.get('code_verifier') ?? '')
          .digest('base64url');
        if (!grant || grant.challenge !== challenge) return Response.json({ error: 'invalid_grant' }, { status: 400 });
        grants.delete(code);
        const idToken = await new SignJWT({ nonce: grant.nonce })
          .setProtectedHeader({ alg: 'ES256', kid: jwk.kid })
          .setSubject('reader')
          .setIssuer(origin)
          .setAudience('rezics-website')
          .setIssuedAt()
          .setExpirationTime('5m')
          .sign(signing.privateKey);
        return Response.json({
          access_token: 'fixture-access',
          refresh_token: 'fixture-refresh',
          token_type: 'Bearer',
          expires_in: 3600,
          id_token: idToken,
        });
      }
      if (pathname !== '/.well-known/openid-configuration') return new Response(null, { status: 404 });
      return Response.json({
        issuer: origin,
        authorization_endpoint: `${origin}/authorize`,
        token_endpoint: `${origin}/token`,
        jwks_uri: `${origin}/jwks`,
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
        id_token_signing_alg_values_supported: ['ES256'],
        token_endpoint_auth_methods_supported: ['private_key_jwt'],
        token_endpoint_auth_signing_alg_values_supported: ['ES256'],
      });
    },
  });
});

afterAll(async () => {
  await issuer?.stop(true);
});

function website() {
  const logins = new Map<string, Login>();
  const sessions = new Map<string, Session>();
  const takes: string[] = [];
  const env: SessionEnv = {
    AUTH_ISSUER: issuer.url.origin,
    NATIVE_SIGN_IN_ORIGIN: origin,
    API_RESOURCE: 'https://api.rezics.test',
    WEBSITE_SCOPES: 'openid offline_access',
    WEBSITE_CLIENT_ID: 'rezics-website',
    WEBSITE_CLIENT_KEY: clientKey,
    SESSIONS: {
      idFromName: (id: string) => id,
      get: (id: string) => ({
        async create(record: Login | Session) {
          if (record.kind === 'login') logins.set(id, record);
          else sessions.set(id, record);
        },
        async takeLogin() {
          takes.push(id);
          const record = logins.get(id);
          logins.delete(id);
          return record;
        },
      }),
    } as unknown as SessionEnv['SESSIONS'],
  };

  const request = (path: string, method: string, cookie?: string) =>
    authRequest(new Request(origin + path, { method, headers: cookie ? { cookie } : {} }), env);
  return {
    logins,
    sessions,
    takes,
    get: (path: string, cookie?: string) => request(path, 'GET', cookie),
    request,
  };
}

function setCookie(response: Response, name: string): string | undefined {
  return response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
}

function cookiePair(response: Response, name: string): string {
  const value = setCookie(response, name);
  if (!value) throw new Error(`Missing ${name} cookie`);
  return value.split(';')[0]!;
}

function loginId(response: Response): string {
  return 'login:' + cookiePair(response, LOGIN_COOKIE).slice(LOGIN_COOKIE.length + 1);
}

function authorization(response: Response): URL {
  expect(response.status).toBe(302);
  const location = response.headers.get('location');
  if (!location) throw new Error('Missing authorization redirect');
  return new URL(location);
}

test('password recovery resumes only the Website pathname through a new interactive login', async () => {
  const web = website();
  const target = '/ja/library?tab=private#section';
  const original = await web.get(`/auth/sign-in?return_to=${encodeURIComponent(target)}`);
  const originalAuthorization = authorization(original);
  expect(originalAuthorization.pathname).toBe('/authorize');
  const originalId = loginId(original);
  const originalLogin = web.logins.get(originalId);
  expect(originalLogin?.returnTo).toBe(target);
  const recoveryCookie = cookiePair(original, RECOVERY_RETURN_COOKIE);
  expect(recoveryCookie).toBe(`${RECOVERY_RETURN_COOKIE}=${encodeURIComponent('/ja/library')}`);
  expect(setCookie(original, RECOVERY_RETURN_COOKIE)).toBe(
    `${recoveryCookie}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${RECOVERY_RETURN_SECONDS}`,
  );

  expect(RECOVERY_RETURN_SECONDS).toBeGreaterThan(LOGIN_SECONDS);
  // The previous confidential transaction has expired though the path cookie has not.
  web.logins.delete(originalId);
  const recovered = await web.get(resume, `${recoveryCookie}; ${cookiePair(original, LOGIN_COOKIE)}`);
  const freshAuthorization = authorization(recovered);
  const freshId = loginId(recovered);
  expect(freshId).not.toBe(originalId);
  expect(web.takes).toEqual([]);
  expect(web.logins.get(freshId)).toMatchObject({ kind: 'login', returnTo: '/ja/library' });
  expect(web.logins.get(freshId)?.native).toBeUndefined();
  for (const key of ['state', 'nonce', 'code_challenge'])
    expect(freshAuthorization.searchParams.get(key)).not.toBe(originalAuthorization.searchParams.get(key));
  expect(web.logins.get(freshId)?.verifier).not.toBe(originalLogin?.verifier);
  expect(freshAuthorization.origin).toBe(issuer.url.origin);
  expect(freshAuthorization.pathname).toBe('/login');
  expect(freshAuthorization.searchParams.get('prompt')).toBe('select_account');
  expect(freshAuthorization.searchParams.get('redirect_uri')).toBe(`${origin}/auth/callback`);
  expect(freshAuthorization.searchParams.has('resume_recovery')).toBe(false);
  expect(freshAuthorization.searchParams.has('return_to')).toBe(false);
  expect(recovered.headers.get('cache-control')).toBe('private, no-store');
  expect(recovered.headers.get('referrer-policy')).toBe('no-referrer');
  expect(setCookie(recovered, RECOVERY_RETURN_COOKIE)).toBeUndefined();

  const oldCallback = new URLSearchParams({
    code: 'expired-code',
    state: originalAuthorization.searchParams.get('state')!,
  });
  const response = await web.get(`/auth/callback?${oldCallback}`, cookiePair(recovered, LOGIN_COOKIE));
  expect(response.status).toBe(400);
  expect(setCookie(response, RECOVERY_RETURN_COOKIE)).toBeUndefined();
  expect(web.takes).toEqual([freshId]);
  expect(issuerRequests).not.toContain('/token');

  const retried = await web.get(resume, recoveryCookie);
  const retriedAuthorization = authorization(retried);
  expect(setCookie(retried, RECOVERY_RETURN_COOKIE)).toBeUndefined();
  const code = 'fresh-recovery-code';
  grants.set(code, {
    challenge: retriedAuthorization.searchParams.get('code_challenge')!,
    nonce: retriedAuthorization.searchParams.get('nonce')!,
  });
  const callback = new URLSearchParams({ code, state: retriedAuthorization.searchParams.get('state')! });
  const completed = await web.get(`/auth/callback?${callback}`, cookiePair(retried, LOGIN_COOKIE));
  expect(completed.status).toBe(303);
  expect(completed.headers.get('location')).toBe('/ja/library');
  expect(setCookie(completed, SESSION_COOKIE)).toBeDefined();
  expect(setCookie(completed, RECOVERY_RETURN_COOKIE)).toMatch(/Max-Age=0$/);
  expect(web.sessions.size).toBe(1);
});

test('recovery resume ignores other login hints and admits only its exact query and a safe path cookie', async () => {
  const web = website();
  const sitePath = '/fr/editions/0192f3a0-6c1e-7b2a-9d4e-000000000001';
  const native = await web.get(
    '/auth/sign-in?' +
      new URLSearchParams({ native_attempt: 'a'.repeat(43), native_challenge: 'b'.repeat(43), return_to: sitePath }),
  );
  expect(authorization(native).pathname).toBe('/authorize');
  expect(web.logins.get(loginId(native))?.native).toBeDefined();
  expect(setCookie(native, RECOVERY_RETURN_COOKIE)).toBeUndefined();
  const switched = await web.get('/auth/sign-in?switch_account=1&return_to=%2Fja');
  expect(authorization(switched).searchParams.get('prompt')).toBe('select_account');
  expect(setCookie(switched, RECOVERY_RETURN_COOKIE)).toBeUndefined();

  for (const hint of [undefined, 'https://unrelated.example/path', '/ja/auth/callback', '/ja/' + 'x'.repeat(1100)]) {
    const cookies = [cookiePair(native, LOGIN_RETURN_COOKIE)];
    if (hint !== undefined) cookies.push(`${RECOVERY_RETURN_COOKIE}=${encodeURIComponent(hint)}`);
    const response = await web.get(resume, cookies.join('; '));
    expect(authorization(response).searchParams.get('prompt')).toBe('select_account');
    expect(web.logins.get(loginId(response))?.returnTo).toBe('/');
    expect(web.logins.get(loginId(response))?.native).toBeUndefined();
  }

  const before = web.logins.size;
  for (const query of [
    'resume_recovery=0',
    'resume_recovery=1&resume_recovery=1',
    'resume_recovery=1&return_to=%2Fja',
    'resume_recovery=1&switch_account=1',
    'resume_recovery=1&native_attempt=ignored',
  ]) {
    const refused = await web.get(`/auth/sign-in?${query}`);
    expect(refused.status).toBe(400);
    expect(refused.headers.getSetCookie()).toEqual([]);
  }
  for (const method of ['HEAD', 'POST']) {
    const refused = await web.request(resume, method);
    expect(refused.status).toBe(405);
    expect(refused.headers.get('allow')).toBe('GET');
    expect(refused.headers.getSetCookie()).toEqual([]);
  }
  expect(web.logins.size).toBe(before);
  expect(web.takes).toEqual([]);

  const signedOut = await web.request('/auth/sign-out', 'POST');
  expect(signedOut.status).toBe(303);
  expect(setCookie(signedOut, RECOVERY_RETURN_COOKIE)).toMatch(/Max-Age=0$/);
});
