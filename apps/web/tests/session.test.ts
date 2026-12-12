import { clientId, mediaScopes as scopes, resource } from './support/session-client';
import { type GrantOptions, cookieValue, login, mediaSession, session, setCookie } from './support/media-session';
import { startDevServer } from './support/dev-server.ts';
import { readSessionToken } from './session-token';
import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { cleanupAll } from './support/server-custody.ts';

const timeout = 300_000;

const issuer = await mediaSession();
const { fake, clientEnv, kernelCalls, accessTokens, idTokens, tokenRequests, grantResources, revoked } = issuer;

// The documented command, pointed at the fake through the environment it reads in development.
let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: fake.url.origin,
      AUTH_ISSUER: `${fake.url.origin}/auth`,
      ...clientEnv,
    },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

afterAll(async () => {
  await cleanupAll([
    { label: 'Session Vite server', run: () => server?.stop(), timeoutMs: 7000 },
    { label: 'Session Auth and kernel fake', run: () => fake.stop(true), timeoutMs: 5000 },
  ]);
});

const cleared = (line: string | undefined) =>
  line !== undefined && /;\s*max-age=0\b|;\s*expires=thu, 01 jan 1970/i.test(line);
function hardened(line: string | undefined) {
  expect(line).toBeDefined();
  expect(line!).toMatch(/;\s*httponly\b/i);
  expect(line!).toMatch(/;\s*secure\b/i);
  expect(line!).toMatch(/;\s*samesite=lax\b/i);
  expect(line!).toMatch(/;\s*path=\/(;|$)/i);
  expect(line!).not.toMatch(/;\s*domain=/i);
}

async function signIn(
  returnTo = '/ja',
  grant: GrantOptions = {},
  callback?: (params: URLSearchParams, code: string) => string,
  screen?: 'signup',
) {
  return issuer.signIn(await site(), returnTo, grant, callback, screen);
}

// The credential the Worker sends the kernel for a request carrying this session, seen through a media download.
async function credentialOf(value?: string): Promise<string | null> {
  const id = randomUUID();
  await fetch(`${await site()}/media/${id}/original`, {
    redirect: 'manual',
    headers: value ? { cookie: `${session}=${value}` } : {},
  });
  const call = kernelCalls.findLast((entry) => entry.path.startsWith(`/v1/media/${id}:`));
  expect(call).toBeDefined();
  return call!.authorization;
}

async function csrfTokenOf(origin: string, value: string): Promise<string> {
  const response = await fetch(`${origin}/en`, { headers: { cookie: `${session}=${value}` } });
  expect(response.status).toBe(200);
  const token = await readSessionToken(origin, `${session}=${value}`);
  expect(token).toBeDefined();
  return token!;
}

test(
  'signing in runs the authorization code flow with PKCE and keeps the tokens on the server',
  async () => {
    const {
      origin,
      start,
      location,
      answer,
      session: value,
    } = await signIn('/ja/subjects/0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01');
    expect([302, 303]).toContain(start.status);
    expect(`${location.origin}${location.pathname}`).toBe(`${fake.url.origin}/auth/authorize`);
    const params = location.searchParams;
    expect(params.get('response_type')).toBe('code');
    expect(params.get('client_id')).toBe(clientId);
    expect(params.get('redirect_uri')).toBe(`${origin}/auth/callback`);
    expect(params.get('scope')!.split(' ').sort()).toEqual(['openid', 'offline_access', ...scopes].sort());
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(params.get('state')!.length).toBeGreaterThanOrEqual(22);
    expect(params.get('nonce')!.length).toBeGreaterThanOrEqual(22);
    hardened(setCookie(start, login));

    expect(answer.status).toBe(303);
    expect(answer.headers.get('location')).toBe('/ja/subjects/0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01');
    hardened(setCookie(answer, session));
    expect(cleared(setCookie(answer, login))).toBe(true);
    // The browser holds only an opaque session id; the tokens never leave the Worker.
    expect(value!.length).toBeGreaterThanOrEqual(32);
    const visible = `${answer.headers.getSetCookie().join('\n')}\n${await answer.text()}`;
    for (const token of [accessTokens.at(-1)!, issuer.currentRefresh, idTokens.at(-1)!])
      expect(visible).not.toContain(token);
    expect(await credentialOf(value)).toBe(`Bearer ${accessTokens.at(-1)}`);
    expect(await credentialOf()).toBeNull();

    // Each sign-in has its own state and nonce.
    const again = await signIn();
    expect(again.location.searchParams.get('state')).not.toBe(params.get('state'));
    expect(again.location.searchParams.get('nonce')).not.toBe(params.get('nonce'));
    expect(again.session).not.toBe(value);
  },
  timeout,
);

