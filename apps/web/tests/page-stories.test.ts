import { afterAll, expect, test } from 'bun:test';
import { storyMain } from '../scripts/screenshots.ts';
import { webStoryViewports } from '../scripts/storybook-viewports.ts';
import { installPageStory } from './support/page-story.ts';
import type { StoryPreview } from '../scripts/storybook-outcome.ts';
import AxeBuilder from '@axe-core/playwright';
import { productName } from '../src/shell/product-navigation';
import { m } from '../src/paraglide/messages.js';
import { locales, type Locale } from '../src/paraglide/runtime.js';
import collectionRecord from '../src/kernel/recorded/library-collection.json';
import listed from '../src/kernel/recorded/library-collections.json';
import { threadHref } from '../src/threads/thread-href';
import { conversationDiscussion } from '../src/kernel/fake/board-conversation';
import failed from '../src/kernel/recorded/order-failed.json';
import subjectPage from '../src/kernel/recorded/subject-page.json';
import { documentText, parseDocument } from '@rezics/document';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import {
  cleanupAll,
  ownBunProcess,
  ownNodeProcess,
  withCleanup,
  type ProcessCustody,
} from './support/server-custody.ts';

const app = join(import.meta.dir, '..');
const root = resolve(app, '../..');
const ui = join(root, 'packages/ui');
mkdirSync(join(root, '.temp'), { recursive: true });
const temporary = mkdtempSync(join(root, '.temp/page-stories-'));
const timeout = 1_800_000;
const executable = (name: string) =>
  [app, ui].map((directory) => join(directory, 'node_modules/.bin', name)).find(existsSync)!;
let catalogueCustody: ProcessCustody | undefined;
let storybookCustody: ProcessCustody | undefined;
let browser: Browser | undefined;
let serverPromise: Promise<string> | undefined;
let browserPromise: Promise<Browser> | undefined;

// This is the test:stories entry point. Run the addon once, before launching the separate iframe visitor.
test(
  'the Web catalogue exercises the responsive Home journey in both browser projects',
  async () => {
    const report = join(temporary, 'stories.json');
    const { VITEST_STORYBOOK: _manager, ...env } = process.env;
    const child = Bun.spawn([executable('vitest'), 'run', '--reporter=json', `--outputFile=${report}`], {
      cwd: app,
      detached: true,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...env, CI: '1' },
    });
    const custody = ownBunProcess(child, { label: 'Web story catalogue' });
    catalogueCustody = custody;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await withCleanup(async () => {
      const code = await Promise.race([
        child.exited,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Web story catalogue timed out')), 1_700_000);
        }),
      ]);
      await custody.close();
      await custody.outputSettled;
      if (!existsSync(report)) throw new Error(`Missing Web story report.\n${custody.diagnostics()}`);
      const { testResults } = (await Bun.file(report).json()) as {
        testResults: {
          message?: string;
          assertionResults: { status: string; failureMessages: string[]; meta?: { storyId?: string } }[];
        }[];
      };
      if (code !== 0) {
        const failures = testResults
          .flatMap((file) => [file.message, ...file.assertionResults.flatMap((check) => check.failureMessages)])
          .filter(Boolean);
        throw new Error([custody.diagnostics(), ...failures].join('\n'));
      }
      // The play checks opposite navigation visibility at phone390 and desktop1280.
      const passed = testResults.flatMap((file) =>
        file.assertionResults.filter(
          (check) => check.meta?.storyId === 'pages-discovery-home--outline-interaction' && check.status === 'passed',
        ),
      );
      expect(passed).toHaveLength(Object.keys(webStoryViewports).length);
    }, [
      {
        label: 'Web story catalogue process group',
        timeoutMs: 7000,
        run: () => {
          clearTimeout(timer);
          return custody.close();
        },
      },
    ]);
  },
  timeout,
);

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close((error) => {
        if (error) reject(error);
        else if (!address || typeof address === 'string') reject(new Error('Expected a loopback TCP listener'));
        else resolve(address.port);
      });
    });
  });
}

