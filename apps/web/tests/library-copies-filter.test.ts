import { Window } from 'happy-dom';
import releaseRecording from '../src/kernel/recorded/definitions-release.json';
import { libraryBrowserSuite } from './support/library-browser.ts';
import { afterAll, expect, test as bunTest } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';

const timeout = 300_000;
const scopes = ['openid'];
const pageLimit = '100';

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
const edition = id(11);
const hiddenSubjectId = 'unavailable-subject-should-not-appear';
const unownedEdition = id(21);
const hiddenEdition = id(12);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type CopyStatus = 'ordered' | 'owned' | 'lent' | 'disposed';
type Subject = { id: string; label: string; type: string } | null;
type StoredCopy = {
  id: string;
  accountId: string;
  subjectId: string;
  subject: Subject;
  status: CopyStatus;
  revision: number;
  location: string | null;
  source: string | null;
  acquiredOn: string | null;
  disposedOn: string | null;
  note: string | null;
};
const zebra: Subject = { id: edition, label: 'Zebra story', type: 'book' };
const copies: StoredCopy[] = [];
let serial = 100;
function make(input: Omit<StoredCopy, 'id' | 'revision'> & { revision?: number }): StoredCopy {
  serial += 1;
  return { id: id(serial), revision: input.revision ?? 1, ...input };
}
function seedDefault() {
  copies.length = 0;
  serial = 100;
  copies.push(
    make({
      accountId: 'alice',
      subjectId: edition,
      subject: zebra,
      status: 'owned',
      location: 'Study',
      source: 'Bookshop',
      acquiredOn: '2030-01-01',
      disposedOn: null,
      note: 'First copy',
    }),
    make({
      accountId: 'alice',
      subjectId: hiddenSubjectId,
      subject: null,
      status: 'ordered',
      location: null,
      source: null,
      acquiredOn: null,
      disposedOn: null,
      note: 'Waiting',
    }),
    make({
      accountId: 'blake',
      subjectId: edition,
      subject: zebra,
      status: 'owned',
      location: 'Vault',
      source: 'Private',
      acquiredOn: '2030-01-02',
      disposedOn: null,
      note: 'Secret other copy',
    }),
  );
}
seedDefault();

type Call = {
  method: string;
  path: string;
  search: string;
  view: string | null;
  limit: string | null;
  cursor: string | null;
  revision: string | null;
  body: unknown;
  key: string | null;
  authorization: string | null;
};
const calls: Call[] = [];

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
function reset() {
  calls.length = 0;
  seedDefault();
}
function wire(copy: StoredCopy, full: boolean) {
  const { accountId: _accountId, subject, ...rest } = copy;
  return full ? { ...rest, subject } : rest;
}
const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/platform/exposure') return json({ admitted: ['personal_library'] });
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);
    if (url.pathname === '/v1/definitions/active') return json({ digest: 'copies-filter' });
    if (url.pathname === '/v1/definitions/releases/copies-filter')
      return json({
        digest: 'copies-filter',
        release: {
          types: { book: { library: { profileId: 'legacy-fixed-v1' } } },
          properties: {},
          libraryProfiles: { 'legacy-fixed-v1': releaseRecording.release.libraryProfiles['legacy-fixed-v1'] },
        },
      });
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });

    const accountId = website.actor(request);
    let body: unknown = null;
    if (request.method === 'POST' || request.method === 'PATCH') body = await request.json().catch(() => null);
    calls.push({
      method: request.method,
      path: url.pathname,
      search: url.search,
      view: url.searchParams.get('view'),
      limit: url.searchParams.get('limit'),
      cursor: url.searchParams.get('cursor'),
      revision: url.searchParams.get('revision'),
      body,
      key: request.headers.get('idempotency-key'),
      authorization: request.headers.get('authorization'),
    });
    // Home reads POST /v1/pages/$read with no session. Unknown routes answer 404, as posting.test.ts does,
    // so that read is a missing page rather than a 401 that fails the document.
    if (request.method === 'GET' && url.pathname === `/v1/subjects/${unownedEdition}` && accountId === 'alice')
      return json({ subject: { id: unownedEdition, type: 'book', labels: { en: 'Unowned story' } } });
    const copyRoute = url.pathname === '/v1/copies' || /^\/v1\/copies\/([^/]+)$/.test(url.pathname);
    if (!copyRoute) return json(problem(404, 'not_found'), 404, true);
    if (!accountId) return json(problem(401, 'unauthorized'), 401, true);
    const key = request.headers.get('idempotency-key');
    const writing = request.method === 'POST' || request.method === 'PATCH' || request.method === 'DELETE';
    if (writing && (!key || key.length < 3)) return json(problem(400, 'invalid_request'), 400, true);

    if (request.method === 'GET' && url.pathname === '/v1/copies') {
      const subjectId = url.searchParams.get('subjectId');
      if (subjectId !== null && !uuid.test(subjectId)) return json(problem(400, 'invalid_request'), 400, true);
      const cursor = url.searchParams.get('cursor');
      const owned = copies.filter(
        (copy) => copy.accountId === accountId && (!subjectId || copy.subjectId === subjectId),
      );
      const binding = `${accountId}:${subjectId ?? 'all'}:`;
      let offset = 0;
      if (cursor) {
        if (!cursor.startsWith(binding)) return json(problem(400, 'invalid_cursor'), 400, true);
        offset = Number(cursor.slice(binding.length));
        if (!Number.isSafeInteger(offset) || offset < 1 || offset >= owned.length)
          return json(problem(409, 'stale_cursor'), 409, true);
      }
      const limit = Math.min(Number(url.searchParams.get('limit') ?? 100), 100);
      const page = owned.slice(offset, offset + limit);
      return json({
        copies: page.map((copy) => wire(copy, url.searchParams.get('view') === 'FULL')),
        next: offset + limit < owned.length ? `${binding}${offset + limit}` : null,
      });
    }
    return json(problem(404, 'not_found'), 404, true);
  },
});

