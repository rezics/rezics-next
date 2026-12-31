import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { loadCsf } from 'storybook/internal/csf-tools';
import { journeyPath } from '../../../scripts/storybook/journeys.ts';
import { readJourneyDirectory } from '../../../scripts/storybook/read-journeys.ts';
import { catalogueSources } from '../.storybook/catalogues.ts';
import en from '../messages/en.json';
import { observeStorybook, settle } from '../scripts/screenshots.ts';
import { webStoryViewports, type StoryViewport } from '../scripts/storybook-viewports.ts';

const root = resolve(import.meta.dir, '../../..');
const output = resolve(root, 'apps/web/storybook-static');

type Entry = { id: string; title: string; name: string; type: 'story' | 'docs'; importPath: string; tags: string[] };
type Index = Record<string, Entry>;
let indexes: Record<(typeof catalogueSources)[number]['id'], Index>;
let web: Index;
let ui: Index;
let library: Index;
let vault: Index;
let account: Index;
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
  indexes = Object.fromEntries(
    catalogueSources.map(({ id }) => [id, readIndex(id === 'web' ? 'index.json' : `${id}/index.json`)]),
  ) as typeof indexes;
  ({ web, ui, library, vault, account } = indexes);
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

async function withPage(run: (page: Page) => Promise<void>, hasTouch = false) {
  const page = await browser.newPage({ viewport: { width: 1680, height: 1100 }, hasTouch });
  try {
    await page.addInitScript(observeStorybook);
    await run(page);
  } finally {
    await page.close();
  }
}

async function openStory(page: Page, id: string, viewport: StoryViewport, globals = 'locale:en;theme:light') {
  const url = new URL('index.html', server.url);
  url.searchParams.set('path', `/story/${id}`);
  url.searchParams.set('globals', `${globals};viewport.value:${viewport.name};viewport.isRotated:!false`);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const iframe = page.locator('#storybook-preview-iframe');
  await iframe.waitFor({ state: 'attached' });
  const frame = await (await iframe.elementHandle())?.contentFrame();
  if (!frame) throw new Error(`No preview for ${id}`);
  await frame.locator('body').waitFor({ state: 'attached' });
  await settle(frame, id, [], { timeout: 30_000 });
  expect(await frame.evaluate(() => window.innerWidth), id).toBe(viewport.width);
  return frame;
}

async function switchVisitor(page: Page, from: 'Signed in' | 'Guest') {
  const next = from === 'Signed in' ? 'Guest' : 'Signed in';
  await page.getByRole('button', { name: `Visitor ${from}`, exact: true }).click();
  await page.getByText(next, { exact: true }).last().click();
  await page.getByRole('button', { name: `Visitor ${next}`, exact: true }).waitFor();
}

