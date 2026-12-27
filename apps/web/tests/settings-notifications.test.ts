import { startDevServer } from './support/dev-server.ts';
import { readingAdviceFor } from '../src/settings/reading-preferences';
import { afterAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { csrfTokenFromRequest } from '../src/session/csrf';
import {
  mergeStoryNotifications,
  optionalDefaults as catalogue,
  settingsPreferencePage,
} from '../src/kernel/fake/settings-notifications';
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { chromium, type Browser, type Page } from 'playwright';

const app = join(import.meta.dir, '..');
const timeout = 300_000;
const clientId = 'rezics-website';
const session = '__Host-rezics_session';
const login = '__Host-rezics_login';
const scopes = ['account:read', 'account:update'];
const clientKeys = await generateKeyPair('ES256', { extractable: true });
const clientJwk = { ...(await exportJWK(clientKeys.privateKey)), alg: 'ES256', kid: 'website-1' };
const issuerKeys = await generateKeyPair('ES256', { extractable: true });
const issuerJwk = { ...(await exportJWK(issuerKeys.publicKey)), alg: 'ES256', kid: 'issuer-1', use: 'sig' };

type Grant = { challenge: string; nonce: string; redirectUri: string; sub: string };
type Family = { sub: string; current: string; revoked: boolean };
type Call = { method: string; path: string; key: string | null; contentType: string | null; body: unknown };
type Stored = {
  spoilerLevel: 0 | 1 | 2;
  suitability: 'blur' | 'show';
  notifications: Record<string, boolean>;
  version: number;
};

const codes = new Map<string, Grant>();
const families = new Map<string, Family>();
const assertions = new Set<string>();
const calls: Call[] = [];
let counter = 0;
let rejectNotifications = false;
let delayNotifications = false;
let stored: Stored;

const notificationsPath = '/en/settings#notifications';
const preferenceGets = () =>
  calls.filter((call) => call.method === 'GET' && call.path === '/v1/accounts/alice/preferences');

function present(current: Stored) {
  return {
    ...current,
    ...readingAdviceFor(current),
    shelf: {},
    page: settingsPreferencePage(current.notifications, current.version),
  };
}

function reset(notifications: Record<string, boolean> = catalogue) {
  calls.length = 0;
  rejectNotifications = false;
  delayNotifications = false;
  stored = { spoilerLevel: 0, suitability: 'blur', notifications: { ...notifications }, version: 3 };
}

const json = (body: unknown, status = 200, problem = false) =>
  Response.json(body, {
    status,
    headers: { 'cache-control': 'no-store', ...(problem ? { 'content-type': 'application/problem+json' } : {}) },
  });
function apiProblem(status: number, code: string) {
  return {
    type: `https://rezics.com/problems/${code}`,
    title: code,
    status,
    code,
    retryable: false,
    effect_status: 'not_applicable',
    request_id: randomUUID(),
  };
}

reset();
const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    const issuer = `${url.origin}/auth`;
    const tokenEndpoint = `${issuer}/token`;
    const client = async (form: URLSearchParams) => {
      if (form.get('client_assertion_type') !== 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer') return false;
      try {
        const { payload } = await jwtVerify(form.get('client_assertion') ?? '', clientKeys.publicKey, {
          issuer: clientId,
          subject: clientId,
          audience: issuer,
          algorithms: ['ES256'],
          maxTokenAge: '120s',
        });
        if (!payload.jti || assertions.has(payload.jti)) return false;
        assertions.add(payload.jti);
        return true;
      } catch {
        return false;
      }
    };
    const issue = async (family: Family, nonce?: string) => {
      counter += 1;
      const access = `access-${counter}`;
      const refresh = `refresh-${counter}`;
      family.current = refresh;
      families.set(refresh, family);
      const body: Record<string, unknown> = {
        access_token: access,
        token_type: 'Bearer',
        expires_in: 3600,
        refresh_token: refresh,
        scope: ['openid', 'offline_access', ...scopes].join(' '),
      };
      if (nonce !== undefined)
        body.id_token = await new SignJWT({ nonce })
          .setProtectedHeader({ alg: 'ES256', kid: 'issuer-1' })
          .setIssuer(issuer)
          .setSubject(family.sub)
          .setAudience(clientId)
          .setIssuedAt()
          .setExpirationTime('5m')
          .sign(issuerKeys.privateKey);
      return json(body);
    };

    if (url.pathname === '/auth/.well-known/openid-configuration')
      return json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: tokenEndpoint,
        jwks_uri: `${issuer}/jwks`,
        revocation_endpoint: `${issuer}/revoke`,
        end_session_endpoint: `${issuer}/end-session`,
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
        id_token_signing_alg_values_supported: ['ES256'],
        token_endpoint_auth_methods_supported: ['private_key_jwt'],
        token_endpoint_auth_signing_alg_values_supported: ['ES256'],
      });
    if (url.pathname === '/auth/jwks') return json({ keys: [issuerJwk] });
    if (url.pathname === '/auth/authorize') {
      const code = `code-${randomUUID()}`;
      const redirectUri = url.searchParams.get('redirect_uri')!;
      const callback = new URL(redirectUri);
      codes.set(code, {
        challenge: url.searchParams.get('code_challenge')!,
        nonce: url.searchParams.get('nonce')!,
        redirectUri,
        sub: 'alice',
      });
      callback.searchParams.set('code', code);
      callback.searchParams.set('state', url.searchParams.get('state')!);
      return new Response(null, { status: 302, headers: { location: callback.href } });
    }
    if (url.pathname === '/auth/token' && request.method === 'POST') {
      const form = new URLSearchParams(await request.text());
      if (!(await client(form))) return json({ error: 'invalid_client' }, 401);
      if (form.get('grant_type') === 'authorization_code') {
        const code = form.get('code') ?? '';
        const grant = codes.get(code);
        codes.delete(code);
        if (
          !grant ||
          form.get('redirect_uri') !== grant.redirectUri ||
          createHash('sha256')
            .update(form.get('code_verifier') ?? '')
            .digest('base64url') !== grant.challenge
        )
          return json({ error: 'invalid_grant' }, 400);
        return issue({ sub: grant.sub, current: '', revoked: false }, grant.nonce);
      }
      if (form.get('grant_type') === 'refresh_token') {
        const family = families.get(form.get('refresh_token') ?? '');
        if (!family || family.revoked || family.current !== form.get('refresh_token')) {
          if (family) family.revoked = true;
          return json({ error: 'invalid_grant' }, 400);
        }
        return issue(family);
      }
      return json({ error: 'unsupported_grant_type' }, 400);
    }
    if (url.pathname === '/auth/revoke' && request.method === 'POST') {
      const form = new URLSearchParams(await request.text());
      if (!(await client(form))) return json({ error: 'invalid_client' }, 401);
      const family = families.get(form.get('token') ?? '');
      if (family) family.revoked = true;
      return new Response(null, { status: 200 });
    }
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    const body: unknown = request.method === 'PATCH' ? await request.json() : null;
    calls.push({
      method: request.method,
      path: url.pathname,
      key: request.headers.get('idempotency-key'),
      contentType: request.headers.get('content-type'),
      body,
    });
    if (url.pathname !== '/v1/accounts/alice/preferences') return json(apiProblem(404, 'not_found'), 404, true);
    if (request.method === 'GET') return json(present(stored));
    if (request.method === 'PATCH') {
      const change = body as { expectedVersion?: number; notifications?: Record<string, boolean | null> | null };
      if (change.expectedVersion !== stored.version)
        return json({ ...apiProblem(409, 'conflict'), page: present(stored).page }, 409, true);
      if (delayNotifications)
        return Response.json(apiProblem(400, 'invalid_request'), {
          status: 400,
          headers: { 'cache-control': 'no-store', 'retry-after': '30' },
        });
      if (rejectNotifications && 'notifications' in change) return json(apiProblem(400, 'invalid_request'), 400, true);
      if (change.notifications !== undefined)
        stored.notifications = mergeStoryNotifications(stored.notifications, change.notifications);
      stored = { ...stored, version: stored.version + 1 };
      return json(present(stored));
    }
    return json(apiProblem(404, 'not_found'), 404, true);
  },
});