async function storybook() {
  const port = await freePort();
  const child = spawn(executable('storybook'), ['dev', '--ci', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: app,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    // The acceptance suite visits page stories only; it does not require the separately served Components catalogue.
    env: {
      ...process.env,
      CI: '1',
      STORYBOOK_DISABLE_TELEMETRY: '1',
      STORYBOOK_DISABLE_COMPONENT_REF: '1',
      STORYBOOK_REVIEW: '1',
      CACHE_DIR: join(temporary, 'review-cache'),
    },
  });
  const custody = ownNodeProcess(child, { label: 'Page stories Storybook' });
  const origin = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 150_000;
  try {
    for (;;) {
      if (child.exitCode !== null)
        throw new Error(`Storybook exited with ${child.exitCode}:\n${custody.diagnostics()}`);
      try {
        if ((await fetch(`${origin}/index.json`, { signal: AbortSignal.timeout(10_000) })).ok)
          return { origin, custody };
      } catch {}
      if (Date.now() > deadline)
        throw new Error(`Storybook did not serve its index in time:\n${custody.diagnostics()}`);
      await Bun.sleep(500);
    }
  } catch (error) {
    await custody.close();
    throw error;
  }
}

function sharedStorybook(): Promise<string> {
  serverPromise ??= storybook().then(({ origin, custody }) => {
    storybookCustody = custody;
    return origin;
  });
  return serverPromise;
}

function sharedBrowser(): Promise<Browser> {
  browserPromise ??= chromium.launch().then((opened) => {
    browser = opened;
    return opened;
  });
  return browserPromise;
}

function storyUrl(origin: string, storyId: string, locale: Locale) {
  return `${origin}/iframe.html?id=${storyId}&viewMode=story&globals=locale:${locale};a11y.manual:!true`;
}

type Visit = (id: string, locale: Locale, observeReports?: boolean) => Promise<Page>;

async function withPreviews(
  size: keyof typeof webStoryViewports,
  journey: (open: Visit, context: BrowserContext, origin: string) => Promise<void>,
) {
  const origin = await sharedStorybook();
  const { width, height } = webStoryViewports[size];
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const external: string[] = [];
  try {
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin || !['http:', 'https:'].includes(url.protocol)) return route.continue();
      external.push(url.href);
      await route.abort();
    });
    await journey(
      async (id, locale, observeReports) => {
        const page = await context.newPage();
        if (observeReports) await watchStoryReports(page, id);
        const open = await installPageStory(page);
        await open(storyUrl(origin, id, locale));
        return page;
      },
      context,
      origin,
    );
    expect(external, 'Unexpected external requests during the preview visit').toEqual([]);
  } finally {
    await context.close();
  }
}

async function atRoute(page: Page, visitor: 'Signed In' | 'Signed Out', url: string) {
  await page.waitForFunction(
    (expected) => {
      const story = (globalThis as typeof globalThis & { __rezicsStoryContext?: { visitor: string; url: string } })
        .__rezicsStoryContext;
      return story?.visitor === expected.visitor && story.url === expected.url;
    },
    { visitor, url },
  );
}

async function watchStoryReports(page: Page, storyId: string) {
  await page.addInitScript((id) => {
    type Finish = { storyId: string; reporters: { type: string }[] };
    const target = window as Window & StoryPreview;
    const attach = () => {
      const channel = target.__STORYBOOK_ADDONS_CHANNEL__;
      if (!channel) return;
      window.clearInterval(interval);
      channel.on<Finish>('storyFinished', (event) => {
        if (event.storyId === id)
          Reflect.set(
            window,
            '__rezicsStoryA11yReported',
            event.reporters.some(({ type }) => type === 'a11y'),
          );
      });
    };
    const interval = window.setInterval(attach, 0);
    attach();
  }, storyId);
}

