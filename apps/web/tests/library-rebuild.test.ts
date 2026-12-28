import { curatedCollectionFields } from '../src/kernel/fixtures/collection-subject';
import { Window } from 'happy-dom';
import releaseRecording from '../src/kernel/recorded/definitions-release.json';
import { libraryBrowserSuite } from './support/library-browser.ts';
import { afterAll, expect, test as bunTest } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';
import { slug } from '@rezics/definitions/slug';
import type { Page } from 'playwright';

const timeout = 300_000;
const scopes = ['library_entry:list', 'library_entry:read', 'library_entry:update', 'library_entry:delete'];
const quotedUuid = /^"[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"$/i;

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
const reloadedStamp = '2026-05-01T00:00:00.000Z';
const coverMedia = id(9001);

// The documented cover summary of a subject read: the image, its placeholder and its variants.
const coverSummary = {
  media: coverMedia,
  width: 600,
  height: 900,
  placeholder: { color: '#3a4a73' },
  variants: [
    { format: 'avif', width: 96 },
    { format: 'webp', width: 96 },
    { format: 'webp', width: 192 },
  ],
  focalPoint: null,
  credit: {
    rightsHolder: 'Fixture Press',
    via: { name: 'Fixtures', url: 'https://example.test/' },
    license: 'CC0-1.0',
    obligations: [],
  },
};
function summary(n: number, label: string, withCover: boolean) {
  return {
    id: id(n),
    type: 'schema:Book',
    types: ['schema:Book'],
    label: { value: label, language: 'en' },
    creativeWork: true,
    cover: withCover ? coverSummary : null,
  };
}
const bookType = releaseRecording.release.types['schema:Book'];
const bookProfile = releaseRecording.release.libraryProfiles['book.reading'];
const zebra = summary(11, 'Zebra story', true);
const apple = summary(12, 'Apple story', false);
const hiddenSubjectId = 'unavailable-subject-should-not-appear';

type EntryState = 'planned' | 'in_progress' | 'completed' | 'paused' | 'dropped';
type Entry = {
  subjectId: string;
  state: EntryState;
  revision: number;
  createdAt: string;
  updatedAt: string;
  subject: typeof zebra | null;
};
const entry = (subjectId: string, state: EntryState, revision: number, subject: Entry['subject']): Entry => ({
  subjectId,
  state,
  revision,
  createdAt: stamp,
  updatedAt: stamp,
  subject,
});
const showcase = (): Entry[] => [
  entry(zebra.id, 'completed', 4, zebra),
  entry(hiddenSubjectId, 'planned', 1, null),
  entry(apple.id, 'planned', 2, apple),
];
let entries = showcase();

const owner = { id: 'alice', handle: 'ada', displayName: 'Ada Lovelace' };
const shelfId = id(100);
const shelf = {
  id: shelfId,
  curatorAccountId: 'alice',
  title: 'Night shelf',
  description: null,
  visibility: 'public',
  ...curatedCollectionFields(),
  revision: 1,
  memberCount: 3,
  createdAt: stamp,
  updatedAt: stamp,
  curator: owner,
};
const members = [
  {
    id: id(301),
    target: { family: 'subject', id: zebra.id },
    subjectId: zebra.id,
    note: 'First note',
    addedAt: stamp,
    subject: zebra,
  },
  { id: id(302), target: null, subjectId: null, note: null, addedAt: stamp, subject: null },
  {
    id: id(303),
    target: { family: 'subject', id: apple.id },
    subjectId: apple.id,
    note: null,
    addedAt: stamp,
    subject: apple,
  },
];
const follows = [
  {
    targetId: zebra.id,
    targetType: 'subject',
    state: 'following',
    reason: 'explicit',
    updatedAt: stamp,
    target: zebra,
  },
  { targetId: apple.id, targetType: 'subject', state: 'following', reason: 'library', updatedAt: stamp, target: apple },
  {
    targetId: shelfId,
    targetType: 'collection',
    state: 'following',
    reason: 'explicit',
    updatedAt: stamp,
    target: { id: shelfId, type: 'collection', label: 'Night shelf' },
  },
  {
    targetId: hiddenSubjectId,
    targetType: 'subject',
    state: 'following',
    reason: 'explicit',
    updatedAt: stamp,
    target: null,
  },
];
const copies = [
  {
    id: id(401),
    subjectId: zebra.id,
    status: 'owned',
    revision: 1,
    location: 'Study',
    source: null,
    acquiredOn: null,
    disposedOn: null,
    note: null,
    subject: zebra,
  },
  {
    id: id(402),
    subjectId: apple.id,
    status: 'ordered',
    revision: 1,
    location: null,
    source: null,
    acquiredOn: null,
    disposedOn: null,
    note: null,
    subject: apple,
  },
  {
    id: id(403),
    subjectId: hiddenSubjectId,
    status: 'lent',
    revision: 1,
    location: null,
    source: null,
    acquiredOn: null,
    disposedOn: null,
    note: null,
    subject: null,
  },
];
const sessionId = id(80);
const progress = {
  id: sessionId,
  subjectId: zebra.id,
  versionSubjectId: null,
  mode: 'scalar_amount',
  unit: 'page',
  total: '300',
  amount: '12',
  locator: null,
  position: null,
  completedUnitCount: 0,
  state: 'active',
  revision: 1,
  startedAt: stamp,
  completedAt: null,
  subject: zebra,
};
const publishedLog = {
  id: id(90),
  sessionState: 'active',
  startedAt: stamp,
  completedAt: null,
  note: 'Halfway',
  publishedAt: stamp,
  subject: zebra,
  account: owner,
};

