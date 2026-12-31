import { readMessages } from './support/locale-messages';
import { startDevServer } from './support/dev-server.ts';
import { afterAll, expect, test } from 'bun:test';
import AxeBuilder from '@axe-core/playwright';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';

const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const;
const desktop = { width: 1280, height: 860 };
const phone = { width: 390, height: 844 };
const timeout = 300_000;

let browser: Browser | undefined;

// The documented command, in its own process group so that Vite and workerd stop with it.
let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

async function open(path: string, options: BrowserContextOptions = {}, beforeHydration = false): Promise<Page> {
  const origin = await site();
  browser ??= await chromium.launch();
  const context = await browser.newContext({ viewport: desktop, reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  if (beforeHydration)
    await page.route('**/*', (route) =>
      route.request().resourceType() === 'script' ? route.abort() : route.continue(),
    );
  await page.goto(`${origin}${path}`, { waitUntil: 'load' });
  if (options.javaScriptEnabled !== false && !beforeHydration)
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  return page;
}

afterAll(async () => {
  try {
    await browser?.close();
  } finally {
    await server?.stop();
  }
});

async function until(check: () => Promise<boolean>, what: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting until ${what}`);
    await Bun.sleep(100);
  }
}

// Measurements and audits wait until transitions and animations have finished.
const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== 'running'));

const navigationWidth = async (page: Page, name: string) =>
  (await page.getByRole('navigation', { name, exact: true }).boundingBox())?.width ?? 0;

const isFocused = (page: Page, name: string) =>
  page.getByRole('link', { name, exact: true }).evaluate((element) => element === document.activeElement);

function themed(origin: string, theme: string): NonNullable<BrowserContextOptions['storageState']> {
  return {
    cookies: [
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
  };
}

async function violations(page: Page, where: string): Promise<string[]> {
  await settled(page);
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return result.violations.map(
    (violation) => `${where}: ${violation.id} ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
  );
}

test(
  'the skip link stays out of sight and takes no space until it is focused',
  async () => {
    const en = await readMessages('en');
    for (const javaScriptEnabled of [true, false])
      for (const viewport of [desktop, phone]) {
        const where = `${viewport.width}px${javaScriptEnabled ? '' : ' without JavaScript'}`;
        const page = await open('/en', { javaScriptEnabled, viewport });
        const skip = page.getByRole('link', { name: en.shell_skip_to_content!, exact: true });
        expect(await skip.count(), where).toBe(1);
        expect(await page.getByRole('banner').count(), where).toBe(1);
        expect((await page.getByRole('banner').boundingBox())?.y, where).toBe(0);
        if (viewport === phone) {
          const bottom = await page.locator('[data-phone-navigation]').boundingBox();
          expect(bottom).not.toBeNull();
          const clearance = await page
            .getByRole('main')
            .evaluate((main) => parseFloat(getComputedStyle(main).paddingBottom));
          expect(clearance, where).toBeGreaterThanOrEqual(bottom!.height);
        }
        const before = await skip.boundingBox();
        expect(
          !before ||
            before.width * before.height <= 1 ||
            before.x + before.width <= 0 ||
            before.y + before.height <= 0 ||
            before.x >= viewport.width ||
            before.y >= viewport.height,
          where,
        ).toBe(true);
        await page.keyboard.press('Tab');
        expect(await isFocused(page, en.shell_skip_to_content!), where).toBe(true);
        const focused = await skip.boundingBox();
        expect(
          focused !== null &&
            focused.width >= 24 &&
            focused.height >= 24 &&
            focused.x >= 0 &&
            focused.y >= 0 &&
            focused.x + focused.width <= viewport.width &&
            focused.y + focused.height <= viewport.height,
          where,
        ).toBe(true);
        await page.context().close();
      }
  },
  timeout,
);

test(
  'the rail remains below the header while a long page scrolls',
  async () => {
    const page = await open('/en');
    try {
      const copy = await readMessages('en');
      const rail = page.getByRole('navigation', { name: copy.shell_navigation!, exact: true });
      await rail.waitFor();
      await page.getByRole('main').evaluate((main) => {
        main.style.minHeight = '300vh';
      });
      await page.evaluate(() => window.scrollTo(0, innerHeight));
      await page.waitForFunction(() => window.scrollY > 0);
      const header = await page.getByRole('banner').boundingBox();
      const links = await rail.boundingBox();
      const home = await rail.getByRole('link', { name: copy.nav_home!, exact: true }).boundingBox();
      expect(home!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
      expect(home!.y + home!.height).toBeLessThanOrEqual(desktop.height);
      expect(links!.y + links!.height).toBeGreaterThanOrEqual(desktop.height - 2);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'the desktop rail hides its links and releases its width, and the first paint remembers it',
  async () => {
    for (const locale of locales) {
      const text = await readMessages(locale);
      expect(text.shell_expand_navigation?.trim(), locale).toBeTruthy();
      expect(text.shell_expand_navigation, locale).not.toBe(text.shell_collapse_navigation);
    }
    const en = await readMessages('en');
    const nav = en.shell_navigation!;
    const page = await open('/en');
    const home = page
      .getByRole('navigation', { name: nav, exact: true })
      .getByRole('link', { name: en.nav_home!, exact: true });
    expect(await navigationWidth(page, nav)).toBeGreaterThanOrEqual(160);
    const expandedMain = await page.getByRole('main').boundingBox();
    const before = await page.context().cookies();

    await home.focus();
    await page.keyboard.press('Control+b');
    const expand = page.getByRole('button', { name: en.shell_expand_navigation!, exact: true });
    await expand.waitFor();
    await until(
      async () => (await page.locator('[data-slot="sidebar-gap"]').boundingBox())?.width === 0,
      'the navigation releases its width',
    );
    expect(await page.getByRole('navigation', { name: nav, exact: true }).count()).toBe(0);
    expect(await home.count()).toBe(0);
    expect(await expand.evaluate((element) => element === document.activeElement)).toBe(true);
    const collapsedMain = await page.getByRole('main').boundingBox();
    expect(collapsedMain!.width - expandedMain!.width).toBeGreaterThan(160);

    // One preference is kept in one cookie; the inline script restores it before hydration.
    const cookies = await page.context().cookies();
    expect(cookies.filter((cookie) => !before.some((old) => old.name === cookie.name)).length).toBe(1);
    const again = await open('/en', { storageState: { cookies, origins: [] } }, true);
    expect(await navigationWidth(again, nav)).toBe(0);
    const compactHome = again
      .getByRole('navigation', { name: nav })
      .getByRole('link', { name: en.nav_home!, exact: true });
    expect(await compactHome.count()).toBe(0);
    expect(await again.locator('html[data-hydrated]').count()).toBe(0);
    await again.context().close();
    const hydrated = await open('/en', { storageState: { cookies, origins: [] } });
    expect(await hydrated.getByRole('button', { name: en.shell_expand_navigation!, exact: true }).count()).toBe(1);
    await hydrated.context().close();

    await expand.click();
    await until(async () => (await navigationWidth(page, nav)) >= 160, 'the navigation expands');
    expect(await home.getAttribute('aria-current')).toBe('page');
    await page.context().close();
  },
  timeout,
);

test(
  'the rail has a visible divider and stays accessible when collapsed in both themes',
  async () => {
    const origin = await site();
    const en = await readMessages('en');
    const found: string[] = [];
    for (const { theme, hasTouch } of [
      { theme: 'light', hasTouch: true },
      { theme: 'dark', hasTouch: false },
    ]) {
      const wide = await open('/en', { hasTouch, storageState: themed(origin, theme) });
      const divider = wide.locator('[data-shell-rail-divider]');
      const checkDivider = async () => {
        await divider.getByRole('button').hover();
        const edge = await divider.evaluate(async (line) => {
          const button = line.querySelector('button')!;
          await Promise.all(button.getAnimations().map((animation) => animation.finished));
          const surface = document.createElement('span');
          surface.style.backgroundColor = 'var(--background)';
          line.append(surface);
          const background = getComputedStyle(surface).backgroundColor;
          surface.remove();
          const rect = line.getBoundingClientRect();
          const target = button.getBoundingClientRect();
          const circle = button.querySelector('span')!;
          const toggle = circle.getBoundingClientRect();
          return {
            width: rect.width,
            above: toggle.top - rect.top,
            target: [target.width, target.height],
            circle: [toggle.width, toggle.height],
            fill: getComputedStyle(circle).backgroundColor,
            background,
            below: window.innerHeight - rect.bottom,
            offset: rect.x + rect.width / 2 - toggle.x - toggle.width / 2,
            color: getComputedStyle(line).backgroundColor,
          };
        });
        expect(edge.width, theme).toBe(1);
        expect(edge.above, theme).toBe(20);
        expect(edge.target, theme).toEqual(hasTouch ? [44, 44] : [32, 32]);
        expect(edge.circle, theme).toEqual([32, 32]);
        expect(edge.fill, theme).toBe(edge.background);
        expect(edge.below, theme).toBe(0);
        expect(Math.abs(edge.offset), theme).toBeLessThanOrEqual(0.5);
        expect(edge.color, theme).not.toBe('rgba(0, 0, 0, 0)');
      };
      await checkDivider();
      await wide.getByRole('button', { name: en.shell_collapse_navigation!, exact: true }).click();
      await wide.getByRole('button', { name: en.shell_expand_navigation!, exact: true }).waitFor();
      await until(async () => (await navigationWidth(wide, en.shell_navigation!)) <= 96, 'the navigation collapses');
      await checkDivider();
      found.push(...(await violations(wide, `${theme} collapsed`)));
      await wide.context().close();
    }
    expect(found).toEqual([]);
  },
  timeout,
);

test(
  'Home preloads its Latin font and serves one copy of the base stylesheet',
  async () => {
    const page = await open('/en');
    try {
      const font = page.locator('head link[rel="preload"][as="font"]');
      expect(await font.count()).toBe(1);
      expect(await font.getAttribute('type')).toBe('font/woff2');
      expect(await font.getAttribute('crossorigin')).toBe('anonymous');
      const href = await font.evaluate((link) => (link as HTMLLinkElement).href);
      const asset = await page.request.get(href);
      expect(asset.ok()).toBe(true);
      expect((await asset.body()).subarray(0, 4).toString('ascii')).toBe('wOF2');
      const sheets = await page
        .locator('link[rel="stylesheet"]')
        .evaluateAll((links) => links.map((link) => (link as HTMLLinkElement).href));
      const css = await Promise.all(sheets.map(async (sheet) => (await page.request.get(sheet)).text()));
      expect(css.join('\n').match(/@layer theme,\s*base,\s*components,\s*utilities\b/g)).toHaveLength(1);
      const resources = css.flatMap((body, index) =>
        [...body.matchAll(/url\(\s*['"]?([^'")\s]+\.woff2(?:\?[^'")\s]+)?)/g)].map(
          ([, url]) => new URL(url!, sheets[index]).href,
        ),
      );
      expect(resources).toContain(href);
      expect(
        await page.evaluate(async () =>
          (await document.fonts.load('16px "Manrope Variable"', 'Home')).some((face) => face.status === 'loaded'),
        ),
      ).toBe(true);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);
