import { afterAll, expect, test } from 'bun:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { basename, join } from 'node:path';
import { loadCsf } from 'storybook/internal/csf-tools';
import { installPageStory } from './support/page-story.ts';
import { chromium, type Browser, type Page } from 'playwright';
import { cleanupAll, ownNodeProcess, type ProcessCustody } from './support/server-custody.ts';

const app = join(import.meta.dir, '..');
const root = join(app, '../..');
const recorded = join(app, 'src/kernel/recorded');
const locales = ['en', 'ja'];
const timeout = 900_000;
let child: ChildProcess | undefined;
let storybookCustody: ProcessCustody | undefined;
let browser: Browser | undefined;
let serverPromise: Promise<string> | undefined;

type Messages = Record<string, string>;
type Recording = Record<string, any>;
type Library = Record<string, Recording>;
type LibraryPage = {
  /** Route key in pagePaths. */
  story: string;
  file: string;
  owner: string;
  catalogue?: string;
  /** The route file the story enters and the id it declares. */
  route: { file: string; id: string };
  heading: (own: Messages, library: Library) => string;
  /** Texts of seeded items; the page shows the first one. */
  items: (library: Library) => string[];
};

const pages: LibraryPage[] = [
  {
    story: 'library-entries',
    file: 'library/shelf/library-entries.stories.tsx',
    owner: 'SignedIn',
    route: { file: 'library/index.tsx', id: '/library/' },
    heading: (own) => own.library_heading!,
    items: (library) => library['library-entries']!.libraryEntries.map((entry: Recording) => entry.subject.label.value),
  },
  {
    story: 'library-collections',
    file: 'library/collections/library-collections.stories.tsx',
    owner: 'ManyCollections',
    route: { file: 'library/collections.tsx', id: '/library/collections' },
    heading: (own) => own.library_collections_heading!,
    items: (library) => library['library-collections']!.collections.map((collection: Recording) => collection.title),
  },
  {
    story: 'library-copies',
    file: 'library-copies.stories.tsx',
    owner: 'ManyCopies',
    route: { file: 'library/copies.tsx', id: '/library/copies' },
    heading: (own) => own.library_copy_heading!,
    items: (library) => library['library-copies']!.copies.map((copy: Recording) => copy.subject.label),
  },
  {
    story: 'library-following',
    file: 'library-following.stories.tsx',
    owner: 'SignedIn',
    route: { file: 'library/following.tsx', id: '/library/following' },
    heading: (own) => own.library_following_heading!,
    items: (library) => library['library-follows']!.follows.map((follow: Recording) => follow.target.label),
  },
  {
    story: 'library-progress',
    file: 'library-progress.stories.tsx',
    owner: 'SignedIn',
    route: { file: 'library/progress.index.tsx', id: '/library/progress/' },
    heading: (own) => own.library_progress_heading!,
    items: (library) =>
      library['library-progress-sessions']!.progressSessions.map((session: Recording) => session.subject.label),
  },
  {
    story: 'library-progress-session',
    file: 'library-progress-session.stories.tsx',
    owner: 'SignedIn',
    route: { file: 'library/progress.$id.tsx', id: '/library/progress/$id' },
    heading: (own) => own.library_progress_heading!,
    items: (library) => library['library-progress-changes']!.changes.map((change: Recording) => change.intent.locator),
  },
  {
    story: 'library-collection',
    file: 'lists/collections/library-collection.stories.tsx',
    owner: 'SignedIn',
    catalogue: 'Lists/Collections/',
    route: { file: 'collections/$id.tsx', id: '/collections/$id' },
    heading: (_own, library) => library['library-collection']!.collection.title,
    items: (library) =>
      library['library-collection-members']!.members.map((member: Recording) => member.subject.label.value),
  },
  {
    story: 'library-log',
    file: 'library-log.stories.tsx',
    owner: 'SignedIn',
    route: { file: 'logs/$id.tsx', id: '/logs/$id' },
    heading: (own) => own.library_logs_page_heading!,
    items: (library) => [
      library['library-published-log']!.publishedLog.note,
      library['library-published-log']!.publishedLog.subject.label,
    ],
  },
];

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

