import { afterAll, beforeAll, expect, test } from 'bun:test';
import { authDevSite } from './auth-dev-site';
import { randomBytes } from 'node:crypto';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';

const timeout = 300_000;
const session = randomBytes(24).toString('hex');
const clientId = 'reader+client';
const displayName = 'Reader <img src=x onerror=alert(1)>';
const registered = ['openid', 'offline_access', 'library:read', 'library:write'];
const granted = ['openid', 'library:write'];
const requested = ['openid', 'offline_access', 'library:read'];
type Call = { method: string; url: string; headers: Record<string, string>; body: string };
const calls: Call[] = [];
let readStatus = 200;
let writeStatus = 200;
let responseCode = 'unavailable';

const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    const call = {
      method: request.method,
      url: url.pathname + url.search,
      headers: Object.fromEntries(request.headers.entries()),
      body: await request.text(),
    };
    calls.push(call);
    const headers = new Headers({ 'cache-control': 'no-store' });
    const signedIn = (call.headers.cookie ?? '')
      .split(';')
      .some((cookie) => cookie.trim() === `auth_session=${session}`);
    if (url.pathname.startsWith('/consent/') && request.method === 'GET') {
      if (!signedIn) return Response.json({ error: 'authentication_denied' }, { status: 401, headers });
      const id = decodeURIComponent(url.pathname.slice('/consent/'.length));
      if (id !== clientId && id !== 'unnamed') return Response.json({ code: 'not_found' }, { status: 404, headers });
      if (readStatus === 200)
        return Response.json(
          {
            client_id: id,
            display_name: id === 'unnamed' ? null : displayName,
            scopes: registered,
            requested: [...new Set((url.searchParams.get('scope') ?? '').split(' ').filter(Boolean))],
            granted,
            pending_reduction: false,
            acting_account: { account_id: 'person-1', email: 'person@example.test' },
            decisions: { allow: true, decline: true, switch_account: true },
          },
          { headers },
        );
      headers.set('retry-after', '37');
      return Response.json({ code: responseCode }, { status: readStatus, headers });
    }
    if (url.pathname === '/consent' && request.method === 'POST') {
      if (!signedIn) return Response.json({ error: 'authentication_denied' }, { status: 401, headers });
      const body = JSON.parse(call.body);
      if (
        Object.keys(body).sort().join(',') !==
          'client_id,reviewed_account_id,reviewed_requested,reviewed_scopes,scope' ||
        !Array.isArray(body.scope) ||
        body.scope.some((scope: string) => !registered.includes(scope))
      )
        return Response.json({ error: 'authentication_denied' }, { status: 400, headers });
      if (writeStatus === 200)
        return Response.json(
          {
            client_id: body.client_id,
            scope: body.scope,
            account_id: body.reviewed_account_id,
            requested: body.reviewed_requested,
          },
          { headers },
        );
      headers.set('retry-after', '37');
      return Response.json({ error: 'authentication_denied' }, { status: writeStatus, headers });
    }
    return new Response('Not Found', { status: 404, headers });
  },
});

function requestPath(id = clientId, scope = requested.join(' ')) {
  return `/consent?${new URLSearchParams({ client_id: id, scope, return_to: 'https://evil.example/' })}`;
}

const { site, close } = authDevSite(fake, { readyPath: '/consent' });
let browser: Browser;

async function open(path = requestPath(), signedIn = true, options: BrowserContextOptions = {}) {
  const origin = await site();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    reducedMotion: 'reduce',
    locale: 'en',
    ...options,
    javaScriptEnabled: true,
  });
  if (signedIn) await context.addCookies([{ name: 'auth_session', value: session, url: origin }]);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  try {
    const response = await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
    expect(response?.status(), 'the documented dev server serves the page').toBe(200);
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    return { page, origin, urls, responseHeaders: response?.headers() ?? {} };
  } catch (error) {
    await context.close();
    throw error;
  }
}

beforeAll(async () => {
  await site();
  browser = await chromium.launch();
}, timeout);

afterAll(() => close(browser), 20_000);

async function ready(page: Page) {
  await page.getByRole('button', { name: 'Approve', exact: true }).waitFor();
}

function reads() {
  return calls.filter((call) => call.method === 'GET' && call.url.startsWith('/consent/'));
}
function writes() {
  return calls.filter((call) => call.method === 'POST');
}

async function approve(page: Page) {
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'You can return to the application.' }).waitFor();
}

