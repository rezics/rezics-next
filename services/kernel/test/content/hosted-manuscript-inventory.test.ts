import { afterAll, beforeAll, expect, setDefaultTimeout, spyOn, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { repairHostedCataloguePage } from '../../src/content/hosted-chapters-index.ts';
import * as authority from '../../src/content/manuscript-authority.ts';
import * as disclosure from '../../src/content/manuscript-disclosure.ts';
import * as reads from '../../src/content/reads.ts';
import * as routes from '../../src/route/route.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

setDefaultTimeout(180_000);
let f: Awaited<ReturnType<typeof postPublicationFixture>>;
const home = () => `/v1/accounts/${f.author.actor.accountId}/hostedCatalogues`;
const input = (title: string) => ({
  title,
  body: fromPlainText('Private writing'),
  licence: 'MIT',
  subjectIds: [],
});
const original = (title: string) => f.command('/v1/manuscripts', input(title));

let winter: Awaited<ReturnType<typeof original>>;
beforeAll(async () => {
  f = await postPublicationFixture();
  await f.system.clock.setCommandTime(new Date(Date.now() + 60_000).toISOString());
  winter = await original('Winter');
});
afterAll(async () => {
  await f?.close();
});

// Choose the thread home deterministically, keeping native Post and catalogue writes.
async function postBook(route: number) {
  const choose = routes.anchorRoute;
  const hook = spyOn(routes, 'anchorRoute').mockImplementation((key, identity) =>
    identity.includes('\ncontent.thread.create\n') ? route : choose(key, identity),
  );
  try {
    const thread = await f.thread('draft');
    expect(routes.routeOf(thread.id)).toBe(route);
    const book = await f.command('/v1/hostedCatalogues', {
      threadId: thread.id,
      postId: thread.firstPost.id,
      placements: [],
    });
    return book.catalogueId as string;
  } finally {
    hook.mockRestore();
  }
}

async function walk(scope: 'same-home' | 'all-homes', coverage: string, expected: string[]) {
  const ids: string[] = [];
  const timestamps = new Set<string>();
  let cursor: string | null = null;
  do {
    const page = await f.call(
      'GET',
      `${home()}?scope=${scope}&limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
    );
    expect(page.status).toBe(200);
    expect(page.value.scope.crossHome).toBe(coverage);
    expect(page.value.items).toHaveLength(1);
    ids.push(page.value.items[0].catalogueId);
    timestamps.add(page.value.items[0].createdAt);
    expect(ids.length).toBeLessThanOrEqual(expected.length);
    cursor = page.value.nextCursor;
  } while (cursor);
  expect(timestamps.size).toBe(1);
  expect(ids).toEqual([...expected].sort());
}

test('native draft and exact author reads require no forum source or Post projection', async () => {
  const book = winter;
  const chapter = await f.command(`/v1/manuscripts/${book.catalogueId}/documents`, input('Private chapter'));
  const post = spyOn(reads, 'readPostMetadata').mockRejectedValue(new Error('Unexpected forum read'));
  try {
    const exact = await f.call('GET', `${home()}/${book.catalogueId}`);
    expect(exact.status).toBe(200);
    expect(exact.value.item).toEqual({
      catalogueId: book.catalogueId,
      threadId: null,
      createdAt: expect.any(String),
      documentRevisionId: book.revisionId,
      visibility: 'draft',
      title: 'Winter',
      headRevisionId: expect.any(String),
      publicationId: null,
    });
    expect(exact.value.item.headRevisionId).not.toBe(book.revisionId);
    expect((await f.call('GET', `${home()}/${chapter.documentId}`)).status).toBe(404);
    for (const scope of ['same-home', 'all-homes']) {
      const page = await f.call('GET', `${home()}?scope=${scope}`);
      expect(page.status).toBe(200);
      expect(page.value.items).toEqual([exact.value.item]);
    }
    expect(post).not.toHaveBeenCalled();
    expect(await repairHostedCataloguePage(f.pool)).toEqual({ complete: true, examined: 0 });
    const projections = await f.pool.query('SELECT 1 FROM content.author_item WHERE route=$1 AND item_id=$2', [
      routes.routeOf(book.catalogueId),
      book.catalogueId,
    ]);
    expect(projections.rows).toEqual([]);
  } finally {
    post.mockRestore();
  }
});

test('one encrypted time and ID boundary walks native openings and projected Posts exactly once during recovery', async () => {
  const route = routes.routeOf(f.author.actor.accountId)!;
  const first = winter.catalogueId;
  const foreign = await postBook(route ^ 16);
  expect((await repairHostedCataloguePage(f.pool)).complete).toBe(true);
  const local = await postBook(route);
  const second = await original('Spring');
  const native = [first, local, second.catalogueId];
  await walk('same-home', 'unavailable', native);
  await walk('all-homes', 'partial', [...native, foreign]);
  expect((await repairHostedCataloguePage(f.pool)).complete).toBe(true);
  await walk('all-homes', 'complete', [...native, foreign]);
});

test('public opening visibility cannot substitute for author revise authority', async () => {
  const book = await original('Summer');
  const published = await f.command(
    `/v1/manuscripts/${book.catalogueId}/visibility`,
    { visibility: 'published' },
    200,
    'PUT',
    book.revisionId,
  );
  const path = `${home()}/${book.catalogueId}`;
  expect((await f.call('GET', path)).value.item).toMatchObject({
    visibility: 'published',
    documentRevisionId: published.revisionId,
    publishedRevisionId: published.revisionId,
    openingChanged: false,
  });
  const pending = await f.command(
    `/v1/manuscripts/${book.catalogueId}/documents/${book.catalogueId}`,
    input('Private correction'),
    200,
    'PUT',
    published.revisionId,
  );
  expect((await f.call('GET', path)).value.item).toMatchObject({
    visibility: 'published',
    documentRevisionId: pending.revisionId,
    publishedRevisionId: published.revisionId,
    title: 'Private correction',
    openingChanged: true,
  });
  expect((await f.call('GET', path, undefined, { anonymous: true })).status).toBe(401);
  expect((await f.call('GET', path, undefined, { other: true })).status).toBe(404);
  const other = f.system.actors.other.actor.accountId;
  expect(
    (await f.call('GET', `/v1/accounts/${other}/hostedCatalogues/${book.catalogueId}`, undefined, { other: true }))
      .status,
  ).toBe(404);
  const deny = spyOn(authority, 'prepareManuscriptOwner').mockResolvedValue(async () => false);
  try {
    expect((await f.call('GET', path)).status).toBe(404);
    const page = await f.call('GET', `${home()}?scope=all-homes`);
    expect(page.status).toBe(200);
    expect(JSON.stringify(page.value)).not.toContain(book.catalogueId);
    expect(JSON.stringify(page.value)).not.toContain('Summer');
  } finally {
    deny.mockRestore();
  }
});

test('an opening changed after preparation withholds its old and new title until the next owner read', async () => {
  const book = await original('Autumn');
  const path = `${home()}/${book.catalogueId}`;
  const prepare = disclosure.prepareManuscriptOpening;
  let changed = false;
  const hook = spyOn(disclosure, 'prepareManuscriptOpening').mockImplementation(async (...args) => {
    const result = await prepare(...args);
    if (args[1] === book.catalogueId && !changed) {
      changed = true;
      await f.command(
        `/v1/manuscripts/${book.catalogueId}/documents/${book.catalogueId}`,
        input('Revised autumn'),
        200,
        'PUT',
        book.revisionId,
      );
    }
    return result;
  });
  try {
    const stale = await f.call('GET', path);
    expect(stale.status).toBe(404);
    expect(JSON.stringify(stale.value)).not.toContain('Autumn');
    expect(JSON.stringify(stale.value)).not.toContain('Revised autumn');
  } finally {
    hook.mockRestore();
  }
  expect((await f.call('GET', path)).value.item.title).toBe('Revised autumn');
});

test('a closed erasure fence hides both the mixed inventory and the exact author entry', async () => {
  const book = await original('Hidden');
  const account = f.author.actor.accountId;
  await f.pool.query(
    `INSERT INTO content.erasure_fence(route,account_id,closed_at) VALUES($1,$2,transaction_timestamp())
     ON CONFLICT (route,account_id) DO UPDATE SET closed_at=EXCLUDED.closed_at`,
    [routes.routeOf(account), account],
  );
  for (const path of [home(), `${home()}?scope=all-homes`, `${home()}/${book.catalogueId}`]) {
    const result = await f.call('GET', path);
    expect(result.status).toBe(404);
    expect(JSON.stringify(result.value)).not.toContain('Hidden');
  }
});
