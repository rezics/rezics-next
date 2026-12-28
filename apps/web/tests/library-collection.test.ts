import { curatedCollectionFields } from '../src/kernel/fixtures/collection-subject';
import { startDevServer } from './support/dev-server.ts';
import { afterAll, expect, test } from 'bun:test';
import { cleanupAll, withCleanup } from './support/server-custody.ts';
import { randomUUID } from 'node:crypto';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';
import { chromium } from 'playwright';
import { slug } from '@rezics/definitions/slug';

const timeout = 300_000;
const scopes = ['collection:read', 'collection:update', 'collection:delete', 'collection:create'];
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
const stamp = '2026-04-02T15:04:05.000Z';
const hiddenSubjectId = id(98);
const owner = { id: 'alice', handle: 'ada', displayName: 'Ada Lovelace' };
type Visibility = 'private' | 'unlisted' | 'public';
type Subject = { id: string; label: string; type: string } | null;
type Curator = { id: string; handle: string | null; displayName: string | null } | null;
type Member = {
  id: string;
  target: { family: 'subject'; id: string } | null;
  subjectId: string | null;
  note: string | null;
  addedAt: string;
  subject: Subject;
};
type Shelf = ReturnType<typeof curatedCollectionFields> & {
  id: string;
  curatorAccountId: string | null;
  title: string;
  description: string | null;
  visibility: Visibility;
  presentationKind: null;
  presentationKindSource: 'mixed';
  coverSource: 'none';
  revision: number;
  memberCount: number;
  orderEpoch: number;
  createdAt: string;
  updatedAt: string;
  curator: Curator;
  members: Member[];
};

function member(n: number, subject: Subject, note: string | null, subjectId = subject?.id ?? hiddenSubjectId): Member {
  return {
    id: id(3000 + n),
    target: subject ? { family: 'subject', id: subjectId } : null,
    subjectId: subject ? subjectId : null,
    note,
    addedAt: stamp,
    subject,
  };
}
function shelf(
  n: number,
  visibility: Visibility,
  title: string,
  members: Member[],
  description: string | null,
  curator: Curator,
): Shelf {
  return {
    id: id(n),
    curatorAccountId: curator?.id ?? null,
    ...curatedCollectionFields(),
    title,
    description,
    visibility,
    presentationKind: null,
    presentationKindSource: 'mixed',
    coverSource: 'none',
    revision: 1,
    memberCount: members.length,
    orderEpoch: 0,
    createdAt: stamp,
    updatedAt: stamp,
    curator,
    members,
  };
}

const night = shelf(
  1,
  'public',
  'Night shelf',
  [
    member(1, { id: id(11), label: 'Zebra story', type: 'book' }, 'First note'),
    member(2, null, '<script>alert(1)</script>'),
    member(3, { id: id(12), label: 'Apple story', type: 'book' }, 'Third note'),
  ],
  '<b>not bold</b> and **not markdown**',
  owner,
);
const quiet = shelf(
  2,
  'unlisted',
  'Quiet shelf',
  [member(4, { id: id(13), label: 'Always Coming Home', type: 'book' }, null)],
  null,
  owner,
);
const locked = shelf(
  5,
  'private',
  'Locked shelf',
  [member(5, { id: id(14), label: 'Hidden story', type: 'book' }, 'Secret note')],
  'A private description',
  owner,
);
const orphan = shelf(
  6,
  'public',
  'Orphan shelf',
  [member(6, { id: id(15), label: 'Orphan story', type: 'book' }, null)],
  null,
  null,
);
const longMembers = Array.from({ length: 101 }, (_, index) => {
  const n = index + 1;
  const label = `Entry ${String(n).padStart(3, '0')}`;
  return member(100 + n, { id: id(5000 + n), label, type: 'book' }, `Note ${String(n).padStart(3, '0')}`);
});
const long = shelf(4, 'public', 'Long shelf', longMembers, 'One hundred and one entries', owner);
const shelves = new Map([night, quiet, locked, orphan, long].map((item) => [item.id, item]));