test(
  'account creation starts the same authorization exchange and returns to the initiating page',
  async () => {
    const returnTo = '/ja/realms/by-address/reading?view=about';
    const { location, answer, session: value } = await signIn(returnTo, {}, undefined, 'signup');
    expect(location.origin).toBe(fake.url.origin);
    expect(location.pathname).toBe('/signup');
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(location.searchParams.has('screen')).toBe(false);
    expect(answer.headers.get('location')).toBe(returnTo);
    expect(value).toBeDefined();
  },
  timeout,
);

test(
  'a callback that does not match the sign-in it answers is refused',
  async () => {
    const before = tokenRequests.length;
    const forged = await signIn('/ja', {}, (_, code) => `code=${code}&state=forged-state-value-0000000000`);
    expect(forged.answer.status).toBe(400);
    expect(forged.answer.headers.get('content-type')).toStartWith('application/problem+json');
    expect(forged.session).toBeUndefined();
    expect(tokenRequests.length).toBe(before);

    // A callback without the sign-in's cookie, as from another browser.
    const origin = await site();
    const start = await fetch(`${origin}/auth/sign-in?return_to=%2Fja`, { redirect: 'manual' });
    const params = new URL(start.headers.get('location')!).searchParams;
    const stray = await fetch(`${origin}/auth/callback?code=code-stray&state=${params.get('state')}`, {
      redirect: 'manual',
    });
    expect(stray.status).toBe(400);
    expect(cookieValue(stray, session)).toBeUndefined();
    expect(tokenRequests.length).toBe(before);

    // The person declined at Auth: back to where they were, signed out.
    const declined = await signIn('/de', {}, (params) => `error=access_denied&state=${params.get('state')}`);
    expect(declined.answer.status).toBe(303);
    expect(declined.answer.headers.get('location')).toBe('/de');
    expect(declined.session).toBeUndefined();

    const replayed = await signIn('/ja', { idNonce: 'a-nonce-this-sign-in-never-sent' });
    expect(replayed.answer.status).toBe(400);
    expect(replayed.session).toBeUndefined();

    // Only paths on this site are return targets.
    for (const target of ['https://evil.example/x', '//evil.example/x', '/\\evil.example/x']) {
      const { answer } = await signIn(target);
      expect(answer.status, target).toBe(303);
      expect(answer.headers.get('location'), target).toBe('/');
    }
  },
  timeout,
);

test(
  'the session refreshes its tokens once under concurrent requests, and ends when refresh fails',
  async () => {
    const { session: value } = await signIn('/ja', { expiresIn: 61 });
    const first = accessTokens.at(-1)!;
    // Within a minute of expiry the session refreshes before it answers.
    await Bun.sleep(2_200);
    let refreshes = tokenRequests.filter((grant) => grant === 'refresh_token').length;
    const concurrent = await Promise.all(Array.from({ length: 5 }, () => credentialOf(value)));
    expect(tokenRequests.filter((grant) => grant === 'refresh_token').length).toBe(refreshes + 1);
    const second = accessTokens.at(-1)!;
    expect(second).not.toBe(first);
    expect(new Set(concurrent)).toEqual(new Set([`Bearer ${second}`]));

    // The rotated refresh token is the one used next; reusing the old one would end the family.
    await Bun.sleep(2_200);
    expect(await credentialOf(value)).toBe(`Bearer ${accessTokens.at(-1)}`);
    expect(accessTokens.at(-1)).not.toBe(second);

    // Auth revokes the family: the next refresh fails, the request continues signed out, and the session is gone.
    issuer.revokeCurrent();
    await Bun.sleep(2_200);
    expect(await credentialOf(value)).toBeNull();
    refreshes = tokenRequests.filter((grant) => grant === 'refresh_token').length;
    expect(await credentialOf(value)).toBeNull();
    expect(tokenRequests.filter((grant) => grant === 'refresh_token').length).toBe(refreshes);
  },
  timeout,
);

