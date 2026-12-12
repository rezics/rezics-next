import { afterAll, expect, test } from 'bun:test';
import { installPageStory } from './support/page-story.ts';
import AxeBuilder from '@axe-core/playwright';
import { documentText } from '@rezics/document';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, dirname, join, resolve } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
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
const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'];
const pages = ['home', 'subject', 'missing-subject', 'shell', 'thread', 'search', 'search-empty'];
const visitors = ['Signed In', 'Signed Out'] as const;
type StoryIndexEntry = { id: string; importPath: string; name: string; type: string };
// Public story IDs survive catalogue moves and changes to reader-facing story names.
const emptySearchStories = {
  'Signed In': 'pages-discovery-search--member-no-results',
  'Signed Out': 'pages-discovery-search--no-results',
} satisfies Record<(typeof visitors)[number], string>;
const pageStories: Record<string, Record<string, string>> = {
  home: { 'Signed In': 'pages-discovery-home--signed-in', 'Signed Out': 'pages-discovery-home--signed-out' },
  subject: { 'Signed In': 'pages-subjects-subject--signed-in', 'Signed Out': 'pages-subjects-subject--signed-out' },
  'missing-subject': {
    'Signed In': 'pages-subjects-missing-subject--signed-in',
    'Signed Out': 'pages-subjects-missing-subject--signed-out',
  },
  shell: { 'Signed In': 'patterns-account-shell--signed-in', 'Signed Out': 'patterns-account-shell--signed-out' },
  thread: {
    'Signed In': 'pages-community-thread-conversation--populated-discussion',
    'Signed Out': 'pages-community-thread-conversation--signed-out-discussion',
  },
  search: { 'Signed In': 'pages-discovery-search--signed-in', 'Signed Out': 'pages-discovery-search--signed-out' },
  'search-empty': emptySearchStories,
  offer: {
    'Signed In': 'pages-commerce-offer--signed-in',
    'Signed Out': 'pages-commerce-offer--signed-out',
    'Long CJK Title': 'pages-commerce-offer--long-cjk-title',
    Delisted: 'pages-commerce-offer--delisted',
  },
  order: {
    Paid: 'pages-commerce-order--paid',
    Pending: 'pages-commerce-order--pending',
    Failed: 'pages-commerce-order--failed',
    Canceled: 'pages-commerce-order--canceled',
  },
  composer: {
    'New Thread': 'pages-community-post-editor--new-thread-empty',
    Reply: 'pages-community-post-editor--reply-empty',
    Edit: 'pages-community-thread-reading--own-edit',
  },
};

const recorded = join(app, 'src/kernel/recorded');
const englishTextExceptions: { story: string; locale: string; text: string }[] = [];
const englishHomeTypeNames = new Set(['Book', 'TV Series', 'Recipe']);
const englishMessages = Bun.file(join(app, 'messages/en.json')).json() as Promise<Record<string, unknown>>;
const definitionsRelease = Bun.file(join(recorded, 'definitions-release.json')).json() as Promise<{
  release: { types: Record<string, { labels?: Record<string, string> }> };
}>;
mkdirSync(join(root, '.temp'), { recursive: true });
const temporary = mkdtempSync(join(root, '.temp/page-stories-'));
const timeout = 1_800_000;
const executable = (name: string) =>
  [app, ui].map((directory) => join(directory, 'node_modules/.bin', name)).find(existsSync)!;
let storybookCustody: ProcessCustody | undefined;
let browser: Browser | undefined;
let serverPromise: Promise<string> | undefined;
let browserPromise: Promise<Browser> | undefined;