test(
  'a signed-in person sees the client and every requested scope, and approval sends the full approved set',
  async () => {
    calls.length = 0;
    const { page, origin, urls } = await open(requestPath(clientId, requested.concat('openid').join(' ')));
    try {
      await ready(page);
      expect(await page.getByRole('heading', { name: displayName, exact: true }).count()).toBe(1);
      expect(await page.locator('main bdi').filter({ hasText: 'person@example.test' }).count()).toBeGreaterThan(0);
      expect(await page.locator('main img').count()).toBe(0);
      for (const scope of requested) {
        const group = page
          .locator('section')
          .filter({
            has: page.getByRole('heading', {
              name: scope === 'openid' ? 'Already granted' : 'New access',
              exact: true,
            }),
          })
          .last();
        expect(await group.getByRole('listitem').filter({ hasText: scope }).count()).toBe(1);
      }
      expect(await page.getByText('Identify you', { exact: true }).count()).toBe(1);
      expect(await page.getByText('Keep access when you are away', { exact: true }).count()).toBeGreaterThan(0);
      expect(reads()).toHaveLength(1);
      expect(reads()[0]!.url).toBe(
        `/consent/${encodeURIComponent(clientId)}?${new URLSearchParams({
          scope: requested.concat('openid').join(' '),
        })}`,
      );
      expect(reads()[0]!.headers.cookie).toContain(`auth_session=${session}`);
      expect(urls.filter((url) => new URL(url).pathname.startsWith('/consent/'))).toHaveLength(1);
      await approve(page);
      expect(writes()).toHaveLength(1);
      const write = writes()[0]!;
      expect(JSON.parse(write.body)).toEqual({
        client_id: clientId,
        scope: [...new Set([...granted, ...requested])],
        reviewed_account_id: 'person-1',
        reviewed_scopes: granted,
        reviewed_requested: requested,
      });
      expect(write.headers['content-type']).toBe('application/json');
      expect(write.headers.origin).toBe(origin);
      expect(write.headers.cookie).toContain(`auth_session=${session}`);
      expect(new URL(page.url()).origin).toBe(origin);
      expect(new URL(page.url()).pathname).toBe('/consent');
      expect(await page.getByRole('button', { name: 'Approve', exact: true }).count()).toBe(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'requested scopes the client has not registered are not offered',
  async () => {
    calls.length = 0;
    const unavailable = 'admin:<script>alert(1)</script>';
    const { page } = await open(requestPath('unnamed', `offline_access ${unavailable}`));
    try {
      await ready(page);
      expect(await page.getByRole('heading').getByText('unnamed', { exact: true }).count()).toBe(1);
      const row = page
        .locator('section')
        .filter({ has: page.getByRole('heading', { name: 'Not available' }) })
        .last()
        .getByRole('listitem')
        .filter({ hasText: unavailable });
      expect(await row.count()).toBe(1);
      expect(await row.getByRole('checkbox').count()).toBe(0);
      await approve(page);
      expect(JSON.parse(writes()[0]!.body)).toEqual({
        client_id: 'unnamed',
        scope: [...granted, 'offline_access'],
        reviewed_account_id: 'person-1',
        reviewed_scopes: granted,
        reviewed_requested: ['offline_access', unavailable],
      });
      expect(await page.locator('main script').count()).toBe(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'declining writes nothing',
  async () => {
    calls.length = 0;
    const { page, origin } = await open();
    try {
      await ready(page);
      await page.getByRole('button', { name: 'Decline', exact: true }).click();
      await page
        .getByRole('region', { name: 'Latest review outcome' })
        .getByRole('status')
        .filter({ hasText: 'Access declined. This sends no approval.' })
        .waitFor();
      expect(writes()).toHaveLength(0);
      expect(reads()).toHaveLength(1);
      expect(new URL(page.url()).origin).toBe(origin);
      expect(await page.getByRole('button', { name: 'Approve', exact: true }).count()).toBe(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'signed out, the page offers sign-in; an unknown or first-party client shows not found',
  async () => {
    calls.length = 0;
    const path = requestPath(clientId, '1e3');
    const { page } = await open(path, false);
    try {
      await page.getByRole('link', { name: 'Sign in', exact: true }).waitFor();
      const login = new URL(
        await page.getByRole('link', { name: 'Sign in', exact: true }).getAttribute('href')!,
        'https://auth.test',
      );
      expect(login.pathname).toBe('/login');
      expect(login.searchParams.get('return_to')).toBe(path.replace(/&return_to=.*$/, ''));
      expect(reads()[0]!.url).toBe(`/consent/${encodeURIComponent(clientId)}?scope=1e3`);
      expect(await page.getByRole('button', { name: 'Approve', exact: true }).count()).toBe(0);
    } finally {
      await page.context().close();
    }
    for (const id of ['unknown', 'rezics-website']) {
      const { page } = await open(requestPath(id));
      try {
        await page.getByText('Application not found.', { exact: true }).waitFor();
        expect(await page.getByRole('button', { name: 'Approve', exact: true }).count()).toBe(0);
      } finally {
        await page.context().close();
      }
    }
    expect(writes()).toHaveLength(0);
  },
  timeout,
);

test(
  'read and approval failures use localized status and code messages without exposing body text',
  async () => {
    for (const operation of ['read', 'write']) {
      calls.length = 0;
      readStatus = operation === 'read' ? 429 : 200;
      writeStatus = 429;
      responseCode = 'rate_limited';
      const { page } = await open();
      try {
        if (operation === 'write') {
          await ready(page);
          await page.getByRole('button', { name: 'Approve', exact: true }).click();
        }
        await page.getByRole('alert').filter({ hasText: 'Please try again in 37 seconds.' }).waitFor();
        expect(await page.getByText('HOSTILE AUTH BODY').count()).toBe(0);
        expect(reads()).toHaveLength(1);
        if (operation === 'write') {
          writeStatus = 200;
          await approve(page);
          expect(writes()).toHaveLength(2);
        }
      } finally {
        readStatus = writeStatus = 200;
        await page.context().close();
      }
    }
  },
  timeout,
);
