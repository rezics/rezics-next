import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { loadCsf } from 'storybook/internal/csf-tools';

const root = resolve(import.meta.dir, '../../..');
const output = resolve(root, 'apps/web/storybook-static');

type Entry = { id: string; title: string; name: string; type: 'story' | 'docs'; importPath: string; tags: string[] };
type Index = Record<string, Entry>;
let web: Index;
let ui: Index;
let browser: Browser;
let server: ReturnType<typeof Bun.serve>;

function readIndex(path: string): Index {
  return JSON.parse(readFileSync(resolve(output, path), 'utf8')).entries;
}

beforeAll(async () => {
  const build = Bun.spawnSync(['bun', 'run', '--cwd', 'apps/web', 'storybook:build'], {
    cwd: root,
    stdout: 'inherit',
    stderr: 'inherit',
  });
  expect(build.exitCode).toBe(0);
  web = readIndex('index.json');
  ui = readIndex('ui/index.json');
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

async function withPage(run: (page: Page) => Promise<void>) {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1100 } });
  try {
    await run(page);
  } finally {
    await page.close();
  }
}

async function overview(page: Page) {
  await page.goto(`${server.url}index.html?path=/docs/overview--docs`);
  await page.getByText('UI Library', { exact: true }).waitFor();
  const docs = page.frameLocator('#storybook-preview-iframe');
  await docs.getByRole('heading', { name: 'Storybook catalogue' }).waitFor();
  return docs;
}

function visibleStories(index: Index) {
  return Object.values(index).filter((entry) => entry.type === 'story' && entry.tags.includes('dev'));
}