type Call = {
  method: string;
  path: string;
  view: string | null;
  limit: string | null;
  cursor: string | null;
  authorization: string | null;
};
const calls: Call[] = [];
const cursors = new Map<string, { collectionId: string; offset: number }>();
let cursorSerial = 0;
let gateClosed = false;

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
  gateClosed = false;
  cursors.clear();
  cursorSerial = 0;
}
function pageOf(item: Shelf, cursor: string | null, limit: number) {
  if (cursor === 'stale') return { stale: true as const };
  let offset = 0;
  if (cursor) {
    const saved = cursors.get(cursor);
    if (!saved || saved.collectionId !== item.id) return { stale: true as const };
    offset = saved.offset;
  }
  const slice = item.members.slice(offset, offset + limit);
  const nextOffset = offset + slice.length;
  let next: string | null = null;
  if (nextOffset < item.members.length) {
    next = `page${++cursorSerial}`;
    cursors.set(next, { collectionId: item.id, offset: nextOffset });
  }
  return { stale: false as const, members: slice, next };
}

// The fixture issues separate credentials for the curator and another reader.
const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    const authorization = request.headers.get('authorization');
    const viewer = website.actor(request);
    if (url.pathname === '/v1/platform/exposure')
      return json({ admitted: gateClosed ? [] : ['collections', 'personal_library'] });
    calls.push({
      method: request.method,
      path: url.pathname,
      view: url.searchParams.get('view'),
      limit: url.searchParams.get('limit'),
      cursor: url.searchParams.get('cursor'),
      authorization,
    });
    if (gateClosed) return json(problem(403, 'platform_closed'), 403, true);
    if (url.pathname === '/v1/viewerActions' && request.method === 'POST' && viewer) {
      const { resources } = (await request.json()) as { resources: { type: string; id: string }[] };
      return json({
        resources: resources.map((resource) => {
          const shelf = resource.type === 'library.collection' ? shelves.get(resource.id) : undefined;
          if (!shelf || (shelf.visibility === 'private' && viewer !== shelf.curatorAccountId))
            return { ...resource, error: 'not_found' };
          const viewerActions =
            viewer === shelf.curatorAccountId
              ? [
                  { action: 'collection:update', operations: ['collection.update', 'collection_member.create'] },
                  { action: 'collection:delete', operations: ['collection.delete'] },
                ]
              : [];
          return { ...resource, viewerActions };
        }),
      });
    }
    const collectionId = /^\/v1\/collections\/([^/]+)$/.exec(url.pathname)?.[1];
    const membersId = /^\/v1\/collections\/([^/]+)\/members$/.exec(url.pathname)?.[1];
    const item = shelves.get(collectionId ?? membersId ?? '');
    if (
      request.method !== 'GET' ||
      !item ||
      ((item.visibility === 'private' || url.searchParams.get('ownerManagement') === 'true') &&
        viewer !== item.curatorAccountId)
    )
      return json(problem(404, 'not_found'), 404, true);
    const full = url.searchParams.get('view') === 'FULL';
    if (collectionId) {
      const { members: _members, ...value } = item;
      return json({ collection: full ? value : { ...value, curator: undefined } });
    }
    const limit = Number(url.searchParams.get('limit') ?? 20);
    const page = pageOf(item, url.searchParams.get('cursor'), Number.isInteger(limit) && limit > 0 ? limit : 20);
    if (page.stale) return json(problem(409, 'stale_cursor'), 409, true);
    return json({
      members: page.members.map((entry) => (full ? entry : { ...entry, subject: undefined })),
      next: page.next,
    });
  },
});

let teardownStarted = false;
let cleanupPromise: Promise<void> | undefined;
const serverStartupAbort = new AbortController();

function cleanupSuite(): Promise<void> {
  return (cleanupPromise ??= (async () => {
    teardownStarted = true;
    serverStartupAbort.abort();
    await cleanupAll([
      { label: 'pending Vite startup', run: () => started?.catch(() => {}), timeoutMs: 15_000 },
      { label: 'fake API listener', run: () => fake.stop(true), timeoutMs: 7000 },
      { label: 'Vite process group', run: () => server?.stop(), timeoutMs: 8000 },
    ]);
  })());
}

let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  if (teardownStarted) return Promise.reject(new Error('Site startup requested after suite teardown began'));
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: fake.url.origin,
      AUTH_ISSUER: `${fake.url.origin}/auth`,
      ...website.clientEnv,
    },
    signal: serverStartupAbort.signal,
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

const signIn = async (sub: string) => (await website.signIn(await site(), '/en', sub)).session;
let aliceCookie: Promise<string> | undefined;
let blakeCookie: Promise<string> | undefined;
const alice = () => (aliceCookie ??= signIn('alice'));
const blake = () => (blakeCookie ??= signIn('blake'));