const { test, site, withBrowserContext, closeContext, cleanupSuite } = libraryBrowserSuite(
  bunTest,
  fake,
  website.clientEnv,
);

const signIn = async (path = '/en') => website.signIn(await site(), path);

async function open(path: string, auth: Awaited<ReturnType<typeof signIn>>) {
  const origin = await site();
  const { value } = await withBrowserContext(
    {
      viewport: { width: 1280, height: 860 },
      reducedMotion: 'reduce',
      javaScriptEnabled: true,
    },
    async (context) => {
      await context.addCookies([
        {
          name: session,
          value: auth.session,
          domain: '127.0.0.1',
          path: '/',
          httpOnly: true,
          secure: true,
          sameSite: 'Lax',
        },
      ]);
      const page = await context.newPage();
      const response = await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      return { page, access: auth.access, origin, response };
    },
  );
  return value;
}
const lists = () => calls.filter((call) => call.method === 'GET' && call.path === '/v1/copies');
const copyRows = 'li[data-slot="list-row"]:has([data-copy-edit-id])';
const parser = new new Window().DOMParser();

async function readPage(path: string, cookie: string) {
  const response = await fetch(`${await site()}${path}`, { headers: { cookie: `${session}=${cookie}` } });
  expect(response.status).toBe(200);
  return parser.parseFromString(await response.text(), 'text/html');
}

afterAll(cleanupSuite);

function seedPaged() {
  reset();
  for (let index = 0; index < 101; index += 1) {
    copies.push({ ...copies[0]!, id: id(1000 + index), note: `Filtered copy ${index}` });
  }
}