async function command(args: string[], cwd = app) {
  let stdout = '';
  let stderr = '';
  const run = Bun.spawn(args, {
    cwd,
    detached: true,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, CI: '1' },
  });
  const custody = ownBunProcess(run, {
    label: `Page stories command ${args[0] ?? 'without argv'}`,
    onOutput: (chunk, stream) => {
      if (stream === 'stdout') stdout += Buffer.from(chunk).toString();
      else stderr += Buffer.from(chunk).toString();
    },
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await withCleanup(async () => {
      const code = await Promise.race([
        run.exited,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Page stories command timed out: ${args[0] ?? 'without argv'}`)),
            1_700_000,
          );
        }),
      ]);
      await custody.close();
      await custody.outputSettled;
      return { code, output: `${stdout}\n${stderr}` };
    }, [
      {
        label: `Page stories command group ${args[0] ?? 'without argv'}`,
        run: () => custody.close(),
        timeoutMs: 7000,
      },
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// Copied from session.test.ts: reserve a port and keep the server in its own process group.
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

async function storybook(review = false) {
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
      ...(review ? { STORYBOOK_REVIEW: '1', CACHE_DIR: join(temporary, 'review-cache') } : {}),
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

function storyUrl(origin: string, storyId: string, locale: string) {
  return `${origin}/iframe.html?id=${storyId}&viewMode=story&globals=locale:${locale};a11y.manual:!true`;
}

function pageNameFor(entry: StoryIndexEntry): string {
  if (Object.values(emptySearchStories).includes(entry.id)) return 'search-empty';
  const file = basename(entry.importPath, '.stories.tsx');
  if (file === 'home-feed') return 'home';
  if (file === 'thread-page') return 'thread';
  if (file === 'search-rating') return 'search';
  return file;
}

function isRepresentative(entry: StoryIndexEntry, page: string, visitor: string): boolean {
  if (entry.type !== 'story') return false;
  const id = pageStories[page]?.[visitor];
  if (page === 'home') {
    const title = visitor === 'Signed In' ? 'Member, one in-progress title' : 'Signed out';
    return entry.id === id && entry.name === title;
  }
  return id ? entry.id === id : pageNameFor(entry) === page && entry.name === visitor;
}

function representative(entries: StoryIndexEntry[], page: string, visitor: string) {
  return entries.find((entry) => isRepresentative(entry, page, visitor));
}

async function visibleTextNodes(page: Page, selector?: string): Promise<string[]> {
  return page.evaluate((rootSelector) => {
    const roots = rootSelector ? [...document.querySelectorAll(rootSelector)] : [document.body];
    const result: string[] = [];
    for (const root of roots) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.nodeValue ?? '';
        const element = node.parentElement;
        if (!text.trim() || !element || element.getClientRects().length === 0) continue;
        let visible = true;
        for (let current: HTMLElement | null = element; current; current = current.parentElement) {
          const style = window.getComputedStyle(current);
          if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) {
            visible = false;
            break;
          }
        }
        if (visible) result.push(text);
      }
    }
    return result;
  }, selector);
}

async function englishTextHits(page: Page, story: string, locale: string, own: Record<string, unknown>) {
  const [english, definitions] = await Promise.all([englishMessages, definitionsRelease]);
  const candidates = new Set<string>();
  for (const [key, value] of Object.entries(english))
    if (typeof value === 'string' && own[key] !== value) candidates.add(value);
  for (const type of Object.values(definitions.release.types))
    if (type.labels?.en && type.labels[locale] !== type.labels.en) candidates.add(type.labels.en);
  return (await visibleTextNodes(page)).filter(
    (text) =>
      candidates.has(text) &&
      !englishTextExceptions.some(
        (exception) => exception.story === story && exception.locale === locale && exception.text === text,
      ),
  );
}

async function expectEmptySearch(page: Page, story: string, own: Record<string, string>) {
  const { query } = await Bun.file(join(recorded, 'search-empty.json')).json();
  const dialog = page.getByRole('dialog', { name: own.search_label, exact: true });
  const results = dialog.getByRole('region', { name: own.search_results, exact: true });
  expect(await dialog.getByRole('combobox', { name: own.search_label, exact: true }).inputValue()).toBe(query);
  await results.getByRole('status').getByRole('heading', { name: own.search_no_results, exact: true }).waitFor();
  const recovery = results.getByRole('link', { name: own.search_empty_book_family, exact: true });
  expect(await recovery.count()).toBe(story === emptySearchStories['Signed In'] ? 1 : 0);
}

async function expectHomeCardsWithoutTypeLines(page: Page, story: string, locale: string) {
  expect(
    await page.locator('[data-slot="cover-card-secondary"]').count(),
    `${story} ${locale}: home type rows and Continue cards have no type line under the title`,
  ).toBe(0);
  if (locale === 'zh-Hans') {
    const cardTexts = await visibleTextNodes(page, '[data-slot="cover-card"]');
    expect(
      cardTexts.filter((text) => englishHomeTypeNames.has(text)),
      `${story} ${locale}: home cards do not show English type names`,
    ).toEqual([]);
  }
}

async function openStory(name: string, visitor: string, locale: string) {
  const origin = await sharedStorybook();
  const index = (await (await fetch(`${origin}/index.json`)).json()) as { entries: Record<string, StoryIndexEntry> };
  const entry = representative(Object.values(index.entries), name, visitor);
  if (!entry) throw new Error(`Missing ${name} story for ${visitor}.`);
  const context = await (
    await sharedBrowser()
  ).newContext({
    viewport: { width: 1280, height: 860 },
    reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    await watchStoryReports(page);
    const open = await installPageStory(page);
    await open(storyUrl(origin, entry.id, locale));
    await page.getByRole('main').waitFor();
    return { context, page };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function watchStoryReports(page: Page) {
  await page.addInitScript(() => {
    const finished: { storyId?: string; reporters?: { type?: string }[] }[] = [];
    const target = window as Window & {
      __rezicsStoryFinishes?: typeof finished;
      __STORYBOOK_ADDONS_CHANNEL__?: {
        on?: (event: string, listener: (payload: (typeof finished)[number]) => void) => void;
      };
    };
    target.__rezicsStoryFinishes = finished;
    let attached: typeof target.__STORYBOOK_ADDONS_CHANNEL__;
    const attach = () => {
      const channel = target.__STORYBOOK_ADDONS_CHANNEL__;
      if (!channel) return false;
      if (channel !== attached) {
        attached = channel;
        channel.on?.('storyFinished', (payload) => finished.push(payload));
      }
      return true;
    };
    const interval = window.setInterval(() => {
      if (attach()) window.clearInterval(interval);
    }, 0);
    if (attach()) window.clearInterval(interval);
  });
}

async function finishedStory(page: Page, storyId: string) {
  await page.waitForFunction(
    (id) =>
      (window as Window & { __rezicsStoryFinishes?: { storyId?: string }[] }).__rezicsStoryFinishes?.some(
        (finish) => finish.storyId === id,
      ),
    storyId,
  );
  return page.evaluate((id) => {
    const finished = (
      window as Window & { __rezicsStoryFinishes?: { storyId?: string; reporters?: { type?: string }[] }[] }
    ).__rezicsStoryFinishes;
    return finished?.find((finish) => finish.storyId === id);
  }, storyId);
}

// Follow local imports, so shared replay helpers may own the recordings instead of each story importing JSON directly.
function dependencies(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  if (file.endsWith('.json')) return seen;
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.[^'"]+)['"]/g)) {
    const path = resolve(dirname(file), match[1]!);
    const target = [path, `${path}.ts`, `${path}.tsx`, join(path, 'index.ts'), join(path, 'index.tsx')].find(
      (candidate) => existsSync(candidate) && /\.(?:tsx?|json)$/.test(candidate),
    );
    if (target) dependencies(target, seen);
  }
  return seen;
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
        if (storybookCustody && !storybookCustody.settled) {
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

test(
  'Web Storybook serves leaf translations for Books and Auth previews',
  async () => {
    const origin = await sharedStorybook();
    const index = (await (await fetch(`${origin}/index.json`)).json()) as { entries: Record<string, StoryIndexEntry> };
    expect(index.entries['zones-books--home']?.type).toBe('story');
    for (const [path, message, component] of [
      ['/src/zones/previews/sample-page.tsx', 'zone_navigation', 'SampleFrame'],
      [`/@fs${root}/apps/auth/src/password-input.tsx`, 'auth_security_show_password', 'PasswordInput'],
    ] as const) {
      const response = await fetch(origin + path, { signal: AbortSignal.timeout(30_000) });
      expect(response.status, path).toBe(200);
      const source = await response.text();
      expect(source).toContain(`/paraglide/messages/${message}.js`);
      expect(source).not.toMatch(/from\s+["'][^"']*\/paraglide\/messages\.js["']/);
      expect(source).toContain(`${component}.__docgenInfo`);
    }
  },
  timeout,
);

test(
  'two Studio previews keep their own menu language without changing the site preference',
  async () => {
    const origin = await sharedStorybook();
    const context = await (
      await sharedBrowser()
    ).newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    });
    try {
      await context.addCookies([{ name: 'rezics_locale', value: 'fr', url: origin }]);
      const zh = await context.newPage();
      const en = await context.newPage();
      const id = 'pages-studio-entry--overview';
      await (
        await installPageStory(zh)
      )(storyUrl(origin, id, 'zh-Hant'));
      await (
        await installPageStory(en)
      )(storyUrl(origin, id, 'en'));
      for (const [page, locale, overview, drafts] of [
        [zh, 'zh-Hant', '總覽', '草稿'],
        [en, 'en', 'Overview', 'Drafts'],
      ] as const) {
        await page.bringToFront();
        await page.getByRole('button', { name: `Studio · ${overview}`, exact: true }).click();
        const nav = page.getByRole('dialog').getByRole('region', { name: 'Studio', exact: true });
        const destination = nav.getByRole('link', { name: drafts, exact: true });
        expect(await destination.getAttribute('href')).toContain(`/${locale}/studio?section=drafts`);
        await destination.click();
        await page.getByRole('heading', { level: 1, name: drafts, exact: true }).waitFor();
        await page.getByRole('button', { name: `Studio · ${drafts}`, exact: true }).waitFor();
      }
      const cookies = await context.cookies(origin);
      expect(cookies.find(({ name }) => name === 'rezics_locale')?.value).toBe('fr');
    } finally {
      await context.close();
    }
  },
  timeout,
);

test(
  'the signed-in Dream of the Red Chamber Storybook preview renders',
  async () => {
    const { origin, custody } = await storybook(true);
    await withCleanup(async () => {
      const page = await (await sharedBrowser()).newPage();
      try {
        await page.goto(storyUrl(origin, 'pages-library-books--rich-member', 'en'), { waitUntil: 'commit' });
        const heading = page.getByRole('heading', { level: 1, name: 'Dream of the Red Chamber', exact: true });
        const previewError = page.locator('body.sb-show-errordisplay .sb-errordisplay');
        await heading.or(previewError).first().waitFor({ state: 'visible', timeout: 120_000 });
        expect(await previewError.allTextContents()).toEqual([]);
        expect(await heading.isVisible()).toBe(true);
      } finally {
        await page.close();
      }
    }, [{ label: 'Page stories review Storybook', run: () => custody.close(), timeoutMs: 7000 }]);
  },
  timeout,
);

test(
  'ordinary supported internal page links and search navigation stay in the actual PageStory memory router',
  async () => {
    const origin = await sharedStorybook();
    const index = (await (await fetch(`${origin}/index.json`)).json()) as { entries: Record<string, StoryIndexEntry> };
    const collectionsId = 'pages-library-collections--selector-open';
    const searchId = 'pages-discovery-search--mixed-cards';
    for (const id of [collectionsId, searchId]) expect(index.entries[id]?.type, id).toBe('story');
    const collection = await Bun.file(join(recorded, 'library-collection.json')).json();
    const listed = await Bun.file(join(recorded, 'library-collections.json')).json();
    for (const [locale, width] of [
      ['en', 1280],
      ['zh-Hant', 390],
    ] as const) {
      const own = (await Bun.file(join(app, `messages/${locale}.json`)).json()) as Record<string, string>;
      const context = await (
        await sharedBrowser()
      ).newContext({ viewport: { width, height: 860 }, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        const navigate = await installPageStory(page);
        const current = () =>
          page.evaluate(
            () =>
              (
                globalThis as typeof globalThis & {
                  __rezicsStoryContext?: { visitor: string; url: string };
                }
              ).__rezicsStoryContext,
          );
        const open = (id: string) => navigate(storyUrl(origin, id, locale));
        const waitForRoute = (url: string) =>
          page.waitForFunction(
            (expected) =>
              (globalThis as typeof globalThis & { __rezicsStoryContext?: { url: string } }).__rezicsStoryContext
                ?.url === expected,
            url,
          );
        await open(collectionsId);
        const frameUrl = page.url();
        const selector = page.getByRole('dialog', { name: own.library_nav_selector, exact: true }).getByRole('link', {
          name: collection.collection.title,
          exact: true,
        });
        await selector.waitFor();
        const href = await selector.getAttribute('href');
        expect(href).toBe(`/${locale}/collections/${collection.collection.id}`);
        await selector.click();
        await page.getByRole('heading', { level: 1, name: collection.collection.title, exact: true }).waitFor();
        expect(await current()).toEqual({ visitor: 'Signed In', url: href });
        expect(await page.getByRole('main').count()).toBe(1);
        expect(page.url()).toBe(frameUrl);
        await page.evaluate(() => history.back());
        await waitForRoute(`/${locale}/library`);
        const library = page.getByRole('heading', { level: 1, name: own.library_heading, exact: true });
        await library.waitFor();
        expect(page.url()).toBe(frameUrl);
        await page.evaluate(() => history.forward());
        await page.getByRole('heading', { level: 1, name: collection.collection.title, exact: true }).waitFor();
        expect(await current()).toEqual({ visitor: 'Signed In', url: href });

        // The list also names a private Collection with no detail recording. Keep its exact URL and real denial.
        await page.evaluate(() => history.back());
        await waitForRoute(`/${locale}/library`);
        await library.waitFor();
        const unavailable = listed.collections[0];
        if (width === 390)
          await page
            .getByRole('button', {
              name: `${own.library_nav_tracked_entries} ${own.library_nav_selector}`,
              exact: true,
            })
            .click();
        const shortcuts =
          width === 390
            ? page.getByRole('dialog', { name: own.library_nav_selector, exact: true })
            : page.locator('[data-library-navigation]');
        await shortcuts.getByRole('link', { name: unavailable.title, exact: true }).click();
        await waitForRoute(`/${locale}/collections/${unavailable.id}`);
        await page
          .getByRole('note')
          .filter({ hasText: `/${locale}/collections/${unavailable.id}` })
          .waitFor();
        expect(await page.getByRole('heading', { level: 1, name: unavailable.title, exact: true }).count()).toBe(0);
        expect(await current()).toEqual({ visitor: 'Signed In', url: `/${locale}/collections/${unavailable.id}` });
        expect(page.url()).toBe(frameUrl);

        await open(searchId);
        const searchFrameUrl = page.url();
        const query = page.getByRole('combobox', { name: own.search_label, exact: true });
        await query.fill('Mira');
        await query.press('Enter');
        const relevance = `/${locale}#search?q=Mira`;
        const rating = `/${locale}#search?sort=rating&q=Mira`;
        const results = page.locator('[data-search-overlay-results]');
        const sort = results.getByRole('combobox', { name: own.search_sort_label, exact: true });
        const apply = results.getByRole('button', { name: own.search_sort_submit_button, exact: true });
        const checkResults = async (url: string, value: string) => {
          await waitForRoute(url);
          await results.getByRole('heading', { name: 'Mira Reading Room', exact: true }).waitFor();
          expect(await current()).toEqual({ visitor: 'Signed Out', url });
          expect(await sort.inputValue()).toBe(value);
          expect(await results.locator('[data-slot="discovery-results"] > li').count()).toBe(4);
          expect(await page.getByRole('main').count()).toBe(1);
          expect(page.url()).toBe(searchFrameUrl);
        };
        await checkResults(relevance, '');
        await sort.selectOption('rating');
        expect((await current())?.url).toBe(relevance);
        await apply.click();
        await checkResults(rating, 'rating');

        await sort.selectOption('');
        expect((await current())?.url).toBe(rating);
        await sort.evaluate((select) => {
          if (!(select instanceof HTMLSelectElement) || !select.form) throw new Error('Search order requires a form');
          select.form.requestSubmit();
        });
        await checkResults(relevance, '');
        await sort.selectOption('rating');
        await apply.click();
        await checkResults(rating, 'rating');

        // Observe cancellation after the preview listener, then cancel native behavior in the test itself.
        const native = await page.evaluate((path) => {
          const cases = [
            { href: `https://example.com${path}` },
            { href: path, download: '' },
            { href: path, target: '_blank' },
            { href: path, ctrlKey: true },
            { href: path, metaKey: true },
            { href: path, shiftKey: true },
            { href: path, altKey: true },
            { href: path, button: 1 },
            { href: '/iframe.html' },
            { href: '/en/cards/00000000-0000-4000-8000-000000000000' },
          ];
          return cases.map((item) => {
            const anchor = document.createElement('a');
            anchor.href = item.href;
            if ('download' in item) anchor.setAttribute('download', item.download!);
            if ('target' in item) anchor.target = item.target!;
            document.body.append(anchor);
            let intercepted = false;
            document.addEventListener(
              'click',
              (event) => {
                intercepted = event.defaultPrevented;
                event.preventDefault();
              },
              { once: true },
            );
            anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...item }));
            anchor.remove();
            return intercepted;
          });
        }, `/${locale}/search?q=Mira`);
        expect(native).toEqual(Array(10).fill(false));
        expect(await current()).toEqual({ visitor: 'Signed Out', url: rating });
      } finally {
        await context.close();
      }
    }
  },
  timeout,
);