afterAll(async () => {
  await cleanupAll([
    { label: 'Page stories browser', run: () => browser?.close(), timeoutMs: 5000 },
    {
      label: 'Page stories Storybook group and fixtures',
      timeoutMs: 8000,
      run: async () => {
        let custodyError: unknown;
        try {
          await storybookCustody?.close();
        } catch (error) {
          custodyError = error;
        }
        if ((storybookCustody && !storybookCustody.settled) || (catalogueCustody && !catalogueCustody.settled)) {
          throw new AggregateError(
            [custodyError, new Error(`Preserved unsafe temporary fixture directory: ${temporary}`)],
            'Page stories process group did not settle; temporary fixtures were preserved',
          );
        }
        rmSync(temporary, { recursive: true, force: true });
        if (custodyError) throw custodyError;
      },
    },
  ]);
});

test('only a routed visit must clear its visible route placeholder before capture', async () => {
  const page = await (await sharedBrowser()).newPage();
  try {
    await page.setContent('<main><section data-route-pending="detail" aria-busy="true">Loading</section></main>');
    const main = storyMain(page);
    expect(await main.isVisible()).toBe(true);
    await page.evaluate(() => document.documentElement.setAttribute('data-story-route', ''));
    expect(await main.isVisible()).toBe(false);
    await page.setContent(
      '<html data-story-route><main><p role="alert">Could not load</p><button aria-busy="true">Retry</button></main></html>',
    );
    expect(await main.isVisible()).toBe(true);
  } finally {
    await page.close();
  }
});

test(
  'two Studio previews keep their own menu language without changing the site preference',
  async () => {
    await withPreviews('phone390', async (open, context, origin) => {
      await context.addCookies([{ name: 'rezics_locale', value: 'fr', url: origin }]);
      const id = 'pages-studio-entry--overview';
      const zh = await open(id, 'zh-Hant');
      const en = await open(id, 'en');
      for (const [page, locale] of [
        [zh, 'zh-Hant'],
        [en, 'en'],
      ] as const) {
        const options = { locale };
        const studio = productName('studio', locale);
        const drafts = m.nav_drafts({}, options);
        await page.bringToFront();
        const name = m.shell_open_navigation({}, options);
        await page.getByRole('button', { name, exact: true }).click();
        const nav = page.getByRole('dialog').getByRole('region', { name: studio, exact: true });
        const destination = nav.getByRole('link', { name: drafts, exact: true });
        expect(await destination.getAttribute('href')).toBe(`/${locale}/studio?section=drafts`);
        await destination.click();
        await page.getByRole('heading', { level: 1, name: drafts, exact: true }).waitFor();
        await page.getByRole('button', { name, exact: true }).click();
        expect(await nav.getByRole('link', { name: drafts, exact: true }).getAttribute('aria-current')).toBe('page');
      }
      expect((await context.cookies(origin)).find(({ name }) => name === 'rezics_locale')?.value).toBe('fr');
    });
  },
  timeout,
);

test(
  'the signed-in classic Book preview opens the member review window in review mode',
  async () => {
    await withPreviews('desktop1280', async (open) => {
      // Dream of the Red Chamber publishes this stable ID through its Home story.
      const page = await open('book-works-dream-of-the-red-chamber--home', 'en');
      const frame = page.url();
      const options = { locale: 'en' } as const;
      const reviews = page.getByRole('region', { name: m.subject_book_community_reviews({}, options) });
      const more = reviews.getByRole('link', { name: m.subject_book_more_reviews({}, options) });
      const href = (await more.getAttribute('href'))!;
      expect(new URL(href, frame).pathname).toMatch(/^\/en\/subjects\/[^/]+\/[^/]+\/reviews$/);
      await more.press('Enter');
      await atRoute(page, 'Signed In', href);
      await page.getByRole('link', { name: m.work_reviews_more({}, options), exact: true }).waitFor();
      expect(page.url()).toBe(frame);
    });
  },
  timeout,
);

const visits = [
  { locale: 'en', size: 'desktop1280' },
  { locale: 'zh-Hant', size: 'phone390' },
] as const;

