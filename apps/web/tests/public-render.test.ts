import { afterAll, expect, test } from 'bun:test';
import { closeAccountMenu, openAccountMenu } from './support/account-menu';
import {
  closePublicRenderFixture,
  publicRenderPage as page,
  publicRenderSite as site,
  publicRenderState as state,
  signedInCookie,
} from './support/public-render-fixture.ts';

const timeout = 300_000;
afterAll(closePublicRenderFixture);

test(
  'the nonce-bearing head script applies preferences before any external scripts run',
  async () => {
    const origin = await site();
    for (const theme of ['light', 'dark', 'system']) {
      const client = await page({ colorScheme: 'dark' });
      await client.context().addCookies([
        { name: 'rezics_theme', value: theme, url: origin },
        { name: 'rezics_nav', value: 'collapsed', url: origin },
      ]);
      await client.route('**/*', (route) =>
        route.request().resourceType() === 'script' ? route.abort() : route.continue(),
      );
      const response = await client.goto(`${origin}/en`, { waitUntil: 'networkidle' });
      const nonce = /'nonce-([^']+)'/.exec(response!.headers()['content-security-policy']!)![1]!;
      const result = await client.evaluate(() => ({
        theme: document.documentElement.className,
        nav: document.documentElement.dataset.nav,
        nonce: document.querySelector<HTMLScriptElement>('head script[data-preferences]')?.nonce,
        hydrated: document.documentElement.hasAttribute('data-hydrated'),
      }));
      expect(result).toEqual({ theme: theme === 'system' ? 'dark' : theme, nav: 'collapsed', nonce, hydrated: false });
      await client.context().close();
    }
  },
  timeout,
);

test(
  'hydration replaces a passive account placeholder and reuses one private session response over three returns',
  async () => {
    const origin = await site();
    const cookie = await signedInCookie(origin);
    for (const signedIn of [false, true]) {
      const client = await page();
      const { promise: held, resolve: release } = Promise.withResolvers<void>();
      try {
        if (signedIn) await client.context().addCookies([cookie]);
        const sessions: Promise<string | null>[] = [];
        client.on('response', (response) => {
          if (!response.url().includes('/_serverFn/') || response.request().method() !== 'GET') return;
          sessions.push(
            response
              .text()
              .then((body) =>
                body.includes('csrfToken') && body.includes(signedIn ? 'signed-in' : 'signed-out')
                  ? (response.headers()['cache-control'] ?? '')
                  : null,
              ),
          );
        });
        await client.route('**/_serverFn/**', async (route) => {
          if (route.request().method() === 'GET') await held;
          await route.continue();
        });
        state.sessionReads = 0;
        state.identityReads = 0;
        await client.goto(`${origin}/en/no-such-page`);
        await client.locator('html[data-hydrated]').waitFor();
        const header = client.locator('[data-shell-header]');
        const pending = header.locator('[data-session-pending][aria-busy="true"]');
        await pending.waitFor();
        expect((await pending.boundingBox())?.width).toBeGreaterThan(0);
        expect(await header.locator('#account-menu-button, [data-shell-sign-in]').count()).toBe(0);
        release();
        await pending.waitFor({ state: 'detached' });
        if (signedIn) {
          const menu = await openAccountMenu(client);
          expect(await menu.locator('input[name="csrf_token"]').inputValue()).not.toBe('');
          await closeAccountMenu(client);
        } else {
          await header.locator('a[data-shell-sign-in][href^="/auth/sign-in"]').waitFor();
        }
        for (let navigation = 0; navigation < 3; navigation++) {
          await client.locator('a[aria-label="REZICS"]:visible').first().click();
          await client.waitForURL(`${origin}/en`);
          await client.evaluate(() => history.back());
          await client.waitForURL(`${origin}/en/no-such-page`);
        }
        await client.waitForLoadState('networkidle');
        // Other server functions also check the reader. Count only responses that supply the browser session.
        expect((await Promise.all(sessions)).filter((value) => value !== null)).toEqual(['private, no-store']);
        expect(state.identityReads).toBeGreaterThan(0);
        if (signedIn) expect(state.sessionReads).toBeGreaterThan(0);
        else expect(state.sessionReads).toBe(0);
        expect(await client.locator('meta[name="csrf-token"]').count()).toBe(0);
      } finally {
        release();
        await client.context().close();
      }
    }
  },
  timeout,
);

test(
  'hydration preserves an explicit theme against the system preference and restores the saved rail',
  async () => {
    const origin = await site();
    for (const theme of ['light', 'dark'] as const) {
      const client = await page({ colorScheme: theme === 'dark' ? 'light' : 'dark' });
      await client.context().addCookies([
        { name: 'rezics_theme', value: theme, url: origin },
        { name: 'rezics_nav', value: 'collapsed', url: origin },
      ]);
      await client.goto(`${origin}/en`, { waitUntil: 'networkidle' });
      await client.locator('html[data-hydrated]').waitFor();
      expect(await client.locator('html').getAttribute('class')).toBe(theme);
      expect(await client.locator('[data-slot="sidebar"][data-state="collapsed"]').count()).toBe(1);
      await client.context().close();
    }
  },
  timeout,
);

test(
  'without JavaScript the header offers Account to the server-checked settings page',
  async () => {
    const origin = await site();
    for (const signedIn of [false, true]) {
      const client = await page({ javaScriptEnabled: false });
      if (signedIn) await client.context().addCookies([await signedInCookie(origin)]);
      await client.goto(`${origin}/en`);
      const account = client.getByRole('link', { name: 'Account', exact: true });
      expect(await account.getAttribute('href')).toBe('/en/settings');
      expect(await client.locator('#account-menu-button').count()).toBe(0);
      await client.context().close();
    }
  },
  timeout,
);