let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: fake.url.origin,
      AUTH_ISSUER: `${fake.url.origin}/auth`,
      WEBSITE_CLIENT_ID: clientId,
      WEBSITE_CLIENT_KEY: JSON.stringify(clientJwk),
      API_RESOURCE: 'https://api.rezics.test',
      WEBSITE_SCOPES: scopes.join(' '),
    },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

const cookieValue = (response: Response, name: string) =>
  response.headers
    .getSetCookie()
    .find((line) => line.startsWith(`${name}=`))
    ?.split(';')[0]
    ?.slice(name.length + 1);
async function signIn(returnTo: string) {
  const origin = await site();
  const start = await fetch(`${origin}/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`, { redirect: 'manual' });
  const params = new URL(start.headers.get('location')!).searchParams;
  const code = `code-${randomUUID()}`;
  codes.set(code, {
    challenge: params.get('code_challenge')!,
    nonce: params.get('nonce')!,
    redirectUri: params.get('redirect_uri')!,
    sub: 'alice',
  });
  const loginCookie = cookieValue(start, login);
  const answer = await fetch(`${params.get('redirect_uri')}?code=${code}&state=${params.get('state')}`, {
    redirect: 'manual',
    headers: loginCookie ? { cookie: `${login}=${loginCookie}` } : {},
  });
  expect([302, 303]).toContain(answer.status);
  return cookieValue(answer, session)!;
}

