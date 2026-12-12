import { sessionBrowser } from './support/session-browser';
import { mediaSession, session } from './support/media-session';
import { startDevServer } from './support/dev-server.ts';
import { readSessionToken } from './session-token';
import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { withCleanup } from './support/server-custody.ts';

const secondOrigin = 'https://www.rezics.test';
const timeout = 300_000;

const issuer = await mediaSession();
const { fake, clientEnv, kernelCalls, accessTokens } = issuer;

const browser = sessionBrowser(test, 'CSRF');
const sites = new Map<boolean, Promise<string>>();
const runningServers: Awaited<ReturnType<typeof startDevServer>>[] = [];

function site(configured = false): Promise<string> {
  let current = sites.get(configured);
  if (!current) {
    current = startDevServer({
      exclusive: configured,
      env: {
        KERNEL_ORIGIN: fake.url.origin,
        AUTH_ISSUER: `${fake.url.origin}/auth`,
        ...clientEnv,
        ...(configured ? { SITE_ORIGINS: `http://127.0.0.1:0,${secondOrigin}` } : {}),
      },
      warmUpPaths: [],
    }).then((running) => {
      runningServers.push(running);
      return running.origin;
    });
    sites.set(configured, current);
  }
  return current;
}

afterAll(async () => {
  await browser.teardown([
    ...runningServers.map((running, index) => ({
      label: `CSRF Vite server ${index + 1}`,
      run: () => running.stop(),
      timeoutMs: 7000,
    })),
    { label: 'CSRF Auth and kernel fake', run: () => fake.stop(true), timeoutMs: 5000 },
  ]);
});

async function signIn(configured = false) {
  const origin = await site(configured);
  const { start, answer, session: value } = await issuer.signIn(origin, '/en');
  expect(start.status).toBe(302);
  expect(answer.status).toBe(303);
  expect(value).toBeDefined();
  return { origin, start, answer, value: value!, access: accessTokens.at(-1)! };
}

// Read server-rendered HTML in a browser with scripts disabled, as in the existing browser tests.
async function pageOf(origin: string, value?: string) {
  const lease = browser.contextLease({
    viewport: { width: 1280, height: 860 },
    reducedMotion: 'reduce',
    javaScriptEnabled: false,
  });
  return await withCleanup(async () => {
    const context = await lease.value;
    if (value)
      await context.addCookies([
        { name: session, value, domain: '127.0.0.1', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' },
      ]);
    const page = await context.newPage();
    const response = await page.goto(`${origin}/en`, { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);
    const meta = page.locator('head meta[name="csrf-token"]');
    const count = await meta.count();
    return {
      count,
      token: value ? await readSessionToken(origin, `${session}=${value}`) : null,
      cookies: (await response!.headersArray()).filter((header) => header.name.toLowerCase() === 'set-cookie'),
    };
  }, [{ label: 'CSRF browser context', run: lease.close, timeoutMs: 6000 }]);
}

async function upload(origin: string, headers: Record<string, string>, method = 'PUT') {
  const id = randomUUID();
  const response = await fetch(`${origin}/media/${id}`, {
    method,
    redirect: 'manual',
    body: 'x',
    headers: { 'content-type': 'image/png', ...headers },
  });
  const calls = kernelCalls.filter((call) => call.path.startsWith(`/v1/media/${id}`));
  return { response, calls };
}

async function refused(result: Awaited<ReturnType<typeof upload>>) {
  expect(result.response.status).toBe(403);
  expect(result.response.headers.get('content-type')).toStartWith('application/problem+json');
  expect(await result.response.json()).toEqual({
    type: 'https://rezics.com/problems/forbidden',
    title: 'Forbidden',
    status: 403,
    code: 'forbidden',
  });
  expect(result.calls).toEqual([]);
}

function tokenHeaders(token: string | null): Record<string, string> {
  return token === null ? {} : { 'X-CSRF-Token': token };
}

function tokenBytes(token: string | null) {
  // Pin the entropy size without prescribing hex versus base64url serialization.
  expect(token).not.toBeNull();
  expect(token!).toMatch(/^(?:[a-fA-F0-9]{32}|[A-Za-z0-9_-]{22}(?:==)?)$/);
  return Buffer.from(token!, /^[a-fA-F0-9]{32}$/.test(token!) ? 'hex' : 'base64url');
}

test(
  "an unsafe request that carries the session is refused unless its Origin is exactly one of the site's origins",
  async () => {
    const { origin, value, access } = await signIn(true);
    const { token } = await pageOf(origin, value);
    const headers = { cookie: `${session}=${value}`, ...tokenHeaders(token) };
    // A comma-separated second origin is trusted even though it is not the request URL's origin.
    const second = await upload(origin, { ...headers, origin: secondOrigin });
    expect(second.response.status).toBe(404);
    expect(second.calls.map((call) => call.authorization)).toEqual([`Bearer ${access}`]);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'PROPFIND']) {
      for (const extra of [
        {},
        { origin: 'null' },
        { origin: 'https://evil.example' },
        { origin: 'https://auth.rezics.test' },
        { origin: 'https://auth.rezics.test', 'Sec-Fetch-Site': 'same-site' },
        { origin: `${secondOrigin}.evil.example` },
        { origin: `${secondOrigin}/` },
        { origin: 'http://www.rezics.test' },
        { origin: 'https://www.rezics.test:444' },
      ]) {
        await refused(await upload(origin, { ...headers, ...extra }, method));
      }
    }
    const own = await upload(origin, { ...headers, origin });
    expect(own.calls.map((call) => call.authorization)).toEqual([`Bearer ${access}`]);

    const development = await signIn();
    const devToken = (await pageOf(development.origin, development.value)).token;
    const devHeaders = { cookie: `${session}=${development.value}`, ...tokenHeaders(devToken) };
    const devOwn = await upload(development.origin, { ...devHeaders, origin: development.origin });
    expect(devOwn.calls.map((call) => call.authorization)).toEqual([`Bearer ${development.access}`]);
    await refused(await upload(development.origin, { ...devHeaders, origin: secondOrigin }));
    // Safe methods do not require Origin or a synchronizer token.
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      const response = await fetch(`${origin}/media/${randomUUID()}`, { method, headers: { cookie: headers.cookie } });
      expect(response.status).not.toBe(403);
    }
    // No ambient session cookie: even an untrusted Origin keeps the existing anonymous upload behaviour.
    for (const extra of [{}, { origin: 'https://evil.example' }, { origin: 'null' }]) {
      const bare = await upload(origin, extra);
      expect(bare.response.status).toBe(404);
      expect(bare.calls.map((call) => call.authorization)).toEqual([null]);
    }
  },
  timeout,
);

