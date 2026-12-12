import { cookieValue, login, mediaSession, session } from './support/media-session';
import { startDevServer } from './support/dev-server.ts';
import { afterAll, expect, test } from 'bun:test';
import type { KernelClient } from '@rezics/client';
import { randomUUID } from 'node:crypto';
import cloudflareConfig from '../cloudflare.config.ts';

const timeout = 300_000;

const issuer = await mediaSession({ includeMediaRoot: true });
const { fake, clientEnv, kernelCalls } = issuer;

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
  fake.stop(true);
  await server?.stop();
});

async function signIn(sub: string) {
  const { answer, session: value } = await issuer.signIn(await site(), '/en', { sub });
  expect(answer.status).toBe(303);
  expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
  return value!;
}

// Keep every request on the documented dev command's real local ratelimit bindings;
// no test limiter, lowered quota, or replacement clock is installed.
const mediaPath = `/media/${randomUUID()}/original`;
type Visitor = Record<string, string>;
const address = () => ({ 'CF-Connecting-IP': `192.0.2.${++visitor}` });
let visitor = 0;
const withCookie = (name: string, value: string, ip = address()): Visitor => ({
  ...ip,
  cookie: `${name}=${value}`,
});

async function request(headers: Visitor, path = mediaPath, method = 'GET') {
  const reservation: Parameters<KernelClient['media']['post']>[0] = {
    containerId: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01',
    purpose: 'post-image',
    mediaType: 'image/png',
    byteCount: 1,
  };
  return fetch(`${await site()}${path}`, {
    method,
    headers: method === 'POST' ? { ...headers, 'content-type': 'application/json' } : headers,
    ...(method === 'POST' ? { body: JSON.stringify(reservation) } : {}),
    redirect: 'manual',
  });
}

async function allowed(count: number, headers: Visitor, mixed = false) {
  // Pages and downloads, GET and HEAD, must all consume the same two budgets.
  const modes = mixed
    ? ([
        ['/en', 'GET', 200],
        ['/en', 'HEAD', 200],
        [mediaPath, 'GET', 404],
        [mediaPath, 'HEAD', 404],
      ] as const)
    : ([[mediaPath, 'GET', 404]] as const);
  await Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const [path, method, status] = modes[index % modes.length]!;
      const response = await request(headers, path, method);
      expect(response.status, `${method} ${path} within quota`).toBe(status);
      await response.arrayBuffer();
    }),
  );
}

async function limited(headers: Visitor, period: 10 | 60, path = mediaPath, method = 'GET') {
  const before = kernelCalls.length;
  const response = await request(headers, path, method);
  expect(response.status, `${method} ${path} beyond ${period}s quota`).toBe(429);
  expect(response.headers.get('content-type')).toStartWith('application/problem+json');
  expect(response.headers.get('retry-after')).toBe(String(period));
  if (method === 'HEAD') expect(await response.text()).toBe('');
  else expect(await response.json()).toMatchObject({ status: 429, code: 'rate_limited' });
  expect(kernelCalls.length, 'refused reads must stop before the kernel').toBe(before);
}

async function nextWindow(period: 10 | 60 = 10) {
  // Miniflare's local simulation uses wall-clock-aligned windows. Start just
  // inside one, so the burst cannot accidentally straddle its boundary.
  const milliseconds = period * 1000;
  await Bun.sleep(milliseconds - (Date.now() % milliseconds) + 250);
}