type Call = { method: string; path: string; key: string | null; revision: string | null; body: unknown };
const calls: Call[] = [];
function reset() {
  calls.length = 0;
  entries = showcase();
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

// OpenID provider and kernel fake, copied from library-entries.test.ts.
const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    const alice = website.actor(request) === 'alice';
    if (url.pathname === '/v1/platform/exposure')
      return json({
        admitted: [
          'personal_library',
          'reading_progress',
          'library_continue.list',
          'collections',
          ...(alice ? ['library_entry.delete'] : []),
        ],
      });
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);

    if (url.pathname === '/v1/definitions/active') return json({ digest: 'rebuild-1' });
    if (url.pathname === '/v1/definitions/releases/rebuild-1')
      return json({
        digest: 'rebuild-1',
        release: {
          types: { 'schema:Book': bookType },
          properties: {},
          libraryProfiles: { [bookProfile.id]: bookProfile },
        },
      });
    if (decodeURIComponent(url.pathname) === '/v1/definitionTypes/schema:Book') {
      const locale = url.searchParams.get('locale') === 'zh-Hans' ? 'zh-Hans' : 'en';
      return json({
        typeId: 'schema:Book',
        releaseDigest: 'rebuild-1',
        label: bookType.labels[locale],
        language: locale,
        description: bookType.descriptions[locale],
        descriptionLanguage: locale,
        definition: bookType,
      });
    }
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    const body = request.method === 'PUT' || request.method === 'POST' ? await request.json().catch(() => null) : null;
    calls.push({
      method: request.method,
      path: url.pathname,
      key: request.headers.get('idempotency-key'),
      revision: url.searchParams.get('revision'),
      body,
    });
    const page = <T>(rows: T[], key: string) => json({ [key]: rows, next: null });
    if (request.method === 'GET') {
      // Collections are public here; a signed-out reader sees them as everyone does.
      if (url.pathname === '/v1/collections' && url.searchParams.get('curatorAccountId') === 'alice')
        return alice ? page([shelf], 'collections') : json(problem(401, 'authentication_required'), 401, true);
      if (url.pathname === `/v1/collections/${shelfId}`) return json({ collection: shelf });
      if (url.pathname === `/v1/collections/${shelfId}/members`) return page(members, 'members');
      if (url.pathname === `/v1/publishedLogs/${publishedLog.id}`) return json({ publishedLog });
    }
    // Unknown routes, including the anonymous home read, answer 404; a bearer is required only for personal records.
    if (!/^\/v1\/(libraryEntries|follows|copies|publishedLogs|progressSessions)(\/|$)/.test(url.pathname))
      return json(problem(404, 'not_found'), 404, true);
    if (!alice) return json(problem(401, 'authentication_required'), 401, true);
    if (request.method === 'GET') {
      if (url.pathname === '/v1/libraryEntries') {
        const state = url.searchParams.get('state');
        return page(
          entries.filter((item) => !state || item.state === state),
          'libraryEntries',
        );
      }
      if (url.pathname === '/v1/follows') return page(follows, 'follows');
      if (url.pathname === '/v1/copies') {
        const subjectId = url.searchParams.get('subjectId');
        return page(
          copies.filter((copy) => !subjectId || copy.subjectId === subjectId),
          'copies',
        );
      }
      if (url.pathname === '/v1/publishedLogs' && url.searchParams.get('accountId') === 'alice')
        return page([publishedLog], 'publishedLogs');
      if (url.pathname === '/v1/progressSessions' && url.searchParams.get('subjectId') === zebra.id)
        return page([progress], 'progressSessions');
      if (url.pathname === `/v1/progressSessions/${sessionId}`) return json({ progressSession: progress });
      if (url.pathname === `/v1/progressSessions/${sessionId}/changes`) return page([], 'changes');
      if (url.pathname === `/v1/progressSessions/${sessionId}/completedUnits`) return page([], 'completedUnits');
    }
    const subjectId = /^\/v1\/libraryEntries\/([^/]+)$/.exec(url.pathname)?.[1];
    const current = entries.find((item) => item.subjectId === decodeURIComponent(subjectId ?? ''));
    if (!current) return json(problem(404, 'not_found'), 404, true);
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
    .then((auth) => auth.session));

