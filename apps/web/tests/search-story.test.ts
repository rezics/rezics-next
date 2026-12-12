import { afterAll, expect, test } from 'bun:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import generalSearch from '../src/kernel/recorded/search.json';
import typedSearch from '../src/kernel/recorded/search-typed.json';
import { chromium, type Browser, type Page } from 'playwright';
import { cleanupAll, ownNodeProcess, type ProcessCustody } from './support/server-custody.ts';

const app = join(import.meta.dir, '..');
const root = resolve(app, '../..');
const ui = join(root, 'packages/ui');
const timeout = 900_000;
const executable = (name: string) =>
  [app, ui].map((directory) => join(directory, 'node_modules/.bin', name)).find(existsSync)!;
let child: ChildProcess | undefined;
let storybookCustody: ProcessCustody | undefined;
let browser: Browser | undefined;
let serverPromise: Promise<string> | undefined;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

async function storybook(): Promise<string> {
  const port = await freePort();
  child = spawn(executable('storybook'), ['dev', '--ci', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: app,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: '1', STORYBOOK_DISABLE_TELEMETRY: '1' },
  });
  const custody = (storybookCustody = ownNodeProcess(child, { label: 'Search Storybook' }));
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
    { label: 'Search browser', run: () => browser?.close(), timeoutMs: 5000 },
    { label: 'Search Storybook group', run: () => storybookCustody?.close(), timeoutMs: 7000 },
  ]);
});

async function openStory(story: string, width: number): Promise<Page> {
  serverPromise ??= storybook();
  const origin = await serverPromise;
  browser ??= await chromium.launch();
  const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(`${origin}/iframe.html?id=pages-discovery-search--${story}&viewMode=story&globals=locale:en`, {
    waitUntil: 'networkidle',
  });
  await page.locator('html[data-hydrated]').waitFor();
  await page.locator('[data-search-overlay-results] [data-search-results]').waitFor();
  return page;
}

// Home remains mounted behind the dialog and may show books with the same title.
function resultRow(page: Page, label: string) {
  return page
    .locator('[data-search-overlay-results] [data-search-results]')
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: label, exact: true }) });
}

test(
  'both visitors see the two recorded Books in order with their own Subject destinations',
  async () => {
    for (const story of ['signed-out', 'signed-in']) {
      const page = await openStory(story, 390);
      try {
        const titles = page.locator('[data-search-overlay-results] [data-search-results] a[data-slot="list-row-link"]');
        await titles.last().waitFor();
        expect(await titles.allTextContents()).toEqual(generalSearch.subjects.map((book) => book.labels.en));
        for (const book of generalSearch.subjects) {
          const row = resultRow(page, book.labels.en);
          await row.getByText('Book', { exact: true }).waitFor();
          const title = row.getByRole('link', { name: book.labels.en, exact: true });
          expect(await title.getAttribute('href')).toStartWith(`/en/subjects/${book.id}/`);
        }
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

test(
  'the typed result retains its description, type and leading genre link for both visitors',
  async () => {
    const book = typedSearch.subjects[0]!;
    const genre = book.facts['schema:genre'][0]!;
    for (const story of ['typed', 'member-book-return']) {
      const page = await openStory(story, 1280);
      try {
        const row = resultRow(page, book.labels.en);
        await row.getByText(book.descriptions.en, { exact: true }).waitFor();
        await row.getByText('Book', { exact: true }).waitFor();
        const fact = row.getByRole('link', { name: genre.labels.en, exact: true });
        expect(await fact.getAttribute('href')).toStartWith(`/en/subjects/${genre.id}/`);
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);
