import { afterAll, beforeAll, expect, mock, spyOn, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { getBlogLinks } from '../src/blog/bridge';
import type { SessionEnv } from '../src/session/client';
import {
  LOGIN_COOKIE,
  LOGIN_SECONDS,
  loginReturnCookieName,
  RECOVERY_RETURN_COOKIE,
  RECOVERY_RETURN_SECONDS,
  SESSION_COOKIE,
} from '../src/session/cookies';
import { adaptUnavailableDocument } from '../src/shell/dependency-recovery/document';
import {
  websiteAccountSwitchHref,
  websiteEntryReturn,
  websiteSignInHref,
  websiteSignUpHref,
} from '../src/session/return-target';
import { authRequest } from '../src/session/routes';
import { readSessionIdentity } from '../src/session/state';
import type { Login, Session } from '../src/session/store';

mock.module('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      readonly ctx: unknown,
      readonly env: unknown,
    ) {}
  },
}));
const { SessionStore } = await import('../src/session/store');

const origin = 'https://site.example';
const resume = '/auth/sign-in?resume_recovery=1';
let issuer: ReturnType<typeof Bun.serve>;
let clientKey: string;
const issuerRequests: string[] = [];
const grants = new Map<string, { nonce: string; challenge: string; redirectUri?: string }>();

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
        if (
          !grant ||
          grant.challenge !== challenge ||
          (grant.redirectUri && grant.redirectUri !== body.get('redirect_uri'))
        )
          return Response.json({ error: 'invalid_grant' }, { status: 400 });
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
        end_session_endpoint: `${origin}/logout`,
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
  const expiryAlarms = new Map<string, number>();
  const stores = new Map<string, InstanceType<typeof SessionStore>>();
  const env: SessionEnv = {
    AUTH_ISSUER: issuer.url.origin,
    NATIVE_SIGN_IN_ORIGIN: origin,
    SITE_ORIGINS: origin,
    API_RESOURCE: 'https://api.rezics.test',
    WEBSITE_SCOPES: 'openid offline_access',
    WEBSITE_CLIENT_ID: 'rezics-website',
    WEBSITE_CLIENT_KEY: clientKey,
    SESSIONS: {
      idFromName: (id: string) => id,
      get(id: string) {
        const existing = stores.get(id);
        if (existing) return existing;
        const transaction = {
          async get() {
            return logins.get(id) ?? sessions.get(id);
          },
          async put(_key: string, record: Login | Session) {
            if (record.kind === 'login') logins.set(id, record);
            else sessions.set(id, record);
          },
          async delete() {
            logins.delete(id);
            sessions.delete(id);
          },
          async setAlarm(time: number) {
            expiryAlarms.set(id, time);
          },
          async deleteAlarm() {
            expiryAlarms.delete(id);
          },
        };
        let settled = Promise.resolve();
        const storage = {
          ...transaction,
          transaction<T>(run: (storage: typeof transaction) => Promise<T>) {
            const result = settled.then(() => run(transaction));
            settled = result.then(
              () => undefined,
              () => undefined,
            );
            return result;
          },
        };
        const store = new SessionStore({ storage } as unknown as DurableObjectState, env);
        stores.set(id, store);
        return store;
      },
    } as unknown as SessionEnv['SESSIONS'],
  };

  const request = (path: string, method: string, cookie?: string) =>
    authRequest(new Request(origin + path, { method, headers: cookie ? { cookie } : {} }), env);
  return {
    logins,
    sessions,
    env,
    expiryAlarms,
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
  return 'login:' + loginCookieId(response);
}

function loginCookieId(response: Response): string {
  return cookiePair(response, LOGIN_COOKIE).slice(LOGIN_COOKIE.length + 1);
}

