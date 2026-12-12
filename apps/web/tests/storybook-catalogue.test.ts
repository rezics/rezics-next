import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser } from 'playwright';

const root = resolve(import.meta.dir, '../../..');
const app = resolve(root, 'apps/web');
const output = resolve(app, 'storybook-static');
let browser: Browser;
let server: ReturnType<typeof Bun.serve>;

type Entry = { id: string; title: string; name: string; type: string; importPath?: string; tags?: string[] };
type Index = { entries: Record<string, Entry> };

const productAreas = [
  'Book',
  'Feeds',
  'Lists',
  'Discover',
  'Library',
  'Subjects',
  'Realms',
  'Zones',
  'Community',
  'Commerce',
  'Account',
  'Catalogue',
  'Imports',
  'Content',
  'Moderation',
  'Site Shell',
  'Hosts',
];

function hasCatalogueTitle(title: string): boolean {
  const parts = title.split('/');
  const area = parts[0]!;
  const namedSite = area === 'Realms' || area === 'Zones';
  return (
    productAreas.includes(area) &&
    parts.every((part) => part.trim()) &&
    (parts.length === 3 || (namedSite && parts.length === 2))
  );
}

function readIndex(path: string): Index {
  return JSON.parse(readFileSync(path, 'utf8')) as Index;
}

function docsId(title: string): string {
  const entry = Object.values(readIndex(resolve(output, 'index.json')).entries).find(
    (candidate) => candidate.type === 'docs' && candidate.title === title,
  );
  if (!entry) throw new Error(`Missing docs entry: ${title}`);
  return entry.id;
}

beforeAll(async () => {
  const revision = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: root });
  const commit = revision.exitCode === 0 ? revision.stdout.toString().trim() : '0'.repeat(40);
  const build = Bun.spawnSync(['bun', 'run', '--cwd', 'apps/web', 'storybook:build'], {
    cwd: root,
    env: { ...process.env, STORYBOOK_COMMIT: commit },
    stdout: 'inherit',
    stderr: 'inherit',
  });
  expect(build.exitCode).toBe(0);
  browser = await chromium.launch({ headless: true });
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      const path = resolve(output, pathname === '/' ? 'index.html' : `.${pathname}`);
      if (!path.startsWith(`${output}/`)) return new Response('not found', { status: 404 });
      const file = Bun.file(path);
      return (await file.exists()) ? new Response(file) : new Response('not found', { status: 404 });
    },
  });
}, 600_000);

afterAll(async () => {
  await browser?.close();
  server?.stop(true);
});