test(
  "an unsafe request that carries the session is refused without that session's CSRF token",
  async () => {
    const first = await signIn();
    const headers = { cookie: `${session}=${first.value}`, origin: first.origin };
    // Check the behavioural rejection before asserting token delivery, so today's failure is the missing defence.
    await refused(await upload(first.origin, headers));
    const own = (await pageOf(first.origin, first.value)).token;
    const other = await signIn();
    const foreign = (await pageOf(other.origin, other.value)).token;
    expect(tokenBytes(own).length).toBe(16);
    expect(tokenBytes(foreign).length).toBe(16);
    for (const token of ['', 'malformed', 'a'.repeat(31), 'a'.repeat(33), `${own},${foreign}`, foreign!]) {
      await refused(await upload(first.origin, { ...headers, 'X-CSRF-Token': token }));
    }
    const accepted = await upload(first.origin, { ...headers, 'X-CSRF-Token': own! });
    expect(accepted.response.status).toBe(404);
    expect(accepted.calls.map((call) => call.authorization)).toEqual([`Bearer ${first.access}`]);
  },
  timeout,
);

// Public HTML carries no token; the private browser session query supplies it.
test(
  "a signed-in browser reads its session's CSRF token while the public head carries none",
  async () => {
    const { origin, value } = await signIn();
    const signedOut = await pageOf(origin);
    expect(signedOut.count).toBe(0);
    const signedIn = await pageOf(origin, value);
    expect(signedIn.count).toBe(0);
    expect(tokenBytes(signedIn.token).length).toBe(16);
    expect((await pageOf(origin, value)).token).toBe(signedIn.token);
    const accepted = await upload(origin, { cookie: `${session}=${value}`, origin, ...tokenHeaders(signedIn.token) });
    expect(accepted.calls).toHaveLength(1);
    expect((await pageOf(origin)).count).toBe(0);
  },
  timeout,
);

test(
  'the CSRF token changes with the session and is never in a cookie',
  async () => {
    const first = await signIn();
    const firstPage = await pageOf(first.origin, first.value);
    expect(tokenBytes(firstPage.token).length).toBe(16);
    const second = await signIn();
    const secondPage = await pageOf(second.origin, second.value);
    expect(tokenBytes(secondPage.token).length).toBe(16);
    expect(second.value).not.toBe(first.value);
    expect(secondPage.token).not.toBe(firstPage.token);
    expect((await pageOf(first.origin, first.value)).token).toBe(firstPage.token);
    const cookies = [
      ...first.start.headers.getSetCookie(),
      ...first.answer.headers.getSetCookie(),
      ...second.start.headers.getSetCookie(),
      ...second.answer.headers.getSetCookie(),
      ...firstPage.cookies.map((header) => header.value),
      ...secondPage.cookies.map((header) => header.value),
    ];
    for (const cookie of cookies) {
      expect(cookie).not.toContain(firstPage.token!);
      expect(cookie).not.toContain(secondPage.token!);
      expect(cookie.split('=')[0]!).not.toMatch(/csrf/i);
    }
    await refused(
      await upload(first.origin, {
        cookie: `${session}=${first.value}`,
        origin: first.origin,
        ...tokenHeaders(secondPage.token),
      }),
    );
  },
  timeout,
);
