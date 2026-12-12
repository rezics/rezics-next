import { afterAll, expect, test } from 'bun:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import collection from '../src/kernel/recorded/library-collection.json';
import collectionMembers from '../src/kernel/recorded/library-collection-members.json';
import collections from '../src/kernel/recorded/library-collections.json';
import copies from '../src/kernel/recorded/library-copies.json';
import entries from '../src/kernel/recorded/library-entries.json';
import follows from '../src/kernel/recorded/library-follows.json';
import progressChanges from '../src/kernel/recorded/library-progress-changes.json';
import progressSessions from '../src/kernel/recorded/library-progress-sessions.json';
import publishedLog from '../src/kernel/recorded/library-published-log.json';
import { installPageStory } from './support/page-story.ts';
import { chromium, type Browser, type Page } from 'playwright';
import { cleanupAll, ownNodeProcess, type ProcessCustody } from './support/server-custody.ts';

const app = join(import.meta.dir, '..');
const locales = ['en', 'ja'];
const timeout = 900_000;
let child: ChildProcess | undefined;
let storybookCustody: ProcessCustody | undefined;
let browser: Browser | undefined;
type Storybook = { origin: string; entries: Record<string, { id: string; type: string }> };
let serverPromise: Promise<Storybook> | undefined;

type Messages = Record<string, string>;
const messages = new Map<string, Messages>();
const pages = [
  {
    id: 'pages-library-entries',
    owner: 'signed-in',
    heading: (own: Messages) => own.library_heading!,
    item: entries.libraryEntries[0]!.subject.label.value,
  },
  {
    id: 'pages-library-collections',
    owner: 'many-collections',
    heading: (own: Messages) => own.library_collections_heading!,
    item: collections.collections[0]!.title,
  },
  {
    id: 'pages-library-copies',
    owner: 'many-copies',
    heading: (own: Messages) => own.library_copy_heading!,
    item: copies.copies[0]!.subject.label,
  },
  {
    id: 'pages-library-following',
    owner: 'signed-in',
    heading: (own: Messages) => own.library_following_heading!,
    item: follows.follows[0]!.target.label,
  },
  {
    id: 'pages-library-progress',
    owner: 'signed-in',
    heading: (own: Messages) => own.library_progress_heading!,
    item: progressSessions.progressSessions[0]!.subject.label,
  },
  {
    id: 'pages-library-progress-session',
    owner: 'signed-in',
    heading: (own: Messages) => own.library_progress_heading!,
    item: progressChanges.changes[0]!.intent.locator,
  },
  {
    id: 'pages-library-collection',
    owner: 'signed-in',
    heading: () => collection.collection.title,
    item: collectionMembers.members[0]!.subject.label.value,
  },
  {
    id: 'pages-library-published-log',
    owner: 'signed-in',
    heading: (own: Messages) => own.library_logs_page_heading!,
    item: publishedLog.publishedLog.note,
  },
] as const;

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

async function storybook(): Promise<Storybook> {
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
      const response = await fetch(`${origin}/index.json`, { signal: AbortSignal.timeout(10_000) });
      if (response.ok) {
        const { entries } = (await response.json()) as Pick<Storybook, 'entries'>;
        return { origin, entries };
      }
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

async function readMessages(locale: string): Promise<Messages> {
  const cached = messages.get(locale);
  if (cached) return cached;
  const catalogue: Messages = await Bun.file(join(app, 'messages', `${locale}.json`)).json();
  messages.set(locale, catalogue);
  return catalogue;
}

async function openStory(id: string, locale: string, width: number) {
  const { origin, entries } = await (serverPromise ??= storybook());
  const entry = entries[id];
  if (entry?.type !== 'story' || entry.id !== id) throw new Error(`Missing Storybook story ${id}`);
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
    for (const spec of pages) {
      for (const locale of locales) {
        const own = await readMessages(locale);
        const opened = await openStory(`${spec.id}--${spec.owner}`, locale, 1280);
        try {
          await expectRendered(opened.page, own, spec.heading(own), spec.item);
          const main = opened.page.getByRole('main');
          if (spec.id === 'pages-library-collection') {
            const hero = main.locator('[data-slot="collection-hero"]');
            expect(await hero.innerText(), 'the owner sees visibility').toContain(own.library_visibility_public!);
            await hero.getByRole('button', { name: own.library_collection_add_items!, exact: true }).waitFor();
          }
          if (spec.id === 'pages-library-published-log')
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
    for (const spec of pages.filter((page) =>
      ['pages-library-collection', 'pages-library-published-log'].includes(page.id),
    )) {
      for (const locale of locales) {
        const own = await readMessages(locale);
        const opened = await openStory(`${spec.id}--signed-out`, locale, 1280);
        try {
          await expectRendered(opened.page, own, spec.heading(own), spec.item);
          expect(
            await opened.page
              .getByRole('banner')
              .getByRole('link', { name: own.account_sign_in!, exact: true })
              .count(),
          ).toBe(1);
          const main = opened.page.getByRole('main');
          if (spec.id === 'pages-library-collection') {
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
      const following = await openStory('pages-library-following--signed-in', 'en', width);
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

      const subject = await openStory('pages-subjects-subject--signed-in', 'en', width);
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
    const opened = await openStory('pages-library-following--signed-in', 'en', 1280);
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
      const { page, context } = await openStory('pages-library-collections--no-collections', locale, width);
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
    for (const [id, selector, text] of [
      [
        'pages-library-games--main',
        '[data-slot="native-text-disclosure"]',
        'The route clues are occasionally too easy to miss',
      ],
      [
        'pages-library-anime--series',
        '[data-slot="summary-disclosure"]',
        'The first season follows a year of departures and reunions',
      ],
    ] as const) {
      for (const [locale, width] of [
        ['zh-Hant', 390],
        ['en', 1366],
      ] as const) {
        const { page, context } = await openStory(id, locale, width);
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
    for (const id of [
      'pages-library-personal-library--pinned-collections',
      'pages-library-collections--collections-nine-pins',
      'patterns-library-navigation--selector-open',
    ] as const) {
      const opened = await openStory(id, 'en', 390);
      try {
        const canvas = opened.page.locator('body');
        const menu = opened.page.locator('[data-slot="drawer-content"]');
        if (id === 'patterns-library-navigation--selector-open') await menu.waitFor({ state: 'visible' });
        await canvas.waitFor({ state: 'visible' });
        const width = await opened.page.evaluate(() => ({
          client: document.documentElement.clientWidth,
          scroll: document.documentElement.scrollWidth,
        }));
        expect(width.scroll, `${id} fits within ${width.client}px`).toBeLessThanOrEqual(width.client);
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
    const opened = await openStory('pages-library-collections--pin-at-capacity', 'en', 1280);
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