test(
  'every page story renders from recorded kernel responses and passes as an accessible browser test',
  async () => {
    const report = join(temporary, 'stories.json');
    // An absent Storybook is an empty story suite, not a missing-config or missing-command failure.
    const fallback = join(temporary, 'empty.config.ts');
    writeFileSync(fallback, `export default { test: { include: ['src/**/*.stories.tsx'], passWithNoTests: true } };\n`);
    const config = existsSync(join(app, 'vitest.config.ts')) ? join(app, 'vitest.config.ts') : fallback;
    const run = await command([
      executable('vitest'),
      'run',
      '--config',
      config,
      '--reporter=json',
      `--outputFile=${report}`,
    ]);
    if (!existsSync(report)) throw new Error(`vitest did not write a JSON report:\n${run.output}`);
    const result = JSON.parse(readFileSync(report, 'utf8')) as {
      testResults: { name: string; assertionResults: { title: string; status: string }[] }[];
    };
    const main = readFileSync(join(app, '.storybook/main.ts'), 'utf8');
    for (const feature of ['@storybook/react-vite', '@storybook/addon-vitest', '@storybook/addon-a11y'])
      expect(main).toContain(feature);
    expect(readFileSync(config, 'utf8')).toContain('storybookTest');
    expect(readFileSync(config, 'utf8')).toContain('browser');
    const preview = ['preview.ts', 'preview.tsx'].map((name) => join(app, '.storybook', name)).find(existsSync);
    expect(preview, 'the preview exposes the locale toolbar to every story').toBeDefined();
    const previewSource = readFileSync(preview!, 'utf8');
    for (const feature of ['globalTypes', 'locale', 'toolbar', ...locales]) expect(previewSource).toContain(feature);

    const origin = await sharedStorybook();
    const index = (await (await fetch(`${origin}/index.json`)).json()) as { entries: Record<string, StoryIndexEntry> };
    const entries = Object.values(index.entries).filter((entry) => entry.type === 'story');
    for (const name of pages)
      for (const visitor of visitors) {
        const entry = representative(entries, name, visitor);
        if (!entry) throw new Error(`${name}: ${visitor} has no canonical page story`);
        const passed = result.testResults
          .filter((file) => resolve(app, file.name) === resolve(app, entry.importPath))
          .flatMap((file) => file.assertionResults)
          .filter((assertion) => assertion.title === entry.name && assertion.status === 'passed');
        expect(passed.length, `${name}: ${visitor} must pass in the browser`).toBeGreaterThan(0);
      }
    const browser = await sharedBrowser();
    const a11yFailures: string[] = [];
    for (const entry of entries) {
      const name = pageNameFor(entry);
      const imports = dependencies(resolve(app, entry.importPath));
      expect([...imports].some((file) => file.startsWith(`${recorded}/`) && file.endsWith('.json'))).toBe(true);
      // The locales are separate pages with separate axe runs, so they check side by side.
      await Promise.all(
        locales.map(async (locale) => {
          const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
          try {
            const page = await context.newPage();
            const external: string[] = [];
            await page.route('**/*', async (route) => {
              const url = new URL(route.request().url());
              if (url.origin === origin || !['http:', 'https:'].includes(url.protocol)) return route.continue();
              external.push(url.href);
              await route.abort();
            });
            // The a11y addon runs axe after every story unless its manual global is set; two runs in one page collide, so
            // this page is checked by AxeBuilder alone.
            const open = await installPageStory(page);
            await open(storyUrl(origin, entry.id, locale));
            // Browser steps copied from shell.test.ts; every page includes the real shell landmarks.
            const main = page.getByRole('main');
            await main.waitFor();
            expect(await main.count()).toBe(1);
            // Secondary navigation is allowed when every navigation landmark has a name.
            expect(await page.getByRole('navigation', { name: /\S/ }).count()).toBe(
              await page.getByRole('navigation').count(),
            );
            expect(await page.evaluate(() => document.documentElement.lang)).toBe(locale);
            const own = await Bun.file(join(app, 'messages', `${locale}.json`)).json();
            if (name === 'home') await expectHomeCardsWithoutTypeLines(page, entry.id, locale);
            if (name === 'search-empty') await expectEmptySearch(page, entry.id, own);
            expect(await page.getByRole('navigation', { name: own.shell_navigation, exact: true }).count()).toBe(1);
            const heading = main.getByRole('heading', { level: 1 }).first();
            await heading.waitFor();
            const headingText = (await heading.textContent())?.trim();
            if (!/(missing|error)/i.test(name))
              for (const key of ['not_found_heading', 'error_heading', 'platform_closed_heading'])
                expect(headingText, `${name} does not show ${key} in ${locale}`).not.toBe(own[key]);
            const visitor = visitors.find((candidate) => isRepresentative(entry, name, candidate));
            if (visitor === 'Signed Out')
              expect(
                await page.getByRole('banner').getByRole('link', { name: own.account_sign_in, exact: true }).count(),
              ).toBe(1);
            if (visitor === 'Signed In') {
              expect(await page.getByRole('link', { name: own.account_sign_in, exact: true }).count()).toBe(0);
              const account = page.getByRole('button', { name: own.account_menu, exact: true });
              const menu = page.getByRole('group', { name: own.account_menu, exact: true });
              if (!(await menu.isVisible())) await account.click();
              await menu.waitFor();
              expect(await menu.getByRole('button', { name: own.account_sign_out, exact: true }).count()).toBe(1);
            }
            if (name === 'home' || name === 'missing-subject')
              expect(headingText).toBe(name === 'home' ? own.nav_home : own.not_found_heading);
            if (name === 'subject') {
              const recording = await Bun.file(join(recorded, 'subject.json')).json();
              expect(headingText).toBe(recording.subject.labels[locale] ?? recording.subject.labels.en);
            }
            if (locale !== 'en') {
              const hits = await englishTextHits(page, entry.id, locale, own);
              expect(
                hits.map((text) => `${entry.id}, ${locale}, ${text}`),
                'non-English page stories contain no English message or type label text nodes',
              ).toEqual([]);
            }
            const a11y = await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
              .analyze();
            a11yFailures.push(...a11y.violations.map((violation) => `${entry.id} ${locale}: ${violation.id}`));
            expect(external, 'stories replay recordings without contacting Auth or a live kernel').toEqual([]);
          } finally {
            await context.close();
          }
        }),
      );
    }
    expect(a11yFailures).toEqual([]);
    expect(run.code, run.output).toBe(0);
  },
  timeout,
);