async function readPage(path: string, cookie?: string) {
  const response = await fetch(`${await site()}${path}`, {
    headers: cookie ? { cookie: `${session}=${cookie}` } : {},
  });
  return { status: response.status, html: await response.text() };
}
const parser = new new Window().DOMParser();
function main(html: string) {
  return parser.parseFromString(html, 'text/html').querySelector('main')!;
}
function items(html: string, selector: string) {
  return [...main(html).querySelectorAll(selector)].map((item) => item.outerHTML);
}
const shelfRegion = '[data-personal-library-shelf-focus]';
const shelfRows = `${shelfRegion} fieldset > ul > li`;
const collectionMembers = '[data-slot="collection-reading-region"] [data-collection-members] > li';
const copyRows = 'li[data-slot="list-row"]:has([data-copy-edit-id])';
const progressRows = '[data-progress-session-id]';
const followingRows = 'ul[aria-label="Following"] > li';
const covers = (markup: string) => [...markup.matchAll(/data-slot="cover"/g)].length;
const text = (markup: string) => parser.parseFromString(markup, 'text/html').body.textContent.replace(/\s+/g, ' ');
const withTitle = (list: string[], title: string) => list.find((item) => item.includes(title))!;
/** A subject with an image draws it from the site's media route; a subject without one draws its placeholder. */
function expectImage(markup: string) {
  expect(covers(markup), 'one cover').toBe(1);
  expect(markup).toContain(`/media/${coverMedia}/webp-96`);
  expect(markup).toContain(`/media/${coverMedia}/avif-96`);
  expect(markup).not.toContain('data-state="placeholder"');
}
function expectPlaceholder(markup: string) {
  expect(covers(markup), 'one cover').toBe(1);
  expect(markup).toContain('data-state="placeholder"');
  expect(markup).not.toContain('/media/');
}