test(
  "unsafe requests that carry the session need the site's own Origin",
  async () => {
    const { origin, session: value } = await signIn();
    const csrfToken = await csrfTokenOf(origin, value!);
    const token = { 'X-CSRF-Token': csrfToken };
    const put = async (headers: Record<string, string>) => {
      const id = randomUUID();
      const response = await fetch(`${origin}/media/${id}`, {
        method: 'PUT',
        redirect: 'manual',
        body: 'x',
        headers: { 'content-type': 'image/png', ...headers },
      });
      return { response, call: kernelCalls.find((entry) => entry.path.startsWith(`/v1/media/${id}`)) };
    };
    for (const headers of [{}, { origin: 'https://evil.example' }, { origin: 'null' }]) {
      const { response, call } = await put({ cookie: `${session}=${value}`, ...token, ...headers });
      expect(response.status, JSON.stringify(headers)).toBe(403);
      expect(response.headers.get('content-type')).toStartWith('application/problem+json');
      expect(call).toBeUndefined();
    }
    const same = await put({ cookie: `${session}=${value}`, ...token, origin });
    expect(same.call?.authorization).toBe(`Bearer ${accessTokens.at(-1)}`);
    // Without the session there is no ambient credential to protect.
    const bare = await put({});
    expect(bare.response.status).not.toBe(403);
    expect(bare.call?.authorization ?? null).toBeNull();

    const refused = await fetch(`${origin}/auth/sign-out`, {
      method: 'POST',
      redirect: 'manual',
      headers: { cookie: `${session}=${value}`, ...token },
    });
    expect(refused.status).toBe(403);
    expect(await credentialOf(value)).toBe(`Bearer ${accessTokens.at(-1)}`);
  },
  timeout,
);

test(
  'signing out revokes the tokens at Auth, deletes the session and ends the Auth session',
  async () => {
    const { origin, session: value } = await signIn();
    const csrfToken = await csrfTokenOf(origin, value!);
    const refresh = issuer.currentRefresh;
    const idToken = idTokens.at(-1)!;
    expect(
      (await fetch(`${origin}/auth/sign-out`, { redirect: 'manual', headers: { cookie: `${session}=${value}` } }))
        .status,
    ).toBe(405);

    const out = await fetch(`${origin}/auth/sign-out`, {
      method: 'POST',
      redirect: 'manual',
      headers: { cookie: `${session}=${value}`, origin, 'X-CSRF-Token': csrfToken },
    });
    expect(out.status).toBe(303);
    const location = new URL(out.headers.get('location')!);
    expect(`${location.origin}${location.pathname}`).toBe(`${fake.url.origin}/auth/end-session`);
    expect(location.searchParams.get('id_token_hint')).toBe(idToken);
    expect(location.searchParams.get('client_id')).toBe(clientId);
    expect(location.searchParams.get('post_logout_redirect_uri')).toBe(`${origin}/`);
    expect(cleared(setCookie(out, session))).toBe(true);
    expect(revoked).toContain(refresh);
    expect(await credentialOf(value)).toBeNull();
  },
  timeout,
);

test(
  'every grant names the API resource, so access tokens carry the API audience',
  async () => {
    const before = grantResources.length;
    const { location, session: value } = await signIn('/ja', { expiresIn: 61 });
    expect(location.searchParams.getAll('resource')).toEqual([resource]);
    // Within a minute of expiry the next credential use refreshes, naming the same resource.
    await Bun.sleep(2_200);
    expect(await credentialOf(value)).toBe(`Bearer ${accessTokens.at(-1)}`);
    expect(grantResources.slice(before)).toEqual([`authorization_code ${resource}`, `refresh_token ${resource}`]);
  },
  timeout,
);
