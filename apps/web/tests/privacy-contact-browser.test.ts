import { expect } from 'bun:test';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createNativeAuthPageApp } from './native/auth-page-app.ts';
import { currentNativeLifecycle, nativeTest } from './native/lifecycle.ts';
import { startDevServer } from './support/dev-server.ts';

const authRoot = resolve(import.meta.dir, '../../auth');
const configuredContact = 'https://example.test/privacy';

nativeTest(
  'CI-ACCOUNT-01 follows the public Website information rail to the same anonymous Auth privacy contact',
  480_000,
  async (signal) => {
    const lifecycle = currentNativeLifecycle()!;
    const reservation = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: () => new Response(null, { status: 404 }),
    });
    const authOrigin = reservation.url.origin;
    await reservation.stop(true);

    const web = await startDevServer({
      env: { AUTH_ISSUER: authOrigin, KERNEL_ORIGIN: '' },
      exclusive: true,
      warmUpPaths: [],
      signal,
    });
    lifecycle.register({ label: 'privacy contact Website Worker', close: web.stop, force: web.stop });
    const browser = await chromium.launch();
    lifecycle.register({
      label: 'privacy contact browser',
      close: () => browser.close(),
      force: () => browser.close(),
    });

    const websiteEntry = web.origin + '/auth/privacy-contact';
    const authPage = authOrigin + '/privacy-contact';
    for (const contact of [configuredContact, undefined]) {
      // The Website issuer stays fixed while each Auth Worker receives its own configuration.
      const auth = createNativeAuthPageApp(lifecycle, authRoot, authOrigin, {
        ...process.env,
        AUTH_ORIGIN: undefined,
        AUTH_TEST_STATE_INSTANCE_DIR: undefined,
        REZICS_AUTH_TEST_PAGE_ORIGIN: undefined,
        REZICS_TEST_RUNTIME: '1',
        REZICS_TEST_PERSISTENCE_DIAGNOSTICS: '1',
        PRIVACY_CONTACT_URL: contact,
      });
      try {
        await auth.ensure();
        const context = await browser.newContext({ javaScriptEnabled: false, locale: 'en' });
        try {
          expect(await context.cookies()).toEqual([]);
          const page = await context.newPage();
          const home = await page.goto(web.origin + '/en', { waitUntil: 'domcontentloaded', timeout: 60_000 });
          expect(home?.status()).toBe(200);
          const sidebar = page.locator('[data-slot="feed-information-sidebar"]');
          const privacy = sidebar.getByRole('link', { name: 'Privacy contact', exact: true });
          expect(await privacy.getAttribute('href')).toBe('/auth/privacy-contact');
          expect(await sidebar.getByRole('link').last().textContent()).toBe('Privacy contact');
          const feed = await page.locator('[data-home-feed-mounted]').boundingBox();
          const info = await sidebar.boundingBox();
          expect(feed).not.toBeNull();
          expect(info).not.toBeNull();
          expect(info!.x).toBeGreaterThan(feed!.x + feed!.width);
          expect(
            await page
              .getByRole('navigation', { name: 'Main navigation', exact: true })
              .getByRole('link', {
                name: 'Privacy contact',
                exact: true,
              })
              .count(),
          ).toBe(0);
          await page.setViewportSize({ width: 390, height: 844 });
          await privacy.waitFor();
          await page.setViewportSize({ width: 1280, height: 800 });

          const [redirect, destination] = await Promise.all([
            page.waitForResponse((response) => response.url() === websiteEntry),
            page.waitForResponse((response) => response.url() === authPage, { timeout: 60_000 }),
            privacy.click(),
          ]);
          expect(redirect.status()).toBe(303);
          expect(await redirect.headerValue('location')).toBe(authPage);
          expect(await redirect.headerValue('set-cookie')).toBeNull();
          expect(destination.status()).toBe(200);
          expect(destination.request().redirectedFrom()?.url()).toBe(websiteEntry);
          expect(page.url()).toBe(authPage);
          expect((await context.cookies()).filter((cookie) => cookie.httpOnly)).toEqual([]);

          const main = page.getByRole('main');
          await main.getByRole('heading', { name: 'Privacy contact', exact: true }).waitFor();
          const links = main.getByRole('link');
          if (contact) {
            expect(await links.count()).toBe(1);
            expect(await links.getAttribute('href')).toBe(contact);
          } else {
            await main.getByText('The privacy contact is currently unavailable.', { exact: true }).waitFor();
            expect(await links.count()).toBe(0);
          }
        } finally {
          await context.close();
        }
      } finally {
        await auth.stop();
      }
    }
  },
);