test(
  'every non-English page story contains no untranslated message or type-name text',
  async () => {
    const origin = await sharedStorybook();
    const index = (await (await fetch(`${origin}/index.json`)).json()) as { entries: Record<string, StoryIndexEntry> };
    const entries = Object.values(index.entries).filter(
      (entry) => entry.type === 'story' && pages.includes(pageNameFor(entry)),
    );
    const checked = new Set<string>();
    for (const pageName of pages)
      for (const visitor of visitors) {
        const entry = representative(entries, pageName, visitor);
        expect(entry, `${pageName}: ${visitor} page story exists`).toBeDefined();
        checked.add(entry!.id);
      }
    expect(checked.size, 'language checks include every page story').toBe(pages.length * visitors.length);

    const allHits: string[] = [];
    for (const entry of entries) {
      const pageName = pageNameFor(entry);
      const localeHits = await Promise.all(
        locales
          .filter((locale) => locale !== 'en')
          .map(async (locale) => {
            const context = await (
              await sharedBrowser()
            ).newContext({
              viewport: { width: 1280, height: 860 },
              reducedMotion: 'reduce',
            });
            const page = await context.newPage();
            await page.route('**/*', async (route) => {
              const url = new URL(route.request().url());
              if (url.origin === origin || !['http:', 'https:'].includes(url.protocol)) return route.continue();
              await route.abort();
            });
            try {
              const open = await installPageStory(page);
              await open(storyUrl(origin, entry.id, locale));
              const main = page.getByRole('main');
              await main.waitFor();
              expect(await page.evaluate(() => document.documentElement.lang)).toBe(locale);
              const own = await Bun.file(join(app, 'messages', `${locale}.json`)).json();
              const hits = await englishTextHits(page, entry.id, locale, own);
              if (pageName === 'home') await expectHomeCardsWithoutTypeLines(page, entry.id, locale);
              if (pageName === 'search-empty') await expectEmptySearch(page, entry.id, own);
              return hits.map((text) => `${entry.id}, ${locale}, ${text}`);
            } finally {
              await context.close();
            }
          }),
      );
      allHits.push(...localeHits.flat());
    }
    expect(allHits, 'non-English page stories contain no untranslated message or type-name text').toEqual([]);
  },
  timeout,
);

