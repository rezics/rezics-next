import { afterAll, expect, test } from 'bun:test';
import { authUiPagePaths } from '../src/route-failure';
import { authDevSite } from './auth-dev-site';
import type { Browser } from 'playwright';

const timeout = 300_000;
const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const;
const pages = [...authUiPagePaths].filter((path) => path !== '/');
const cookies = [
  'auth_session=opaque-session; Path=/; HttpOnly; SameSite=Lax',
  'auth_flow=opaque-flow; Path=/; Expires=Wed, 01 Jan 2031 00:00:00 GMT; HttpOnly',
];
type Received = { method: string; path: string; body: string; cookie: string | null; origin: string | null };
const received: Received[] = [];

// Echo the exact request received by the issuer.
const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    const echo: Received = {
      method: request.method,
      path: url.pathname + url.search,
      body: Buffer.from(await request.arrayBuffer()).toString('base64'),
      cookie: request.headers.get('cookie'),
      origin: request.headers.get('origin'),
    };
    received.push(echo);
    const headers = new Headers({ 'cache-control': 'no-store' });
    for (const cookie of cookies) headers.append('set-cookie', cookie);
    const status = url.pathname === '/authorize' ? 302 : url.pathname === '/token' ? 401 : 207;
    if (status === 302) headers.set('location', '/login?request=opaque');
    return Response.json(echo, { status, headers });
  },
});

const { site, close } = authDevSite(fake);
let browser: Browser | undefined;

async function open(origin: string, headers: Record<string, string>) {
  browser ??= await (await import('playwright')).chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    reducedMotion: 'reduce',
    javaScriptEnabled: false,
    extraHTTPHeaders: headers,
  });
  try {
    const page = await context.newPage();
    const response = await page.goto(`${origin}/login`, { waitUntil: 'networkidle' });
    return { page, response };
  } catch (error) {
    await context.close();
    throw error;
  }
}

afterAll(() => close(browser), 20_000);

test(
  "the documented dev command serves the sign-in page in the visitor's language",
  async () => {
    const origin = await site();

    const headings: Record<string, string> = { en: 'Sign in', ja: 'ログイン', de: 'Anmelden' };
    const cases: { headers: Record<string, string>; locale: string }[] = [
      { headers: { cookie: 'rezics_locale=ja', 'accept-language': 'de' }, locale: 'ja' },
      { headers: { cookie: 'rezics_locale=de', 'accept-language': 'ja' }, locale: 'de' },
      { headers: { 'accept-language': 'de-DE,de;q=0.9,en;q=0.5' }, locale: 'de' },
      { headers: { 'accept-language': 'ja;q=0.2,de;q=0.9' }, locale: 'de' },
      { headers: { cookie: 'rezics_locale=unsupported', 'accept-language': 'ja' }, locale: 'ja' },
      { headers: { 'accept-language': 'unsupported' }, locale: 'en' },
      { headers: {}, locale: 'en' },
    ];
    for (const locale of locales) {
      cases.push(
        { headers: { cookie: `rezics_locale=${locale}`, 'accept-language': 'unsupported' }, locale },
        { headers: { 'accept-language': locale }, locale },
      );
    }
    for (const { headers, locale } of cases) {
      const { page, response } = await open(origin, headers);
      try {
        expect(response?.status(), locale).toBe(200);
        expect(page.url(), locale).toBe(`${origin}/login`);
        expect(await page.locator('html').getAttribute('lang'), locale).toBe(locale);
        const heading = headings[locale];
        if (heading) expect(await page.getByRole('heading', { name: heading, exact: true }).count(), locale).toBe(1);
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

test(
  'root page requests and native protocol methods route by path and method',
  async () => {
    const origin = await site();

    const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];
    const protocolPaths = [
      '/',
      '/.well-known/openid-configuration',
      '/.well-known/oauth-authorization-server',
      '/.well-known/jwks.json',
      '/authorize',
      '/token',
      '/signin',
      '/signout',
      '/session',
      '/revoke',
      '/logout',
      '/logout/confirm',
      '/unknown/path',
    ];
    // Only GET and HEAD can be mistaken for a page. Preserve unrecognized and reserved paths byte for byte.
    const otherPaths = [
      '/jwks',
      '/introspect',
      '/end-session',
      '/ja/login',
      ...pages.flatMap((path) => [`${path}-other`, `${path}/action`]),
    ];
    const body = Buffer.from([0, 255, 13, 10, 38, 61, 43, 128]);
    for (const path of [...protocolPaths, ...otherPaths]) {
      for (const method of protocolPaths.includes(path) ? methods : ['GET', 'HEAD']) {
        const target = `${path}?repeat=one&repeat=two&encoded=%2f%2B&space=hello+world&empty=`;
        const hasBody = method !== 'GET' && method !== 'HEAD';
        const expected: Received = {
          method,
          path: target,
          body: hasBody ? body.toString('base64') : '',
          cookie: 'auth_session=opaque; rezics_locale=ja; other=a%2Bb',
          origin: 'https://web.rezics.test',
        };
        const before = received.length;
        const response = await fetch(`${origin}${target}`, {
          method,
          redirect: 'manual',
          headers: { cookie: expected.cookie!, origin: expected.origin!, 'content-type': 'application/octet-stream' },
          ...(hasBody ? { body } : {}),
        });
        if (path === '/' && (method === 'GET' || method === 'HEAD')) {
          expect(received.slice(before), `${method} ${target} is a page`).toEqual([]);
          expect(response.status, `${method} ${target}`).toBe(200);
          expect(response.headers.get('content-type')).toStartWith('text/html');
          expect(response.headers.get('cache-control')).toBe('private, no-store');
          expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
          const html = await response.text();
          if (method === 'HEAD') expect(html).toBe('');
          else {
            expect(html).toContain('lang="ja"');
            expect(html).toContain('aria-current="page"');
          }
          continue;
        }
        expect(received.slice(before), `${method} ${target}`).toEqual([expected]);
        expect(response.status, `${method} ${path}`).toBe(path === '/authorize' ? 302 : path === '/token' ? 401 : 207);
        expect(response.headers.getSetCookie()).toEqual(cookies);
        if (path === '/authorize') expect(response.headers.get('location')).toBe('/login?request=opaque');
        if (method !== 'HEAD') expect(await response.json()).toEqual(expected);
        else expect(await response.text()).toBe('');
      }
    }
  },
  timeout,
);

test(
  'pages are private, no-store and cannot be framed',
  async () => {
    const origin = await site();

    for (const path of pages) {
      const before = received.length;
      const response = await fetch(`${origin}${path}`, { redirect: 'manual' });
      expect(response.status, path).toBe(200);
      expect(response.headers.get('content-type'), path).toStartWith('text/html');
      expect(received.length, `${path} should stay on the page host`).toBe(before);
      expect(response.headers.get('cache-control'), path).toBe('private, no-store');
      expect(response.headers.get('x-frame-options'), path).toBe('DENY');
      expect(response.headers.get('content-security-policy'), path).toContain("frame-ancestors 'none'");
      await response.body?.cancel();
    }
  },
  timeout,
);