async function readPage(path: string, cookie?: string) {
  const response = await fetch(`${await site()}${path}`, {
    headers: cookie ? { cookie: `${session}=${cookie}` } : {},
  });
  return {
    status: response.status,
    html: await response.text(),
    cache: response.headers.get('cache-control') ?? '',
  };
}
function main(html: string) {
  return /<main\b[^>]*>([\s\S]*)<\/main>/.exec(html)?.[1] ?? html;
}
function links(html: string) {
  const found: { href: string; text: string }[] = [];
  for (const match of main(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    const href = /href="([^"]*)"/.exec(match[1] ?? '')?.[1]?.replaceAll('&amp;', '&');
    if (!href) continue;
    found.push({ href, text: match[2]!.replace(/<[^>]+>/g, '').trim() });
  }
  return found;
}
afterAll(async () => {
  await cleanupSuite();
});

test(
  'anyone can read a public or unlisted collection with its curator, description and members in order, paged by cursor',
  async () => {
    reset();
    const anonymous = await readPage(`/en/collections/${night.id}`);
    expect(anonymous.status).toBe(200);
    expect(anonymous.cache).toMatch(/\bno-store\b/);
    const nightMain = main(anonymous.html);
    expect(nightMain).toContain('Night shelf');
    expect(nightMain).toContain('&lt;b&gt;not bold&lt;/b&gt; and **not markdown**');
    expect(anonymous.html).not.toContain('<b>not bold</b>');
    expect(nightMain).toContain('Ada Lovelace');
    expect(nightMain).toContain('ada');
    expect(nightMain).toContain('2 items');
    expect(/<time\b[^>]*\bdatetime="([^"]+)"/i.exec(nightMain)?.[1]).toBe(stamp);
    expect(nightMain).toContain('Public');
    expect(nightMain.indexOf('Zebra story')).toBeLessThan(nightMain.indexOf('Apple story'));
    expect(nightMain.indexOf('First note')).toBeLessThan(nightMain.indexOf('Third note'));
    expect(anonymous.html).not.toContain('alert(1)');
    const reads = calls.filter((call) => call.path.startsWith(`/v1/collections/${night.id}`));
    expect(reads.map((call) => call.path).sort()).toEqual(
      [`/v1/collections/${night.id}`, `/v1/collections/${night.id}/members`].sort(),
    );
    expect(reads.every((call) => call.method === 'GET' && call.view === 'FULL' && call.authorization === null)).toBe(
      true,
    );
    expect(reads).toHaveLength(2);
    expect(reads.find((call) => call.path.endsWith('/members'))?.limit).toBe(pageLimit);

    calls.length = 0;
    const ownerPage = await readPage(`/en/collections/${night.id}`, await alice());
    expect(ownerPage.status).toBe(200);
    // Public server renders remain anonymous; curator controls arrive in the browser after hydration.
    expect(main(ownerPage.html)).not.toContain('Add items');
    const curatorServerReads = calls.filter((call) => call.path.startsWith(`/v1/collections/${night.id}`));
    expect(curatorServerReads).toHaveLength(2);
    expect(curatorServerReads.every((call) => call.authorization === null)).toBe(true);
    const other = await readPage(`/en/collections/${night.id}`, await blake());
    expect(other.status).toBe(200);
    expect(main(other.html)).toContain('Night shelf');
    expect(main(other.html)).not.toContain('Add items');

    const unlisted = await readPage(`/ja/collections/${quiet.id}`);
    expect(unlisted.status).toBe(200);
    const quietMain = main(unlisted.html);
    expect(quietMain).toContain('Quiet shelf');
    expect(quietMain).toContain('Always Coming Home');
    expect(quietMain).toContain('Ada Lovelace');
    expect(quietMain).not.toContain('Night shelf');
    const unlistedOwner = await readPage(`/en/collections/${quiet.id}`, await alice());
    expect(main(unlistedOwner.html)).toContain('Unlisted');
    expect(main(unlistedOwner.html)).not.toContain('Add items');

    const deleted = await readPage(`/en/collections/${orphan.id}`);
    expect(deleted.status).toBe(200);
    expect(main(deleted.html)).toContain('Deleted account');

    calls.length = 0;
    const first = await readPage(`/en/collections/${long.id}`);
    expect(first.status).toBe(200);
    const firstMain = main(first.html);
    expect(firstMain.indexOf('Entry 001')).toBeLessThan(firstMain.indexOf('Entry 002'));
    expect(firstMain.indexOf('Entry 002')).toBeLessThan(firstMain.indexOf('Entry 100'));
    expect(firstMain).not.toContain('Entry 101');
    expect(firstMain).not.toContain('101 items');
    const memberRead = calls.find((call) => call.path === `/v1/collections/${long.id}/members`);
    expect(memberRead).toMatchObject({ view: 'FULL', limit: pageLimit, cursor: null });
    const more = links(first.html).find((link) => link.text === 'More');
    expect(more?.href).toContain(`/en/collections/${long.id}`);
    const cursor = new URL(more!.href, 'http://site.test').searchParams.get('cursor');
    expect(cursor).toBeTruthy();
    expect([...cursors.keys()]).toContain(cursor);
    calls.length = 0;
    const second = await readPage(`/en/collections/${long.id}?cursor=${encodeURIComponent(cursor!)}`);
    expect(second.status).toBe(200);
    const secondMain = main(second.html);
    expect(secondMain).toContain('Entry 101');
    expect(secondMain).not.toContain('Entry 001');
    expect(secondMain).toContain('Note 101');
    expect(calls.find((call) => call.path.endsWith('/members'))).toMatchObject({
      view: 'FULL',
      limit: pageLimit,
      cursor,
    });
    expect(calls.filter((call) => call.path.startsWith(`/v1/collections/${long.id}`))).toHaveLength(2);
  },
  timeout,
);