async function open(path: string, cookie: string, size = { width: 1280, height: 860 }): Promise<Page> {
  const origin = await site();
  const { value: page } = await withBrowserContext({ viewport: size, reducedMotion: 'reduce' }, async (context) => {
    await context.addCookies([
      { name: session, value: cookie, domain: '127.0.0.1', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' },
    ]);
    const page = await context.newPage();
    await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    return page;
  });
  return page;
}
async function eventually(check: () => boolean | Promise<boolean>) {
  const deadline = Date.now() + 20_000;
  while (!(await check()) && Date.now() < deadline) await Bun.sleep(50);
  expect(await check()).toBe(true);
}
afterAll(cleanupSuite);

test(
  'a library entry shows its cover and title on a card and in a compact row with localized type, status, last update and an item menu',
  async () => {
    reset();
    const cookie = await alice();
    // The grid: one card per entry, each a cover over its title, linking to the subject.
    const gridPage = await readPage('/en/library', cookie);
    expect(gridPage.status).toBe(200);
    const cards = items(gridPage.html, `${shelfRegion} [data-slot="cover-card"]`);
    expect(cards).toHaveLength(3);
    expectImage(withTitle(cards, 'Zebra story'));
    expect(withTitle(cards, 'Zebra story')).toContain('data-ratio="5:7"');
    expect(withTitle(cards, 'Zebra story')).toContain(`href="/en/subjects/${zebra.id}/${slug('Zebra story')}"`);
    expectPlaceholder(withTitle(cards, 'Apple story'));
    expectPlaceholder(withTitle(cards, 'Unavailable'));
    expect(main(gridPage.html).innerHTML).not.toContain(hiddenSubjectId);

    // The list: Reads work without JavaScript, so the cover, title, type and status are all in the document.
    const page = await readPage('/en/library?layout=list', cookie);
    expect(page.status).toBe(200);
    const list = items(page.html, shelfRows);
    expect(list).toHaveLength(3);
    const first = withTitle(list, 'Zebra story');
    expectImage(first);
    expect(first).toContain('data-ratio="5:7"');
    expect(first).toContain(`href="/en/subjects/${zebra.id}/${slug('Zebra story')}"`);
    expect(text(first)).toContain('Book');
    expect(text(first)).toContain('Read');
    expect(first).toContain(`datetime="${stamp}"`);
    expectPlaceholder(withTitle(list, 'Apple story'));
    const hidden = withTitle(list, 'Unavailable');
    expect(hidden).toContain('data-slot="tombstone"');
    expect(hidden).not.toContain('data-slot="list-row-link"');
    expect(hidden).not.toContain(hiddenSubjectId);
    for (const row of list) {
      expect(row).not.toMatch(/<select|<details|<summary/);
      expect(text(row)).not.toContain('Save');
      expect(text(row)).not.toContain('Remove');
    }
    const chinese = await readPage('/zh-Hans/library?layout=list', cookie);
    const localized = text(withTitle(items(chinese.html, shelfRows), 'Zebra story'));
    expect(localized).toContain('书籍');
    expect(localized).toContain('已读');

    const browserPage = await open('/en/library?layout=list', cookie);
    try {
      const row = browserPage.locator(shelfRows).filter({ hasText: 'Zebra story' });
      await row.waitFor();
      expect(await row.count()).toBe(1);
      const cover = row.locator('[data-slot="cover"]');
      expect(await cover.count()).toBe(1);
      expect((await row.boundingBox())!.height - (await cover.boundingBox())!.height).toBeLessThanOrEqual(40);
      expect(await row.getByRole('button', { name: 'Save' }).count()).toBe(0);

      // The item menu holds the other actions: copies, progress and removal.
      const menu = browserPage.getByRole('menu');
      await row.getByRole('button', { name: 'Actions for Zebra story' }).click();
      await menu.getByRole('menuitem', { name: 'Copies' }).waitFor({ state: 'visible' });
      expect(await menu.getByRole('menuitem', { name: 'Copies' }).count()).toBe(1);
      expect(await menu.getByRole('menuitem', { name: 'Progress', exact: true }).count()).toBe(1);
      expect(await menu.getByRole('menuitem', { name: 'Remove from library' }).count()).toBe(1);
      await menu.getByRole('menuitem', { name: 'Copies' }).click();
      await browserPage.waitForURL(`**/en/library/copies?subjectId=${zebra.id}`);
      await browserPage.getByRole('heading', { name: 'Zebra story', exact: true }).waitFor();
      await browserPage.goto(`${await site()}/en/library?layout=list`, { waitUntil: 'networkidle' });
      await browserPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      await row.waitFor();

      // Choosing a state saves it: one write, no Save button.
      calls.length = 0;
      await row.getByRole('button', { name: 'Actions for Zebra story' }).click();
      await menu.getByRole('menuitem', { name: 'Change status' }).click();
      await browserPage.getByRole('menuitemradio', { name: 'Paused' }).click();
      await browserPage.keyboard.press('Escape');
      await browserPage.keyboard.press('Escape');
      await menu.first().waitFor({ state: 'detached' });
      await eventually(() => calls.some((call) => call.method === 'PUT'));
      expect(calls.filter((call) => call.method !== 'GET')).toHaveLength(1);
      expect(calls.find((call) => call.method === 'PUT')).toMatchObject({
        path: `/v1/libraryEntries/${zebra.id}`,
        body: { state: 'paused', revision: 4 },
      });
      expect(calls.find((call) => call.method === 'PUT')!.key).toMatch(quotedUuid);
      await row.getByRole('link', { name: 'Paused', exact: true }).waitFor();

      // Removal asks first, then sends the revision the row holds.
      calls.length = 0;
      await row.getByRole('button', { name: 'Actions for Zebra story' }).click();
      await browserPage.getByRole('menuitem', { name: 'Remove from library' }).click();
      expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
      await browserPage.getByRole('alertdialog').getByRole('button', { name: 'Confirm removal', exact: true }).click();
      await eventually(() => calls.some((call) => call.method === 'DELETE'));
      expect(calls.find((call) => call.method === 'DELETE')).toMatchObject({
        path: `/v1/libraryEntries/${zebra.id}`,
        revision: '5',
      });
      await eventually(async () => (await row.count()) === 0);
    } finally {
      await closeContext(browserPage.context());
    }
  },
  timeout,
);

test(
  "collection pages and the collections list show each member's or collection's covers",
  async () => {
    reset();
    const cookie = await alice();
    for (const viewer of [cookie, undefined]) {
      const page = await readPage(`/en/collections/${shelfId}`, viewer);
      expect(page.status).toBe(200);
      const list = items(page.html, collectionMembers);
      expect(list).toHaveLength(2);
      expectImage(withTitle(list, 'Zebra story'));
      expectPlaceholder(withTitle(list, 'Apple story'));
      expect(page.html).not.toContain(hiddenSubjectId);
      expect(page.html).not.toContain(members[1]!.id);
      expect(list.join('')).not.toContain('Move down');
      expect(text(withTitle(list, 'Zebra story'))).toContain('Book');
      expect(text(withTitle(list, 'Zebra story'))).toContain('First note');
    }
    const mine = await readPage('/en/library/collections?layout=rows', cookie);
    expect(mine.status).toBe(200);
    const shelves = items(mine.html, '[data-collections-list-region] [data-collection-row]');
    expect(shelves).toHaveLength(1);
    expectPlaceholder(shelves[0]!);
    expect(shelves[0]).toContain('data-ratio="5:7"');
    expect(text(shelves[0]!)).toContain('Night shelf');
  },
  timeout,
);

test(
  "progress, copies and following pages show each subject's cover and keep their existing behaviour",
  async () => {
    reset();
    const cookie = await alice();

    const copyPage = await readPage('/en/library/copies', cookie);
    expect(copyPage.status).toBe(200);
    const copyList = items(copyPage.html, copyRows);
    expect(copyList).toHaveLength(3);
    expectImage(withTitle(copyList, 'Zebra story'));
    expectPlaceholder(withTitle(copyList, 'Apple story'));
    const hiddenCopy = withTitle(copyList, 'Unavailable');
    expectPlaceholder(hiddenCopy);
    expect(hiddenCopy).not.toContain('data-slot="list-row-link"');
    expect(copyPage.html).not.toContain(hiddenSubjectId);
    const ownedCopy = withTitle(copyList, 'Zebra story');
    expect(ownedCopy).toContain('Study');
    expect(ownedCopy).toContain('aria-label="More actions"');

    const progressPage = await readPage(`/en/library/progress?subjectId=${zebra.id}`, cookie);
    expect(progressPage.status).toBe(200);
    const sessions = items(progressPage.html, progressRows);
    expect(sessions).toHaveLength(1);
    expectImage(sessions[0]!);
    expect(text(sessions[0]!)).toContain('Book');
    expect(sessions[0]).toContain(`data-progress-session-id="${sessionId}"`);
    expect(sessions[0]).not.toContain('data-slot="list-row-link"');

    const sessionPage = await readPage(`/en/library/progress/${sessionId}`, cookie);
    expect(sessionPage.status).toBe(200);
    expect(sessionPage.status).toBe(200);
    const header = items(sessionPage.html, 'article > header')[0]!;
    expectImage(header);
    expect(text(header)).toContain('Zebra story');
    expect(text(header)).toContain('Book');
    const log = withTitle(items(sessionPage.html, '[aria-labelledby="published-logs-heading"] li'), 'Halfway');
    expect(covers(log)).toBe(0);
    expect(text(log)).not.toContain('Zebra story');
    expect(text(log)).toContain('Ada Lovelace @ada');
    expect(log).not.toContain('data-slot="list-row-link"');

    const progressPageChinese = await readPage(`/zh-Hans/library/progress?subjectId=${zebra.id}`, cookie);
    expect(text(items(progressPageChinese.html, progressRows)[0]!)).toContain('书籍');
    const sessionPageChinese = await readPage(`/zh-Hans/library/progress/${sessionId}`, cookie);
    const headerChinese = items(sessionPageChinese.html, 'article > header')[0]!;
    expect(text(headerChinese)).toContain('书籍');

    const followingPage = await readPage('/en/library/following', cookie);
    expect(followingPage.status).toBe(200);
    const followed = items(followingPage.html, followingRows);
    expect(followed).toHaveLength(4);
    expectImage(withTitle(followed, 'Zebra story'));
    expect(text(withTitle(followed, 'Zebra story'))).toContain('Book');
    expect(covers(withTitle(followed, 'Apple story'))).toBe(0);
    expect(covers(withTitle(followed, 'Night shelf'))).toBe(0);
    expect(withTitle(followed, 'Night shelf')).not.toContain('data-slot="list-row-link"');
    const hiddenFollow = withTitle(followed, 'Unavailable');
    expect(covers(hiddenFollow)).toBe(0);
    expect(hiddenFollow).not.toContain('data-slot="list-row-link"');
    expect(followingPage.html).not.toContain(hiddenSubjectId);

    const followingPageChinese = await readPage('/zh-Hans/library/following', cookie);
    expect(text(withTitle(items(followingPageChinese.html, 'li[data-follow-target]'), 'Zebra story'))).toContain(
      '书籍',
    );
  },
  timeout,
);