test(
  'the personal shelf opens the selected work and Back returns to that shelf',
  async () => {
    for (const { locale, size } of visits) {
      await withPreviews(size, async (open) => {
        const page = await open('pages-library-entries--mixed-shelf', locale);
        const title = size === 'phone390' ? 'I Am a Cat' : 'Signals from Home';
        const work = page.locator('a[href*="/subjects/"]').filter({ hasText: title }).first();
        const href = await work.getAttribute('href');
        expect(href).toContain(`/${locale}/subjects/`);
        await work.click();
        await atRoute(page, 'Signed In', href!);
        await page.getByRole('heading', { name: title, exact: true }).first().waitFor();
        await page.evaluate(() => history.back());
        await atRoute(page, 'Signed In', `/${locale}/library`);
        await work.waitFor();
      });
    }
  },
  timeout,
);

test(
  'the preview keeps Collection access and browser history inside the selected Library visitor',
  async () => {
    const { collection } = collectionRecord;
    const unavailable = listed.collections.find(({ visibility }) => visibility === 'private')!;
    for (const { locale, size } of visits) {
      await withPreviews(size, async (open) => {
        const page = await open('pages-library-collections--selector-open', locale);
        const frame = page.url();
        const options = { locale };
        const menu = page.getByRole('dialog', { name: m.library_nav_selector({}, options), exact: true });
        const phone = size === 'phone390';
        const shortcuts = phone ? menu : page.locator('[data-library-navigation]');
        const selector = shortcuts.getByRole('link', { name: collection.title, exact: true });
        const returnTo = new URLSearchParams({ returnTo: `/${locale}/library/collections` });
        const href = `/${locale}/collections/${collection.id}?${returnTo}`;
        expect(await selector.getAttribute('href')).toBe(href);

        const checkCollection = async () => {
          await atRoute(page, 'Signed In', href);
          await page.getByRole('heading', { level: 1, name: collection.title, exact: true }).waitFor();
          expect(await page.getByRole('main').count()).toBe(1);
          expect(page.url()).toBe(frame);
        };
        const backToLibrary = async () => {
          await page.evaluate(() => history.back());
          await atRoute(page, 'Signed In', `/${locale}/library`);
          await page.getByRole('heading', { level: 1, name: m.library_heading({}, options), exact: true }).waitFor();
          expect(page.url()).toBe(frame);
        };
        await selector.click();
        await checkCollection();
        await backToLibrary();
        await page.evaluate(() => history.forward());
        await checkCollection();
        await backToLibrary();

        // A private shortcut has no authorized detail recording. Do not substitute the last successful window.
        if (phone) {
          const name = `${m.library_nav_tracked_entries({}, options)} ${m.library_nav_selector({}, options)}`;
          await page.getByRole('button', { name, exact: true }).click();
        }
        await shortcuts.getByRole('link', { name: unavailable.title, exact: true }).click();
        const missing = `/${locale}/collections/${unavailable.id}?${returnTo}`;
        await atRoute(page, 'Signed In', missing);
        await page.getByRole('note').filter({ hasText: missing }).waitFor();
        await page.getByRole('heading', { level: 1, name: m.not_found_heading({}, options) }).waitFor();
        expect(await page.getByRole('heading', { level: 1, name: unavailable.title }).count()).toBe(0);
        expect(page.url()).toBe(frame);
      });
    }
  },
  timeout,
);

// Observe the preview handler's decision, then prevent a real external visit, download or new window.
async function expectNativeLinks(page: Page, path: string) {
  const intercepted = await page.evaluate((path) => {
    const cases = [
      { href: `https://example.com${path}` },
      { href: path, download: '' },
      { href: path, target: '_blank' },
      { href: path, rel: 'external' },
      { href: path, ctrlKey: true },
      { href: path, metaKey: true },
      { href: path, shiftKey: true },
      { href: path, altKey: true },
      { href: path, button: 1 },
      { href: '#reply' },
      { href: '/iframe.html' },
      { href: '/en/cards/00000000-0000-4000-8000-000000000000' },
    ];
    return cases.filter(({ href, download, target, rel, ...event }) => {
      const anchor = document.createElement('a');
      anchor.href = href;
      if (download !== undefined) anchor.download = download;
      if (target) anchor.target = target;
      if (rel) anchor.rel = rel;
      document.body.append(anchor);
      let canceled = false;
      document.addEventListener(
        'click',
        (click) => {
          canceled = click.defaultPrevented;
          click.preventDefault();
        },
        { once: true },
      );
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...event }));
      anchor.remove();
      return canceled;
    });
  }, path);
  expect(intercepted).toEqual([]);
}

