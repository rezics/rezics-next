import { sessionBrowser } from './support/session-browser';
import { browserIssuer, json } from './support/browser-issuer';
import { readMessages, type Messages } from './support/locale-messages';
import { startDevServer } from './support/dev-server.ts';
import { waitForPersonalRead } from './session-token';
import { afterAll, expect, test } from 'bun:test';
import AxeBuilder from '@axe-core/playwright';
import type { BrowserContextOptions, Page } from 'playwright';

const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const;
const timeout = 300_000;
const sessionCookie = '__Host-rezics_session';
const loginCookie = '__Host-rezics_login';
const desktop = { width: 1280, height: 860 };
const phone = { width: 390, height: 844 };

const { fake, clientEnv, state, signInRefreshTokens, idTokens, revoked, endSessions } = await browserIssuer();

// Kernel reads are independent of Auth's request counter and stalls.
const kernel = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch: () => json({ error: 'not_found' }, 404),
});

const browser = sessionBrowser(test, 'Session-controls');
const { lifetimeTest, closeContext } = browser;

// The documented command, pointed at the fakes through the environment it reads in development.
let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: kernel.url.origin,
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

async function open(path: string, options: BrowserContextOptions = {}): Promise<Page> {
  return browser.setup(async () => {
    const origin = await site();
    const context = await browser.contextLease({ viewport: desktop, reducedMotion: 'reduce', ...options }).value;
    const page = await context.newPage();
    await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
    if (options.javaScriptEnabled !== false) {
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      await waitForPersonalRead(page, ['session']);
    }
    return page;
  });
}

afterAll(async () => {
  await browser.teardown([
    { label: 'Session-controls Vite server', run: () => server?.stop(), timeoutMs: 7000 },
    { label: 'Session-controls Auth fake', run: () => fake.stop(true), timeoutMs: 5000 },
    { label: 'Session-controls kernel fake', run: () => kernel.stop(true), timeoutMs: 5000 },
  ]);
});

const signInLink = (page: Page, own: Messages) => page.getByRole('link', { name: own.account_sign_in!, exact: true });
const accountMenuButton = (page: Page, own: Messages) =>
  page.getByRole('button', { name: own.account_menu!, exact: true });
async function openAccountMenu(page: Page, own: Messages) {
  const menu = page.getByRole('group', { name: own.account_menu!, exact: true });
  if (!(await menu.isVisible())) await accountMenuButton(page, own).click();
  await menu.waitFor({ state: 'visible' });
}
async function signOutButton(page: Page, own: Messages) {
  await accountMenuButton(page, own).waitFor();
  if (own.account_menu) {
    if (await accountMenuButton(page, own).count()) await openAccountMenu(page, own);
  }
  return page.getByRole('button', { name: own.account_sign_out!, exact: true });
}
const homeLink = (page: Page, own: Messages) =>
  page
    .getByRole('navigation', { name: own.shell_navigation!, exact: true })
    .getByRole('link', { name: own.nav_home!, exact: true });

// Follows the page's sign-in link through Auth and back to the page it was opened from.
async function signIn(page: Page, own: Messages, javaScriptEnabled = true) {
  const origin = await site();
  const from = page.url();
  await openAccountMenu(page, own);
  await Promise.all([
    page.waitForResponse((response) => response.url().startsWith(`${origin}/auth/callback`)),
    signInLink(page, own).click(),
  ]);
  await page.waitForURL(from);
  await page.waitForLoadState('networkidle');
  if (javaScriptEnabled) {
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    await accountMenuButton(page, own).waitFor();
  }
}

async function eventually(read: () => Promise<string | null>, expected: string): Promise<void> {
  const deadline = Date.now() + 5_000;
  let value = await read();
  while (value !== expected && Date.now() < deadline) {
    await Bun.sleep(100);
    value = await read();
  }
  expect(value).toBe(expected);
}