async function storybook(): Promise<string> {
  const port = await freePort();
  const executable = join(app, 'node_modules/.bin/storybook');
  child = spawn(executable, ['dev', '--ci', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: app,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: '1', STORYBOOK_DISABLE_TELEMETRY: '1' },
  });
  const custody = (storybookCustody = ownNodeProcess(child, { label: 'Library stories Storybook' }));
  const origin = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 150_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`Storybook exited with ${child.exitCode}:\n${custody.diagnostics()}`);
    try {
      if ((await fetch(`${origin}/index.json`, { signal: AbortSignal.timeout(10_000) })).ok) return origin;
    } catch {}
    if (Date.now() > deadline) throw new Error(`Storybook did not serve its index in time:\n${custody.diagnostics()}`);
    await Bun.sleep(500);
  }
}

afterAll(async () => {
  await cleanupAll([
    { label: 'Library stories browser', run: () => browser?.close(), timeoutMs: 5000 },
    { label: 'Library stories Storybook group', run: () => storybookCustody?.close(), timeoutMs: 7000 },
  ]);
});

async function readLibrary(): Promise<Library> {
  const library: Library = {};
  for (const name of new Bun.Glob('library-*.json').scanSync({ cwd: recorded }))
    library[basename(name, '.json')] = await Bun.file(join(recorded, name)).json();
  return library;
}

async function readMessages(locale: string): Promise<Messages> {
  return Bun.file(join(app, 'messages', `${locale}.json`)).json();
}

