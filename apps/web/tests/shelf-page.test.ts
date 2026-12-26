import definitions from '../src/kernel/recorded/definitions-release.json';
import { m } from '../src/paraglide/messages.js';
import { renderedDocument } from './support/rendered-document';
import { libraryBrowserSuite } from './support/library-browser.ts';
import { afterAll, expect, test as bunTest } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';
import type { Page } from 'playwright';

const timeout = 300_000;
const scopes = ['library_entry:list', 'library_entry:read', 'library_entry:update', 'library_entry:delete'];

const website = await websiteIssuer(scopes);

const json = (body: unknown, status = 200, problem = false) =>
  Response.json(body, {
    status,
    headers: {
      'cache-control': 'no-store',
      ...(problem ? { 'content-type': 'application/problem+json' } : {}),
    },
  });

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const day = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * day).toISOString();
const reloadedStamp = '2026-05-01T00:00:00.000Z';

type EntryState = 'planned' | 'in_progress' | 'completed' | 'paused' | 'dropped';
const statuses: EntryState[] = ['in_progress', 'planned', 'completed', 'paused', 'dropped'];
type Entry = {
  subjectId: string;
  state: EntryState;
  audience: 'private' | 'public';
  revision: number;
  createdAt: string;
  updatedAt: string;
  subject: ReturnType<typeof summary>;
};
function summary(n: number, label: string) {
  return {
    id: id(n),
    type: 'schema:Book',
    types: ['schema:Book'],
    label: { value: label, language: 'en' },
    creativeWork: true,
    cover: null,
  };
}
function entry(n: number, state: EntryState, label: string, ago: number, revision = 1): Entry {
  return {
    subjectId: id(n),
    audience: 'private' as const,
    state,
    revision,
    createdAt: daysAgo(ago),
    updatedAt: daysAgo(ago),
    subject: summary(n, label),
  };
}
// A library with `count` entries of one status, newest first, labelled `<prefix> 001`, `<prefix> 002`, …
function many(state: EntryState, prefix: string, count: number, first: number): Entry[] {
  return Array.from({ length: count }, (_, index) =>
    entry(first + index, state, `${prefix} ${String(index + 1).padStart(3, '0')}`, 3),
  );
}
const showcase = (): Entry[] => [
  entry(11, 'in_progress', 'Kokoro', 3),
  entry(12, 'planned', 'Apple story', 4),
  entry(13, 'planned', 'Zebra story', 5),
  entry(14, 'completed', 'Moon story', 6),
];
let entries: Entry[] = showcase();

type Call = {
  method: string;
  path: string;
  key: string | null;
  revision: string | null;
  state: string | null;
  limit: string | null;
  cursor: string | null;
  body: unknown;
};
const calls: Call[] = [];
const reads = () => calls.filter((call) => call.method === 'GET' && call.path === '/v1/libraryEntries');
function reset(next: Entry[] = showcase()) {
  calls.length = 0;
  entries = next;
}
function problem(status: number, code: string) {
  return {
    type: `https://rezics.com/problems/${code}`,
    title: code,
    status,
    code,
    retryable: false,
    effect_status: status === 409 ? 'not_applied' : 'not_applicable',
    request_id: randomUUID(),
  };
}