test(
  'page story iframes disable Storybook accessibility reports before the browser axe check',
  async () => {
    const { context, page } = await openStory('home', 'Signed In', 'en');
    try {
      const storyUrl = new URL(page.url());
      expect(storyUrl.searchParams.get('globals')).toBe('locale:en;a11y.manual:!true');
      const id = storyUrl.searchParams.get('id');
      if (id !== 'pages-discovery-home--signed-in') throw new Error(`Unexpected accessibility preview: ${id}`);
      const finished = await finishedStory(page, id);
      expect(finished?.reporters?.filter((report) => report.type === 'a11y')).toEqual([]);
      const a11y = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      expect(a11y.violations.map((violation) => violation.id)).toEqual([]);
    } finally {
      await context.close();
    }
  },
  timeout,
);

test(
  'the thread story renders the thread route for signed-in and signed-out visitors in English and Traditional Chinese',
  async () => {
    for (const locale of ['en', 'zh-Hant']) {
      const own = await Bun.file(join(app, 'messages', `${locale}.json`)).json();
      const signedIn = await openStory('thread', 'Signed In', locale);
      try {
        const main = signedIn.page.getByRole('main');
        await main.getByRole('textbox', { name: own.thread_reply_label, exact: true }).waitFor();
        expect(await main.getByRole('button', { name: own.thread_write_send, exact: true }).count()).toBe(1);
        expect(await main.getByRole('link', { name: own.account_sign_in, exact: true }).count()).toBe(0);
      } finally {
        await signedIn.context.close();
      }

      const signedOut = await openStory('thread', 'Signed Out', locale);
      try {
        const main = signedOut.page.getByRole('main');
        expect(await main.getByRole('link', { name: own.threads_sign_in_to_reply, exact: true }).count()).toBe(1);
        expect(await main.getByRole('textbox', { name: own.thread_reply_label, exact: true }).count()).toBe(0);
        expect(await main.getByRole('button', { name: own.thread_write_send, exact: true }).count()).toBe(0);
      } finally {
        await signedOut.context.close();
      }
    }
  },
  timeout,
);