async function openNamedStory(file: string, exportName: string, locale: string, width: number, catalogue?: string) {
  serverPromise ??= storybook();
  const origin = await serverPromise;
  const fileName = join(app, 'src/stories', file);
  const source = await Bun.file(fileName).text();
  const csf = loadCsf(source, { fileName, makeTitle: (title) => title }).parse();
  const story = csf._stories[exportName];
  if (!story) throw new Error(`Missing story export ${file}#${exportName}.`);
  const index = (await (await fetch(`${origin}/index.json`)).json()) as {
    entries: Record<string, { id: string; importPath: string; type: string; title: string }>;
  };
  const entry = index.entries[story.id];
  if (entry?.type !== 'story' || join(app, entry.importPath) !== fileName)
    throw new Error(`Missing ${file}#${exportName} (${story.id}) in Storybook.`);
  if (catalogue) expect(entry.title.startsWith(catalogue), `${file} is titled under ${catalogue}`).toBe(true);
  browser ??= await chromium.launch();
  const context = await browser.newContext({ viewport: { width, height: 860 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const open = await installPageStory(page);
    const url = `${origin}/iframe.html?id=${entry.id}&viewMode=story&globals=locale:${locale}`;
    await open(url);
    return { context, page, reload: () => open(url, true) };
  } catch (error) {
    await context.close();
    throw error;
  }
}

/** The story renders the page, not an error: its heading and a seeded item are visible. */
async function expectRendered(page: Page, own: Messages, heading: string, item: string) {
  const main = page.getByRole('main');
  const title = main.getByRole('heading', { level: 1 });
  await title.waitFor();
  expect((await title.textContent())?.trim()).toBe(heading);
  await main.getByText(item).first().waitFor({ state: 'visible' });
  const text = (await main.textContent()) ?? '';
  for (const key of ['not_found_heading', 'error_heading', 'platform_closed_heading'])
    expect(text, `${heading} shows no ${key}`).not.toContain(own[key]!);
}

test(
  'every library page has a story that renders its real route with recorded content',
  async () => {
    const library = await readLibrary();
    const paths = await Bun.file(join(app, 'src/stories/page.tsx')).text();
    for (const spec of pages) {
      const route = await Bun.file(join(app, 'src/routes', spec.route.file)).text();
      expect(route, `${spec.route.file} declares ${spec.route.id}`).toContain(`createFileRoute('${spec.route.id}')`);
      const file = Bun.file(join(app, 'src/stories', spec.file));
      expect(await file.exists(), `${spec.story} has a story file`).toBe(true);
      const source = await file.text();
      expect(source, `${spec.story} renders through PageStory`).toContain('<PageStory');
      expect(source, `${spec.story} enters the site through a page path`).toContain('pagePaths');
      expect(paths, `${spec.story} has its path in page.tsx`).toContain(`'${spec.story}'`);
      for (const locale of locales) {
        const own = await readMessages(locale);
        const opened = await openNamedStory(spec.file, spec.owner, locale, 1280, spec.catalogue ?? 'Library/');
        try {
          await expectRendered(opened.page, own, spec.heading(own, library), spec.items(library)[0]!);
          const main = opened.page.getByRole('main');
          if (spec.story === 'library-collection') {
            const hero = main.locator('[data-slot="collection-hero"]');
            expect(await hero.innerText(), 'the owner sees visibility').toContain(own.library_visibility_public!);
            await hero.getByRole('button', { name: own.library_collection_add_items!, exact: true }).waitFor();
          }
          if (spec.story === 'library-log')
            await main.getByRole('button', { name: own.library_logs_delete!, exact: true }).waitFor();
          expect(await opened.page.getByRole('link', { name: own.account_sign_in!, exact: true }).count()).toBe(0);
        } finally {
          await opened.context.close();
        }
      }
    }
  },
  timeout,
);

test(
  'the public collection and published log stories render for a signed-out visitor',
  async () => {
    const library = await readLibrary();
    for (const spec of pages.filter((page) => ['library-collection', 'library-log'].includes(page.story))) {
      for (const locale of locales) {
        const own = await readMessages(locale);
        const opened = await openNamedStory(spec.file, 'SignedOut', locale, 1280, spec.catalogue ?? 'Library/');
        try {
          await expectRendered(opened.page, own, spec.heading(own, library), spec.items(library)[0]!);
          expect(
            await opened.page
              .getByRole('banner')
              .getByRole('link', { name: own.account_sign_in!, exact: true })
              .count(),
          ).toBe(1);
          const main = opened.page.getByRole('main');
          if (spec.story === 'library-collection') {
            const hero = main.locator('[data-slot="collection-hero"]');
            expect(await hero.innerText(), 'the published visibility is public').toContain(
              own.library_visibility_public!,
            );
            expect(
              await hero.getByRole('button', { name: own.library_collection_add_items!, exact: true }).count(),
            ).toBe(0);
            expect(await main.getByRole('radio').count(), 'visitors cannot change visibility').toBe(0);
            await hero.getByRole('button', { name: own.library_collection_actions!, exact: true }).click();
            const menu = opened.page.getByRole('menu');
            await menu.waitFor();
            expect(await menu.getByText(own.library_collection_edit!, { exact: true }).count()).toBe(0);
            await opened.page.keyboard.press('Escape');
            await menu.waitFor({ state: 'hidden' });
          }
          expect(await main.getByRole('button', { name: own.library_logs_delete!, exact: true }).count()).toBe(0);
        } finally {
          await opened.context.close();
        }
      }
    }
  },
  timeout,
);

test(
  'following and subject Library menus use sheets on phone and a dropdown or popover on desktop',
  async () => {
    const locale = await readMessages('en');
    for (const width of [390, 1280]) {
      const following = await openNamedStory('library-following.stories.tsx', 'SignedIn', 'en', width);
      try {
        await following.page
          .getByRole('button', { name: locale.library_follow_more_actions!.replace('{title}', 'Kokoro'), exact: true })
          .click();
        if (width === 390) {
          const sheet = following.page.locator('[data-slot="drawer-content"]');
          await sheet.waitFor({ state: 'visible' });
          await sheet.getByRole('button', { name: locale.library_follow_unfollow! }).waitFor();
        } else {
          const menu = following.page.getByRole('menu');
          await menu.waitFor({ state: 'visible' });
          await menu.getByRole('menuitem', { name: locale.library_follow_unfollow! }).waitFor();
        }
      } finally {
        await following.context.close();
      }

      const subject = await openNamedStory('subject.stories.tsx', 'SignedIn', 'en', width);
      try {
        await subject.page.getByRole('button', { name: locale.library_subject_add_collection! }).click();
        if (width === 390) {
          const sheet = subject.page.locator('[data-slot="drawer-content"]');
          await sheet.waitFor({ state: 'visible' });
          await sheet.getByRole('button', { name: locale.library_subject_load_collections! }).waitFor();
        } else {
          const popover = subject.page.getByRole('dialog', {
            name: locale.library_subject_add_collection!,
            exact: true,
          });
          await popover.waitFor({ state: 'visible' });
          expect(await subject.page.locator('[data-slot="drawer-content"]').count()).toBe(0);
          await popover.getByRole('button', { name: locale.library_subject_load_collections!, exact: true }).waitFor();
        }
      } finally {
        await subject.context.close();
      }
    }
  },
  timeout,
);

test(
  'the following ListRow link covers the row while its menu control keeps its own target',
  async () => {
    const locale = await readMessages('en');
    const opened = await openNamedStory('library-following.stories.tsx', 'SignedIn', 'en', 1280);
    try {
      const link = opened.page.getByRole('main').getByRole('link', { name: 'Kokoro', exact: true });
      const row = link.locator('xpath=ancestor::li[1]');
      expect(await row.getAttribute('data-slot')).toBe('list-row');
      const bounds = await row.boundingBox();
      expect(bounds).not.toBeNull();
      const pageUrl = opened.page.url();
      await opened.page.mouse.click(bounds!.x + 4, bounds!.y + bounds!.height / 2);
      await opened.page
        .getByRole('main')
        .getByRole('heading', { level: 1, name: /Kokoro/ })
        .waitFor();

      await opened.reload();
      const refreshedButton = row.getByRole('button', {
        name: locale.library_follow_more_actions!.replace('{title}', 'Kokoro'),
        exact: true,
      });
      const refreshedBounds = await refreshedButton.boundingBox();
      expect(refreshedBounds).not.toBeNull();
      await opened.page.mouse.click(
        refreshedBounds!.x + refreshedBounds!.width / 2,
        refreshedBounds!.y + refreshedBounds!.height / 2,
      );
      await opened.page.getByRole('menuitem', { name: locale.library_follow_unfollow! }).waitFor();
      expect(opened.page.url()).toBe(pageUrl);
    } finally {
      await opened.context.close();
    }
  },
  timeout,
);

test(
  'empty Collections opens the localized creation form and Back restores the same first action',
  async () => {
    for (const [locale, width] of [
      ['zh-Hant', 390],
      ['en', 1366],
    ] as const) {
      const own = await readMessages(locale);
      const { page, context } = await openNamedStory(
        'library/collections/library-collections.stories.tsx',
        'NoCollections',
        locale,
        width,
      );
      try {
        const main = page.getByRole('main');
        const create = main.getByRole('link', { name: own.library_collection_new!, exact: true });
        await create.waitFor();
        expect(await create.getAttribute('href')).toBe(`/${locale}/collections/new`);
        await create.press('Enter');
        const title = main.getByRole('textbox', { name: own.library_collection_title! });
        await title.waitFor();
        expect(await title.inputValue()).toBe('');
        await page.evaluate(() => history.back());
        await create.waitFor();
        await main.getByRole('heading', { name: own.library_collections_empty!, exact: true }).waitFor();
        expect(await create.count()).toBe(1);
        expect(await main.locator('[data-slot="layout-select"]').count()).toBe(0);
      } finally {
        await context.close();
      }
    }
  },
  timeout,
);

test(
  'native Enter opens and closes the Game review and Anime synopsis with focus on the same summary',
  async () => {
    for (const [file, story, selector, text] of [
      [
        'subjects/games/game-showcase.stories.tsx',
        'Main',
        '[data-slot="native-text-disclosure"]',
        'The route clues are occasionally too easy to miss',
      ],
      [
        'subjects/screen-works/anime-showcase.stories.tsx',
        'Series',
        '[data-slot="summary-disclosure"]',
        'The first season follows a year of departures and reunions',
      ],
    ] as const) {
      for (const [locale, width] of [
        ['zh-Hant', 390],
        ['en', 1366],
      ] as const) {
        const { page, context } = await openNamedStory(file, story, locale, width);
        try {
          const disclosure = page.getByRole('main').locator(selector).filter({ hasText: text });
          const toggle = disclosure.locator('details > summary');
          const passage = disclosure.locator('details').getByText(text, { exact: false });
          await toggle.waitFor();
          expect(await passage.count()).toBe(1);
          expect(await passage.isVisible()).toBe(false);
          await toggle.focus();
          for (const expanded of [true, false]) {
            await page.keyboard.press('Enter');
            await passage.waitFor({ state: expanded ? 'visible' : 'hidden' });
            expect(await toggle.evaluate((element) => element === document.activeElement)).toBe(true);
            expect(await disclosure.locator('details[open]').count()).toBe(expanded ? 1 : 0);
          }
        } finally {
          await context.close();
        }
      }
    }
  },
  timeout,
);

test(
  'Library and All Collections navigation with pins do not scroll horizontally on a phone',
  async () => {
    for (const [file, exportName] of [
      ['library/shelf/library-page-states.stories.tsx', 'PinnedCollections'],
      ['library/collections/library-collections.stories.tsx', 'CollectionsNinePins'],
      ['library/shelf/library-navigation-patterns.stories.tsx', 'SelectorOpen'],
    ] as const) {
      const opened = await openNamedStory(file, exportName, 'en', 390);
      try {
        const canvas = opened.page.locator('body');
        const menu = opened.page.locator('[data-slot="drawer-content"]');
        if (exportName === 'SelectorOpen') await menu.waitFor({ state: 'visible' });
        await canvas.waitFor({ state: 'visible' });
        const width = await opened.page.evaluate(() => ({
          client: document.documentElement.clientWidth,
          scroll: document.documentElement.scrollWidth,
        }));
        expect(width.scroll, `${file}#${exportName} fits within ${width.client}px`).toBeLessThanOrEqual(width.client);
      } finally {
        await opened.context.close();
      }
    }
  },
  timeout,
);

test(
  'pinning at the 100-pin maximum keeps the Collection unpinned and explains the limit',
  async () => {
    const own = await readMessages('en');
    const opened = await openNamedStory(
      'library/collections/library-collections.stories.tsx',
      'PinAtCapacity',
      'en',
      1280,
    );
    try {
      const status = opened.page.getByRole('main').getByRole('status');
      await status.waitFor({ state: 'visible' });
      expect(await status.innerText()).toBe(own.library_pin_limit);
      const main = opened.page.getByRole('main');
      const pinned = main.locator('[data-library-pin-manager]').getByRole('listitem');
      expect(await pinned.count()).toBe(100);
      expect(
        await main
          .locator('[data-collection-row]')
          .getByRole('link', { name: own.library_dynamic_everything! })
          .isVisible(),
      ).toBe(true);
    } finally {
      await opened.context.close();
    }
  },
  timeout,
);

test(
  'every Library map cell is covered by a rendering story or an explicit planned capability',
  async () => {
    const map = await Bun.file(join(root, 'docs/development/page-stories.md')).text();
    const sections = map.split(/^## /m).filter((section) => section.startsWith('apps/web/src/routes/library/'));
    expect(sections.length, 'the Library routes are present in the coverage map').toBeGreaterThan(0);

    const references = new Map<string, Set<string>>();
    for (const section of sections) {
      const route = section.split('\n', 1)[0]!;
      const rows = section.split('\n').filter((line) => line.startsWith(`| ${route} |`));
      expect(rows.length, `${route} has page-state coverage rows`).toBeGreaterThan(0);
      for (const row of rows) {
        const cells = row
          .split('|')
          .slice(1, -1)
          .map((cell) => cell.trim());
        for (const cell of cells.slice(3)) {
          expect(cell, `Library map cell is filled: ${row}`).not.toBe('missing');
          if (cell.startsWith('planned: ')) continue;
          const match = /apps\/web\/src\/stories\/([^#]+)#([A-Za-z][A-Za-z0-9]*)/.exec(cell);
          expect(match, `Library map cell names a story export: ${cell}`).not.toBeNull();
          const [, file, exportName] = match!;
          const source = await Bun.file(join(app, 'src/stories', file!)).text();
          expect(source, `${file} exports ${exportName}`).toMatch(new RegExp(`export const ${exportName}\\b`));
          const exports = references.get(file!) ?? new Set<string>();
          exports.add(exportName!);
          references.set(file!, exports);
        }
      }
    }

    for (const [file, exports] of references) {
      for (const exportName of exports) {
        for (const width of [390, 1280]) {
          const opened = await openNamedStory(file, exportName, 'en', width);
          try {
            const modal = opened.page.getByRole('dialog');
            const main = opened.page.getByRole('main', { includeHidden: await modal.first().isVisible() });
            await main.waitFor({ state: 'visible' });
            const body = (await opened.page.locator('body').innerText()).trim();
            expect(body, `${file}#${exportName} renders at ${width}px`).not.toBe('');
            expect(body).not.toMatch(/A story errored|Failed to load story|Minified React error/i);
          } finally {
            await opened.context.close();
          }
        }
      }
    }
  },
  timeout,
);