test(
  'Search previews a draft on Home and restores the results and order through browser history in the iframe',
  async () => {
    for (const { locale, size } of visits) {
      await withPreviews(size, async (open) => {
        const page = await open('pages-discovery-home--signed-out', locale);
        const frame = page.url();
        const name = m.search_label({}, { locale });
        const input = page.getByRole('combobox', { name, exact: true });
        await page.keyboard.press('Control+k');
        await input.and(page.locator(':focus')).waitFor();
        await input.fill('Mira');
        const header = page.locator('[data-header-search]');
        await header.getByRole('button', { name: m.search_filters({}, { locale }), exact: true }).click();
        const editor = header.locator('#header-search-filter-form');
        const preview = header.locator('[data-search-preview-results]');
        await editor.locator('button[data-search-preview]').click();
        await preview.getByRole('heading', { name: 'Mira Reading Room', exact: true }).waitFor();
        expect(await preview.locator('[data-slot="discovery-results"] > li').count()).toBe(3);
        expect(await preview.locator('[data-search-windows]').count()).toBe(0);
        await atRoute(page, 'Signed Out', `/${locale}`);
        await input.fill('Mira facts');
        await preview.waitFor({ state: 'hidden' });
        await input.fill('Mira');
        await input.press('Enter');
        const results = page.locator('main [data-search-page]');
        const order = results.getByRole('combobox', { name: m.search_sort_label({}, { locale }), exact: true });
        const relevance = `/${locale}/search?syntax=advanced&q=Mira`;
        const rating = `/${locale}/search?syntax=advanced&sort=rating&q=Mira`;
        const checkResults = async (url: string) => {
          await atRoute(page, 'Signed Out', url);
          await results
            .locator('[data-search-page-settled]')
            .getByRole('heading', { name: 'Mira Reading Room', exact: true })
            .waitFor();
          // The previous window may still be visible when the memory router starts a history traversal.
          const value = url === rating ? 'rating' : '';
          await results
            .locator(`[data-search-order] input[name="sort"][value="${value}"]`)
            .waitFor({ state: 'attached' });
          expect(await page.locator('[data-header-search] input[name="q"]').inputValue()).toBe('Mira');
          expect(await page.locator('main').count()).toBe(1);
          expect(page.url()).toBe(frame);
        };
        await checkResults(relevance);
        expect(await results.locator('[data-slot="discovery-results"] > li').count()).toBe(4);
        expect(await header.locator('[data-search-advanced-panel]').count()).toBe(0);
        const edit = results.getByRole('button', { name: m.search_edit_criteria({}, { locale }), exact: true });
        await edit.click();
        await editor.waitFor();
        await input.and(page.locator(':focus')).waitFor();
        expect(await input.inputValue()).toBe('Mira');
        expect(await results.locator('#desktop-filter-form').count()).toBe(0);
        await editor.getByText(m.search_choose_kinds({}, { locale }), { exact: true }).click();
        const account = editor.locator('input[name="kinds"][value="account"]');
        await account.check();
        await input.press('Escape');
        await edit.and(page.locator(':focus')).waitFor();
        await checkResults(relevance);
        await edit.click();
        expect(await account.isChecked()).toBe(true);
        await editor.getByRole('button', { name: m.search_filter_revert_action({}, { locale }) }).click();
        expect(await account.isChecked()).toBe(false);
        await input.press('Escape');
        await edit.and(page.locator(':focus')).waitFor();
        await results.locator('[data-search-order] > summary').click();
        await order.click();
        await page.getByRole('option', { name: m.search_sort_rating({}, { locale }), exact: true }).click();
        await atRoute(page, 'Signed Out', relevance);
        await results.getByRole('button', { name: m.search_sort_submit_button({}, { locale }), exact: true }).click();
        await checkResults(rating);
        await page.evaluate(() => history.back());
        await checkResults(relevance);
        await page.evaluate(() => history.forward());
        await checkResults(rating);
        await page.evaluate(() => history.back());
        await checkResults(relevance);
        await page.evaluate(() => history.back());
        await results.waitFor({ state: 'hidden' });
        await atRoute(page, 'Signed Out', `/${locale}`);
        if (locale === 'en') await expectNativeLinks(page, '/en/search?q=Mira');
        expect(page.url()).toBe(frame);
      });
    }
  },
  timeout,
);