function pendingReturnCookie(response: Response): string {
  return loginReturnCookieName(loginCookieId(response));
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
  expect(recoveryCookie.endsWith(encodeURIComponent('/ja/library'))).toBe(true);
  expect(recoveryCookie).not.toContain(originalLogin!.state);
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
  expect(response.headers.getSetCookie()).toEqual([]);
  expect(web.logins.get(freshId)?.state).toBe(freshAuthorization.searchParams.get('state'));
  expect(issuerRequests).not.toContain('/token');

  const code = 'fresh-recovery-code';
  grants.set(code, {
    challenge: freshAuthorization.searchParams.get('code_challenge')!,
    nonce: freshAuthorization.searchParams.get('nonce')!,
  });
  const callback = new URLSearchParams({ code, state: freshAuthorization.searchParams.get('state')! });
  const completed = await web.get(`/auth/callback?${callback}`, cookiePair(recovered, LOGIN_COOKIE));
  expect(completed.status).toBe(303);
  expect(completed.headers.get('location')).toBe('/ja/library');
  expect(setCookie(completed, SESSION_COOKIE)).toBeDefined();
  expect(setCookie(completed, RECOVERY_RETURN_COOKIE)).toMatch(/Max-Age=0$/);
  expect(web.sessions.size).toBe(1);
});

test('signing in from an article returns to the selected reply without carrying an arbitrary fragment', async () => {
  const web = website();
  const article = getBlogLinks('ja').entry('018fbadc-231a-7489-8b5c-0001a80f3996', 'reading-diary');
  const target = article + '#reply-018fbadc-231a-7489-8b5c-0001a80f3997';
  expect(websiteEntryReturn(article + '#private-handoff')).toBe(article);
  const login = await web.get(websiteSignInHref(websiteEntryReturn(target)));
  const params = authorization(login).searchParams;
  const code = 'article-return';
  grants.set(code, { challenge: params.get('code_challenge')!, nonce: params.get('nonce')! });
  const callback = new URLSearchParams({ code, state: params.get('state')! });
  const completed = await web.get('/auth/callback?' + callback, cookiePair(login, LOGIN_COOKIE));
  expect(completed.status).toBe(303);
  expect(completed.headers.get('location')).toBe(target);
  expect(setCookie(completed, SESSION_COOKIE)).toBeDefined();
});