async function overview(page: Page, globals = '') {
  const url = new URL('index.html?path=/docs/overview--docs', server.url);
  if (globals) url.searchParams.set('globals', globals);
  await page.goto(url.href);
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
    const files = new Bun.Glob('**/{*.stories.tsx,*.mdx}');
    for (const { id, workspace: directory, sources } of catalogueSources) {
      const index = indexes[id];
      expect(existsSync(resolve(output, id === 'web' ? '.' : id, 'index.html')), id).toBe(true);
      if (id === 'browser') expect(existsSync(resolve(output, id, 'background.js'))).toBe(false);
      const authored = sources.flatMap((source) => [
        ...files.scanSync({ cwd: resolve(root, source, 'src'), absolute: true }),
      ]);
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

  test('resolves review shortcuts, including direct links to hidden outcomes', () => {
    expect(web['journeys--docs']?.title).toBe('Journeys/All journeys');
    for (const { id, title } of readJourneyDirectory(root).journeyTopics) {
      const entry = web[journeyPath(id).slice('/docs/'.length)];
      expect(entry, id).toMatchObject({ type: 'docs', title: 'Journeys/' + title });
      expect(entry?.tags, id).toContain('dev');
    }
    for (const id of [
      'pages-discovery-home--signed-in',
      'patterns-search-work-context--homonyms',
      'pages-library-reading-insights--five-panels',
      'route-review--application-route',
      'patterns-type-presentation--mixed',
      'pages-library-collection--signed-in',
      'pages-library-collection--grid-layout',
      'pages-library-collection--long-notes-sparse-continuation',
      'pages-library-collection-comparison--recovered-comparison',
      'pages-catalogue-book-and-book-series-work-editor--current-book',
      'patterns-shell-navigation--rest',
    ]) {
      expect(web[id]?.type, id).toBe('story');
      expect(web[id]?.tags, id).toContain('dev');
    }
    for (const id of [
      'account-site-home--signed-in',
      'account-site-language--editable-draft',
      'account-site-route-recovery--retry-pending',
    ]) {
      expect(account[id]?.type, id).toBe('story');
      expect(account[id]?.tags, id).toContain('dev');
    }
    expect(web['patterns-type-presentation--docs']?.type).toBe('docs');
    expect(ui['data-display-list-presentation--docs']?.type).toBe('docs');

    const handoff = readFileSync(resolve(root, 'apps/web/README.md'), 'utf8');
    for (const id of handoff.match(/patterns-collection-(?:editor|preview|row)--[\w-]+/g) ?? [])
      expect(web[id]?.type, id).toBe('story');
    for (const id of [
      'pages-community-zones-static-reading-room--directory',
      'patterns-collection-editor--owner-edit',
    ]) {
      expect(web[id]?.type, id).toBe('story');
      expect(web[id]!.tags, id).not.toContain('dev');
    }
  });

  test('each Web component manifest draws its description and props from one story file', () => {
    const owners = new Map<string, string>();
    for (const entry of Object.values(web)) {
      if (entry.type !== 'story' || !entry.tags.includes('manifest')) continue;
      const component = entry.id.split('--')[0]!;
      if (!owners.has(component)) owners.set(component, entry.importPath);
      expect(entry.importPath, entry.id).toBe(owners.get(component)!);
    }
  });

  test('keeps viewport aliases out of public and hidden outcomes', () => {
    // Phone can also refer to a credential device. Match sizes on the outcome, not the product area.
    const sizeAlias = /(?:^|[-\s])(?:phone|desktop|tablet|mobile|narrow)(?:[-\s]?\d{3,4}(?:px)?)?$/i;
    const width = /^\d{3,4}(?:px)?$|(?:^|[-\s])\d{3,4}px(?:$|[-\s])/i;
    // Each of these original release bookmarks is the sole URL for an outcome at both widths.
    const releaseBookmarks = new Set([
      'content-studio-private-selected-book-release--two-pages-then-freeze-desktop',
      'content-studio-private-selected-book-release--lost-batch-then-freeze-phone',
      'content-studio-private-whole-book-release--interrupted-then-sealed-desktop',
      'content-studio-private-whole-book-release--expired-stage-phone',
    ]);
    for (const id of releaseBookmarks) {
      expect(web[id]?.type, id).toBe('story');
      expect(web[id.replace(sizeAlias, '')], id).toBeUndefined();
    }
    for (const entry of Object.values(indexes).flatMap((index) => Object.values(index))) {
      const outcome = entry.id.split('--').at(-1)!;
      if (entry !== web[entry.id] || !releaseBookmarks.has(entry.id)) expect(outcome, entry.id).not.toMatch(sizeAlias);
      expect(entry.name, entry.id).not.toMatch(sizeAlias);
      for (const label of [outcome, entry.name]) expect(label, entry.id).not.toMatch(width);
    }
  });

  test('orders product areas and leads each named site with its public destination', async () => {
    const categories = new Set(visibleStories(ui).map((entry) => entry.title.split('/')[0]));
    expect([...categories]).toEqual([
      'Design Foundations',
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
    expect(zones.slice(0, 4)).toEqual([
      'Zones/Discovery/Zones',
      'Zones/Discovery/Realms',
      'Zones/Discovery/Books',
      'Zones/Discovery/Anime',
    ]);
    expect(first.get('Discover/Browse by Type')?.name).toBe('Home');
    expect(first.get('Zones/Encyclopedia/The Siltglass Meridian')?.id).toBe('zones-work-encyclopedia--home');
    expect(visibleStories(library)[0]?.id).toBe('library-installed-games--returning-player');
    expect(visibleStories(account)[0]?.id).toBe('account-site-home--signed-in');
    expect(visibleStories(indexes.browser)[0]?.id).toBe('workspace-new-tab--research-desk');
    expect(visibleStories(vault)[0]?.id).toBe('everyday--studio-accounts');
    for (const [title, entry] of first) {
      if (/^Zones\/(Discovery|Encyclopedia)\//.test(title)) expect(entry.name, title).toBe('Home');
      if (/^(Realms|Zones)\/[^/]+$/.test(title)) expect(['Home', 'Catalogue'], title).toContain(entry.name);
    }
    const books = [...first.keys()].filter((title) => title.startsWith('Book/Works/'));
    expect(books[0]).toBe('Book/Works/Dream of the Red Chamber');
    expect(first.get(books[0]!)?.id).toBe('book-works-dream-of-the-red-chamber--signed-out');
    expect(web['book-works-ratings-and-reviews--member-readback']?.title).toBe('Book/Works/Ratings and Reviews');
    expect(web['pages-library-books--editions']?.title).toBe('Book/Works/The Atlas of Borrowed Days');
    expect(first.get('Book/Catalogue')?.id).toBe('pages-books-catalogue--public-entry');
    expect(stories.find((entry) => entry.title.startsWith('Library/'))?.id).toBe('pages-library-entries--mixed-shelf');
    expect(first.get('Library/Shelf/Team asset purchases')?.id).toBe(
      'patterns-library-team-asset-purchases--choose-license',
    );
    expect(first.get('Discover/Collections/Public collection filters')?.id).toBe(
      'pages-library-public-collection-filters--browse',
    );
    const studio = stories.filter((entry) => entry.title.startsWith('Studio/'));
    expect(studio.slice(0, 2).map((entry) => entry.id)).toEqual([
      'pages-studio-entry--overview',
      'pages-studio-entry--works',
    ]);
    expect(studio.find((entry) => entry.title.startsWith('Studio/Books/'))?.id).toBe(
      'pages-studio-manuscript--placed-chapter',
    );
    expect(first.get('Studio/Replies to my writing')?.id).toBe('creator-center-replies-to-my-writing--discussions');
    expect(first.get('Studio/Insights')?.id).toBe('studio-insights-operational-activity--author-choosing-a-book');
    for (const entry of stories) {
      if (entry.title.startsWith('Book/Works/') && entry.name === 'Home')
        expect(first.get(entry.title)?.id, entry.title).toBe(entry.id);
    }

    await withPage(async (page) => {
      await overview(page);
      const tree = page.locator('#storybook-explorer-tree');
      const sidebar = (await tree.innerText()).split('\n');
      const roots = new Set(stories.map((entry) => entry.title.split('/')[0]!));
      expect([...roots].slice(0, 4)).toEqual(['Zones', 'Book', 'Library', 'Studio']);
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

  test('Overview shows the published build and links to visible destinations in every catalogue', async () => {
    const metadata = JSON.parse(readFileSync(resolve(output, 'build.json'), 'utf8'));
    expect(metadata.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(new Date(metadata.builtAt).toISOString()).toBe(metadata.builtAt);
    await withPage(async (page) => {
      const docs = await overview(page, 'locale:zh-Hant');
      await docs.getByText(metadata.commit, { exact: true }).waitFor();
      await docs.getByText(metadata.builtAt, { exact: true }).waitFor();
      await page.getByText('REZICS Browser', { exact: true }).waitFor();
      const links = await docs.locator('a[href*="?path="]').evaluateAll((nodes) =>
        nodes.map((node) => ({
          path: new URL((node as HTMLAnchorElement).href).searchParams.get('path')!,
          target: node.getAttribute('target'),
        })),
      );
      for (const { path, target } of links) {
        expect(target, path).toBe('_parent');
        const [, type, id] = path.split('/');
        const prefix = id!.indexOf('_');
        const catalogue = prefix < 0 ? web : indexes[id!.slice(0, prefix) as keyof typeof indexes];
        const entry = catalogue?.[id!.slice(prefix + 1)];
        expect(entry?.type, path).toBe(type);
        expect(entry?.tags, path).toContain('dev');
      }
      const paths = links.map(({ path }) => path);
      for (const path of [
        '/docs/journeys--docs',
        '/story/zones-books--index',
        '/story/book-works-dream-of-the-red-chamber--signed-out',
        '/story/book-works-dream-of-the-red-chamber--home',
        '/story/pages-library-books--home',
        '/story/pages-library-entries--mixed-shelf',
        '/story/pages-studio-entry--overview',
        '/story/pages-studio-entry--works',
        '/story/pages-studio-manuscript--placed-chapter',
        '/story/pages-studio-manuscript--append-review',
        '/story/pages-studio-manuscript--chapter-release',
        '/story/book-works-review-composer--write-a-review',
        '/story/patterns-collection-editor--details',
        '/story/zones-books--home',
        '/story/zones-candidates-anime--admitted-preview-deferred',
        '/story/zones-candidates-anime--index',
        '/story/zones-work-encyclopedia--home',
        '/docs/library_overview--docs',
        '/story/library_library-installed-games--returning-player',
        '/story/library_hosts-launcher-package-install-review--changes-ready',
        '/docs/account_overview--docs',
        '/story/account_account-site-home--signed-in',
        '/story/account_pages-account-consent-permissions--review-unnamed-applications',
        '/story/pages-library-entries--filtered-empty',
        '/docs/browser_overview--docs',
        '/story/browser_workspace-new-tab--research-desk',
        '/story/browser_workspace-local-links--moved-file',
        '/story/browser_workspace-remote-servers--saved-destination',
        '/story/browser_workspace-agents--concurrent-requests',
        '/story/browser_connect-side-panel--saved-conversations',
        '/story/browser_scripts-manager--catalogue',
        '/story/browser_website-integration-web-clipper--wikipedia-passage',
        '/docs/vault_overview--docs',
        '/story/vault_everyday--studio-accounts',
        '/story/vault_sync--two-conflicting-edits',
        '/story/vault_history--before-password-rotation',
        '/story/discover-browse-by-type--home',
        '/story/zones-realm-directory--home',
        '/story/zones-zone-directory--home',
        '/story/zones-game--home',
        '/story/realms-readers-across-languages--home',
        '/docs/discovery-directories-discovery-card--docs',
        '/docs/ui_overview--docs',
        '/story/ui_media-cover-card--row',
      ])
        expect(paths).toContain(path);

      await docs.getByRole('link', { name: 'Realm - Readers Across Languages', exact: true }).press('Enter');
      await docs.getByRole('heading', { name: 'Readers Across Languages', exact: true }).waitFor();
      expect(new URL(page.url()).searchParams.get('globals')).toContain('locale:zh-Hant');
      const search = page.getByPlaceholder('Find components');
      await search.fill('Discovery Card');
      await page.getByRole('option').filter({ hasText: 'Discovery Card' }).first().waitFor();
    });
  }, 120_000);

  test('Journeys keeps every step of a matching task and restores a filtered return', async () => {
    await withPage(async (page) => {
      const docs = await overview(page, 'locale:zh-Hant');
      await docs.getByRole('link', { name: 'Journeys', exact: true }).press('Enter');
      await docs.getByRole('link', { name: 'Tags and catalogue' }).press('Enter');
      await docs.getByRole('heading', { name: 'Assess a tag' }).waitFor();
      const search = docs.getByRole('searchbox', { name: 'Filter journeys' });
      const id = 'pages-work-tag-reading--time-loop-vote';
      await search.fill('https://storybook.rezics.com/?path=/story/' + id + '&globals=locale:zh-Hans');
      const steps = docs.getByRole('navigation', { name: 'Reader tasks' }).getByRole('listitem');
      expect(await steps.count()).toBe(3);
      await docs.getByRole('link', { name: 'All journeys' }).press('Enter');
      await docs.getByRole('heading', { name: 'Reader journeys' }).waitFor();
      await search.fill('Find a long book');
      await docs.getByRole('link', { name: 'Check matching books' }).waitFor();
      expect(await docs.getByRole('link', { name: 'Find a long book', exact: true }).getAttribute('href')).toBe(
        'https://handbook.rezics.com/products/knowledge/search/#find-a-long-book',
      );
      await search.fill('標籤投票');
      const vote = docs.getByRole('link', { name: 'Vote on Time loop' });
      await vote.press('Enter');
      await page.waitForURL((url) => url.searchParams.get('path') === '/story/' + id);
      expect(new URL(page.url()).searchParams.get('globals')).toContain('locale:zh-Hant');
      await page.goBack();
      await vote.waitFor();
      expect(await search.inputValue()).toBe('標籤投票');
      expect(await vote.evaluate((link) => link === link.ownerDocument.activeElement)).toBe(true);

      // The public-links example belongs to two tasks. Return to the one that was opened.
      await search.fill('lists');
      const saved = docs.locator('[data-journey="Check which saved links are public"]');
      await saved.locator('summary').press('Enter');
      const publicLinks = saved.getByRole('link', { name: 'View the public links' });
      await publicLinks.press('Enter');
      await page.waitForURL((url) => url.searchParams.get('path') === '/story/pages-library-saved-links--shared-links');
      await page.goBack();
      await publicLinks.waitFor();
      expect(await publicLinks.evaluate((link) => link === link.ownerDocument.activeElement)).toBe(true);
    });
  }, 120_000);

  test('the visitor toolbar replaces the reader without changing the book results story, locale or width', async () => {
    await withPage(async (page) => {
      const id = 'discover-search-book-results--complete-book-list';
      const frame = await openStory(page, id, webStoryViewports.desktop1280, 'locale:zh-Hans');
      const inbox = frame.locator('header a[href*="/inbox"]');
      const signIn = frame.locator('header [data-shell-sign-in]');
      const book = frame.locator('main [data-search-hit]').first();
      const shelf = frame.locator('main [data-slot="feed-library-action"]');
      await inbox.waitFor();
      await shelf.first().waitFor();
      expect(await signIn.count()).toBe(0);

      await switchVisitor(page, 'Signed in');
      await signIn.waitFor();
      await book.waitFor();
      expect(await inbox.count()).toBe(0);
      expect(await shelf.count()).toBe(0);
      const params = new URL(page.url()).searchParams;
      expect(params.get('path')).toBe(`/story/${id}`);
      expect(params.get('globals')).toContain('visitor:guest');
      expect(await frame.locator('html').getAttribute('lang')).toBe('zh-Hans');
      expect(await frame.evaluate(() => window.innerWidth)).toBe(1280);

      await switchVisitor(page, 'Guest');
      await inbox.waitFor();
      await shelf.first().waitFor();
      expect(await signIn.count()).toBe(0);

      const guest = await openStory(page, 'pages-discovery-home--signed-out', webStoryViewports.desktop1280);
      await guest.locator('header [data-shell-sign-in]').waitFor();
      const pinned = page.getByRole('button', { name: 'Visitor Guest', exact: true });
      expect(await pinned.getAttribute('aria-disabled')).toBe('true');
    });
  }, 120_000);

  test('Account Home keeps language and theme while the composed visitor changes', async () => {
    await withPage(async (page) => {
      const home = 'account-site-home--signed-in';
      await page.goto(`${server.url}index.html?path=/story/${home}&globals=locale:ja;theme:dark`);
      await page.waitForURL((url) => url.searchParams.get('path') === `/story/account_${home}`);
      const preview = page.frameLocator('#storybook-ref-account');
      const document = preview.locator('html.dark[lang="ja"]');
      const email = document.getByText('reader@example.test', { exact: true });
      await email.waitFor();
      await switchVisitor(page, 'Signed in');
      await document.locator('a[href="/login"]').first().waitFor();
      expect(await email.count()).toBe(0);
      await switchVisitor(page, 'Guest');
      await email.waitFor();
    });
  }, 120_000);

  test('related clips open a saved conversation within the composed preview and retain the side panel search', async () => {
    await withPage(async (page) => {
      const path = '/story/browser_connect-web-clipper--related-on-this-device';
      await page.goto(`${server.url}index.html?path=${path}&globals=theme:dark`);
      const preview = page.frameLocator('#storybook-ref-browser').locator('html.dark');
      const title = 'Tides and the missing ferry bell';
      const result = preview.getByRole('link', { name: new RegExp('^' + title) });
      await result.click();
      await preview.getByRole('heading', { name: title, exact: true }).waitFor();
      await preview.getByRole('button', { name: 'Back to side panel' }).click();
      await result.waitFor();
      expect(await preview.getByRole('searchbox', { name: 'Subject search' }).inputValue()).toBe('Tides');
      expect(new URL(page.url()).searchParams.get('path')).toBe(path);
      expect(page.context().pages()).toHaveLength(1);
    });
  }, 120_000);

  test('the original Vault trash bookmark selects the moved note and keeps the theme', async () => {
    await withPage(async (page) => {
      await page.goto(`${server.url}index.html?path=/story/vault_everyday--deleted-note&globals=theme:dark`);
      await page.waitForURL((url) => url.searchParams.get('path') === '/story/vault_items-trash--deleted-note');
      const vaultFrame = page.frameLocator('#storybook-ref-vault');
      await vaultFrame.locator('html.dark').getByRole('button', { name: 'Restore from trash' }).waitFor();
    });
  }, 120_000);

  test('opens REZICS Library from Overview and follows the original installation bookmark', async () => {
    await withPage(async (page) => {
      const docs = await overview(page);
      const filter = docs.getByRole('searchbox', { name: 'Filter examples' });
      await filter.fill('library installed games');
      await filter.press('Tab');
      await page.keyboard.press('Enter');
      const libraryFrame = page.frameLocator('#storybook-ref-library');
      const search = libraryFrame.getByRole('searchbox', { name: 'Search installed games' });
      await search.fill('Orchard');
      await libraryFrame.getByRole('button', { name: /^Apricot Orchard Local game/ }).waitFor();

      const review = 'hosts-launcher-package-install-review--changes-ready';
      await page.goto(`${server.url}index.html?path=/story/${review}`);
      await page.waitForURL((url) => url.searchParams.get('path') === `/story/library_${review}`);
      await libraryFrame.getByRole('list', { name: 'Package changes' }).waitFor();
    });
  }, 120_000);

  test('opens the canonical UI foundations from the Web sidebar and combines independent filters', async () => {
    await withPage(async (page) => {
      const docs = await overview(page, 'theme:dark');
      await page.locator('#storybook-explorer-tree').getByText('Design Foundations', { exact: true }).first().click();
      await docs.getByRole('link', { name: 'Open Design Foundations' }).click();
      await page.waitForURL(
        (url) => url.searchParams.get('path') === '/story/ui_design-foundations-overview--foundations',
      );
      const preview = page.frameLocator('#storybook-ref-ui');
      await preview.locator('html.dark').waitFor();
      const unread = preview.getByRole('button', { name: 'Unread', exact: true });
      await unread.click();
      await unread.click();
      await preview.getByRole('button', { name: 'Mention', exact: true }).click();
      expect(await unread.getAttribute('aria-pressed')).toBe('true');
      await preview.getByText('1 of 3 notices').waitFor();
      await preview.getByRole('button', { name: 'All', exact: true }).click();
      await preview.getByText('2 of 3 notices').waitFor();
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

  for (const viewport of Object.values(webStoryViewports)) {
    const phone = viewport.name === 'phone390';

    test(`Collection Details edits a populated draft in the site shell at ${viewport.name}`, async () => {
      await withPage(async (page) => {
        const frame = await openStory(page, 'patterns-collection-editor--details', viewport);
        const title = frame.getByRole('textbox', { name: en.library_collection_title, exact: true });
        expect(await frame.locator('[data-shell-header]').isVisible()).toBe(true);
        const original = await title.inputValue();
        expect(original.trim()).not.toBe('');
        await title.fill(`${original} (revised)`);
        await title.blur();
        expect(await title.inputValue()).toBe(`${original} (revised)`);
      }, phone);
    }, 60_000);

    test(`work references and game proposal review fit the selected ${viewport.name} preview`, async () => {
      await withPage(async (page) => {
        // The plays exercise disclosure focus and wrapping, then proposal targets for each pointer type.
        const character = await openStory(
          page,
          'pages-catalogue-character-identity-and-credit-editor--long-work-reference',
          viewport,
        );
        const reference = character.locator('[data-slot="fictional-work-reference"]');
        await reference.getByRole('link').waitFor();
        await reference.locator('details[open]').waitFor();

        const game = await openStory(page, 'pages-catalogue-game-and-visual-novel-work-editor--proposed', viewport);
        expect(await game.evaluate(() => window.matchMedia('(pointer: coarse)').matches)).toBe(phone);
        await game.getByRole('heading', { name: en.candidate_proposed, exact: true }).waitFor();
      }, phone);
    }, 120_000);
  }

  test('phone search restores the selected facet after a result visit', async () => {
    await withPage(async (page) => {
      const frame = await openStory(page, 'pages-discovery-search--active-facet', webStoryViewports.phone390);
      const filters = frame.getByRole('dialog', { name: new RegExp(en.search_filters) }).locator('form#search-filters');
      expect(await filters.getByRole('checkbox', { name: 'Fable' }).isChecked()).toBe(true);
    }, true);
  }, 60_000);

  test('the account pattern inherits the manager locale and theme without a surrounding site shell', async () => {
    await withPage(async (page) => {
      const frame = await openStory(
        page,
        'patterns-account-shell--signed-in',
        webStoryViewports.desktop1280,
        'locale:ja;theme:dark',
      );
      await frame.locator('html[lang="ja"].dark').waitFor();
      await frame.getByRole('main', { name: 'Shell controls' }).waitFor();
      expect(await frame.getByRole('banner').count()).toBe(0);
      expect(await frame.getByRole('navigation').count()).toBe(0);
    });
  }, 60_000);

  const edition = 'patterns-commerce-creator-edition-disclosure';

  test('editing the selected edition draft cannot enable creation without a credential', async () => {
    await withPage(async (page) => {
      const frame = await openStory(page, `${edition}--normal`, webStoryViewports.desktop1280);
      const main = frame.getByRole('main');
      const title = main.getByRole('textbox', { name: en.creator_title });
      await title.fill('Revised offer title');
      await title.blur();
      expect(await title.inputValue()).toBe('Revised offer title');
      expect(await main.getByRole('button', { name: en.creator_create }).isDisabled()).toBe(true);
    });
  }, 60_000);

  test('edition details fit the phone and disappear on loss of authority', async () => {
    await withPage(async (page) => {
      const long = await openStory(page, `${edition}--long-title-and-licence`, webStoryViewports.phone390);
      const main = long.getByRole('main');
      expect(await main.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      const retired = await openStory(page, `${edition}--authority-retired`, webStoryViewports.phone390);
      const denied = retired.getByRole('main');
      await denied.getByRole('status').getByText(en.creator_denied).waitFor();
      expect(await denied.locator('form, details').count()).toBe(0);
    }, true);
  }, 120_000);

  test('cover density changes visible columns while phone cards keep separate, reachable controls', async () => {
    await withPage(async (page) => {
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
      const phone = await layout('default', webStoryViewports.phone390.width);
      expect(phone.columns).toBe(2);
      expect(phone.gap).toBeCloseTo(8, 0);
      expect(phone.overflow).toBe(false);
      const first = page.locator('[data-slot="cover-grid"]').getByRole('article').first();
      const link = first.getByRole('link');
      const title = await link.innerText();
      const href = await link.getAttribute('href');
      expect(href).toContain('/en/subjects/');
      await first.getByRole('progressbar').waitFor();
      await first.getByRole('button', { name: en.library_entry_actions.replace('{title}', title) }).click();
      await page.getByText(en.library_remove, { exact: true }).click();
      const original = page.getByRole('link', { name: title, exact: true });
      await original.waitFor({ state: 'detached' });
      await page.getByRole('button', { name: en.library_label_undo }).click();
      await original.waitFor();
      expect(await original.getAttribute('href')).toBe(href);
      await first.getByRole('progressbar').waitFor();
      const desktop = webStoryViewports.desktop1280.width;
      const standard = await layout('default', desktop);
      expect(standard.columns).toBeGreaterThanOrEqual(7);
      expect(standard.columns).toBeLessThanOrEqual(9);
      expect((await layout('small', desktop)).columns).toBeGreaterThan(standard.columns);
      expect((await layout('large', desktop)).columns).toBeLessThan(standard.columns);
    });
  }, 120_000);
});