async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test(
  'Home follows the selected language and keeps personal reading facts out of guest previews',
  async () => {
    for (const locale of locales) {
      const member = ['en', 'zh-Hans', 'ko', 'fr'].includes(locale);
      const size = ['en', 'zh-Hant', 'ko', 'de'].includes(locale) ? 'desktop1280' : 'phone390';
      await withPreviews(size, async (open) => {
        const id = member ? 'pages-discovery-home--signed-in' : 'pages-discovery-home--signed-out';
        const page = await open(id, locale, locale === 'en');
        const main = page.getByRole('main');
        const options = { locale };
        await main.getByRole('heading', { level: 1, name: m.nav_home({}, options), exact: true }).waitFor();
        const feed = main.getByRole('region', { name: m.home_feed_discovery({}, options), exact: true });
        await feed.getByRole('listitem').first().waitFor();
        const rating = feed.locator('[data-slot="home-work-library-score"]');
        if (member) {
          const number = new Intl.NumberFormat(locale);
          const score = `${number.format(8)} / ${number.format(10)}`;
          await rating.waitFor();
          expect(await rating.textContent()).toContain(m.subject_ratings_yours({ score }, options));
        } else {
          expect(await rating.count()).toBe(0);
          expect(await feed.locator('[data-feed-progress]').count()).toBe(0);
        }
        await expectNoOverflow(page);
        if (locale === 'en') {
          // Only the visitor runs axe on this iframe. The addon must respect the manual override.
          expect(await page.evaluate(() => Reflect.get(window, '__rezicsStoryA11yReported'))).toBe(false);
          const a11y = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
            .analyze();
          expect(a11y.violations.map((violation) => violation.id)).toEqual([]);
        }
      });
    }
  },
  timeout,
);

test(
  'the same conversation offers a member editor or a guest sign-in that returns to the reply',
  async () => {
    for (const { locale, size } of visits) {
      await withPreviews(size, async (open) => {
        const options = { locale };
        const write = { name: m.thread_reply_placeholder({}, options), exact: true };
        const reply = { name: m.thread_reply_label({}, options), exact: true };
        const send = { name: m.thread_write_send({}, options), exact: true };
        const signedIn = await open('pages-community-thread-conversation--populated-discussion', locale);
        const member = signedIn.getByRole('main');
        expect(await member.getByRole('textbox', reply).count()).toBe(0);
        await member.getByRole('button', write).click();
        const composer = member.getByRole('region', reply);
        await composer.getByRole('textbox', reply).and(composer.locator('[contenteditable="true"]')).waitFor();
        expect(await composer.getByRole('button', send).isDisabled()).toBe(true);
        expect(await member.getByRole('button', write).count()).toBe(0);

        const signedOut = await open('pages-community-thread-conversation--signed-out-discussion', locale);
        const guest = signedOut.getByRole('main');
        expect(await guest.getByRole('textbox', reply).count()).toBe(0);
        expect(await guest.getByRole('button', send).count()).toBe(0);
        await guest.getByRole('button', write).click();
        const dialog = signedOut.getByRole('dialog', write);
        const href = await dialog.getByRole('link', { name: m.account_sign_in({}, options) }).getAttribute('href');
        const target = `/${locale}${threadHref(conversationDiscussion)}#reply`;
        expect(href).toBe(`/auth/sign-in?return_to=${encodeURIComponent(target)}`);
      });
    }
  },
  timeout,
);