test('a product switches accounts on its own origin and returns to its localized document', async () => {
  const web = website();
  const product = 'https://notes.site.example';
  const callback = product + '/auth/callback';
  // Exercise the final callback and session origin beyond the former 2,304-byte binding.
  const domain = ['a'.repeat(63), 'b'.repeat(63), 'c'.repeat(50), 'example'].join('.');
  const sites = [...Array.from({ length: 14 }, (_, i) => `https://site-${i}.${domain}`), product];
  web.env.PUBLIC_ORIGIN = origin;
  web.env.SITE_ORIGINS = [origin, ...sites].join(',');
  web.env.PRODUCT_ENTRIES = JSON.stringify(sites.map((origin) => ({ mode: 'site', product: 'notes', origin })));
  const target = '/zh-Hant/knowledge?view=recent';
  const switchHref = websiteAccountSwitchHref(target + '#private-import');
  expect(switchHref).not.toContain('private-import');
  const start = await authRequest(new Request(product + switchHref), web.env);
  const authorizationUrl = authorization(start);
  expect(authorizationUrl.pathname).toBe('/login');
  expect(authorizationUrl.searchParams.get('prompt')).toBe('select_account');
  expect(authorizationUrl.searchParams.get('redirect_uri')).toBe(callback);
  expect(authorizationUrl.searchParams.has('return_to')).toBe(false);
  expect(authorizationUrl.searchParams.get('scope')).toBe(web.env.WEBSITE_SCOPES);
  expect(start.headers.get('referrer-policy')).toBe('no-referrer');
  web.env.INTERACTIVE_RENDERER_ORIGIN = 'https://run.example.net';
  const previous = 'a'.repeat(43);
  const replaced = web.env.SESSIONS.get(web.env.SESSIONS.idFromName('site:' + product + ':' + previous));
  const retired = spyOn(replaced, 'retireInteractiveTickets');
  const headers = { cookie: cookiePair(start, LOGIN_COOKIE) + '; ' + SESSION_COOKIE + '=' + previous };
  const state = authorizationUrl.searchParams.get('state')!;
  const code = 'product-switch';
  grants.set(code, {
    nonce: authorizationUrl.searchParams.get('nonce')!,
    challenge: authorizationUrl.searchParams.get('code_challenge')!,
    redirectUri: callback,
  });
  const responsePath = '/auth/callback?' + new URLSearchParams({ state, code });
  const wrongSite = await authRequest(new Request(origin + responsePath, { headers }), web.env);
  expect(wrongSite.status).toBe(400);
  expect(wrongSite.headers.getSetCookie()).toEqual([]);
  expect(grants.has(code)).toBe(true);
  expect(retired).not.toHaveBeenCalled();
  const completed = await authRequest(new Request(product + responsePath, { headers }), web.env);
  expect(completed.status).toBe(303);
  expect(retired).toHaveBeenCalledTimes(1);
  expect(completed.headers.get('location')).toBe(target);
  expect(setCookie(completed, SESSION_COOKIE)).not.toMatch(/Domain=/i);
  const session = { cookie: cookiePair(completed, SESSION_COOKIE) };
  const own = await readSessionIdentity(new Request(product, { headers: session }), web.env);
  expect(own).toMatchObject({ state: 'signed-in', subject: 'reader' });
  const other = await readSessionIdentity(new Request(origin, { headers: session }), web.env);
  expect(other).toEqual({ state: 'signed-out', csrfToken: null });
  const pending = await authRequest(new Request(product + switchHref), web.env);
  const logout = await authRequest(
    new Request(product + '/auth/sign-out', {
      method: 'POST',
      headers: { cookie: session.cookie + '; ' + cookiePair(pending, LOGIN_COOKIE) },
    }),
    web.env,
    { idToken: [...web.sessions.values()][0]!.idToken },
  );
  expect(new URL(logout.headers.get('location')!).searchParams.get('post_logout_redirect_uri')).toBe(product + '/');
  for (const name of [SESSION_COOKIE, LOGIN_COOKIE, pendingReturnCookie(pending), RECOVERY_RETURN_COOKIE])
    expect(setCookie(logout, name)).toMatch(/Max-Age=0$/);
});

test('product sign-in never forwards other products, service paths or a withdrawn site', async () => {
  const web = website();
  const product = 'https://notes.site.example';
  web.env.PUBLIC_ORIGIN = origin;
  web.env.SITE_ORIGINS = origin + ',' + product;
  web.env.PRODUCT_ENTRIES = JSON.stringify([{ mode: 'site', product: 'notes', origin: product }]);
  for (const [destination, result] of [
    ['/fr/knowledge/research?view=private', '/fr'],
    ['/ja/studio#draft', '/ja'],
    ['/auth/callback?code=private', '/'],
    [origin + '/en/knowledge', '/'],
  ] as const) {
    const response = await authRequest(
      new Request(product + '/auth/sign-in?return_to=' + encodeURIComponent(destination)),
      web.env,
    );
    expect(web.logins.get(loginId(response))?.returnTo).toBe(result);
  }
  web.env.SITE_ORIGINS = origin;
  const withdrawn = await authRequest(new Request(product + '/auth/sign-in'), web.env);
  expect(withdrawn.status).toBe(400);
  expect(withdrawn.headers.has('location')).toBe(false);
  expect(withdrawn.headers.getSetCookie()).toEqual([]);
});

