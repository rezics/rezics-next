import { readMessages } from './support/locale-messages';
import { startDevServer } from './support/dev-server.ts';
import { afterAll, expect, test } from 'bun:test';
import { chromium, type Browser, type Locator, type Page } from 'playwright';
import { resolveAccountSecurity } from '../src/shell/account-menu-security';

const phone = { width: 390, height: 844 };
const desktop = { width: 1280, height: 860 };
const timeout = 300_000;

let browser: Browser | undefined;
const issuer = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch: () => Response.json({ error: 'not_found' }, { status: 404 }),
});

let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      AUTH_ISSUER: `${issuer.url.origin}/auth`,
      API_RESOURCE: 'https://api.rezics.test',
      WEBSITE_SCOPES: 'media:read',
      WEBSITE_CLIENT_ID: 'rezics-web-test',
      WEBSITE_CLIENT_KEY: JSON.stringify({ kty: 'EC', crv: 'P-256', d: 'not-used-without-a-session', kid: 'test' }),
    },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

async function open(path: string, viewport = phone): Promise<Page> {
  const origin = await site();
  browser ??= await chromium.launch();
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  return page;
}

afterAll(async () => {
  await browser?.close();
  issuer.stop(true);
  await server?.stop();
});

test(
  'phone navigation opens from the left and Back restores focus while account actions use a bottom sheet',
  async () => {
    const en = await readMessages('en');
    const page = await open('/en');
    const route = page.url();
    const navigationTrigger = page.getByRole('button', { name: en.shell_open_navigation!, exact: true });
    await navigationTrigger.click();
    const navigationSheet = page.getByRole('dialog', { name: en.shell_navigation!, exact: true });
    await navigationSheet.waitFor();
    const nav = navigationSheet.getByRole('navigation', { name: en.shell_navigation!, exact: true });
    await nav.getByRole('link', { name: en.nav_home!, exact: true }).waitFor();
    await navigationSheet.evaluate(async (panel) => {
      await Promise.all(panel.getAnimations().map((animation) => animation.finished));
    });
    const bounds = await navigationSheet.boundingBox();
    expect(bounds!.x).toBeCloseTo(0);
    expect(bounds!.y).toBeCloseTo(0);
    expect(bounds!.width).toBeLessThan(phone.width);
    expect(bounds!.height).toBeCloseTo(phone.height);
    await page.evaluate(() => history.back());
    await navigationSheet.waitFor({ state: 'hidden' });
    expect(page.url()).toBe(route);
    await expectActive(page, navigationTrigger);

    const you = page.getByRole('button', { name: en.shell_you!, exact: true });
    await you.click();
    const account = page.getByRole('dialog', { name: en.shell_you!, exact: true });
    await account.locator('[data-slot="bottom-sheet-body"]').waitFor();
    const language = account.getByRole('button', { name: en.shell_language! });
    await language.click();
    await page.getByText('日本語', { exact: true }).filter({ visible: true }).first().waitFor();
    await page.keyboard.press('Escape');
    await account.waitFor();
    await expectActive(page, language);
    await page.keyboard.press('Escape');
    await account.waitFor({ state: 'hidden' });
    await expectActive(page, you);

    await page.setViewportSize(desktop);
    const theme = page.getByRole('banner').getByRole('button', { name: en.shell_theme!, exact: true });
    await theme.click();
    await page.getByText(en.shell_theme_dark!, { exact: true }).filter({ visible: true }).first().waitFor();
    await page.keyboard.press('Escape');
    await expectActive(page, theme);

    await page.context().close();
  },
  timeout,
);

test(
  'signed-out visitors get a direct sign-in action in the header at both viewport sizes',
  async () => {
    const en = await readMessages('en');
    const page = await open('/en', phone);
    for (const viewport of [phone, desktop]) {
      await page.setViewportSize(viewport);
      const header = page.getByRole('banner');
      const signIn = header.getByRole('link', { name: en.account_sign_in!, exact: true });
      await signIn.waitFor();
      expect(await signIn.getAttribute('href')).toBe('/auth/sign-in?return_to=%2Fen');
      expect(await header.getByRole('button', { name: en.account_menu!, exact: true }).count()).toBe(0);
      await signIn.focus();
      await expectActive(page, signIn);
    }
    await page.context().close();
  },
  timeout,
);

async function expectActive(page: Page, locator: Locator): Promise<void> {
  expect(await locator.evaluate((element) => element === document.activeElement)).toBe(true);
}

test('account security stays unavailable without a trusted issuer', async () => {
  for (const read of [
    async () => '',
    async () => {
      throw new Error('configuration unavailable');
    },
    () => {
      throw new Error('configuration failed synchronously');
    },
    async () => 'not a URL',
    async () => 'http://auth.example.test',
    async () => 'https://user:password@auth.example.test',
    async () => 'https://auth.example.test?return_to=elsewhere',
    async () => 'https://auth.example.test#fragment',
  ]) {
    const result = await new Promise<string | null>((resolve) => resolveAccountSecurity(read, resolve));
    expect(result).toBeNull();
  }
  const trusted = await new Promise<string | null>((resolve) =>
    resolveAccountSecurity(async () => 'https://auth.example.test:8443/oidc', resolve),
  );
  expect(trusted).toBe('https://auth.example.test:8443/security');
});

test('issuer resolution reads once, stays unresolved until completion and ignores disposed success or failure', async () => {
  for (const fails of [false, true]) {
    const pending = Promise.withResolvers<string>();
    let reads = 0;
    const results: (string | null)[] = [];
    const dispose = resolveAccountSecurity(
      () => {
        reads++;
        return pending.promise;
      },
      (href) => results.push(href),
    );
    await Promise.resolve();
    expect(reads).toBe(1);
    expect(results).toEqual([]);
    dispose();
    if (fails) pending.reject(new Error('late configuration failure'));
    else pending.resolve('https://previous-account.example.test');
    await Promise.resolve();
    await Promise.resolve();
    expect(results).toEqual([]);
    expect(reads).toBe(1);
  }
});
