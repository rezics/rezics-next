import { startDevServer } from './support/dev-server.ts';
import { browserSessionToken, waitForPersonalRead } from './session-token';
import { closeAccountMenu, openAccountMenu } from './support/account-menu';
import { afterAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';

const app = join(import.meta.dir, '..');
const desktop = { width: 1280, height: 860 };
const phone = { width: 390, height: 844 };
const timeout = 300_000;
const clientId = 'rezics-website';
const sessionCookie = '__Host-rezics_session';
const resource = 'https://api.rezics.test';
const scopes = ['library_entry:list', 'collection:read', 'follow:list'];
let unread: number | null = 0;

type Messages = Record<string, string>;
async function messages(locale: string): Promise<Messages> {
  return (await Bun.file(join(app, 'messages', `${locale}.json`)).json()) as Messages;
}

// The website client's key, which only the Worker holds, and the issuer's signing key.
const clientKeys = await generateKeyPair('ES256', { extractable: true });
const clientJwk = { ...(await exportJWK(clientKeys.privateKey)), alg: 'ES256', kid: 'website-1' };
const issuerKeys = await generateKeyPair('ES256', { extractable: true });
const issuerJwk = { ...(await exportJWK(issuerKeys.publicKey)), alg: 'ES256', kid: 'issuer-1', use: 'sig' };

type Grant = { challenge: string; nonce: string; redirectUri: string };
const codes = new Map<string, Grant>();
let counter = 0;
const liveRefreshTokens = new Set<string>();
const issuedAccessTokens = new Set<string>();

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

// Auth answers as a person who is already signed in, so the shell can read a real session from the request.
const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/platform/exposure') {
      const authorization = request.headers.get('authorization');
      if (!authorization) return json({ admitted: [] });
      return issuedAccessTokens.has(authorization)
        ? json({ admitted: ['personal_library', 'collections'] })
        : json({ error: 'invalid_token' }, 401);
    }
    if (/^\/v1\/accounts\/[^/]+\/notifications\/count$/.test(url.pathname)) {
      if (!issuedAccessTokens.has(request.headers.get('authorization') ?? ''))
        return json({ error: 'invalid_token' }, 401);
      if (unread === null) return json({ error: 'unavailable' }, 503);
      return json({
        count: unread,
        capped: unread >= 100,
        basis: 'current-visible-unread',
        witness: { kind: 'current-disclosure', at: new Date().toISOString() },
      });
    }
    const issuer = `${url.origin}/auth`;
    const authenticated = async (form: URLSearchParams) => {
      try {
        await jwtVerify(form.get('client_assertion') ?? '', clientKeys.publicKey, {
          issuer: clientId,
          subject: clientId,
          audience: issuer,
          algorithms: ['ES256'],
          maxTokenAge: '120s',
        });
        return true;
      } catch {
        return false;
      }
    };

    if (url.pathname === '/auth/.well-known/openid-configuration')
      return json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
        revocation_endpoint: `${issuer}/revoke`,
        end_session_endpoint: `${issuer}/logout`,
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
        id_token_signing_alg_values_supported: ['ES256'],
        token_endpoint_auth_methods_supported: ['private_key_jwt'],
        token_endpoint_auth_signing_alg_values_supported: ['ES256'],
      });
    if (url.pathname === '/auth/jwks') return json({ keys: [issuerJwk] });
    if (url.pathname === '/auth/authorize') {
      const params = url.searchParams;
      const code = `code-${randomUUID()}`;
      codes.set(code, {
        challenge: params.get('code_challenge')!,
        nonce: params.get('nonce')!,
        redirectUri: params.get('redirect_uri')!,
      });
      const back = new URL(params.get('redirect_uri')!);
      back.searchParams.set('code', code);
      back.searchParams.set('state', params.get('state')!);
      return new Response(null, { status: 302, headers: { location: back.href } });
    }
    if (url.pathname === '/auth/token' && request.method === 'POST') {
      const form = new URLSearchParams(await request.text());
      if (!(await authenticated(form))) return json({ error: 'invalid_client' }, 401);
      counter += 1;
      const tokens: Record<string, unknown> = {
        access_token: `access-${counter}`,
        token_type: 'Bearer',
        expires_in: 3600,
        refresh_token: `refresh-${counter}`,
        scope: ['openid', 'offline_access', ...scopes].join(' '),
      };
      if (form.get('grant_type') === 'authorization_code') {
        const grant = codes.get(form.get('code') ?? '');
        codes.delete(form.get('code') ?? '');
        if (
          !grant ||
          form.get('redirect_uri') !== grant.redirectUri ||
          createHash('sha256')
            .update(form.get('code_verifier') ?? '')
            .digest('base64url') !== grant.challenge
        )
          return json({ error: 'invalid_grant' }, 400);
        tokens.id_token = await new SignJWT({ nonce: grant.nonce })
          .setProtectedHeader({ alg: 'ES256', kid: 'issuer-1' })
          .setIssuer(issuer)
          .setSubject('alice')
          .setAudience(clientId)
          .setIssuedAt()
          .setExpirationTime('5m')
          .sign(issuerKeys.privateKey);
      } else if (
        form.get('grant_type') !== 'refresh_token' ||
        !liveRefreshTokens.delete(form.get('refresh_token') ?? '')
      )
        return json({ error: 'invalid_grant' }, 400);
      issuedAccessTokens.add(`Bearer ${tokens.access_token}`);
      liveRefreshTokens.add(tokens.refresh_token as string);
      return json(tokens);
    }
    if (url.pathname === '/auth/revoke' && request.method === 'POST') return new Response(null, { status: 200 });
    if (url.pathname === '/auth/logout')
      return new Response(null, {
        status: 302,
        headers: { location: url.searchParams.get('post_logout_redirect_uri') ?? issuer },
      });
    return json({ error: 'not_found' }, 404);
  },
});