let browser: Browser | undefined;
async function readPage(path: string) {
  const cookie = await signIn(path);
  const response = await fetch(`${await site()}${path}`, { headers: { cookie: `${session}=${cookie}` } });
  return { status: response.status, html: await response.text(), cookie };
}
async function open(path: string, cookie: string, javaScriptEnabled = true): Promise<Page> {
  browser ??= await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    reducedMotion: 'reduce',
    javaScriptEnabled,
  });
  await context.addCookies([
    { name: session, value: cookie, domain: '127.0.0.1', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' },
  ]);
  const page = await context.newPage();
  await page.goto(`${await site()}${path}`, { waitUntil: javaScriptEnabled ? 'networkidle' : 'load' });
  if (javaScriptEnabled) await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 15_000 });
  return page;
}
const patches = () => calls.filter((call) => call.method === 'PATCH');
afterAll(async () => {
  await browser?.close();
  fake.stop(true);
  await server?.stop();
});

test(
  'cold signed-out Settings returns through Website sign-in to the exact notification and focus',
  async () => {
    const origin = await site();
    browser ??= await chromium.launch();
    for (const [start, destination] of [
      [
        '/fr/settings?notification=status_change#notifications',
        '/fr/settings?notification=status_change#notifications',
      ],
      ['/fr/settings?from=profile', '/fr/settings?from=profile'],
      [
        '/auth/sign-in?return_to=' + encodeURIComponent('/fr/settings?notification=reply#notifications'),
        '/fr/settings?notification=reply#notifications',
      ],
    ] as const) {
      reset();
      const context = await browser.newContext({ reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        await page.route(`${fake.url.origin}/auth/authorize?**`, async (route) => {
          expect(preferenceGets()).toHaveLength(0);
          await route.continue();
        });
        const callback = page.waitForResponse((response) => new URL(response.url()).pathname === '/auth/callback');
        await page.goto(origin + start, { waitUntil: 'commit' });
        const completed = await callback;
        expect(completed.status()).toBe(303);
        expect(await completed.headerValue('location')).toBe(destination);
        await page.waitForURL(origin + destination);
        await page.locator('html[lang="fr"][data-hydrated]').waitFor({ state: 'attached' });
        if (destination.endsWith('#notifications')) {
          const panel = page.locator('[data-settings-panel="notifications"]');
          await panel.getByRole('heading', { name: 'Notifications', exact: true }).waitFor();
          const kind = new URL(destination, origin).searchParams.get('notification');
          await panel
            .locator(`form:has(input[name="notificationKind"][value="${kind}"]) [role="switch"]:focus`)
            .waitFor();
        } else {
          await page.locator('[data-settings-panel="reading"]:visible').waitFor();
        }
        expect(preferenceGets().length).toBeGreaterThan(0);
      } finally {
        await context.close();
      }
    }
  },
  timeout,
);

test(
  'notification switches follow the owner page, omit unknown kinds and explain compulsory policy',
  async () => {
    reset({ ...catalogue, weekly_digest: true });
    const first = await readPage(notificationsPath);
    expect(first.status).toBe(200);
    expect(preferenceGets()).toHaveLength(1);
    const page = await open(notificationsPath, first.cookie!);
    const reads = calls.filter((call) => call.method === 'GET');
    expect(reads.filter((call) => call.path === '/v1/accounts/alice/preferences')).toHaveLength(2);
    expect(reads.filter((call) => call.path === '/v1/platform/exposure')).toHaveLength(2);
    expect(reads.filter((call) => call.path === '/v1/accounts/alice/notifications/count')).toHaveLength(1);
    // The existing profile and public-activity sections share one account lookup.
    expect(reads.filter((call) => call.path === '/v1/accounts')).toHaveLength(1);
    try {
      await page.getByRole('heading', { level: 2, name: 'Notifications' }).waitFor();
      const group = page.getByRole('group', { name: 'Notifications' });
      const switches = group.getByRole('switch');
      expect(await switches.count()).toBe(Object.keys(catalogue).length);
      expect(await switches.nth(0).getAttribute('aria-label')).toBe('Replies to your posts');
      expect(await switches.nth(1).getAttribute('aria-label')).toBe('Mentions of you');
      expect(await switches.nth(2).getAttribute('aria-label')).toBe('Replies in threads you watch');
      expect(await switches.nth(3).getAttribute('aria-label')).toBe('Accepted answer changes');
      expect(await switches.nth(4).getAttribute('aria-label')).toBe('Status changes in threads you watch');
      expect(await switches.nth(5).getAttribute('aria-label')).toBe('New threads in places you watch');
      expect(await switches.nth(6).getAttribute('aria-label')).toBe(
        'New threads matching saved views you subscribe to',
      );
      expect(await group.getByRole('switch', { name: 'Weekly Digest' }).count()).toBe(0);
      expect(first.html).not.toContain('Weekly Digest');
      await group.getByRole('heading', { name: 'Always sent' }).waitFor();
      await group.getByText('Moderation, report and appeal outcomes', { exact: true }).waitFor();
      await group.getByRole('link', { name: 'Manage discussion and thread watches' }).waitFor();
      expect(await group.getByText('Default: on').count()).toBe(Object.values(catalogue).filter(Boolean).length);
      expect(await group.getByText('Default: off').count()).toBe(2);
      expect(await group.getByRole('switch', { name: 'Moderation, report and appeal outcomes' }).count()).toBe(0);
    } finally {
      await page.context().close();
    }

    reset(catalogue);
    const translated = await readPage('/zh-Hans/settings#notifications');
    expect(preferenceGets()).toHaveLength(1);
    const chinese = await open('/zh-Hans/settings#notifications', translated.cookie!);
    try {
      await chinese.getByRole('heading', { level: 2, name: '通知' }).waitFor();
      const group = chinese.getByRole('group', { name: '通知' });
      expect(await group.getByRole('switch').nth(0).getAttribute('aria-label')).toBe('有人回复了你的帖子');
      expect(await group.getByRole('switch').nth(1).getAttribute('aria-label')).toBe('有人提到了你');
      expect(await group.getByRole('switch').nth(2).getAttribute('aria-label')).toBe('你关注的讨论有新回复');
      expect(await group.getByRole('switch').nth(3).getAttribute('aria-label')).toBe('已采纳回答的变更');
      expect(await group.getByRole('switch').nth(4).getAttribute('aria-label')).toBe('你关注的讨论有状态变更');
      expect(await group.getByRole('switch').nth(5).getAttribute('aria-label')).toBe('你订阅的发布位置有新讨论串');
      await group.getByRole('heading', { name: '始终发送' }).waitFor();
      await group.getByText('审核、举报与申诉结果').waitFor();
    } finally {
      await chinese.context().close();
    }
  },
  timeout,
);

test(
  'changing one notification sends one merge patch and Restore defaults sends notifications null',
  async () => {
    reset(catalogue);
    const first = await readPage(notificationsPath);
    const page = await open(notificationsPath, first.cookie!);
    try {
      const group = page.getByRole('group', { name: 'Notifications' });
      const replies = group.getByRole('switch', { name: 'Replies to your posts' });
      await replies.click();
      await page.getByText('Saved', { exact: true }).waitFor();
      expect(await replies.isChecked()).toBe(false);
      expect(patches()).toHaveLength(1);
      expect(patches()[0]).toMatchObject({
        path: '/v1/accounts/alice/preferences',
        body: { expectedVersion: 3, notifications: { reply: false } },
        contentType: 'application/merge-patch+json',
      });
      expect(patches()[0]!.key).toMatch(/^"[0-9a-f-]{36}"$/i);
      expect(stored.notifications).toEqual({ ...catalogue, reply: false });

      await group.getByRole('button', { name: 'Restore defaults' }).click();
      await page.getByText('Saved', { exact: true }).waitFor();
      expect(patches()).toHaveLength(2);
      expect(patches()[1]).toMatchObject({ body: { expectedVersion: 4, notifications: null } });
      expect(stored.notifications).toEqual(catalogue);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'notification autosave and Restore cannot bypass the native retry delay, and expiry sends nothing',
  async () => {
    reset({ ...catalogue, thread_watch: false });
    const first = await readPage(notificationsPath);
    const page = await open(notificationsPath, first.cookie!);
    try {
      await page.clock.install({ time: new Date('2026-10-31T00:00:00Z') });
      await page.clock.pauseAt(new Date('2026-10-31T00:01:00Z'));
      const group = page.getByRole('group', { name: 'Notifications' });
      const replies = group.getByRole('switch', { name: 'Replies to your posts' });
      const restore = group.getByRole('button', { name: 'Restore defaults' });
      const reload = group.getByRole('button', { name: 'Reload', exact: true });
      delayNotifications = true;
      await replies.click();
      await group.getByText('Wait before trying again.', { exact: true }).waitFor();
      const requests = calls.length;
      for (const control of [
        replies,
        group.getByRole('switch', { name: 'Replies in threads you watch' }),
        restore,
        reload,
      ]) {
        expect(await control.isDisabled()).toBe(true);
        expect(await control.getAttribute('aria-describedby')).toBeTruthy();
      }
      expect(await replies.isChecked()).toBe(false);
      expect(patches()).toHaveLength(1);
      // Dispatching submit exercises the handler even when the visible submit button is disabled.
      await restore
        .locator('xpath=ancestor::form')
        .evaluate((form) => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
      await page.clock.fastForward(29_999);
      expect(await replies.isDisabled()).toBe(true);
      expect(calls).toHaveLength(requests);
      await page.clock.fastForward(1);
      await group.getByText('Wait before trying again.', { exact: true }).waitFor({ state: 'hidden' });
      expect(await replies.isEnabled()).toBe(true);
      expect(await restore.isEnabled()).toBe(true);
      expect(await reload.isEnabled()).toBe(true);
      expect(calls).toHaveLength(requests);
      delayNotifications = false;
      await restore.click();
      await group.getByText('Saved', { exact: true }).waitFor();
      expect(patches()).toHaveLength(2);
      expect(patches()[1]!.body).toEqual({ expectedVersion: 3, notifications: null });
      expect(patches()[1]!.key).not.toBe(patches()[0]!.key);
      expect(await group.getByRole('switch', { name: 'Replies in threads you watch' }).isChecked()).toBe(true);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a rejected notification write keeps the saved switch value and shows the error',
  async () => {
    reset({ reply: true, mention: true });
    rejectNotifications = true;
    const first = await readPage(notificationsPath);
    const page = await open(notificationsPath, first.cookie!);
    try {
      const replies = page.getByRole('switch', { name: 'Replies to your posts' });
      await replies.click();
      await page.getByRole('alert').getByText('Your settings were not saved').waitFor();
      expect(await replies.isChecked()).toBe(true);
      expect(stored.notifications).toEqual({ reply: true, mention: true });
      expect(patches()).toHaveLength(1);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'notification preferences can be saved by the form action without JavaScript',
  async () => {
    reset(catalogue);
    const first = await readPage(notificationsPath);
    const page = await open(notificationsPath, first.cookie!, false);
    try {
      const status = page.getByRole('switch', { name: 'Status changes in threads you watch' });
      await status.click();
      const form = status.locator('xpath=ancestor::form');
      await form.getByRole('button', { name: 'Save' }).click();
      await status.waitFor();
      expect(await status.isChecked()).toBe(true);
      expect(patches()).toHaveLength(1);
      expect(patches()[0]).toMatchObject({
        body: { notifications: { status_change: true } },
        contentType: 'application/merge-patch+json',
      });
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'no-JavaScript settings writes require their session CSRF token and form tokens stay route-scoped',
  async () => {
    reset({ reply: true, mention: true });
    const firstCookie = await signIn(notificationsPath);
    const otherCookie = await signIn(notificationsPath);
    const firstPage = await open(notificationsPath, firstCookie, false);
    const otherPage = await open(notificationsPath, otherCookie, false);
    try {
      const firstToken = await firstPage.locator('input[name="csrf_token"]').first().inputValue();
      const otherToken = await otherPage.locator('input[name="csrf_token"]').first().inputValue();
      expect(firstToken).not.toBe('');
      expect(otherToken).not.toBe(firstToken);
      const origin = new URL(firstPage.url()).origin;
      const post = (token?: string) => {
        const form = new URLSearchParams({ expectedVersion: '3', notificationKind: 'reply', action: 'save' });
        if (token !== undefined) form.set('csrf_token', token);
        return fetch(`${origin}/en/settings`, {
          method: 'POST',
          redirect: 'manual',
          headers: {
            cookie: `${session}=${firstCookie}`,
            origin,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: form,
        });
      };

      expect((await post()).status).toBe(403);
      expect(patches()).toHaveLength(0);
      expect((await post(otherToken)).status).toBe(403);
      expect(patches()).toHaveLength(0);
      expect((await post(firstToken)).status).toBe(303);
      expect(patches()).toHaveLength(1);
      expect(patches()[0]?.body).toMatchObject({ notifications: { reply: false } });
    } finally {
      await firstPage.context().close();
      await otherPage.context().close();
    }

    const token = 'A'.repeat(22);
    const formRequest = (path: string) =>
      new Request(`https://rezics.test${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ csrf_token: token }).toString(),
      });
    expect(await csrfTokenFromRequest(formRequest('/auth/sign-out'))).toBe(token);
    for (const locale of ['de', 'en', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant'])
      expect(await csrfTokenFromRequest(formRequest(`/${locale}/settings`))).toBe(token);
    for (const path of ['/auth/sign-in', '/en/profile', '/settings', '/unknown'])
      expect(await csrfTokenFromRequest(formRequest(path))).toBeNull();
  },
  timeout,
);

test(
  'Every notification preference has a shared keyboard-operable switch and comfortable labelled row while its real no-JavaScript form and original recovery command remain intact',
  async () => {
    for (const javaScriptEnabled of [false, true]) {
      reset(catalogue);
      const first = await readPage(notificationsPath);
      const page = await open(notificationsPath, first.cookie!, javaScriptEnabled);
      try {
        const group = page.getByRole('group', { name: 'Notifications' });
        const switches = group.getByRole('switch');
        expect(await switches.count()).toBe(Object.keys(catalogue).length);
        expect(await group.getByRole('button', { name: 'Save', exact: true }).count()).toBe(
          javaScriptEnabled ? 0 : Object.keys(catalogue).length,
        );
        for (const width of [390, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          for (const control of await switches.all()) {
            const form = control.locator('xpath=ancestor::form');
            const label = form.locator('label');
            const bounds = await label.boundingBox();
            expect(bounds).not.toBeNull();
            expect(bounds!.height).toBeGreaterThanOrEqual(44);
            expect(bounds!.x).toBeGreaterThanOrEqual(0);
            expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
            expect(await label.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
            expect(await form.locator('input[name="enabled"]').count()).toBe(1);
            expect(await form.getByRole('switch').count()).toBe(1);
            expect(await control.getAttribute('data-slot')).toBe(javaScriptEnabled ? 'switch' : null);
          }
        }

        const replies = group.getByRole('switch', { name: 'Replies to your posts' });
        const form = replies.locator('xpath=ancestor::form');
        expect(await form.getAttribute('method')).toBe('post');
        expect(await form.getAttribute('action')).toBe('/en/settings');
        expect(await form.locator('input[name="csrf_token"]').inputValue()).not.toBe('');
        expect(await form.locator('input[name="expectedVersion"]').inputValue()).toBe('3');
        expect(await form.locator('input[name="notificationKind"]').inputValue()).toBe('reply');
        expect(await form.locator('input[name="action"]').inputValue()).toBe('save');
        expect(await form.evaluate((node) => new FormData(node as HTMLFormElement).getAll('enabled'))).toEqual([
          'true',
        ]);

        if (javaScriptEnabled) {
          await replies.focus();
          await replies.press('Space');
          await group.getByText('Saved', { exact: true }).waitFor();
          expect(await replies.isChecked()).toBe(false);
          expect(patches()).toHaveLength(1);
          expect(patches()[0]?.body).toEqual({ expectedVersion: 3, notifications: { reply: false } });
          expect(await form.evaluate((node) => new FormData(node as HTMLFormElement).getAll('enabled'))).toEqual([]);
          await replies.press('Enter');
          await group.getByText('Saved', { exact: true }).waitFor();
          expect(await replies.isChecked()).toBe(true);
          expect(patches()).toHaveLength(2);
          expect(patches()[1]?.body).toEqual({ expectedVersion: 4, notifications: { reply: true } });
        }

        await form.locator('label').click({ position: { x: 12, y: 12 } });
        if (javaScriptEnabled) {
          await group.getByText('Saved', { exact: true }).waitFor();
        } else {
          expect(patches()).toHaveLength(0);
          expect(await form.evaluate((node) => new FormData(node as HTMLFormElement).getAll('enabled'))).toEqual([]);
          await form.getByRole('button', { name: 'Save', exact: true }).click();
          await replies.waitFor();
        }
        expect(await replies.isChecked()).toBe(false);
        expect(patches()).toHaveLength(javaScriptEnabled ? 3 : 1);
        expect(patches().at(-1)?.body).toEqual({
          expectedVersion: javaScriptEnabled ? 5 : 3,
          notifications: { reply: false },
        });
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);