lifetimeTest(
  'a signed-out page offers sign-in that returns to the page it was opened from',
  async () => {
    for (const locale of locales) {
      const own = await readMessages(locale);
      for (const key of ['account_sign_in', 'account_sign_out'])
        expect(own[key]?.trim(), `${locale} ${key}`).toBeTruthy();
    }
    const origin = await site();
    const de = await readMessages('de');
    const page = await open('/de/no-such-page?from=test');
    await openAccountMenu(page, de);
    const returnTo = async () => {
      const target = new URL((await signInLink(page, de).getAttribute('href'))!, origin);
      expect(`${target.origin}${target.pathname}`).toBe(`${origin}/auth/sign-in`);
      return target.searchParams.get('return_to');
    };
    expect(await signInLink(page, de).count()).toBe(1);
    expect(await (await signOutButton(page, de)).count()).toBe(0);
    expect(await returnTo()).toBe('/de/no-such-page?from=test');
    // After a client-side navigation the link returns to the new page.
    await homeLink(page, de).click();
    await page.waitForURL(`${origin}/de`);
    await eventually(returnTo, '/de');
    await closeContext(page.context());

    const ja = await readMessages('ja');
    const small = await open('/ja', { javaScriptEnabled: false, viewport: phone });
    expect(await signInLink(small, ja).count()).toBe(0);
    expect(await small.getByRole('link', { name: ja.account_menu!, exact: true }).getAttribute('href')).toBe(
      '/ja/settings',
    );
    await closeContext(small.context());
  },
  timeout,
);

lifetimeTest(
  'signing in returns to the same page signed in, and signing out revokes the session and ends it at Auth',
  async () => {
    const origin = await site();
    const ja = await readMessages('ja');
    const page = await open('/ja/no-such-page', { locale: 'ja' });
    await signIn(page, ja);
    const refreshToken = signInRefreshTokens.at(-1)!;
    const idToken = idTokens.at(-1)!;
    expect(new URL(page.url()).pathname).toBe('/ja/no-such-page');
    expect(await (await signOutButton(page, ja)).count()).toBe(1);
    expect(await signInLink(page, ja).count()).toBe(0);
    const cookies = await page.context().cookies();
    const session = cookies.find((cookie) => cookie.name === sessionCookie);
    expect(session).toBeDefined();
    expect(cookies.some((cookie) => cookie.name === loginCookie)).toBe(false);
    // Each document hydrates its private session after rendering the public shell.
    await page.goto(`${origin}/ja`, { waitUntil: 'networkidle' });
    expect(await (await signOutButton(page, ja)).count()).toBe(1);

    await Promise.all([
      page.waitForResponse((response) => response.url().startsWith(`${fake.url.origin}/auth/logout`)),
      (await signOutButton(page, ja)).click(),
    ]);
    await page.waitForURL(`${origin}/ja`);
    await page.waitForLoadState('networkidle');
    await openAccountMenu(page, ja);
    await signInLink(page, ja).waitFor();
    expect(revoked).toContain(refreshToken);
    const ended = endSessions.at(-1)!;
    expect(ended.get('post_logout_redirect_uri')).toBe(`${origin}/`);
    expect(ended.get('id_token_hint')).toBe(idToken);
    expect(await signInLink(page, ja).count()).toBe(1);
    expect(await (await signOutButton(page, ja)).count()).toBe(0);
    expect((await page.context().cookies()).some((cookie) => cookie.name === sessionCookie)).toBe(false);

    // The ended session's id, sent again, reads as signed out.
    await page.context().addCookies([session!]);
    await page.goto(`${origin}/ja`, { waitUntil: 'networkidle' });
    await openAccountMenu(page, ja);
    await signInLink(page, ja).waitFor();
    expect(await signInLink(page, ja).count()).toBe(1);
    expect(await (await signOutButton(page, ja)).count()).toBe(0);
    await closeContext(page.context());
  },
  timeout,
);

