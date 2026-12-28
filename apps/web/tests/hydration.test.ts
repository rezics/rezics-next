import { afterAll, expect, test } from 'bun:test';
import { readExampleWorkerVars } from '../scripts/dev-vars.ts';
import { startDevServer } from './support/dev-server.ts';
import { m } from '../src/paraglide/messages.js';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';

const desktop = { width: 1280, height: 860 };
const timeout = 300_000;

let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;
let browser: Browser | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: { ...readExampleWorkerVars(), WEBSITE_SCOPES: 'openid' },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

async function context(options: BrowserContextOptions = {}) {
  browser ??= await chromium.launch();
  return browser.newContext({ viewport: desktop, reducedMotion: 'reduce', ...options });
}

afterAll(async () => {
  await browser?.close();
  await server?.stop();
});

// A loaded machine, reproduced: the browser runs scripts four times slower, and the test stops waiting as soon as
// the document is parsed, so it acts before hydration unless it waits for the mark.
async function slow(path: string): Promise<Page> {
  const origin = await site();
  const page = await (await context()).newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  return page;
}

test(
  'the document marks itself hydrated only in the browser',
  async () => {
    const origin = await site();
    for (const path of ['/en', '/de/no-such-page']) {
      const html = await (await fetch(`${origin}${path}`)).text();
      expect(/<html[^>]*\sdata-hydrated/.test(html), path).toBe(false);
      const page = await (await context({ javaScriptEnabled: false })).newPage();
      await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
      expect(await page.locator('html[data-hydrated]').count(), path).toBe(0);
      await page.context().close();
    }
  },
  timeout,
);

test(
  'once the document is marked hydrated, controls answer the first click even on a slow processor',
  async () => {
    const en = { locale: 'en' } as const;
    const page = await slow('/en');
    await page.getByRole('button', { name: m.shell_theme({}, en), exact: true }).click();
    const dark = page
      .getByRole('menuitemradio', { name: m.shell_theme_dark({}, en), exact: true })
      .or(page.getByRole('radio', { name: m.shell_theme_dark({}, en), exact: true }))
      .first();
    await dark.waitFor({ timeout: 10_000 });
    await dark.click();
    expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true);
    await page.context().close();
  },
  timeout,
);

test(
  'once the document is marked hydrated, following a link is a client-side navigation even on a slow processor',
  async () => {
    const origin = await site();
    const de = { locale: 'de' } as const;
    const page = await slow('/de/no-such-page');
    await page.evaluate(() => {
      (window as unknown as { kept: boolean }).kept = true;
    });
    await page
      .getByRole('navigation', { name: m.shell_navigation({}, de), exact: true })
      .getByRole('link', { name: m.nav_home({}, de), exact: true })
      .click();
    await page.waitForURL(`${origin}/de`);
    expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept)).toBe(true);
    await page.context().close();
  },
  timeout,
);

test(
  'localized Search retains its phone query through a failed entry import, rejected session and order change',
  async () => {
    const origin = await site();
    const zh = { locale: 'zh-Hant' } as const;
    const ja = { locale: 'ja' } as const;
    const phone = await context({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark' });
    const page = await phone.newPage();
    try {
      // The captured ERR_NETWORK_CHANGED failed this exact module before hydration could start.
      await page.route('**/src/client.tsx*', (route) => route.abort('internetdisconnected'), { times: 1 });
      await page.goto(`${origin}/zh-Hant/search?q=Steins%3BGate`, { waitUntil: 'domcontentloaded' });
      const recovery = page.getByRole('alert').filter({ hasText: m.shell_client_unavailable({}, zh) });
      await recovery.waitFor();
      const visit = new URL(page.url());
      expect(visit.pathname).toBe('/zh-Hant/search');
      expect(visit.searchParams.get('q')).toBe('Steins;Gate');
      expect(visit.hash).toBe('');
      expect(await page.locator('html[data-hydrated]').count()).toBe(0);
      expect(await page.locator('[data-session-pending]:visible').count()).toBe(0);
      let rejected = 0;
      await page.route('**/_serverFn/**', async (route) => {
        if (route.request().method() === 'GET') {
          rejected++;
          await route.abort('internetdisconnected');
        } else await route.continue();
      });
      await recovery.getByRole('button', { name: m.shell_client_reload({}, zh) }).click();
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      expect(page.url()).toBe(visit.href);
      const results = page.locator('[data-search-page]');
      const query = page.locator('[data-header-search] input[name="q"]');
      await results.locator('[data-search-recovery="unavailable"]').waitFor();
      expect(await results.locator('[data-search-recovery="loading"]').count()).toBe(0);
      expect(await query.inputValue()).toBe('Steins;Gate');
      expect(rejected).toBeGreaterThan(0);

      const orderPanel = page.locator('form[data-search-order-form]');
      await results.locator('button[data-search-order]').click();
      const population = orderPanel.getByLabel(m.search_population_label({}, zh), { exact: true });
      expect((await population.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const help = orderPanel.locator(`[id="${await population.getAttribute('aria-describedby')}"]`);
      await orderPanel
        .locator('summary')
        .filter({ hasText: m.search_reader_rating_help_title({}, zh) })
        .click();
      await help.waitFor();
      const box = (await population.boundingBox())!;
      expect((await help.boundingBox())!.y).toBeGreaterThanOrEqual(box.y + box.height);

      // Changing the order stays local until Apply, including while results are unavailable.
      const sort = orderPanel.getByRole('combobox', { name: m.search_sort_label({}, zh), exact: true });
      await sort.click();
      await page.getByRole('option', { name: m.search_sort_rating({}, zh), exact: true }).click();
      expect(page.url()).toBe(visit.href);
      await orderPanel.getByRole('button', { name: m.search_sort_submit_button({}, zh) }).click();
      await page.waitForURL((url) => url.searchParams.get('sort') === 'rating');
      const destination = new URL(page.url());
      expect(destination.pathname).toBe('/zh-Hant/search');
      expect(destination.hash).toBe('');
      expect(destination.searchParams.get('q')).toBe('Steins;Gate');
      await results.locator('[data-search-recovery="unavailable"]').waitFor();
      await page
        .locator('[data-account-unavailable]')
        .getByRole('status')
        .filter({ hasText: m.shell_account_unavailable({}, zh) })
        .waitFor();

      destination.pathname = '/ja/search';
      await page.goto(destination.href, { waitUntil: 'domcontentloaded' });
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      await results.locator('button[data-search-order]').click();
      await orderPanel.getByLabel(m.search_population_label({}, ja), { exact: true }).waitFor();
      expect(await orderPanel.getByRole('combobox', { name: m.search_sort_label({}, ja) }).innerText()).toBe(
        m.search_sort_rating({}, ja),
      );
      expect(await query.inputValue()).toBe('Steins;Gate');
      expect(new URL(page.url()).search).toBe(destination.search);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);