test(
  'the offer page and the order page have stories from recorded responses: paid, pending and failed orders, a long CJK title and a missing cover',
  async () => {
    const read = (name: string) => Bun.file(join(recorded, `${name}.json`)).json();
    const offer = await read('offer');
    const cjk = await read('offer-cjk');
    const delisted = await read('offer-delisted');
    const orders = {
      Paid: await read('order-paid'),
      Pending: await read('order-pending'),
      Failed: await read('order-failed'),
    };
    expect(orders.Paid.order.settlement).toBe('paid');
    expect(orders.Pending.order.settlement).toBe('pending');
    expect(orders.Failed.order.settlement).toBe('failed');
    expect(cjk.offer.title, 'the long title is CJK text').toMatch(/\p{Script=Han}/u);
    expect([...cjk.offer.title].length).toBeGreaterThanOrEqual(30);
    expect(delisted.offer.state).toBe('delisted');
    for (const recording of [offer, cjk, delisted])
      expect(Object.keys(recording.offer), 'the kernel offer carries no cover').not.toContain('cover');

    const price = (locale: string, recording: typeof offer) => {
      const currency = recording.offer.currency.toUpperCase();
      const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits!;
      return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(
        recording.offer.unitAmountMinor / 10 ** digits,
      );
    };
    for (const locale of ['en', 'zh-Hans']) {
      const own = await Bun.file(join(app, 'messages', `${locale}.json`)).json();
      for (const [name, recording] of [
        ['Signed In', offer],
        ['Signed Out', offer],
        ['Long CJK Title', cjk],
      ] as const) {
        const opened = await openStory('offer', name, locale);
        try {
          const main = opened.page.getByRole('main');
          const subject = await Bun.file(join(recorded, 'subject.json')).json();
          const labels = subject.subject.labels as Record<string, string>;
          expect((await main.getByRole('heading', { level: 1 }).textContent())?.trim()).toBe(
            labels[locale] ?? labels.en,
          );
          await main.getByText(price(locale, recording), { exact: true }).waitFor();
          expect(await main.getByRole('button', { name: own.offer_buy, exact: true }).isEnabled()).toBe(true);
          expect(await main.locator('img').count(), 'a missing cover leaves no broken image').toBe(0);
        } finally {
          await opened.context.close();
        }
      }
      const unavailable = await openStory('offer', 'Delisted', locale);
      try {
        const main = unavailable.page.getByRole('main');
        await main.getByText(own.offer_unavailable, { exact: true }).waitFor();
        expect(await main.getByRole('button', { name: own.offer_buy, exact: true }).isDisabled()).toBe(true);
      } finally {
        await unavailable.context.close();
      }
      for (const [name, key] of [
        ['Paid', 'order_paid'],
        ['Pending', 'order_pending'],
        ['Failed', 'order_failed'],
      ] as const) {
        const opened = await openStory('order', name, locale);
        try {
          const main = opened.page.getByRole('main');
          expect((await main.getByRole('heading', { level: 1 }).textContent())?.trim()).toBe(own[key]);
        } finally {
          await opened.context.close();
        }
      }
      const canceled = await openStory('order', 'Canceled', locale);
      try {
        const main = canceled.page.getByRole('main');
        await main.getByText(own.order_canceled, { exact: true }).waitFor();
        expect(await main.getByRole('link', { name: own.order_back, exact: true }).count()).toBe(1);
      } finally {
        await canceled.context.close();
      }
    }
  },
  timeout,
);