test(
  "site reads beyond a window's limit answer 429 with Retry-After",
  async () => {
    await site();
    const short = address();
    await nextWindow();
    await allowed(100, short, true);
    await limited(short, 10);
    await limited(short, 10, mediaPath, 'HEAD');
    await limited(short, 10, '/en');
    await limited(short, 10, '/en', 'HEAD');

    const long = address();
    await nextWindow(60);
    // Exactly 300 reads spread over three short windows exhaust only the minute.
    for (let burst = 0; burst < 3; burst++) {
      if (burst) await nextWindow();
      await allowed(100, long, true);
    }
    await nextWindow();
    await limited(long, 60);
    await limited(long, 60, mediaPath, 'HEAD');
    await limited(long, 60, '/en');
    await nextWindow(60);
    await allowed(1, long);

    // Configuration is checked after behavior, so missing bindings do not mask
    // the missing 429 as a setup failure in this specification.
    const rateLimits = Object.entries(cloudflareConfig.worker.env).filter(
      ([, binding]) => binding.type === 'rate-limit',
    );
    expect(rateLimits).toEqual([
      ['READS_10S', { type: 'rate-limit', namespace: '1001', simple: { limit: 100, period: 10 } }],
      ['READS_60S', { type: 'rate-limit', namespace: '1002', simple: { limit: 300, period: 60 } }],
    ]);
  },
  timeout,
);

test(
  "a signed-in person's credential reads share one limit across their sessions",
  async () => {
    const sub = randomUUID();
    const first = await signIn(sub);
    const second = await signIn(sub);
    const other = await signIn(randomUUID());
    expect(second).not.toBe(first);
    const ip = address();
    await nextWindow();
    await allowed(50, withCookie(session, first, ip));
    await allowed(50, withCookie(session, second));
    // A different account on the same IP has its own budget.
    await allowed(1, withCookie(session, other, ip));
    await limited(withCookie(session, second, ip), 10);
    await limited(withCookie(session, first), 10);
  },
  timeout,
);

test(
  "a signed-out visitor's reads are limited by their session cookie, or by IP without one",
  async () => {
    const origin = await site();
    // An actual pending login cookie and a well-formed id without an active
    // session both identify a signed-out visitor; arbitrary malformed ids do not.
    const start = await fetch(`${origin}/auth/sign-in`, { redirect: 'manual' });
    expect(start.status).toBe(302);
    const pending = cookieValue(start, login)!;
    expect(pending).toMatch(/^[A-Za-z0-9_-]{43}$/);
    for (const [name, value] of [
      [session, Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')],
      [login, pending],
    ]) {
      const ip = address();
      await nextWindow();
      const own = withCookie(name!, value!, ip);
      await allowed(100, own);
      // Another cookie and a bare request on the same IP remain independent.
      await allowed(1, withCookie(name!, 'z'.repeat(43), ip));
      await allowed(1, ip);
      // Moving IP does not restore the cookie's budget.
      await limited(withCookie(name!, value!), 10);
    }
    for (const cookie of [undefined, `${session}=malformed; ${login}=also-malformed`]) {
      const ip = address();
      const headers = cookie ? { ...ip, cookie } : ip;
      await nextWindow();
      await allowed(100, headers);
      await allowed(1, address());
      await limited(cookie ? ip : { ...ip, cookie: `${session}=malformed; ${login}=also-malformed` }, 10);
    }
  },
  timeout,
);

test(
  'unsafe requests are not counted against the read limits',
  async () => {
    await site();
    const ip = address();
    await nextWindow(60);
    // More than either read limit, reaching the fake kernel rather than CSRF
    // rejection: unsigned POST reservations and PUT uploads need no Origin.
    const before = kernelCalls.length;
    await Promise.all(
      Array.from({ length: 302 }, async (_, index) => {
        const response = await request(ip, index % 2 ? '/media' : `/media/${randomUUID()}`, index % 2 ? 'POST' : 'PUT');
        expect(response.status).toBe(404);
        await response.arrayBuffer();
      }),
    );
    expect(kernelCalls.length - before).toBe(302);
    for (let burst = 0; burst < 3; burst++) {
      if (burst) await nextWindow();
      await allowed(100, ip);
    }
    await nextWindow();
    await limited(ip, 60);
    // An exhausted read budget still does not reject a write at the website.
    const response = await request(ip, `/media/${randomUUID()}`, 'PUT');
    expect(response.status).toBe(404);
    await response.arrayBuffer();
  },
  timeout,
);