test(
  'readable members link back to their exact Collection occurrence from the Subject visit',
  async () => {
    reset();
    const address = `/en/collections/${night.id}?layout=grid`;
    const page = await readPage(address);
    expect(page.status).toBe(200);
    const found = links(page.html);
    for (const entry of [night.members[0]!, night.members[2]!]) {
      const subject = entry.subject!;
      const href = found.find((link) => link.text === subject.label)?.href;
      expect(href).toBeDefined();
      const target = new URL(href!, 'http://site.test');
      expect(target.pathname).toBe(`/en/subjects/${subject.id}/${slug(subject.label)}`);
      expect(target.searchParams.get('via')).toBe(`${address}#collection-member-${entry.id}`);
      expect(main(page.html)).toContain(`id="collection-member-${entry.id}"`);
    }
    expect(page.html).not.toContain(hiddenSubjectId);
    expect(found.some((link) => link.href.includes(hiddenSubjectId) || link.text === hiddenSubjectId)).toBe(false);
  },
  timeout,
);

test(
  'private and missing Collection documents conceal data before browser admission',
  async () => {
    reset();
    for (const cookie of [undefined, await alice(), await blake()]) {
      calls.length = 0;
      const page = await readPage(`/en/collections/${locked.id}`, cookie);
      expect(page.status).toBe(404);
      expect(page.cache).toMatch(/\bno-store\b/);
      expect(page.html).not.toContain('Locked shelf');
      expect(page.html).not.toContain('Secret note');
      expect(calls.filter((call) => call.path.startsWith(`/v1/collections/${locked.id}`))).toEqual([
        expect.objectContaining({ path: `/v1/collections/${locked.id}`, authorization: null }),
      ]);
    }
    calls.length = 0;
    const missing = await readPage(`/en/collections/${id(99)}`);
    expect(missing.status).toBe(404);
    expect(calls.some((call) => call.path === `/v1/collections/${id(99)}`)).toBe(true);
  },
  timeout,
);