test(
  'the post editor has stories for a new thread, a reply and an edit of an existing post, from recorded responses',
  async () => {
    const owned = await Bun.file(join(recorded, 'thread-owned-posts.json')).json();
    const text = JSON.stringify(owned.posts[0].body);
    const phrase: string = /"text":"([^"]+)"/.exec(text)![1]!;
    for (const locale of ['en', 'zh-Hant']) {
      const own = await Bun.file(join(app, 'messages', `${locale}.json`)).json();
      const created = await openStory('composer', 'New Thread', locale);
      try {
        const main = created.page.getByRole('main');
        await main.getByRole('textbox', { name: own.thread_title_label, exact: true }).waitFor();
        await main.getByRole('textbox', { name: own.thread_new_body_label, exact: true }).waitFor();
        expect(await main.getByRole('button', { name: own.thread_write_send, exact: true }).isDisabled()).toBe(true);
      } finally {
        await created.context.close();
      }

      const reply = await openStory('composer', 'Reply', locale);
      try {
        const main = reply.page.getByRole('main');
        await main.getByRole('textbox', { name: own.thread_reply_label, exact: true }).waitFor();
        expect(await main.getByRole('textbox', { name: own.thread_title_label, exact: true }).count()).toBe(0);
        await main.getByRole('button', { name: own.thread_write_send, exact: true }).waitFor();
        expect(await main.getByRole('button', { name: own.thread_edit_save, exact: true }).count()).toBe(0);
      } finally {
        await reply.context.close();
      }

      const edit = await openStory('composer', 'Edit', locale);
      try {
        const main = edit.page.getByRole('main');
        await main.getByRole('button', { name: own.thread_edit_save, exact: true }).waitFor();
        await main.getByRole('button', { name: own.thread_edit_cancel, exact: true }).waitFor();
        await main.getByText(phrase, { exact: false }).first().waitFor();
      } finally {
        await edit.context.close();
      }
    }
  },
  timeout,
);