test(
  "with a subject in the URL, the copies page lists only the person's copies of that subject, paged",
  async () => {
    seedPaged();
    const path = `/en/library/copies?subjectId=${edition}`;
    const auth = await signIn(path);
    const document = await readPage(path, auth.session);
    expect(document.querySelectorAll(`main ${copyRows}`)).toHaveLength(100);
    expect(document.querySelector('main')!.textContent).not.toContain('Waiting');
    expect(lists()).toHaveLength(1);
    const { page, access } = await open(path, auth);
    try {
      const main = page.locator('main');
      await main.getByText('First copy', { exact: true }).waitFor();
      expect(await main.locator(copyRows).count()).toBe(100);
      expect(await main.innerText()).not.toContain('Waiting');
      expect(await main.innerText()).not.toContain('Secret other copy');
      expect(await main.innerText()).not.toContain(hiddenSubjectId);
      expect(lists().at(-1)?.authorization).toBe(`Bearer ${access}`);
      expect(new URLSearchParams(lists().at(-1)?.search).get('subjectId')).toBe(edition);
      expect(lists().at(-1)).toMatchObject({ view: 'FULL', limit: pageLimit });
      const more = main.locator('a').filter({ hasText: /^More$/ });
      expect(new URL(await more.getAttribute('href'), page.url()).searchParams.get('cursor')).toBe(
        `alice:${edition}:100`,
      );
      await more.click();
      await page.waitForURL(/cursor=/);
      await main.getByText('Filtered copy 100', { exact: true }).waitFor();
      expect(await main.locator(copyRows).count()).toBe(2);
      expect(new URL(page.url()).searchParams.get('subjectId')).toBe(edition);
      expect(lists().at(-1)?.cursor).toBe(`alice:${edition}:100`);
      expect(await more.count()).toBe(0);
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'the filtered list says which subject it shows and links back to all copies',
  async () => {
    reset();
    const path = `/en/library/copies?subjectId=${edition}`;
    const { page, origin } = await open(path, await signIn(path));
    try {
      const main = page.locator('main');
      await main.getByRole('heading', { name: 'Zebra story', level: 1 }).waitFor();
      const all = main.locator('a').filter({ hasText: /^All copies$/ });
      expect(await all.getAttribute('href')).toBe('/en/library/copies');
      await all.click();
      await page.waitForURL(`${origin}/en/library/copies`);
      await main.getByText('Waiting', { exact: true }).waitFor();
      expect(new URLSearchParams(lists().at(-1)?.search).has('subjectId')).toBe(false);

      await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
      await main.getByRole('button', { name: 'Add a copy', exact: true }).click();
      const editor = page.getByRole('dialog').getByRole('form', { name: 'Add a copy' });
      expect(await editor.locator('input[name="subjectId"]').inputValue()).toBe(edition);
      for (const subjectId of [unownedEdition, hiddenEdition]) {
        await page.goto(`${origin}/en/library/copies?subjectId=${subjectId}`, { waitUntil: 'networkidle' });
        await all.waitFor();
        expect(await main.locator(copyRows).count()).toBe(0);
        await main
          .getByRole('heading', { name: subjectId === unownedEdition ? 'Unowned story' : 'Copies', level: 1 })
          .waitFor();
        expect(await main.innerText()).toContain('You have no copies of this item.');
        if (subjectId === unownedEdition) {
          await main.getByRole('button', { name: 'Add a copy', exact: true }).click();
          expect(await editor.locator('input[name="subjectId"]').inputValue()).toBe(subjectId);
        } else {
          expect(await main.getByRole('button', { name: 'Add a copy', exact: true }).count()).toBe(0);
          expect(await main.innerText()).not.toContain(subjectId);
        }
      }
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'a stale or foreign cursor restarts the filtered list from its first page',
  async () => {
    seedPaged();
    const { session: cookie, access } = await signIn();
    for (const cursor of [
      `alice:${edition}:9999`,
      'alice:all:100',
      `alice:${hiddenEdition}:100`,
      `blake:${edition}:100`,
    ]) {
      calls.length = 0;
      const address = `/en/library/copies?subjectId=${edition}&cursor=${encodeURIComponent(cursor)}`;
      const document = await readPage(address, cookie);
      const main = document.querySelector('main')!;
      const rows = main.querySelectorAll(copyRows);
      expect(rows).toHaveLength(100);
      expect(rows[0]!.textContent).toContain('First copy');
      expect(main.textContent).toContain('The first page of the same Copies view is shown.');
      const reads = lists();
      expect(reads.map((call) => call.cursor)).toEqual([cursor, null]);
      for (const call of reads) {
        expect(call).toMatchObject({ authorization: `Bearer ${access}`, view: 'FULL', limit: pageLimit });
        expect(new URLSearchParams(call.search).get('subjectId')).toBe(edition);
      }
    }
  },
  timeout,
);