test('an expired sign-up callback offers an interactive sign-in to its own path, never a newer tab’s task', async () => {
  const web = website();
  const action = '/ja/threads/123/reading?post=456#reply';
  const original = await web.get(websiteSignUpHref(websiteEntryReturn(action)));
  const authorizationUrl = authorization(original);
  expect(authorizationUrl.pathname).toBe('/signup');
  expect(web.logins.get(loginId(original))?.returnTo).toBe(action);
  web.logins.delete(loginId(original));
  const state = authorizationUrl.searchParams.get('state')!;
  const callback = `/auth/callback?state=${state}&code=expired-code`;
  const expired = async (cookies: string) => {
    const request = new Request(origin + callback, { headers: { accept: 'text/html', cookie: cookies } });
    const machine = await authRequest(request, web.env);
    expect(machine.status).toBe(400);
    const page = await adaptUnavailableDocument(request, machine, {
      fallbackLocale: () => 'en',
      stylesheet: () => '/assets/site.css',
    });
    expect(page.status).toBe(400);
    expect(page.headers.getSetCookie()).toEqual([]);
    expect(page.headers.get('referrer-policy')).toBe('no-referrer');
    const html = await page.text();
    expect(html).not.toContain(state);
    expect(html).not.toContain('expired-code');
    expect(html).not.toContain('post=');
    return html;
  };

  const own = await expired(cookiePair(original, RECOVERY_RETURN_COOKIE));
  const retry = own.match(/href="(\/auth\/sign-in[^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
  expect(retry).toBe('/auth/sign-in?switch_account=1&return_to=%2Fja%2Fthreads%2F123%2Freading');
  expect(authorization(await web.get(retry!)).searchParams.get('prompt')).toBe('select_account');

  const latest = await web.get(websiteSignInHref('/fr/studio'));
  const stale = await expired(
    [LOGIN_COOKIE, pendingReturnCookie(latest), RECOVERY_RETURN_COOKIE]
      .map((name) => cookiePair(latest, name))
      .join('; '),
  );
  expect(stale).not.toContain('studio');
  expect(stale).not.toContain('threads');
  expect(web.logins.has(loginId(latest))).toBe(true);
  expect(web.sessions.size).toBe(0);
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

  const previous = await web.get(websiteSignInHref('/de/settings'));
  const priorCookie = cookiePair(previous, RECOVERY_RETURN_COOKIE);
  const replaced = await web.get('/auth/sign-in?switch_account=1&return_to=%2Fja', priorCookie);
  expect(setCookie(replaced, RECOVERY_RETURN_COOKIE)).toMatch(/Max-Age=0$/);

  for (const hint of [undefined, 'https://unrelated.example/path', '/ja/auth/callback', '/ja/' + 'x'.repeat(1100)]) {
    const cookies = [cookiePair(native, LOGIN_COOKIE), cookiePair(native, pendingReturnCookie(native))];
    if (hint !== undefined) cookies.push(`${priorCookie.split('.')[0]}.${encodeURIComponent(hint)}`);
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
  const signedOut = await web.request('/auth/sign-out', 'POST');
  expect(signedOut.status).toBe(303);
  expect(setCookie(signedOut, RECOVERY_RETURN_COOKIE)).toMatch(/Max-Age=0$/);
});

test('two tabs share the latest login, and only one matching callback can redeem it', async () => {
  const web = website();
  const first = authorization(await web.get('/auth/sign-in?return_to=%2Fen%2Flibrary'));
  const latest = await web.get('/auth/sign-in?return_to=%2Fja%2Flibrary%3Ftab%3Dreading');
  const second = authorization(latest);
  const currentCookie = cookiePair(latest, LOGIN_COOKIE);
  const currentId = loginId(latest);
  const current = web.logins.get(currentId)!;
  expect(first.searchParams.get('state')).not.toBe(current.state);
  const tokenRequestsBefore = issuerRequests.filter((path) => path === '/token').length;

  for (const query of [
    new URLSearchParams({ code: 'older-code', state: first.searchParams.get('state')! }),
    new URLSearchParams({ error: 'access_denied', state: first.searchParams.get('state')! }),
    new URLSearchParams([['code', 'missing-state']]),
    new URLSearchParams([
      ['state', current.state],
      ['state', current.state],
      ['code', 'duplicate-state'],
    ]),
    new URLSearchParams({ state: current.state }),
    new URLSearchParams({ state: current.state, code: 'unexpected-code', error: 'access_denied' }),
  ]) {
    const refused = await web.get(`/auth/callback?${query}`, currentCookie);
    expect(refused.status).toBe(400);
    expect(refused.headers.getSetCookie()).toEqual([]);
    expect(web.logins.get(currentId)).toBe(current);
    expect(web.expiryAlarms.get(currentId)).toBe(current.expiresAt);
  }
  expect(issuerRequests.filter((path) => path === '/token')).toHaveLength(tokenRequestsBefore);

  const code = 'two-tabs-matching-code';
  grants.set(code, {
    challenge: second.searchParams.get('code_challenge')!,
    nonce: second.searchParams.get('nonce')!,
  });
  const query = new URLSearchParams({ code, state: current.state });
  const responses = await Promise.all([
    web.get(`/auth/callback?${query}`, currentCookie),
    web.get(`/auth/callback?${query}`, currentCookie),
  ]);
  expect(responses.map((response) => response.status).sort()).toEqual([303, 400]);
  const completed = responses.find((response) => response.status === 303)!;
  expect(completed.headers.get('location')).toBe('/ja/library?tab=reading');
  expect(setCookie(completed, SESSION_COOKIE)).toBeDefined();
  expect(setCookie(completed, LOGIN_COOKIE)).toBeUndefined();
  expect(setCookie(completed, pendingReturnCookie(latest))).toMatch(/Max-Age=0$/);
  expect(responses.find((response) => response.status === 400)?.headers.getSetCookie()).toEqual([]);
  expect(web.logins.has(currentId)).toBe(false);
  expect(web.expiryAlarms.has(currentId)).toBe(false);
  expect(web.sessions.size).toBe(1);
  expect(issuerRequests.filter((path) => path === '/token')).toHaveLength(tokenRequestsBefore + 1);
});

test('a matching denial retires its login while a wrong origin or expired login leaves its cookie alone', async () => {
  const web = website();
  const signIn = await web.get('/auth/sign-in?return_to=%2Fja%2Flibrary');
  const id = loginId(signIn);
  const bound = web.logins.get(id)!;
  const cookie = cookiePair(signIn, LOGIN_COOKIE);
  const query = new URLSearchParams({ error: 'access_denied', state: bound.state });
  const callback = `/auth/callback?${query}`;
  const foreign = await authRequest(new Request(`https://other.example${callback}`, { headers: { cookie } }), web.env);
  expect(foreign.status).toBe(400);
  expect(foreign.headers.getSetCookie()).toEqual([]);
  expect(web.logins.get(id)).toBe(bound);

  web.logins.set(id, { ...bound, expiresAt: Date.now() - 1 });
  const expired = await web.get(callback, cookie);
  expect(expired.status).toBe(400);
  expect(expired.headers.getSetCookie()).toEqual([]);
  expect(web.expiryAlarms.get(id)).toBe(bound.expiresAt);

  web.logins.set(id, bound);
  const declined = await web.get(callback, cookie);
  expect(declined.status).toBe(303);
  expect(declined.headers.get('location')).toBe('/ja');
  expect(setCookie(declined, LOGIN_COOKIE)).toBeUndefined();
  expect(setCookie(declined, pendingReturnCookie(signIn))).toMatch(/Max-Age=0$/);
  expect(setCookie(declined, RECOVERY_RETURN_COOKIE)).toBeUndefined();
  expect(web.sessions.size).toBe(0);
});

test('only the named public save review resumes after a matched Website cancellation', async () => {
  const web = website();
  const subject = '/fr/subjects/0193b000-0000-7000-8000-000000000103';
  const review = `${subject}/the-atlas-of-borrowed-days?slot=save`;
  async function leave(target: string, error = 'access_denied') {
    const pending = await web.get(`/auth/sign-in?return_to=${encodeURIComponent(target)}&screen=signup`);
    const state = authorization(pending).searchParams.get('state')!;
    const response = await web.get(
      `/auth/callback?${new URLSearchParams({ error, state })}`,
      cookiePair(pending, LOGIN_COOKIE),
    );
    expect(response.status).toBe(303);
    expect(web.logins.has(loginId(pending))).toBe(false);
    return response.headers.get('location');
  }
  expect(await leave(review)).toBe(review);
  expect(await leave(review, 'server_error')).toBe('/fr');
  expect(await leave(`${subject}?slot=save`)).toBe('/fr');
  expect(await leave(`${review}&next=other`)).toBe('/fr');
  expect(await leave('/fr/library?slot=save')).toBe('/fr');
  expect(web.sessions.size).toBe(0);
});

test('a previously matched response delivered late cannot clear the new pending login', async () => {
  const web = website();
  const browser = new Map<string, string>();
  function receive(response: Response) {
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split('; ');
      const name = pair!.split('=', 1)[0]!;
      if (attributes.includes('Max-Age=0')) browser.delete(name);
      else browser.set(name, pair!);
    }
  }
  const cookies = () => [...browser.values()].join('; ');
  const denial = (response: Response) =>
    '/auth/callback?' +
    new URLSearchParams({ error: 'access_denied', state: authorization(response).searchParams.get('state')! });

  const first = await web.get('/auth/sign-in?return_to=%2Fja%2Flibrary');
  receive(first);
  const pendingResponse = web.get(denial(first), cookies());
  const latest = await web.get('/auth/sign-in?return_to=%2Ffr%2Flibrary', cookies());
  receive(latest);
  const late = await pendingResponse;
  expect(late.status).toBe(303);
  receive(late);

  expect(browser.get(LOGIN_COOKIE)).toBe(cookiePair(latest, LOGIN_COOKIE));
  expect(browser.get(pendingReturnCookie(latest))).toBe(cookiePair(latest, pendingReturnCookie(latest)));
  expect(browser.has(pendingReturnCookie(first))).toBe(false);
  const current = await web.get(denial(latest), cookies());
  expect(current.status).toBe(303);
  expect(current.headers.get('location')).toBe('/fr');
});

test('native cancellation still requires the currently configured exact handoff origin', async () => {
  const web = website();
  const query = new URLSearchParams({
    native_attempt: 'a'.repeat(43),
    native_challenge: 'b'.repeat(43),
    return_to: '/fr/editions/0192f3a0-6c1e-7b2a-9d4e-000000000001',
  });
  const pending = await web.get(`/auth/sign-in?${query}`);
  const id = loginId(pending);
  const record = web.logins.get(id)!;
  expect(record.native?.origin).toBe(origin);
  const result = new URLSearchParams({ error: 'access_denied', state: record.state });
  const callback = `/auth/callback?${result}`;
  const cookie = cookiePair(pending, LOGIN_COOKIE);
  web.env.NATIVE_SIGN_IN_ORIGIN = 'https://other.example';
  const changed = await web.get(callback, cookie);
  expect(changed.status).toBe(400);
  expect(changed.headers.getSetCookie()).toEqual([]);
  expect(web.logins.get(id)).toBe(record);
  web.env.NATIVE_SIGN_IN_ORIGIN = origin;
  const denied = await web.get(callback, cookie);
  expect(denied.status).toBe(303);
  expect(denied.headers.get('location')).toBe('/fr');
  expect(denied.headers.getSetCookie()).toHaveLength(1);
  expect(setCookie(denied, pendingReturnCookie(pending))).toMatch(/Max-Age=0$/);
  expect(web.sessions.size).toBe(0);
});