test(
  'the subject story shows its description, its statements with linked values, and its editions',
  async () => {
    const recording = await Bun.file(join(recorded, 'subject.json')).json();
    const page = await Bun.file(join(recorded, 'subject-page.json')).json();
    const statements = recording.subject.statements;
    const description: string | undefined = recording.subject.descriptions.en;
    const author: string | undefined = recording.related[statements['schema:author']?.[0]?.value.content]?.labels.en;
    const published = statements['schema:datePublished']?.[0]?.value.content;
    const edition: string | undefined = Object.values<{ body: { links?: { label?: string }[] } }>(page.reads).find(
      (read) => read.body.links,
    )?.body.links?.[0]?.label;
    expect(description, 'the recorded subject has an English description').toBeTruthy();
    expect(Object.keys(recording.subject.descriptions)).toEqual(expect.arrayContaining(['en', 'ja']));
    expect(author, 'the recorded subject has a linked author').toBeTruthy();
    expect(published, 'the recorded subject has a publication date').toBeTruthy();
    expect(edition, 'the recorded page lists an edition').toBeTruthy();
    const date = new Intl.DateTimeFormat('en', {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date(published.time.replace(/^\+/, '').replace('T00:00:00Z', 'T00:00:00.000Z')));

    const opened = await openStory('subject', 'Signed Out', 'en');
    try {
      const main = opened.page.getByRole('main');
      const summary = statements['schema:abstract'][0].value.content.document;
      await main.getByText(documentText(summary), { exact: true }).first().waitFor({ state: 'visible' });
      await main.getByRole('link', { name: author!, exact: true }).first().waitFor({ state: 'visible' });
      await main.getByText(date, { exact: true }).first().waitFor({ state: 'visible' });
      await main.getByRole('link', { name: edition!, exact: true }).first().waitFor({ state: 'visible' });
    } finally {
      await opened.context.close();
    }
  },
  timeout,
);