let browser: Browser | undefined;

// The documented command, in its own process group so that Vite and workerd stop with it.
let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: fake.url.origin,
      AUTH_ISSUER: `${fake.url.origin}/auth`,
      WEBSITE_CLIENT_ID: clientId,
      WEBSITE_CLIENT_KEY: JSON.stringify(clientJwk),
      API_RESOURCE: resource,
      WEBSITE_SCOPES: scopes.join(' '),
    },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

async function open(path: string, options: BrowserContextOptions = {}): Promise<Page> {
  browser ??= await chromium.launch();
  const context = await browser.newContext({ viewport: desktop, reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  await visit(page, path, options.javaScriptEnabled);
  return page;
}

async function visit(page: Page, path: string, javaScriptEnabled = true): Promise<void> {
  const origin = await site();
  await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
  const arrived = new URL(page.url());
  expect(arrived.pathname + arrived.search + arrived.hash).toBe(path);
  if (javaScriptEnabled) {
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    await waitForPersonalRead(page, ['session']);
  }
}

afterAll(async () => {
  await browser?.close();
  fake.stop(true);
  await server?.stop();
});

// On a phone the navigation lives in a sheet that the header button opens.
async function openSheet(page: Page, openName: string): Promise<void> {
  await page.getByRole('banner').getByRole('button', { name: openName, exact: true }).click();
  await page.getByRole('dialog').waitFor();
}

async function closeSheet(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
}

let signedIn: Promise<NonNullable<BrowserContextOptions['storageState']>> | undefined;
function signedInState(): Promise<NonNullable<BrowserContextOptions['storageState']>> {
  signedIn ??= (async () => {
    const origin = await site();
    const en = await messages('en');
    const page = await open('/en');
    const banner = page.getByRole('banner');
    expect(await banner.getByRole('link', { name: en.settings_notifications_heading! }).count()).toBe(0);
    const [callback] = await Promise.all([
      page.waitForResponse((response) => response.url().startsWith(`${origin}/auth/callback`)),
      banner.getByRole('link', { name: en.account_sign_in!, exact: true }).click(),
    ]);
    expect(callback.status()).toBe(303);
    await page.waitForURL(`${origin}/en`);
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    const cookies = (await page.context().cookies()).filter((cookie) => cookie.name === sessionCookie);
    expect(cookies).toHaveLength(1);
    await page.context().close();
    return { cookies, origins: [] };
  })();
  return signedIn;
}

test.serial(
  'desktop rail, phone drawer and phone tabs keep Home navigation in the current document',
  async () => {
    const own = await messages('en');
    const origin = await site();
    const entry = '/en/books';
    const heading = own.books_catalogue_title!;
    for (const surface of ['rail', 'drawer', 'tabs'] as const) {
      const page = await open(entry, { viewport: surface === 'rail' ? desktop : phone });
      try {
        await page.getByRole('heading', { level: 1, name: heading }).waitFor();
        if (surface === 'drawer') await openSheet(page, own.shell_open_navigation!);
        const nav = surface === 'drawer' ? page.getByRole('dialog') : page;
        const home = nav
          .getByRole('navigation', {
            name: surface === 'tabs' ? own.shell_phone_tabs! : own.shell_navigation!,
            exact: true,
          })
          .getByRole('link', { name: own.nav_home!, exact: true });
        expect(await home.getAttribute('href')).toBe('/en');
        expect(await home.getAttribute('aria-current')).toBeNull();
        await page.evaluate(() => (document.documentElement.dataset.shellNavigationWitness = 'initial'));
        await home.focus();
        await page.keyboard.press('Enter');
        await page.waitForURL(`${origin}/en`);
        expect(await page.locator('html').getAttribute('data-shell-navigation-witness'), `${entry} ${surface}`).toBe(
          'initial',
        );
        if (surface === 'drawer') await page.getByRole('dialog').waitFor({ state: 'hidden' });
        await page.waitForFunction(() => document.activeElement?.id === 'main-content');
        if (surface !== 'drawer') expect(await home.getAttribute('aria-current')).toBe('page');

        if (surface === 'drawer') {
          const navigationOpener = () =>
            page.waitForFunction(() => document.activeElement?.hasAttribute('data-open-navigation'));
          const historyLength = await page.evaluate(() => history.length);
          await openSheet(page, own.shell_open_navigation!);
          expect(await home.getAttribute('aria-current')).toBe('page');
          await home.focus();
          await page.keyboard.press('Enter');
          await page.getByRole('dialog').waitFor({ state: 'hidden' });
          await navigationOpener();
          expect(page.url()).toBe(`${origin}/en`);
          expect(await page.evaluate(() => history.length)).toBe(historyLength);
          expect(await page.locator('html').getAttribute('data-shell-navigation-witness')).toBe('initial');

          await openSheet(page, own.shell_open_navigation!);
          await closeSheet(page);
          await navigationOpener();
        }

        await page.goBack();
        await page.waitForURL(`${origin}${entry}`);
        await page.getByRole('heading', { level: 1, name: heading }).waitFor();
        expect(await page.locator('html').getAttribute('data-shell-navigation-witness')).toBe('initial');
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

test.serial(
  'the rail and drawer keep localized destinations and mark a nested Library page',
  async () => {
    for (const [locale, signed] of [
      ['en', false],
      ['ja', true],
    ] as const) {
      const copy = await messages(locale);
      const page = await open(`/${locale}`, signed ? { storageState: await signedInState() } : {});
      const home = `/${locale}`;
      const library = `${home}/library`;
      try {
        for (const href of [home, signed ? `${library}/collections` : `${home}/no-such-page`]) {
          if (href !== home) await visit(page, href);
          for (const viewport of [desktop, phone]) {
            await page.setViewportSize(viewport);
            if (viewport === phone) await openSheet(page, copy.shell_open_navigation!);
            const nav = page.getByRole('navigation', { name: copy.shell_navigation!, exact: true });
            const links = nav.locator('[data-shell-primary-links] a');
            await nav.getByRole('link', { name: copy.nav_home!, exact: true }).waitFor();
            if (signed) await nav.getByRole('link', { name: copy.nav_library!, exact: true }).waitFor();
            expect(await links.evaluateAll((a) => a.map((link) => link.getAttribute('href')))).toEqual(
              signed ? [home, library] : [home],
            );
            const selected = nav.locator('[data-shell-primary-links] a[aria-current="page"]');
            if (href === home || signed)
              expect(await selected.getAttribute('href')).toBe(href === home ? home : library);
            else expect(await selected.count()).toBe(0);
            if (viewport === phone) await closeSheet(page);
          }
        }
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

test.serial(
  'account and Create keep the same admitted destinations at both widths, including after the menu reopens',
  async () => {
    const locale = 'zh-Hant';
    const copy = await messages(locale);
    const page = await open(`/${locale}/books`, { storageState: await signedInState() });
    try {
      for (const viewport of [desktop, { width: 320, height: 640 }]) {
        await page.setViewportSize(viewport);
        const token = await browserSessionToken(page);
        const menu = await openAccountMenu(page);
        expect(await menu.locator('input[name="csrf_token"]').inputValue()).toBe(token);
        for (const [key, path] of [
          ['library_nav_library', 'library'],
          ['library_nav_collections', 'library/collections'],
          ['library_nav_following', 'library/following'],
          ['settings_heading', 'settings'],
        ] as const) {
          const link = menu.getByRole('link', { name: copy[key]!, exact: true });
          await link.waitFor();
          expect(await link.getAttribute('href')).toBe(`/${locale}/${path}`);
        }
        await menu.getByRole('button', { name: copy.shell_theme!, exact: true }).waitFor();
        await closeAccountMenu(page);
        const surface =
          viewport === desktop
            ? page.getByRole('banner')
            : page.getByRole('navigation', { name: copy.shell_phone_tabs! });
        await surface.getByRole('button', { name: copy.shell_create!, exact: true }).click();
        const panel = page.getByRole('dialog', { name: copy.shell_create!, exact: true });
        const collection = panel.getByRole('link', { name: copy.library_collection_new!, exact: true });
        await collection.waitFor();
        expect(await collection.getAttribute('href')).toBe(`/${locale}/collections/new`);
        expect(await panel.locator(`a[href="/${locale}/collections/new"]`).count()).toBe(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await closeSheet(page);
      }
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test.serial(
  'one search composer stays usable on the first paint, returns focus and retains the query',
  async () => {
    const copy = await messages('en');
    for (const javaScriptEnabled of [false, true]) {
      const page = await open('/en/search', { viewport: phone, javaScriptEnabled });
      try {
        const header = page.getByRole('banner');
        const search = header.locator('[data-header-search]');
        expect(await search.count()).toBe(1);
        const field = search.getByRole('combobox', { name: copy.search_label!, exact: true });
        if (!javaScriptEnabled) {
          await field.waitFor();
          const nav = page.getByRole('navigation', { name: copy.shell_navigation!, exact: true });
          expect(await nav.getByRole('link', { name: copy.nav_home!, exact: true }).getAttribute('href')).toBe('/en');
          expect(await page.getByRole('main').count()).toBe(1);
          continue;
        }
        const trigger = search.getByRole('button', { name: copy.header_search_global! });
        await trigger.click();
        const dialog = page.getByRole('dialog', { name: copy.search_label!, exact: true });
        const input = dialog.getByRole('combobox', { name: copy.search_label!, exact: true });
        await input.waitFor();
        await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'combobox');
        await input.fill('A remembered search');
        await closeSheet(page);
        expect(await trigger.evaluate((node) => document.activeElement === node)).toBe(true);
        await trigger.click();
        expect(await input.inputValue()).toBe('A remembered search');
        await page.keyboard.press('Shift+Tab');
        expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
        await closeSheet(page);
        await page.setViewportSize(desktop);
        await field.waitFor();
        expect(
          await page.getByRole('main').getByRole('textbox', { name: copy.search_label!, exact: true }).count(),
        ).toBe(0);
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

test.serial(
  'an unavailable unread count stays distinct from zero, exact and capped counts',
  async () => {
    const copy = await messages('en');
    const session = await signedInState();
    try {
      for (const count of [3, 100, 0, null]) {
        unread = count;
        const page = await open('/en/books', { viewport: phone, storageState: session });
        try {
          const tabs = page.getByRole('navigation', { name: copy.shell_phone_tabs!, exact: true });
          const inbox = tabs.locator('a[href="/en/inbox"]');
          await inbox.waitFor();
          const unknown = inbox.getByRole('img', { name: copy.inbox_unread_unavailable!, exact: true });
          if (count === null) await unknown.waitFor();
          else {
            await unknown.waitFor({ state: 'hidden' });
            if (count === 0) expect((await inbox.textContent())?.trim()).toBe(copy.nav_inbox!);
            else {
              const text = copy.inbox_unread_count!.replace('{count}', count === 100 ? '99+' : String(count));
              await inbox.getByText(text, { exact: true }).waitFor({ state: 'attached' });
              await page.getByLabel(copy.shell_new_activity!, { exact: true }).first().waitFor({ state: 'attached' });
            }
          }
        } finally {
          await page.context().close();
        }
      }
    } finally {
      unread = 0;
    }
  },
  timeout,
);

test.serial(
  'Inbox stays available in the header when the Library rail collapses',
  async () => {
    const copy = await messages('en');
    const page = await open('/en/inbox', { storageState: await signedInState() });
    try {
      const inbox = page.getByRole('banner').getByRole('link', { name: copy.settings_notifications_heading! });
      await inbox.waitFor();
      expect(await inbox.getAttribute('aria-current')).toBe('page');
      await page.getByRole('button', { name: copy.shell_collapse_navigation!, exact: true }).click();
      await page.getByRole('button', { name: copy.shell_expand_navigation!, exact: true }).waitFor();
      expect(await page.getByRole('navigation', { name: copy.shell_navigation!, exact: true }).count()).toBe(0);
      expect(await inbox.isVisible()).toBe(true);
      await visit(page, '/en/library/collections');
      expect(await inbox.getAttribute('aria-current')).toBeNull();
      await page.getByRole('button', { name: copy.shell_expand_navigation!, exact: true }).click();
      const library = page
        .getByRole('navigation', { name: copy.shell_navigation!, exact: true })
        .getByRole('link', { name: copy.nav_library!, exact: true });
      expect(await library.getAttribute('aria-current')).toBe('page');
    } finally {
      await page.context().close();
    }
  },
  timeout,
);