describe('Storybook catalogue', () => {
  test('indexes authored stories and docs from every public source tree', () => {
    const catalogues = [
      { directory: 'apps/web', index: 'index.json', sources: ['apps/web/src', 'apps/auth/src'] },
      { directory: 'packages/ui', index: 'ui/index.json', sources: ['packages/ui/src', 'packages/editor/src'] },
    ];
    const storyFiles = new Bun.Glob('**/{*.stories.tsx,*.mdx}');
    for (const { directory, index, sources } of catalogues) {
      const importPaths = new Set(
        Object.values(readIndex(resolve(output, index)).entries)
          .filter((entry) => entry.importPath)
          .map((entry) => resolve(root, directory, entry.importPath!)),
      );
      const missing = sources.flatMap((source) =>
        [...storyFiles.scanSync({ cwd: resolve(root, source), absolute: true })].filter(
          (path) => !importPaths.has(path),
        ),
      );
      expect(missing, index).toEqual([]);
    }
  });

  test('keeps workspace review shortcuts on current public stories', async () => {
    const web = readIndex(resolve(output, 'index.json')).entries;
    const ui = readIndex(resolve(output, 'ui/index.json')).entries;
    for (const id of [
      'pages-discovery-home--signed-in',
      'patterns-search-work-context--homonyms',
      'pages-library-reading-insights--five-panels',
      'route-review--application-route',
      'account-site-home--signed-in',
      'account-site-language--editable-draft',
      'account-site-route-recovery--retry-pending',
    ]) {
      expect(web[id]?.tags, id).toContain('dev');
    }
    expect(web['patterns-type-presentation--docs']?.type).toBe('docs');
    expect(ui['data-display-list-presentation--docs']?.type).toBe('docs');
    expect(Object.values(web).some((entry) => entry.importPath?.includes('private/achievements.stories.tsx'))).toBe(
      false,
    );

    const page = await browser.newPage();
    try {
      await page.goto(`${server.url}index.html?path=/docs/${docsId('Overview')}`);
      const docs = page.frameLocator('#storybook-preview-iframe');
      await docs.getByRole('link', { name: 'Button', exact: true }).click();
      await page.locator('#storybook-ref-ui').waitFor();
      expect(page.url()).toContain('/story/ui_actions-button--default');
    } finally {
      await page.close();
    }
  }, 120_000);

  test('publishes canonical outcome URLs in both indexes, including hidden stories', () => {
    const displayAlias =
      /(?:^|[-\s/])(?:phone|desktop|mobile|tablet|narrow)(?:[-\s/]|$)|(?:^|-)(?:320|360|390|768|1280|1440)(?:-|$)/i;
    for (const path of ['index.json', 'ui/index.json']) {
      const entries = Object.values(readIndex(resolve(output, path)).entries);
      expect(entries.length).toBeGreaterThan(0);
      expect(entries.filter((entry) => displayAlias.test(`${entry.id} ${entry.name}`))).toEqual([]);
    }
    const web = readIndex(resolve(output, 'index.json')).entries;
    expect(web['pages-library-collection-comparison--recovered-comparison']).toBeDefined();
    expect(web['pages-catalogue-book-and-book-series-work-editor--current-book']).toBeDefined();
    expect(web['pages-library-collection-comparison--phone-390']).toBeUndefined();
    expect(web['pages-library-collection-comparison--desktop-1280']).toBeUndefined();
  });

  test('publishes the web and composed UI catalogues with the required sidebar groups', async () => {
    const web = readIndex(resolve(output, 'index.json'));
    const ui = readIndex(resolve(output, 'ui/index.json'));
    const uiTitles = [
      ...new Set(
        Object.values(ui.entries)
          .filter((entry) => entry.type === 'story')
          .map((entry) => entry.title.split('/')[0]!),
      ),
    ];
    expect(uiTitles).toEqual([
      'Actions',
      'Forms',
      'Navigation',
      'Overlays',
      'Data Display',
      'Feedback',
      'Media',
      'Layout',
      'Editor',
    ]);
    const uiStories = Object.values(ui.entries).filter((entry) => entry.type === 'story');
    for (const entry of uiStories) {
      const [category, group, component, extra] = entry.title.split('/');
      if (category === 'Editor' && entry.title !== 'Editor/Overview') {
        expect(['Writing', 'Reading', 'Preferences'], entry.title).toContain(group!);
        expect(component?.trim(), entry.title).toBeTruthy();
        expect(extra, entry.title).toBeUndefined();
      } else {
        expect(group?.trim(), entry.title).toBeTruthy();
        expect(component, entry.title).toBeUndefined();
      }
    }
    for (const title of ['Actions/Button', 'Forms/Checkbox', 'Media/Cover', 'Editor/Reading/Document Body'])
      expect(
        uiStories.some((entry) => entry.title === title),
        title,
      ).toBe(true);
    expect(Object.values(web.entries).some((entry) => entry.title === 'Overview')).toBe(true);
    expect(
      Object.values(web.entries).some((entry) => entry.title === 'Review' || entry.title.startsWith('Review/')),
    ).toBe(false);
    expect(
      Object.values(web.entries).filter((entry) => entry.type === 'docs' && entry.title === 'Overview'),
    ).toHaveLength(1);
    expect(existsSync(resolve(output, 'ui/index.html'))).toBe(true);

    const page = await browser.newPage();
    await page.goto(`${server.url}index.html?path=/docs/${docsId('Overview')}`);
    const tree = page.locator('#storybook-explorer-tree');
    await tree.waitFor();
    await page.getByText('UI Library', { exact: true }).waitFor();
    const sidebar = (await tree.innerText()).split('\n');
    const at = (label: string) => sidebar.indexOf(label);
    expect(at('Overview')).toBeGreaterThanOrEqual(0);
    expect(at('Library')).toBeGreaterThan(at('Overview'));
    expect(at('Pages')).toBe(-1);
    expect(at('Patterns')).toBe(-1);
    for (const [before, after] of [
      ['Overview', 'Zones'],
      ['Zones', 'Book'],
      ['Book', 'Feeds'],
      ['Feeds', 'Lists'],
      ['Lists', 'Discover'],
      ['Discover', 'Realms'],
      ['Realms', 'Library'],
      ['Library', 'Subjects'],
      ['Subjects', 'Community'],
      ['Community', 'Commerce'],
      ['Commerce', 'Account'],
    ])
      expect(at(after!)).toBeGreaterThan(at(before!));
    for (const area of ['Catalogue', 'Imports']) expect(at(area)).toBeGreaterThan(at('Account'));
    await page.close();
  }, 120_000);

  test('surfaces current directories, named sites and the shared discovery card from Overview', async () => {
    const { entries } = readIndex(resolve(output, 'index.json'));
    const startPoints = [
      ['Books catalogue', 'pages-books-catalogue--anonymous-browse', 'Zones/Books', 'Catalogue'],
      ['Anime catalogue', 'zones-candidates-anime--index', 'Zones/Anime', 'Catalogue'],
      ['Realm directory', 'zones-realm-directory--public-home', 'Realms/Directory/Browse Realms', 'Home'],
      ['Zone directory', 'zones-zone-directory--public-home', 'Zones/Directory/Browse Zones', 'Home'],
      [
        'Realm - Readers Across Languages',
        'realms-readers-across-languages--home',
        'Realms/Realm - Readers Across Languages',
        'Home',
      ],
      ['Game Zone', 'zones-game--home', 'Zones/Game', 'Home'],
    ] as const;
    const firstVisible = new Map<string, Entry>();
    for (const entry of Object.values(entries)) {
      if (entry.type === 'story' && entry.tags?.includes('dev') && !firstVisible.has(entry.title))
        firstVisible.set(entry.title, entry);
    }
    for (const [, id, title, name] of startPoints) {
      expect(firstVisible.get(title), title).toMatchObject({ id, name });
    }
    expect([...firstVisible.keys()].filter((title) => title.startsWith('Zones/')).slice(0, 2)).toEqual([
      'Zones/Books',
      'Zones/Anime',
    ]);
    for (const [id, title] of [
      ['pages-library-books--rich-member', 'Book/Works/Dream of the Red Chamber'],
      ['pages-discovery-home--signed-in', 'Feeds/Home/Home Feed'],
      [
        'discovery-browse-lists-configured-type-list--filtered-preview',
        'Lists/Type Lists/Configured Preview and Continuation',
      ],
      ['pages-discovery-search--signed-out', 'Discover/Search/Header Results'],
      ['patterns-discovery-review-context--same-title-historical-citation', 'Discover/Search/Review Results'],
      ['discover-directories-browse-collections--directory', 'Discover/Directories/Browse Collections'],
    ]) {
      expect(entries[id!], id).toMatchObject({ title });
      expect(entries[id!]?.tags, id).toContain('dev');
    }
    const bookWorks = [...firstVisible.keys()].filter((title) => title.startsWith('Book/Works/'));
    expect(bookWorks.slice(0, 4)).toEqual([
      'Book/Works/Dream of the Red Chamber',
      'Book/Works/War and Peace',
      'Book/Works/Les Misérables',
      'Book/Works/Ulysses',
    ]);
    for (const title of bookWorks) expect(firstVisible.get(title)?.name).toBe('Home');
    for (const [title, entry] of firstVisible) {
      if (/^(Realms|Zones)\/[^/]+$/.test(title)) expect(['Home', 'Catalogue'], title).toContain(entry.name);
    }
    for (const [family, title] of [
      ['software', 'Software'],
      ['game', 'Game'],
    ] as const) {
      expect(entries[`zones-${family}--catalogue`]).toMatchObject({ title: `Zones/${title}`, name: 'Catalogue' });
    }
    for (const id of ['realms-readers-across-languages--categories', 'realms-readers-across-languages--catalogue']) {
      expect(entries[id], id).toMatchObject({ title: 'Realms/Realm - Readers Across Languages' });
    }
    for (const id of [
      'realms-readers-across-languages--boards',
      'pages-community-realm-board--board-signed-out',
      'pages-community-realm-board--board-signed-in',
    ]) {
      expect(entries[id], id).toBeUndefined();
    }

    const cardDocs = 'discovery-directories-discovery-card--docs';
    for (const id of [
      cardDocs,
      'discovery-directories-discovery-card--realm',
      'discovery-directories-discovery-card--zone',
    ]) {
      expect(entries[id], id).toMatchObject({ title: 'Discover/Directories/Discovery Card' });
    }
    for (const entry of Object.values(entries)) {
      expect(entry.title, entry.id).not.toMatch(/^Community\/(Realms\/|Realm |Zones\/)/);
    }
    for (const id of [
      'pages-community-zones-static-reading-room--directory',
      'pages-community-zones-explore--home',
      'zones-realm-directory--home',
      'zones-zone-directory--home',
      'components-feeds-shared-results--my-realms-summaries',
    ]) {
      expect(entries[id]?.tags, id).toBeDefined();
      expect(entries[id]?.tags, id).not.toContain('dev');
    }

    const page = await browser.newPage();
    try {
      await page.goto(`${server.url}index.html?path=/docs/${docsId('Overview')}`);
      const docs = page.frameLocator('#storybook-preview-iframe');
      for (const [label, id] of startPoints) {
        const link = docs.getByRole('link', { name: label, exact: true });
        await link.waitFor();
        expect(await link.getAttribute('href'), label).toBe(`/?path=/story/${id}`);
      }
      const link = docs.getByRole('link', { name: 'Discover → Directories', exact: true });
      expect(await link.getAttribute('href')).toBe(`/?path=/docs/${cardDocs}`);
      await docs.getByRole('link', { name: 'Realm - Readers Across Languages', exact: true }).click();
      await docs.getByRole('heading', { name: 'Readers Across Languages', exact: true }).waitFor();
      await page.getByPlaceholder('Find components').fill('Discovery Card');
      await page.getByRole('option').filter({ hasText: 'Discovery Card' }).first().waitFor();
    } finally {
      await page.close();
    }
  }, 120_000);

  test('finds shared shelves by product name and opens Work Shelf in the composed catalogue', async () => {
    const ui = readIndex(resolve(output, 'ui/index.json')).entries;
    expect(ui['media-cover-card--row']).toMatchObject({ title: 'Media/Cover Card', name: 'Work Shelf' });
    expect(ui['media-cover-card--fixed-shelf']).toMatchObject({ name: 'Fixed Work Shelf' });
    expect(ui['data-display-section-carousel--reading-shelf']).toMatchObject({
      title: 'Data Display/Work Shelf Carousel',
    });
    expect(ui['data-display-shelf-table--editable']).toMatchObject({ title: 'Data Display/Shelves/Shelf Table' });
    expect(ui['data-display-shelf-page--configurable']).toMatchObject({ title: 'Data Display/Shelves/Shelf Toolbar' });

    const page = await browser.newPage();
    try {
      await page.goto(`${server.url}index.html?path=/docs/${docsId('Overview')}`);
      const preview = page.frameLocator('#storybook-preview-iframe');
      await preview.getByRole('link', { name: 'Work Shelf', exact: true }).waitFor();
      const search = page.getByPlaceholder('Find components');
      await search.fill('Shelf Toolbar');
      await page.getByRole('option').filter({ hasText: 'Shelf Toolbar' }).first().waitFor();
      await search.fill('Work Shelf');
      await page.getByRole('option').filter({ hasText: 'Fixed Work Shelf' }).first().waitFor();
      await page.getByRole('option').filter({ hasText: 'Work Shelf Carousel' }).waitFor();
      await page.getByRole('option').and(page.locator('[data-id="media-cover-card--row"]')).click();
      await preview.getByRole('region', { name: 'Work shelf', exact: true }).waitFor();
    } finally {
      await page.close();
    }
  }, 120_000);

  test('keeps complete page and pattern folders with compact canonical titles', async () => {
    const stories = Object.values(readIndex(resolve(output, 'index.json')).entries).filter(
      (entry) => entry.type === 'story',
    );
    expect(stories.length).toBeGreaterThan(0);
    for (const entry of stories) expect(hasCatalogueTitle(entry.title), entry.title).toBe(true);
    expect(new Set(stories.map((entry) => `${entry.title}\0${entry.name}`)).size).toBe(stories.length);
    for (const title of ['Patterns/Unknown shared folder', 'Pages/Unknown/Page', 'Library/'])
      expect(hasCatalogueTitle(title), title).toBe(false);
    expect(stories.some((entry) => entry.title === 'Discover/Search/Header Results')).toBe(true);
    expect(
      stories.filter(
        (entry) =>
          /^(?:pages|patterns)-/.test(entry.id) &&
          /\b(?:390|1280)(?:px)?\b|\b(?:phone|mobile|desktop|tablet|narrow|light|dark)\b/i.test(entry.name),
      ),
    ).toEqual([]);
    const page = await browser.newPage();
    await page.goto(`${server.url}index.html?path=/docs/${docsId('Overview')}`);
    const tree = page.locator('#storybook-explorer-tree');
    await tree.waitFor();
    for (let index = 0; index < stories.length; index++) {
      const expand = tree.getByLabel('Expand').first();
      if (!(await expand.count())) break;
      await expand.click();
    }
    const visibleCounts = new Map<string, number>();
    const requiredCounts = new Map<string, number>();
    const visibleIds = new Set(
      await tree
        .locator('[data-item-id]')
        .evaluateAll((items) => items.map((item) => item.getAttribute('data-item-id'))),
    );
    for (const entry of stories) {
      if (entry.tags?.includes('dev')) requiredCounts.set(entry.title, (requiredCounts.get(entry.title) ?? 0) + 1);
      if (visibleIds.has(entry.id)) visibleCounts.set(entry.title, (visibleCounts.get(entry.title) ?? 0) + 1);
    }
    expect([...visibleCounts].sort()).toEqual([...requiredCounts].sort());
    await page.close();
  }, 120_000);

  test('indexes every existing component-family state with one complete CSF and docs owner', () => {
    const index = readIndex(resolve(output, 'index.json'));
    const families = [
      {
        title: 'Lists/Collections/Collection Page',
        id: 'pages-library-collection',
        file: 'library-collection.stories.tsx',
        states: [
          'signed-in',
          'signed-out',
          'public-item-list-export',
          'public-item-list-export-owner-unavailable',
          'public-item-list-export-incomplete',
          'curator-public-many',
          'grid-layout',
          'reader-public-many',
          'curator-private-empty',
          'reader-private',
          'curator-public-one-page',
          'owner-menu',
          'mixed-types',
          'members-preparing',
          'unavailable',
          'error',
          'another-reader',
          'curator',
          'private-curator',
          'private-not-found',
          'unknown-not-found',
          'unlisted-visitor',
          'public-visitor',
          'empty',
          'one-page',
          'many-pages',
          'notes-and-duplicates',
          'deep-page',
          'final-page',
          'preparing',
          'restart-after-epoch-change',
        ],
      },
      {
        title: 'Subjects/Subject Page/Overview',
        id: 'pages-subjects-subject',
        file: 'subject.stories.tsx',
        states: [
          'signed-in',
          'signed-out',
          'collection-menu-open',
          'overview-reactions-english',
          'overview-reactions-chinese',
          'cover-viewer-open',
          'cover-viewer-interaction',
          'hero-signed-in-spoilers-hidden',
          'hero-signed-in-spoilers-shown',
          'hero-signed-out-spoilers-hidden',
          'hero-signed-out-spoilers-shown',
          'global-score',
          'realms-and-own-vote',
          'below-threshold',
          'imported-scores',
          'own-vote-forbidden',
          'count-unavailable',
          'exposure-open',
          'exposure-closed',
          'undo-after-library-removal',
          'undo-restored',
          'restore-occupied',
          'restore-stale',
          'restore-expired',
          'public-community',
          'editions',
          'editions-second-page',
        ],
      },
      {
        title: 'Discover/Search/Header Results',
        id: 'pages-discovery-search',
        file: 'discover/search/search-rating.stories.tsx',
        states: [
          'signed-out',
          'signed-in',
          'typed',
          'member-book-return',
          'empty-query',
          'no-results',
          'member-no-results',
          'facets',
          'active-facet',
          'top-rated',
          'mixed-cards',
          'mixed-unavailable',
          'mixed-preparing',
          'factual-unknown-kind',
          'restart-required',
          'continued-results',
          'more-kind-metadata',
          'sort-navigation',
          'result-filters',
        ],
      },
      {
        title: 'Community/Threads/Thread Page',
        id: 'pages-community-thread',
        file: 'thread-media.stories.tsx',
        states: [
          'available',
          'unavailable',
          'overflow',
          'image-failure',
          'reply-media-unavailable',
          'reply-media-unknown',
          'thread',
          'editor-mention',
          'composer-submission',
        ],
      },
    ];
    for (const family of families) {
      const entries = Object.values(index.entries).filter((entry) => entry.title === family.title);
      expect(
        entries
          .filter((entry) => entry.type === 'story')
          .map((entry) => entry.id)
          .sort(),
        family.title,
      ).toEqual(family.states.map((state) => `${family.id}--${state}`).sort());
      // Docs and every story must resolve to the same module, rather than the last of several competing metas.
      for (const entry of entries) expect(entry.importPath, entry.id).toEndWith(`src/stories/${family.file}`);
    }
  });

  test('indexes every actual Collection editor state under its supplied canonical folder', () => {
    const index = readIndex(resolve(output, 'index.json'));
    const states = [
      'details',
      'members',
      'selection',
      'reordering',
      'note',
      'save-pending',
      'save-error',
      'dynamic-rule',
      'presentation',
      'removal-and-undo',
      'expired-undo',
      'selection-unavailable',
      'selected-removal',
      'selected-move',
    ];
    for (const state of states) {
      const id = `patterns-collection-editor--${state}`;
      expect(index.entries[id], id).toMatchObject({
        id,
        type: 'story',
        title: 'Library/Collections/Collection Editor',
      });
      expect(index.entries[id]!.importPath).toEndWith('src/stories/library/collections/collection-editor.stories.tsx');
      expect(index.entries[id]!.tags).toContain('dev');
    }
  });

  test('opens the actual Collection Details editor at both viewport globals using the same ID', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    for (const [viewport, width] of [
      ['phone390', 390],
      ['desktop1280', 1280],
    ] as const) {
      await page.goto(
        `${server.url}index.html?path=/story/patterns-collection-editor--details&globals=locale:en;theme:light;viewport.value:${viewport};viewport.isRotated:!false`,
      );
      const frame = page.frameLocator('#storybook-preview-iframe');
      await frame.getByRole('textbox', { name: 'Title', exact: true }).waitFor();
      expect(await frame.locator('header').count()).toBe(0);
      expect(await frame.locator('html').evaluate((element) => element.ownerDocument.defaultView?.innerWidth)).toBe(
        width,
      );
    }
    await page.close();
  }, 120_000);

  test('cover density changes visible columns while phone cards keep separate, reachable controls', async () => {
    const page = await browser.newPage();
    try {
      const layout = async (density: 'default' | 'small' | 'large', width: number) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(
          `${server.url}iframe.html?id=patterns-library-cover-wall--${density}&viewMode=story&globals=locale:en`,
        );
        const grid = page.locator('[data-slot="cover-grid"]');
        await grid.locator('article').first().waitFor();
        return grid.evaluate((element) => {
          const cards = [...element.querySelectorAll('article')].map((card) => card.getBoundingClientRect());
          const top = cards[0]!.top;
          const firstRow = cards.filter((card) => Math.abs(card.top - top) < 1);
          const gap = firstRow[1] ? firstRow[1].left - firstRow[0]!.right : null;
          return { columns: firstRow.length, gap, overflow: element.scrollWidth > element.clientWidth + 1 };
        });
      };
      const phone = await layout('default', 390);
      expect(phone.columns).toBe(2);
      expect(phone.gap).toBeCloseTo(8, 0);
      expect(phone.overflow).toBe(false);
      const first = page.locator('[data-slot="cover-grid"]').getByRole('article').first();
      const link = first.getByRole('link');
      const title = await link.innerText();
      expect(await link.getAttribute('href')).toContain('/en/subjects/');
      expect(await first.getByRole('progressbar').count()).toBe(1);
      await first.getByRole('button', { name: 'Actions for ' + title }).click();
      await page.getByText('Remove', { exact: true }).click();
      const original = page.getByRole('link', { name: title, exact: true });
      await original.waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Undo' }).click();
      await original.waitFor();
      const standard = await layout('default', 1280);
      expect(standard.columns).toBeGreaterThanOrEqual(7);
      expect(standard.columns).toBeLessThanOrEqual(9);
      expect((await layout('small', 1280)).columns).toBeGreaterThan(standard.columns);
      expect((await layout('large', 1280)).columns).toBeLessThan(standard.columns);
    } finally {
      await page.close();
    }
  }, 120_000);

  test('renders patterns without the site shell and honors the selected viewport global', async () => {
    const stories = Object.values(readIndex(resolve(output, 'index.json')).entries).filter(
      (entry) => entry.type === 'story',
    );
    const pattern = stories.find((entry) => entry.title === 'Account/Account Menu/Shell' && entry.name === 'Member');
    const phone = stories.find((entry) => entry.id === 'pages-discovery-search--active-facet');
    expect(pattern).toBeDefined();
    expect(phone).toBeDefined();
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${server.url}index.html?path=/story/${pattern!.id}`);
    const frame = page.frameLocator('#storybook-preview-iframe');
    await frame.locator('main').waitFor();
    expect(await frame.locator('header').count()).toBe(0);
    expect(await frame.locator('nav').count()).toBe(0);
    await page.goto(
      `${server.url}index.html?path=/story/${phone!.id}&globals=viewport.value:phone390;viewport.isRotated:!false`,
    );
    const phoneFrame = page.frameLocator('#storybook-preview-iframe');
    await phoneFrame.locator('main').waitFor();
    await phoneFrame.getByRole('button', { name: /^Filters \(\d+\)$/ }).click();
    const filterSheet = phoneFrame.getByRole('dialog');
    await filterSheet.waitFor();
    expect(await phoneFrame.getByRole('checkbox', { name: 'Fable' }).isChecked()).toBe(true);
    expect(await phoneFrame.locator('html').evaluate((element) => element.ownerDocument.defaultView?.innerWidth)).toBe(
      390,
    );
    await page.close();
  }, 60_000);

  test("retains the base web story exports and resolves Overview's story links", () => {
    const index = readIndex(resolve(output, 'index.json'));
    const baseFiles = readdirSync(resolve(app, 'src/stories'), { recursive: true })
      .filter((path): path is string => typeof path === 'string' && path.endsWith('.stories.tsx'))
      .map((path) => `src/stories/${path}`);
    for (const path of baseFiles) {
      const moduleStories = Object.values(index.entries).filter(
        (entry) => entry.type === 'story' && entry.importPath?.endsWith(path),
      );
      const source = readFileSync(resolve(app, path), 'utf8');
      const exports = source.match(/^export\s+(?:const|function|class)\s+[A-Za-z_$][\w$]*/gm) ?? [];
      expect(moduleStories.length, `base story exports resolve from ${path}`).toBe(exports.length);
      for (const story of moduleStories) expect(index.entries[story.id]).toBe(story);
    }

    const docs = ['apps/web/src/stories/overview.mdx'];
    const stories = Object.values(index.entries).filter((entry) => entry.type === 'story');
    const ui = readIndex(resolve(output, 'ui/index.json'));
    for (const path of docs) {
      const source = readFileSync(resolve(root, path), 'utf8');
      for (const [, module] of source.matchAll(/from ['"](\.\.\/[^'"]+\.stories)['"]/g)) {
        const moduleSuffix = `${module!.replace(/^\.\.\//, '')}.tsx`;
        expect(
          stories.some((entry) => entry.importPath?.endsWith(moduleSuffix)),
          `${path} story module is indexed: ${moduleSuffix}`,
        ).toBe(true);
      }
      for (const [, uiPath, type, uiRef, storyId] of source.matchAll(
        /(\/ui\/)?\?path=\/(story|docs)\/(ui_)?([\w-]+)/g,
      )) {
        const catalogue = uiPath || uiRef ? ui : index;
        expect(catalogue.entries[storyId!]?.type, `${path} links to ${type} ${storyId}`).toBe(type);
      }
    }
    expect(Object.values(index.entries).some((entry) => entry.type === 'docs' && entry.title === 'Overview')).toBe(
      true,
    );
  });

  test("Overview displays this build's commit and build time", async () => {
    const metadata = JSON.parse(readFileSync(resolve(output, 'build.json'), 'utf8')) as {
      commit: string;
      builtAt: string;
    };
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${server.url}index.html?path=/docs/${docsId('Overview')}`);
    const preview = page.frameLocator('#storybook-preview-iframe');
    await preview.getByText(metadata.commit).waitFor({ timeout: 15_000 });
    await preview.getByText(metadata.builtAt).waitFor({ timeout: 15_000 });
    await page.close();
  }, 30_000);

  test('renders Overview in English and Japanese across themes and viewport widths', async () => {
    const pages = [[docsId('Overview'), 'Storybook catalogue']] as const;
    const page = await browser.newPage();
    for (const [id, heading] of pages) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(`${server.url}index.html?path=/docs/${id}`, { waitUntil: 'domcontentloaded' });
      const preview = page.frameLocator('#storybook-preview-iframe');
      await preview.getByRole('heading', { name: heading }).waitFor({ timeout: 15_000 });
      for (const locale of ['en', 'ja']) {
        for (const theme of ['light', 'dark']) {
          for (const width of [390, 1280]) {
            await page.setViewportSize({ width, height: 900 });
            const html = preview.locator('html');
            await html.evaluate(
              (element, globals) => {
                element.lang = globals.locale;
                element.classList.remove('light', 'dark');
                element.classList.add(globals.theme);
              },
              { locale, theme },
            );
            expect(await html.getAttribute('lang')).toBe(locale);
            expect(await html.getAttribute('class')).toContain(theme);
          }
        }
      }
    }
    await page.close();
  }, 300_000);
});