const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/platform/exposure')
      return json({ admitted: ['personal_library', 'reading_progress', 'library_continue.list', 'collections'] });
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);

    if (url.pathname === '/v1/definitions/active') return json({ digest: definitions.digest });
    if (url.pathname.startsWith('/v1/definitions/releases/')) return json(definitions);
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    const body = request.method === 'PUT' ? await request.json().catch(() => null) : null;
    calls.push({
      method: request.method,
      path: url.pathname,
      key: request.headers.get('idempotency-key'),
      revision: url.searchParams.get('revision'),
      state: url.searchParams.get('state'),
      limit: url.searchParams.get('limit'),
      cursor: url.searchParams.get('cursor'),
      body,
    });
    if (!/^\/v1\/libraryEntries(\/|$)/.test(url.pathname)) return json(problem(404, 'not_found'), 404, true);
    if (website.actor(request) !== 'alice') return json(problem(401, 'authentication_required'), 401, true);
    if (url.pathname === '/v1/libraryEntries' && request.method === 'GET') {
      const state = url.searchParams.get('state');
      const rows = entries.filter((item) => !state || item.state === state);
      const limit = Math.min(100, Number(url.searchParams.get('limit') ?? 20));
      const offset = Number(url.searchParams.get('cursor')?.replace(/^c/, '') ?? 0);
      const next = offset + limit < rows.length ? `c${offset + limit}` : null;
      return json({ libraryEntries: rows.slice(offset, offset + limit), next });
    }
    const subjectId = /^\/v1\/libraryEntries\/([^/]+)$/.exec(url.pathname)?.[1];
    const current = entries.find((item) => item.subjectId === decodeURIComponent(subjectId ?? ''));
    if (!current) return json(problem(404, 'not_found'), 404, true);
    if (request.method === 'GET') return json({ libraryEntry: current });
    if (request.method === 'PUT') {
      const draft = body as { state?: EntryState; revision?: number };
      if (draft.revision !== current.revision || !draft.state) return json(problem(409, 'conflict'), 409, true);
      current.state = draft.state;
      current.revision += 1;
      current.updatedAt = reloadedStamp;
      const { subject: _subject, ...saved } = current;
      return json({ libraryEntry: saved });
    }
    if (request.method === 'DELETE') {
      if (Number(url.searchParams.get('revision')) !== current.revision)
        return json(problem(409, 'conflict'), 409, true);
      entries = entries.filter((item) => item.subjectId !== current.subjectId);
      return new Response(null, { status: 204 });
    }
    return json(problem(404, 'not_found'), 404, true);
  },
});

const { test, site, withBrowserContext, closeContext, cleanupSuite } = libraryBrowserSuite(
  bunTest,
  fake,
  website.clientEnv,
);

let aliceCookie: Promise<string> | undefined;
const alice = () =>
  (aliceCookie ??= site()
    .then((origin) => website.signIn(origin))
    .then(({ session }) => session));

async function readPage(path: string, cookie?: string) {
  const response = await fetch(`${await site()}${path}`, {
    headers: cookie ? { cookie: `${session}=${cookie}` } : {},
  });
  return { status: response.status, html: await response.text() };
}
function main(html: string) {
  return /<main\b[^>]*>([\s\S]*)<\/main>/.exec(html)?.[1] ?? html;
}
function tracked(html: string) {
  const document = renderedDocument(main(html));
  return document.getElementById('tracked-entries-heading')!.closest('section')!.innerHTML;
}
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const count = (markup: string, pattern: RegExp) => [...markup.matchAll(pattern)].length;
function linksIn(html: string) {
  const found: { href: string; text: string; current: boolean }[] = [];
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    const href = /href="([^"]*)"/.exec(match[1] ?? '')?.[1]?.replaceAll('&amp;', '&');
    if (!href) continue;
    found.push({ href, text: text(match[2]!), current: /aria-current="page"/.test(match[1] ?? '') });
  }
  return found;
}
const links = (html: string) => linksIn(main(html));
const params = (href: string) => new URL(href, 'http://site.test').searchParams;