describe('Storybook catalogue', () => {
  test('publishes only the public trees with every authored outcome and its admission tags', () => {
    expect(existsSync(resolve(output, 'ui/index.html'))).toBe(true);
    const files = new Bun.Glob('**/{*.stories.tsx,*.mdx}');
    for (const { index, directory, sources } of [
      { index: web, directory: 'apps/web', sources: ['apps/web/src', 'apps/auth/src'] },
      { index: ui, directory: 'packages/ui', sources: ['packages/ui/src', 'packages/editor/src'] },
    ]) {
      const authored = sources.flatMap((source) => [...files.scanSync({ cwd: resolve(root, source), absolute: true })]);
      const entries = Object.values(index);
      const owners = new Set(entries.map((entry) => resolve(root, directory, entry.importPath)));
      expect([...owners].sort(), directory).toEqual(authored.sort());

      // Include hidden regression stories. CSF resolves helper exports and explicit public ID overrides.
      const published = new Set(entries.filter((entry) => entry.type === 'story').map((entry) => entry.id));
      for (const file of authored) {
        if (file.endsWith('.mdx')) continue;
        const csf = loadCsf(readFileSync(file, 'utf8'), { fileName: file, makeTitle: (title) => title }).parse();
        for (const story of Object.values(csf._stories)) {
          const entry = index[story.id];
          expect(entry, file).toMatchObject({ id: story.id, type: 'story', title: csf._meta?.title });
          expect(resolve(root, directory, entry!.importPath), story.id).toBe(file);
          const tags = [...(csf._meta?.tags ?? []), ...(story.tags ?? [])];
          for (const tag of ['dev', 'test']) {
            const override = tags.findLast((value) => value === tag || value === `!${tag}`);
            expect(entry!.tags.includes(tag), `${story.id} ${tag}`).toBe(override !== `!${tag}`);
          }
          published.delete(story.id);
        }
      }
      expect([...published], directory).toEqual([]);
    }
  }, 45_000);

  test('keeps published review links and canonical outcomes independent of display size', () => {
    for (const id of [
      'pages-discovery-home--signed-in',
      'patterns-search-work-context--homonyms',
      'pages-library-reading-insights--five-panels',
      'route-review--application-route',
      'patterns-type-presentation--mixed',
      'account-site-home--signed-in',
      'account-site-language--editable-draft',
      'account-site-route-recovery--retry-pending',
      'pages-library-collection-comparison--recovered-comparison',
      'pages-catalogue-book-and-book-series-work-editor--current-book',
      'patterns-shell-navigation--rest',
    ]) {
      expect(web[id]?.type, id).toBe('story');
      expect(web[id]?.tags, id).toContain('dev');
    }
    expect(web['patterns-type-presentation--docs']?.type).toBe('docs');
    expect(ui['data-display-list-presentation--docs']?.type).toBe('docs');

    // Phone can also refer to a credential device. Match display aliases on the outcome.
    const sizeAlias = /(?:^|[-\s])(?:phone|desktop|tablet|mobile|narrow)(?:[-\s]?\d{3,4}(?:px)?)?$/i;
    const width = /(?:^|[-\s])(?:320|360|390|768|1280|1440)(?:px)?(?:$|[-\s])/i;
    for (const entry of [...Object.values(web), ...Object.values(ui)]) {
      const outcome = entry.id.split('--').at(-1)!;
      for (const label of [outcome, entry.name]) {
        expect(label, entry.id).not.toMatch(sizeAlias);
        expect(label, entry.id).not.toMatch(width);
      }
    }
  });

  test('orders product areas and leads each named site with its public destination', async () => {
    const categories = new Set(visibleStories(ui).map((entry) => entry.title.split('/')[0]));
    expect([...categories]).toEqual([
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
    const stories = visibleStories(web);
    const first = new Map<string, Entry>();
    for (const entry of stories) {
      if (!first.has(entry.title)) first.set(entry.title, entry);
    }
    const zones = [...first.keys()].filter((title) => title.startsWith('Zones/'));
    expect(zones.slice(0, 2)).toEqual(['Zones/Books', 'Zones/Anime']);
    for (const [title, entry] of first) {
      if (/^(Realms|Zones)\/[^/]+$/.test(title)) expect(['Home', 'Catalogue'], title).toContain(entry.name);
    }
    for (const entry of stories) {
      if (entry.title.startsWith('Book/Works/') && entry.name === 'Home')
        expect(first.get(entry.title)?.id, entry.title).toBe(entry.id);
    }

    await withPage(async (page) => {
      await overview(page);
      const tree = page.locator('#storybook-explorer-tree');
      const sidebar = (await tree.innerText()).split('\n');
      const roots = new Set(stories.map((entry) => entry.title.split('/')[0]!));
      let previous = sidebar.indexOf('Overview');
      expect(previous).toBeGreaterThanOrEqual(0);
      for (const area of roots) {
        const current = sidebar.indexOf(area);
        expect(current, area).toBeGreaterThan(previous);
        previous = current;
      }

      // Compare actual sidebar leaves to admission, including hidden siblings of a public story.
      for (let i = 0; i < stories.length; i++) {
        const expand = tree.getByLabel('Expand').first();
        if (!(await expand.count())) break;
        await expand.click();
      }
      const ids = await tree
        .locator('[data-item-id]')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-item-id')!));
      const visible = new Set(ids.filter((id) => web[id]?.type === 'story'));
      expect([...visible].sort()).toEqual(stories.map((story) => story.id).sort());
    });
  }, 120_000);

  test('Overview shows the published build and links to available Web and UI destinations', async () => {
    const metadata = JSON.parse(readFileSync(resolve(output, 'build.json'), 'utf8'));
    expect(metadata.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(new Date(metadata.builtAt).toISOString()).toBe(metadata.builtAt);
    await withPage(async (page) => {
      const docs = await overview(page);
      await docs.getByText(metadata.commit, { exact: true }).waitFor();
      await docs.getByText(metadata.builtAt, { exact: true }).waitFor();
      const links = await docs
        .locator('a[href*="?path="]')
        .evaluateAll((nodes) =>
          nodes.map((node) => ({
            path: new URL((node as HTMLAnchorElement).href).searchParams.get('path')!,
            target: node.getAttribute('target'),
          })),
        );
      for (const { path, target } of links) {
        expect(target, path).toBe('_parent');
        const [, type, id] = path.split('/');
        const entry = id!.startsWith('ui_') ? ui[id!.slice(3)] : web[id!];
        expect(entry?.type, path).toBe(type);
        expect(entry?.tags, path).toContain('dev');
      }
      const paths = links.map(({ path }) => path);
      for (const path of [
        '/story/pages-books-catalogue--anonymous-browse',
        '/story/pages-library-books--rich-member',
        '/story/patterns-collection-editor--details',
        '/story/zones-candidates-anime--index',
        '/story/zones-realm-directory--public-home',
        '/story/zones-zone-directory--public-home',
        '/story/zones-game--home',
        '/story/realms-readers-across-languages--home',
        '/docs/discovery-directories-discovery-card--docs',
        '/docs/ui_overview--docs',
        '/story/ui_media-cover-card--row',
      ])
        expect(paths).toContain(path);

      await docs.getByRole('link', { name: 'Realm - Readers Across Languages', exact: true }).click();
      await docs.getByRole('heading', { name: 'Readers Across Languages', exact: true }).waitFor();
      const search = page.getByPlaceholder('Find components');
      await search.fill('Discovery Card');
      await page.getByRole('option').filter({ hasText: 'Discovery Card' }).first().waitFor();
    });
  }, 120_000);

  test('opens the composed UI from Overview and finds shared shelves by product name', async () => {
    await withPage(async (page) => {
      const docs = await overview(page);
      await docs.getByRole('link', { name: 'Button', exact: true }).click();
      await page.waitForURL((url) => url.searchParams.get('path') === '/story/ui_actions-button--default');
      const preview = page.frameLocator('#storybook-ref-ui');
      await preview.getByRole('button').first().waitFor();

      const search = page.getByPlaceholder('Find components');
      await search.fill('Shelf Toolbar');
      await page.getByRole('option').filter({ hasText: 'Shelf Toolbar' }).first().waitFor();
      await search.fill('Work Shelf');
      await page.getByRole('option').filter({ hasText: 'Fixed Work Shelf' }).first().waitFor();
      await page.getByRole('option').filter({ hasText: 'Work Shelf Carousel' }).first().waitFor();
      await page.getByRole('option').and(page.locator('[data-id="media-cover-card--row"]')).click();
      await preview.getByRole('region', { name: 'Work shelf', exact: true }).waitFor();
    });
  }, 120_000);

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
});