test(
  'a title alone cannot send a new discussion in the phone editor',
  async () => {
    const locale = 'zh-Hant';
    await withPreviews('phone390', async (open) => {
      const page = await open('pages-community-post-editor--new-thread-empty', locale);
      const main = page.getByRole('main');
      const title = main.getByRole('textbox', { name: m.thread_title_label({}, { locale }), exact: true });
      const body = main.getByRole('textbox', { name: m.thread_new_body_label({}, { locale }), exact: true });
      await body.and(main.locator('[contenteditable="true"]')).waitFor();
      await title.fill(conversationDiscussion.title!);
      await body.focus();
      expect(await main.getByRole('button', { name: m.thread_write_send({}, { locale }) }).isDisabled()).toBe(true);
    });
  },
  timeout,
);

test(
  'a failed checkout leads back to its own offer in the same language and preview',
  async () => {
    const locale = 'zh-Hans';
    await withPreviews('phone390', async (open) => {
      const page = await open('pages-commerce-order--failed-after-return', locale);
      const frame = page.url();
      const back = page.getByRole('link', { name: m.order_back({}, { locale }), exact: true });
      const offer = `/${locale}/offers/${failed.order.offerId}`;
      expect(await back.getAttribute('href')).toBe(offer);
      await back.press('Enter');
      await atRoute(page, 'Signed In', offer);
      await page.getByText(m.offer_terms_revision({ revision: '3' }, { locale }), { exact: true }).waitFor();
      const buy = page.getByRole('button', { name: m.offer_buy({}, { locale }), exact: true });
      // Wait for the current buyer's admission without starting another checkout.
      await buy.click({ trial: true });
      expect(page.url()).toBe(frame);

      // The play opens and dismisses the full title. A missing cover must not leave a broken image.
      const long = await open('pages-commerce-offer--long-cjk-title', locale);
      await expectNoOverflow(long);
      expect(await long.getByRole('main').locator('img').count()).toBe(0);
    });
  },
  timeout,
);

test(
  'the signed-out Book overview links the author and reveals the recorded editions by keyboard',
  async () => {
    await withPreviews('desktop1280', async (open) => {
      const page = await open('pages-subjects-subject--signed-out', 'en');
      const main = page.getByRole('main');
      const reads = Object.values(subjectPage.reads).map(({ body }) => body);
      const recording = reads.find((read) => 'subject' in read && read.subject.id === subjectPage.subject);
      if (!recording || !('subject' in recording)) throw new Error('Missing Book overview read');
      const statements = recording.subject.statements;
      const summary = statements['schema:abstract'].find(({ value }) => value.content.language === 'en')!;
      const text = documentText(parseDocument(summary.value.content.document));
      await main.locator('[data-slot="subject-summary"]').getByText(text, { exact: true }).waitFor();
      const author = statements['schema:author'][0]!.value.content;
      const related: Record<string, { labels: { en?: string } }> = recording.related;
      const byline = main.getByRole('link', { name: related[author]!.labels.en!, exact: true }).first();
      await byline.waitFor();
      expect(await byline.getAttribute('href')).toContain(`/en/subjects/${author}`);

      await main.locator('[data-slot="book-more-actions"] [data-slot="content-action-trigger"]').press('Enter');
      await page.locator('[data-slot="menu-entry-label"]').and(page.getByText('Details', { exact: true })).click();
      const details = page.getByRole('dialog', { name: 'Details', exact: true });
      const editions = reads
        .flatMap((read) => ('links' in read ? read.links : []))
        .filter(({ property }) => property === 'schema:exampleOfWork');
      expect(editions.length).toBeGreaterThan(0);
      for (const edition of editions) {
        const link = details.getByRole('link', { name: edition.label, exact: true });
        await link.waitFor();
        expect(await link.getAttribute('href')).toContain(`/en/subjects/${edition.subject}`);
      }
    });
  },
  timeout,
);