async function open(path: string, cookie: string): Promise<Page> {
  const origin = await site();
  const { value: page } = await withBrowserContext(
    { viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' },
    async (context) => {
      await context.addCookies([
        { name: session, value: cookie, domain: '127.0.0.1', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' },
      ]);
      const page = await context.newPage();
      await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      return page;
    },
  );
  return page;
}
async function eventually(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 20_000;
  while (!(await check()) && Date.now() < deadline) await Bun.sleep(50);
  expect(await check()).toBe(true);
}
// Escape closes one level of menu at a time: the status submenu first, then the menu.
async function closeMenus(page: Page) {
  for (let level = 0; level < 3 && (await page.getByRole('menu').count()) > 0; level++) {
    await page.keyboard.press('Escape');
    await Bun.sleep(150);
  }
  await page.getByRole('menu').first().waitFor({ state: 'detached' });
}
afterAll(cleanupSuite);

test(
  'the tracked list owns its status filters and Collection navigation is separate',
  async () => {
    reset([...showcase(), ...many('planned', 'Queued', 15, 100)]);
    const cookie = await alice();
    const page = await readPage('/en/library', cookie);
    expect(page.status).toBe(200);
    const body = main(page.html);
    expect(text(body)).toContain('Tracked entries');
    expect(count(body, /<article\b/g)).toBeGreaterThan(0);
    expect(links(page.html).find((link) => link.text === m.library_nav_all_collections())?.href).toBe(
      '/en/library/collections',
    );
    expect(links(page.html).find((link) => link.text === m.library_state_planned())?.href).toBe(
      '/en/library?state=planned',
    );
    expect(reads().filter((call) => !call.state)).toHaveLength(1);

    const filtered = await readPage('/en/library?state=planned', cookie);
    expect(text(main(filtered.html))).toContain('Tracked entries · Planned');
    expect(links(filtered.html).find((link) => link.text === m.library_clear_state())?.href).toBe('/en/library');
    expect(reads().filter((call) => call.state === 'planned')).toHaveLength(1);

    const listed = await readPage('/en/library?layout=list', cookie);
    expect(count(tracked(listed.html), /<li\b/g)).toBeGreaterThan(0);
    expect(count(tracked(listed.html), /<article\b/g)).toBe(0);
  },
  timeout,
);

test(
  'a state filter shows its status in the heading, and grid, list and table layouts page the same list',
  async () => {
    reset([...showcase(), ...many('planned', 'Queued', 26, 100)]);
    const cookie = await alice();
    // One full page and eight remaining planned entries.
    const grid = await readPage('/en/library?state=planned', cookie);
    const gridMain = tracked(grid.html);
    expect(count(gridMain, /<article\b/g)).toBe(20);
    expect(count(gridMain, /<table\b/g)).toBe(0);
    expect(count(gridMain, /<li\b/g)).toBe(0);
    expect(reads().filter((read) => read.state === 'planned')).toHaveLength(1);
    expect(reads().find((read) => read.state === 'planned')).toMatchObject({
      state: 'planned',
      limit: '20',
      cursor: null,
    });
    const more = links(grid.html).find((link) => link.text === m.library_next_page())!;
    expect(params(more.href).get('state')).toBe('planned');
    expect(params(more.href).get('cursor')).toBe('c20');
    expect(params(more.href).has('layout')).toBe(false);

    // A layout change keeps the same source, and paging keeps the chosen size.
    const listed = await readPage('/en/library?state=planned&layout=list&size=l', cookie);
    const listMain = tracked(listed.html);
    expect(count(listMain, /<li\b/g)).toBe(20);
    expect(count(listMain, /<article\b/g)).toBe(0);
    expect(count(listMain, /<table\b/g)).toBe(0);
    const next = links(listed.html).find((link) => link.text === m.library_next_page())!;
    const kept = params(next.href);
    expect([kept.get('state'), kept.get('layout'), kept.get('size')]).toEqual(['planned', 'list', 'l']);
    const clearFilter = links(listed.html).find((link) => link.text === m.library_clear_state())!;
    expect([params(clearFilter.href).get('layout'), params(clearFilter.href).get('size')]).toEqual(['list', 'l']);
    const second = await readPage(next.href, cookie);
    expect(count(tracked(second.html), /<li\b/g)).toBe(8);
    expect(links(second.html).some((link) => link.text === m.library_next_page())).toBe(false);
    expect(reads().at(-1)).toMatchObject({ state: 'planned', cursor: 'c20', limit: '20' });

    const table = await readPage('/en/library?state=planned&layout=table', cookie);
    const tableMain = tracked(table.html);
    expect(count(tableMain, /<table\b/g)).toBe(1);
    expect(count(tableMain, /<article\b/g)).toBe(0);
    expect(count(/<tbody[\s\S]*<\/tbody>/.exec(tableMain)?.[0] ?? '', /<tr\b/g)).toBe(20);

    // Unknown values fall back to the unfiltered grid.
    const unknown = await readPage('/en/library?layout=bogus&size=huge', cookie);
    expect(unknown.status).toBe(200);
    const unknownMain = tracked(unknown.html);
    expect(text(unknownMain)).toContain('Tracked entries');
    expect(count(unknownMain, /<article\b/g)).toBeGreaterThan(0);
    expect(count(unknownMain, /<table\b/g)).toBe(0);
  },
  timeout,
);

test(
  'entry actions send revisioned changes, reload conflicts and disclose what removal preserves',
  async () => {
    reset();
    const page = await open('/en/library?layout=list', await alice());
    try {
      const apple = page.locator('main li').filter({ hasText: 'Apple story' });
      expect(await apple.count()).toBe(1);
      // The menu offers the status change, the subject page and removal.
      const menu = page.getByRole('menu');
      const actions = page.getByRole('button', { name: m.library_entry_actions({ title: 'Apple story' }) });
      await actions.click();
      await menu.getByRole('menuitem', { name: m.library_menu_status() }).click();
      const paused = menu.getByRole('menuitemradio', { name: 'Paused' });
      await paused.waitFor({ state: 'visible' });
      expect(await paused.count()).toBe(1);
      await closeMenus(page);
      await actions.click();
      await menu.getByRole('menuitem', { name: m.library_menu_open() }).waitFor({ state: 'visible' });
      expect(await menu.getByRole('menuitem', { name: m.library_menu_open() }).count()).toBe(1);
      expect(await menu.getByRole('menuitem', { name: m.library_remove_from_library() }).count()).toBe(1);
      await closeMenus(page);

      // Choosing a status sends one revisioned write and keeps the new status on the row.
      calls.length = 0;
      await actions.click();
      await menu.getByRole('menuitem', { name: m.library_menu_status() }).click();
      await page.getByRole('menuitemradio', { name: 'Paused' }).click();
      await closeMenus(page);
      await eventually(() => calls.some((call) => call.method === 'PUT'));
      expect(calls.filter((call) => call.method !== 'GET')).toHaveLength(1);
      expect(calls.find((call) => call.method === 'PUT')).toMatchObject({
        path: `/v1/libraryEntries/${id(12)}`,
        body: { state: 'paused', revision: 1 },
      });
      expect(calls.find((call) => call.method === 'PUT')!.key).toMatch(/^[0-9a-f-]{36}$/);
      await eventually(async () => (await apple.innerText()).includes('Paused'));

      // A conflicting change reloads the entry and shows what it is now.
      entries.find((item) => item.subjectId === id(13))!.state = 'dropped';
      entries.find((item) => item.subjectId === id(13))!.revision = 9;
      const zebra = page.locator('main li').filter({ hasText: 'Zebra story' });
      calls.length = 0;
      await page.getByRole('button', { name: m.library_entry_actions({ title: 'Zebra story' }) }).click();
      await menu.getByRole('menuitem', { name: m.library_menu_status() }).click();
      await page.getByRole('menuitemradio', { name: 'Read', exact: true }).click();
      await closeMenus(page);
      await eventually(() =>
        calls.some((call) => call.method === 'GET' && call.path === `/v1/libraryEntries/${id(13)}`),
      );
      const entryCalls = calls.filter((call) => call.path.startsWith('/v1/libraryEntries'));
      expect(entryCalls.map((call) => `${call.method} ${call.path}`)).toEqual([
        `PUT /v1/libraryEntries/${id(13)}`,
        `GET /v1/libraryEntries/${id(13)}`,
      ]);
      await eventually(async () => (await zebra.innerText()).includes('Dropped'));
      expect(await page.getByRole('status').filter({ hasText: 'Zebra story' }).innerText()).toContain(
        m.library_conflict(),
      );

      // Removal asks first, says what stays, and sends the revision the entry holds.
      calls.length = 0;
      await actions.click();
      await menu.getByRole('menuitem', { name: m.library_remove_from_library() }).click();
      const dialog = page.getByRole('alertdialog');
      expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
      expect(text(await dialog.innerText())).toContain(m.library_remove_description({ title: 'Apple story' }));
      await dialog.getByRole('button', { name: m.library_remove_submit(), exact: true }).click();
      await eventually(() => calls.some((call) => call.method === 'DELETE'));
      expect(calls.find((call) => call.method === 'DELETE')).toMatchObject({
        path: `/v1/libraryEntries/${id(12)}`,
        revision: '2',
      });
      await eventually(async () => (await apple.count()) === 0);
      expect(entries.some((item) => item.subjectId === id(12))).toBe(false);
    } finally {
      await closeContext(page.context());
    }

    // The row changes only that work. The list keeps its state filter and explains why the row left.
    reset();
    const listed = await open('/en/library?state=completed&layout=list', await alice());
    try {
      const row = listed.locator('main li').filter({ hasText: 'Moon story' });
      const state = row.locator('[data-shelf-entry-status="completed"]');
      expect(await state.innerText()).toContain('Read');
      calls.length = 0;
      await state.click();
      await listed.getByRole('menuitemradio', { name: 'Paused' }).click();
      await eventually(async () => (await row.count()) === 0);
      expect(calls.filter((call) => call.method !== 'GET')).toHaveLength(1);
      expect(calls.find((call) => call.method === 'PUT')).toMatchObject({
        path: `/v1/libraryEntries/${id(14)}`,
        body: { state: 'paused', revision: 1 },
      });
      const changed = m.library_shelf_status_filtered({ title: 'Moon story', status: 'Paused' });
      await listed.getByText(changed, { exact: true }).waitFor({ state: 'visible' });
      expect(Object.fromEntries(params(listed.url()))).toMatchObject({ state: 'completed', layout: 'list' });
      expect(await listed.getByRole('link', { name: m.library_clear_state() }).count()).toBe(1);
    } finally {
      await closeContext(listed.context());
    }
  },
  timeout,
);

test(
  'an empty tracked list and empty state filter have honest headings and the filter can be cleared',
  async () => {
    reset([]);
    const cookie = await alice();
    const empty = await readPage('/en/library', cookie);
    expect(empty.status).toBe(200);
    expect(text(main(empty.html))).toContain(m.library_entries_page_empty());
    expect(links(empty.html).find((link) => link.text === m.library_browse())?.href).toBe('/en/catalogue');
    expect(text(main(empty.html))).toContain('Tracked entries');
    expect(links(empty.html).some((link) => link.text === m.library_clear_state())).toBe(false);
    expect(main(empty.html)).not.toContain('name="orderBy"');

    reset(showcase());
    const tab = await readPage('/en/library?state=paused', cookie);
    expect(tab.status).toBe(200);
    expect(text(main(tab.html))).toContain(m.library_filter_empty_title({ status: m.library_state_paused() }));
    expect(text(main(tab.html))).not.toContain(m.library_entries_page_empty());
    expect(count(main(tab.html), /<article\b/g)).toBe(0);
    expect(links(tab.html).find((link) => link.text === m.library_clear_state())?.href).toBe('/en/library');
    const chinese = await readPage('/zh-Hans/library', cookie);
    expect(text(main(chinese.html))).toContain(m.library_continue({}, { locale: 'zh-Hans' }));
  },
  timeout,
);

function expectBoundedReads() {
  expect(reads()).toHaveLength(1);
  // Preferences, Continue and Collection navigation have their own fixed reads.
  const limits: Record<string, string> = {
    '/v1/libraryEntries': '20',
    '/v1/libraryContinue': '6',
    '/v1/collections': '100',
    '/v1/libraryPins': '8',
  };
  const paths = calls.map((call) => call.path);
  expect(new Set(paths).size).toBe(paths.length);
  for (const call of calls) {
    expect(call.method).toBe('GET');
    if (/^\/v1\/accounts\/[^/]+\/preferences$/.test(call.path)) continue;
    expect(limits[call.path]).toBeDefined();
    expect(call.limit).toBe(limits[call.path]);
  }
}

test(
  'the page renders bounded tracked-entry and state pages with constant owner reads as libraries grow',
  async () => {
    const cookie = await alice();
    for (const size of [10, 1000, 10_000]) {
      reset(
        Array.from({ length: size }, (_, index) =>
          entry(1000 + index, statuses[index % statuses.length]!, `Book ${index}`, 3 + (index % 5)),
        ),
      );
      const all = await readPage('/en/library', cookie);
      expect(all.status).toBe(200);
      // Plain HTML, no script needed: one bounded page of tracked entries is in the document.
      const cards = count(tracked(all.html), /<article\b/g);
      expect(cards).toBe(Math.min(size, 20));
      expect(
        reads().filter((call) => !call.state),
        `All at ${size}`,
      ).toHaveLength(1);
      expectBoundedReads();

      calls.length = 0;
      const tab = await readPage('/en/library?state=planned', cookie);
      expect(tab.status).toBe(200);
      expect(count(tracked(tab.html), /<article\b/g)).toBe(Math.min(Math.ceil(size / 5), 20));
      expect(
        reads().filter((call) => call.state === 'planned'),
        `tab at ${size}`,
      ).toHaveLength(1);
      expectBoundedReads();
      calls.length = 0;
    }
  },
  timeout,
);