test(
  'the mounted Collection admits private reads and mutation controls for the curator',
  async () => {
    reset();
    const origin = await site();
    const createAddress = `${origin}/en/collections/new`;
    const signedOutCreate = await fetch(createAddress, { redirect: 'manual' });
    expect(signedOutCreate.status).toBe(302);
    expect(signedOutCreate.headers.get('location')).toBe('/auth/sign-in?return_to=%2Fen%2Fcollections%2Fnew');
    await signedOutCreate.body?.cancel();
    const curatorSession = await alice();
    const browser = await chromium.launch();
    await withCleanup(async () => {
      for (const cookie of [curatorSession, await blake(), undefined]) {
        const context = await browser.newContext();
        await withCleanup(async () => {
          if (cookie)
            await context.addCookies([
              { name: session, value: cookie, domain: '127.0.0.1', path: '/', httpOnly: true, secure: true },
            ]);
          const page = await context.newPage();
          const errors: string[] = [];
          page.on('pageerror', (error) => errors.push(error.message));
          page.on('console', (message) => {
            if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:'))
              errors.push(message.text());
          });
          const path = `/en/collections/${locked.id}`;
          expect((await page.goto(origin + path))?.status()).toBe(404);
          await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
          if (cookie !== curatorSession) {
            await page.getByRole('heading', { name: 'Page not found' }).waitFor();
            expect(await page.getByText('Secret note').count()).toBe(0);
            if (!cookie) return;
            await page.goto(`${origin}/en/collections/${night.id}`);
            await page.getByRole('button', { name: 'Follow privately', exact: true }).waitFor();
            expect(await page.getByRole('button', { name: 'Edit', exact: true }).count()).toBe(0);
            await page.getByRole('button', { name: 'More actions' }).click();
            await page.getByRole('menu').waitFor();
            expect(await page.getByRole('menuitem', { name: 'Delete', exact: true }).count()).toBe(0);
            expect(await page.getByRole('button', { name: 'Add items' }).count()).toBe(0);
            return;
          }
          await page
            .getByRole('heading', { name: 'Locked shelf' })
            .waitFor()
            .catch(async (error) => {
              throw new Error(
                `Curator Collection did not open\n${await page.locator('main').innerText()}\n${errors.join('\n')}`,
                { cause: error },
              );
            });
          await page.getByText('Secret note', { exact: false }).waitFor();
          expect(
            calls
              .filter(
                (call) =>
                  call.path.startsWith(`/v1/collections/${locked.id}`) &&
                  website.subjectFor(call.authorization) === owner.id,
              )
              .map((call) => call.path),
          ).toEqual([`/v1/collections/${locked.id}`, `/v1/collections/${locked.id}/members`]);
          await page.getByRole('button', { name: 'Add items' }).waitFor();
          await page.getByRole('button', { name: 'More actions' }).click();
          await page.getByRole('menuitem', { name: 'Delete', exact: true }).waitFor();
          await page.keyboard.press('Escape');
          await page.getByRole('button', { name: 'Edit', exact: true }).click();
          await page
            .locator('summary')
            .filter({ hasText: /^Collection details$/ })
            .click();
          expect(await page.getByRole('textbox', { name: 'Title', exact: true }).inputValue()).toBe('Locked shelf');
          await page.goto(createAddress);
          await page.getByRole('heading', { name: 'New collection' }).waitFor();
          await page.getByRole('textbox', { name: 'Title', exact: true }).waitFor();
        }, [{ label: 'Collection browser context', run: () => context.close(), timeoutMs: 8000 }]);
      }
    }, [{ label: 'Collection browser', run: () => browser.close(), timeoutMs: 8000 }]);
  },
  timeout,
);

test(
  'a stale cursor restarts from the first page',
  async () => {
    reset();
    const page = await readPage(`/en/collections/${night.id}?cursor=stale`);
    expect(page.status).toBe(200);
    const body = main(page.html);
    expect(body).toContain('Night shelf');
    expect(body.indexOf('Zebra story')).toBeLessThan(body.indexOf('Apple story'));
    expect(body).not.toContain('Something went wrong');
    const memberReads = calls.filter((call) => call.path === `/v1/collections/${night.id}/members`);
    expect(memberReads.map((call) => call.cursor)).toEqual(['stale', null]);
    expect(memberReads.every((call) => call.view === 'FULL')).toBe(true);
  },
  timeout,
);

test(
  'a closed collections gate shows the not-open-yet page',
  async () => {
    reset();
    gateClosed = true;
    const english = await readPage(`/en/collections/${night.id}`);
    expect(english.status).toBe(403);
    expect(english.cache).toMatch(/\bno-store\b/);
    expect(english.html).toContain('Not open yet');
    expect(english.html).toContain('This part of REZICS is not open yet.');
    expect(english.html).not.toContain('Night shelf');
    const japanese = await readPage(`/ja/collections/${quiet.id}`);
    expect(japanese.status).toBe(403);
    expect(japanese.html).toContain('まだ公開されていません');
    expect(japanese.html).toContain('REZICSのこの部分は、まだ公開されていません。');
    expect(calls.some((call) => call.path.startsWith('/v1/collections/'))).toBe(true);
  },
  timeout,
);

test(
  'suite teardown refuses a new Vite startup',
  async () => {
    await cleanupSuite();
    await expect(site()).rejects.toThrow('Site startup requested after suite teardown began');
  },
  timeout,
);