lifetimeTest(
  'the hydrated header keeps sign-out and security settings in an account menu; script-free pages link to Account',
  async () => {
    for (const locale of locales) {
      const own = await readMessages(locale);
      for (const key of ['account_menu', 'account_security_settings'])
        expect(own[key]?.trim(), `${locale} ${key}`).toBeTruthy();
    }

    const origin = await site();
    const en = await readMessages('en');
    for (const javaScriptEnabled of [true, false]) {
      const page = await open('/en', { javaScriptEnabled });
      if (!javaScriptEnabled) {
        expect(await page.getByRole('link', { name: en.account_menu!, exact: true }).getAttribute('href')).toBe(
          '/en/settings',
        );
        expect(await accountMenuButton(page, en).count()).toBe(0);
        await closeContext(page.context());
        continue;
      }
      await signIn(page, en);

      const account = accountMenuButton(page, en);
      expect(await account.count()).toBe(1);
      const menu = page.getByRole('group', { name: en.account_menu!, exact: true });
      expect(await menu.isVisible()).toBe(false);
      await account.click();
      expect(await menu.isVisible()).toBe(true);
      expect(await menu.evaluate((element) => element.contains(document.activeElement))).toBe(true);

      const securitySettings = menu.getByRole('link', {
        name: en.account_security_settings!,
        exact: true,
      });
      expect(await securitySettings.getAttribute('href')).toBe(`${fake.url.origin}/security`);
      const signOut = menu.getByRole('button', { name: en.account_sign_out!, exact: true });
      expect(await signOut.count()).toBe(1);
      expect(await signOut.evaluate((element) => element.closest('form')?.getAttribute('method'))).toBe('post');
      expect(await signOut.evaluate((element) => element.closest('form')?.getAttribute('action'))).toBe(
        '/auth/sign-out',
      );

      await page.keyboard.press('Escape');
      expect(await menu.isVisible()).toBe(false);
      expect(await account.evaluate((element) => element === document.activeElement)).toBe(true);

      await account.click();
      expect(await menu.isVisible()).toBe(true);
      await page.locator('body').click({ position: { x: 10, y: 500 } });
      expect(await menu.isVisible()).toBe(false);

      await closeContext(page.context());
    }
  },
  timeout,
);

lifetimeTest(
  'pages read the signed-in state without contacting Auth or refreshing tokens',
  async () => {
    const origin = await site();
    const en = await readMessages('en');
    const page = await open('/en');
    state.expiresIn = 1;
    try {
      await signIn(page, en);
    } finally {
      state.expiresIn = 3600;
    }
    // The access token has expired, so a refresh would be due if a page asked for a credential.
    await Bun.sleep(1_500);
    const before = state.authRequests;
    state.stalled = true;
    try {
      await page.goto(`${origin}/en/no-such-page`, { waitUntil: 'networkidle', timeout: 20_000 });
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      expect(await (await signOutButton(page, en)).count()).toBe(1);
      await homeLink(page, en).click();
      await page.waitForURL(`${origin}/en`, { timeout: 20_000 });
      await page.waitForLoadState('networkidle', { timeout: 20_000 });
      expect(await (await signOutButton(page, en)).count()).toBe(1);
      expect(state.authRequests).toBe(before);
    } finally {
      state.stalled = false;
    }
    await closeContext(page.context());
  },
  timeout,
);

lifetimeTest(
  'the session controls have no accessibility violations signed in or out, in either theme at phone and desktop widths',
  async () => {
    const origin = await site();
    const en = await readMessages('en');
    const page = await open('/en');
    await signIn(page, en);
    const session = (await page.context().cookies()).filter((cookie) => cookie.name === sessionCookie);
    expect(session.length).toBe(1);
    await closeContext(page.context());

    const found: string[] = [];
    for (const signedIn of [false, true])
      for (const theme of ['light', 'dark'])
        for (const viewport of [phone, desktop]) {
          const view = await open('/en', {
            viewport,
            storageState: {
              cookies: [
                ...(signedIn ? session : []),
                {
                  name: 'rezics_theme',
                  value: theme,
                  domain: new URL(origin).hostname,
                  path: '/',
                  expires: -1,
                  httpOnly: false,
                  secure: false,
                  sameSite: 'Lax',
                },
              ],
              origins: [],
            },
          });
          const label = `${signedIn ? 'signed in' : 'signed out'} ${theme} ${viewport.width}px`;
          if (!signedIn) await openAccountMenu(view, en);
          expect(await (signedIn ? await signOutButton(view, en) : signInLink(view, en)).count(), label).toBe(1);
          const result = await new AxeBuilder({ page: view })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
            .analyze();
          for (const violation of result.violations)
            found.push(`${label}: ${violation.id} ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`);
          await closeContext(view.context());
        }
    expect(found).toEqual([]);
  },
  timeout,
);
