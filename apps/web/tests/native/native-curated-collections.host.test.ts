import { expect } from 'bun:test';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { expect as browserExpect } from 'playwright/test';
import type { Page, Response as PlaywrightResponse } from 'playwright';
import { LIBRARY_PAGE_LIMIT } from '../../src/library/reads.ts';
import {
  startNativeCuratedCollectionsFixture,
  type NativeCuratedCollectionsFixture,
  type NativeCuratedSubject,
} from './native-curated-collections-fixture.ts';

const lifecycle = new NativeTestLifecycle('native curated Collections');

let fixture: NativeCuratedCollectionsFixture;
const pageResponses: { path: string; method: string; status: number }[] = [];

nativeBeforeAll(lifecycle, 900_000, async () => {
  fixture = await startNativeCuratedCollectionsFixture();
  lifecycle.register({ label: 'curated Collections fixture', close: () => fixture.close() });
});

nativeAfterAll(lifecycle, 180_000);

type NativeCollection = {
  id: string;
  curatorAccountId: string;
  title: string;
  description: string | null;
  visibility: 'private' | 'unlisted' | 'public';
  revision: number;
  memberCount: number;
};
type NativeMember = {
  id: string;
  subjectId: string;
  note: string | null;
  addedAt: string;
};

const structuredData = 'script[type="application/ld+json"]';
const publicOrigin = 'https://rezics.example.test';

function observePage(page: Page): void {
  page.on('response', (response: PlaywrightResponse) => {
    pageResponses.push({
      path: new URL(response.url()).pathname,
      method: response.request().method(),
      status: response.status(),
    });
  });
  page.on('requestfailed', (request) => {
    pageResponses.push({
      path: new URL(request.url()).pathname,
      method: request.method(),
      status: 0,
    });
  });
}

async function pageReady(page: Page): Promise<void> {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

function occurrenceRow(page: Page, id: string) {
  return page.locator(`li[data-slot="list-row"][data-member="${id}"]`);
}

async function json<T>(response: Response, status: number, action: string): Promise<T> {
  expect(response.status, action).toBe(status);
  return (await response.json()) as T;
}

async function nativeCollection(
  id: string,
  persona: 'alice' | 'bob' | 'anonymous' = 'alice',
): Promise<NativeCollection> {
  const body = await json<{ collection: NativeCollection }>(
    await fixture.stack.kernel(`/v1/collections/${encodeURIComponent(id)}`, {}, persona),
    200,
    `Read native Collection ${id} as ${persona}`,
  );
  return body.collection;
}

async function nativeMembers(
  id: string,
  persona: 'alice' | 'bob' | 'anonymous' = 'alice',
  limit = 2,
): Promise<NativeMember[]> {
  const result: NativeMember[] = [];
  const cursors = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) {
    const query = new URLSearchParams({ limit: String(limit), view: 'FULL' });
    if (cursor) query.set('cursor', cursor);
    const response = await json<{
      members: NativeMember[];
      next: string | null;
    }>(
      await fixture.stack.kernel(`/v1/collections/${encodeURIComponent(id)}/members?${query}`, {}, persona),
      200,
      `Read native member page as ${persona}`,
    );
    result.push(...response.members);
    if (response.next === null) return result;
    expect(cursors.has(response.next)).toBe(false);
    cursors.add(response.next);
    cursor = response.next;
  }
  throw new Error(`Native Collection cursor traversal did not finish for ${id}`);
}

async function addSubjectFromSubjectPage(
  page: Page,
  subject: NativeCuratedSubject,
  collectionTitle: string,
  times = 1,
): Promise<void> {
  for (let index = 0; index < times; index++) {
    await page.goto(new URL(subject.href, fixture.stack.web).href, { waitUntil: 'domcontentloaded' });
    await pageReady(page);
    await page.getByRole('button', { name: 'Add to collection', exact: true }).click();
    await browserExpect(page.getByRole('heading', { name: 'Your collections', exact: true })).toBeVisible();
    const load = page.getByRole('button', { name: 'Load collections', exact: true });
    if (await load.isVisible()) await load.click();
    await page
      .locator('[data-collection-rows]')
      .getByRole('button', { name: `Inspect ${collectionTitle}`, exact: true })
      .click();
    await page.getByRole('button', { name: 'Choose this collection', exact: true }).click();
    const review = page.locator('[data-add-collection-review]');
    await browserExpect(review).toContainText(`Selected collection: ${collectionTitle}`);
    await clickServerAction(page, () =>
      review.getByRole('button', { name: 'Add to this collection', exact: true }).click(),
    );
    await browserExpect(page.getByRole('alert').filter({ hasText: 'Added to collection.' })).toBeVisible();
  }
}

async function setVisibility(page: Page, visibility: 'private' | 'unlisted' | 'public'): Promise<void> {
  await page.getByRole('button', { name: 'More actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  await page.getByRole('radio', { name: new RegExp(visibility, 'i') }).click();
  const response = await Promise.all([
    page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('_serverFn')),
    page.getByRole('button', { name: 'Save collection', exact: true }).click(),
  ]).then(([result]) => result);
  expect(response.status()).toBeLessThan(400);
}

async function clickServerAction(page: Page, click: () => Promise<unknown>): Promise<PlaywrightResponse> {
  const response = await Promise.all([
    page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('_serverFn')),
    click(),
  ]).then(([result]) => result);
  expect(response.status()).toBeLessThan(400);
  return response;
}

async function readProblem(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

function withoutRequestId(problem: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(problem).filter(([name]) => name !== 'request_id'));
}

function readingRows(page: Page) {
  return page.locator('[data-collection-members] [data-collection-member-id][data-collection-occurrence-availability]');
}

async function expectNonindexable(page: Page) {
  await browserExpect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await browserExpect(page.locator(structuredData)).toHaveCount(0);
}

async function expectCollectionHeader(page: Page, title: string, count: number) {
  const heading = page.getByRole('heading', { name: title, level: 1, exact: true });
  await browserExpect(heading).toBeVisible();
  const header = page.locator('header').filter({ has: heading });
  await browserExpect(header.getByText(`${count} members`, { exact: true })).toBeVisible();
}

async function expectPublicCollection(
  page: Page,
  collection: NativeCollection,
  members: NativeMember[],
  subjects: NativeCuratedSubject[],
  hidden: NativeCuratedSubject,
) {
  const canonical = `${publicOrigin}/en/collections/${collection.id}`;
  await expectCollectionHeader(page, collection.title, members.length);
  await browserExpect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
  const rows = readingRows(page);
  await browserExpect(rows).toHaveCount(members.length);
  const items = [];
  for (const [index, member] of members.entries()) {
    const subject = subjects.find(({ id }) => id === member.subjectId);
    if (!subject) throw new Error(`Unexpected public subject ${member.subjectId}`);
    const row = rows.nth(index);
    await browserExpect(row).toHaveAttribute('data-collection-member-id', member.id);
    const link = row.getByRole('link', { name: subject.label, exact: true });
    await browserExpect(link).toBeVisible();
    const href = new URL((await link.getAttribute('href')) ?? '', page.url());
    expect(href.origin).toBe(new URL(page.url()).origin);
    expect(href.pathname).toBe(subject.href);
    const note = row.locator('[data-collection-note-available]');
    if (member.note) {
      await browserExpect(note).toBeVisible();
      await browserExpect(note).toContainText(member.note);
    } else await browserExpect(note).toHaveCount(0);
    items.push({
      '@type': 'ListItem',
      position: index + 1,
      item: { '@id': new URL(subject.href, publicOrigin).href, name: subject.label },
      ...(member.note ? { description: member.note } : {}),
    });
  }
  await browserExpect(page.getByText(hidden.label, { exact: true })).toHaveCount(0);
  await browserExpect(page.locator(`a[href*="${hidden.id}"]`)).toHaveCount(0);

  const script = page.locator(structuredData);
  await browserExpect(script).toHaveCount(1);
  const raw = (await script.textContent()) ?? '';
  const data = JSON.parse(raw);
  expect(data).not.toHaveProperty('@type');
  expect(data).toMatchObject({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'CollectionPage', name: collection.title, url: canonical },
      { '@type': 'BreadcrumbList' },
    ],
  });
  expect(data['@graph'][0].mainEntity).toEqual({
    '@type': 'ItemList',
    itemListOrder: 'https://schema.org/ItemListOrderAscending',
    numberOfItems: members.length,
    itemListElement: items,
  });
  // The breadcrumb can credit the public curator. Private account and edit fields stay out of the graph.
  expect(raw).not.toMatch(/private|visibility|revision|curatorAccountId/i);
  expect(raw).not.toContain(collection.curatorAccountId);
  expect(raw).not.toContain(hidden.id);
  expect(raw).not.toContain(hidden.label);
}

async function idempotentCollectionUpdate(
  id: string,
  revision: number,
  key: string,
  title: string,
  visibility: NativeCollection['visibility'],
): Promise<NativeCollection> {
  const response = await fixture.stack.kernel(
    `/v1/collections/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(key),
      },
      body: JSON.stringify({ revision, title, visibility }),
    },
    'alice',
  );
  const body = await json<{ collection: NativeCollection }>(response, 200, 'Apply idempotent Collection revision');
  return body.collection;
}

nativeTest(
  'native curated Collections are edited, published, exported and withdrawn through served pages',
  900_000,
  editAndPublishCollections,
  lifecycle,
);

async function createPrivateCollectionInLibrary(alicePage: Page, collectionTitle: string): Promise<string> {
  await fixture.stack.syncKernelRequests();
  const beforeCollectionsPage = fixture.stack.kernelRequests().length;
  await alicePage.goto(new URL('/en/library/collections', fixture.stack.web).href, { waitUntil: 'domcontentloaded' });
  await pageReady(alicePage);
  const createCollectionLink = alicePage.getByRole('link', {
    name: 'New collection',
    exact: true,
  });
  try {
    await createCollectionLink.waitFor({ state: 'visible' });
  } catch (error) {
    const requests = await collectionRequestsSince(beforeCollectionsPage);
    throw new Error(
      `New collection link was unavailable at ${new URL(alicePage.url()).pathname}. Collection transport: ${JSON.stringify(requests)}`,
      { cause: error },
    );
  }
  await createCollectionLink.click();
  await pageReady(alicePage);
  const titleInput = alicePage.getByRole('textbox', {
    name: 'Title',
    exact: true,
  });
  await titleInput.fill(collectionTitle);
  const privateRadio = alicePage.getByRole('radio', { name: /Private/ });
  await privateRadio.click();
  await browserExpect(titleInput).toHaveValue(collectionTitle);
  await browserExpect(privateRadio).toHaveAttribute('aria-checked', 'true');
  await clickServerAction(alicePage, () =>
    alicePage.getByRole('button', { name: 'Create collection', exact: true }).click(),
  );
  try {
    await alicePage.waitForURL((url) => /\/en\/collections\/[0-9a-f-]+$/i.test(url.pathname));
  } catch (error) {
    const requests = await collectionRequestsSince(beforeCollectionsPage);
    throw new Error(
      `Collection creation did not navigate from ${new URL(alicePage.url()).pathname}. Collection transport: ${JSON.stringify(requests)}`,
      { cause: error },
    );
  }
  expect(await collectionRequestsSince(beforeCollectionsPage)).toContainEqual({
    method: 'POST',
    path: '/v1/collections',
    status: 201,
  });
  const collectionId = decodeURIComponent(new URL(alicePage.url()).pathname.split('/').at(-1)!);
  const privateCreated = await nativeCollection(collectionId);
  expect(privateCreated).toMatchObject({
    curatorAccountId: (await fixture.stack.authPersona('alice')).accountId,
    title: collectionTitle,
    visibility: 'private',
    memberCount: 0,
  });
  return collectionId;
}

async function collectionRequestsSince(start: number) {
  await fixture.stack.syncKernelRequests();
  return fixture.stack
    .kernelRequests()
    .slice(start)
    .filter(({ fixtureRequest }) => !fixtureRequest)
    .map(({ method, url, responseStatus }) => ({
      method,
      path: new URL(url, fixture.stack.kernelOrigin).pathname,
      status: responseStatus,
    }))
    .filter(({ path }) => path === '/v1/collections');
}

async function editAndPublishCollections() {
  const alicePage = await fixture.page('alice');
  const bobPage = await fixture.page('bob');
  const anonymousPage = await fixture.page('anonymous');
  observePage(alicePage);
  observePage(bobPage);
  observePage(anonymousPage);

  const collectionTitle = `Lantern shelf ${crypto.randomUUID().slice(0, 8)}`;
  const [firstSubject, secondSubject, hiddenSubject] = await Promise.all([
    fixture.createSubject(`Native curated first ${crypto.randomUUID().slice(0, 6)}`),
    fixture.createSubject(`Native curated second ${crypto.randomUUID().slice(0, 6)}`),
    fixture.createSubject(`Native curated hidden ${crypto.randomUUID().slice(0, 6)}`),
  ]);

  const collectionId = await createPrivateCollectionInLibrary(alicePage, collectionTitle);
  await addSubjectFromSubjectPage(alicePage, firstSubject, collectionTitle, 2);
  await addSubjectFromSubjectPage(alicePage, secondSubject, collectionTitle);
  await addSubjectFromSubjectPage(alicePage, hiddenSubject, collectionTitle);

  const initialMembers = await nativeMembers(collectionId, 'alice', 2);
  expect(initialMembers.map((member) => member.subjectId)).toEqual([
    firstSubject.id,
    firstSubject.id,
    secondSubject.id,
    hiddenSubject.id,
  ]);
  expect(new Set(initialMembers.map((member) => member.id)).size).toBe(4);

  await alicePage.goto(new URL(`/en/collections/${collectionId}`, fixture.stack.web).href, {
    waitUntil: 'domcontentloaded',
  });
  await pageReady(alicePage);
  await alicePage.reload({ waitUntil: 'domcontentloaded' });
  await pageReady(alicePage);
  const reloadedMembers = await nativeMembers(collectionId, 'alice', 2);
  expect(reloadedMembers.map(({ id }) => id)).toEqual(initialMembers.map(({ id }) => id));
  expect(
    await alicePage
      .locator('li[data-slot="list-row"][data-member]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-member'))),
  ).toEqual(initialMembers.map(({ id }) => id));
  const [firstOccurrence, duplicateOccurrence, secondOccurrence, hiddenOccurrence] = initialMembers;
  await clickServerAction(alicePage, () =>
    alicePage
      .locator(`li[data-slot="list-row"][data-member="${duplicateOccurrence!.id}"]`)
      .getByRole('button', { name: 'Move to top', exact: true })
      .click(),
  );
  await clickServerAction(alicePage, () =>
    alicePage
      .locator(`li[data-slot="list-row"][data-member="${duplicateOccurrence!.id}"]`)
      .getByRole('button', { name: 'Move down', exact: true })
      .click(),
  );
  await clickServerAction(alicePage, () =>
    alicePage
      .locator(`li[data-slot="list-row"][data-member="${duplicateOccurrence!.id}"]`)
      .getByRole('button', { name: 'Move down', exact: true })
      .click(),
  );
  await clickServerAction(alicePage, () =>
    alicePage
      .locator(`li[data-slot="list-row"][data-member="${duplicateOccurrence!.id}"]`)
      .getByRole('button', { name: 'Move down', exact: true })
      .click(),
  );
  await clickServerAction(alicePage, () =>
    alicePage
      .locator(`li[data-slot="list-row"][data-member="${hiddenOccurrence!.id}"]`)
      .getByRole('button', { name: 'Move to top', exact: true })
      .click(),
  );
  for (const [occurrence, note] of [
    [firstOccurrence!, 'First occurrence note'],
    [duplicateOccurrence!, 'Duplicate occurrence note'],
  ] as const) {
    const row = occurrenceRow(alicePage, occurrence.id);
    await row.getByRole('textbox', { name: 'Note', exact: true }).fill(note);
    await clickServerAction(alicePage, () => row.getByRole('button', { name: 'Save note', exact: true }).click());
    await browserExpect(row.getByText(note, { exact: true })).toBeVisible();
  }
  const ordered = await nativeMembers(collectionId, 'alice', 2);
  expect(ordered.map((member) => member.id)).toEqual([
    hiddenOccurrence!.id,
    firstOccurrence!.id,
    secondOccurrence!.id,
    duplicateOccurrence!.id,
  ]);
  expect(ordered.find((member) => member.id === firstOccurrence!.id)?.note).toBe('First occurrence note');
  expect(ordered.find((member) => member.id === duplicateOccurrence!.id)?.note).toBe('Duplicate occurrence note');

  const beforeStale = await nativeCollection(collectionId);
  const outside = await json<{ collection: NativeCollection }>(
    await fixture.stack.kernel(
      `/v1/collections/${collectionId}`,
      {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
        body: JSON.stringify({
          revision: beforeStale.revision,
          title: `${collectionTitle} external`,
        }),
      },
      'alice',
    ),
    200,
    'Create a stale editor revision through the native API',
  );
  await alicePage.getByRole('button', { name: 'More actions', exact: true }).click();
  await alicePage.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  await alicePage.getByRole('textbox', { name: 'Title', exact: true }).fill(`${collectionTitle} stale`);
  await alicePage.getByRole('button', { name: 'Save collection', exact: true }).click();
  await browserExpect(alicePage.getByRole('alert')).toContainText('Your changes are still here.');
  await alicePage.getByRole('link', { name: 'Load the current version', exact: true }).click();
  await browserExpect(
    alicePage.getByRole('heading', {
      level: 1,
      name: `${collectionTitle} external`,
    }),
  ).toBeVisible();

  const staleKey = crypto.randomUUID();
  const staleHeaders = {
    'content-type': 'application/json',
    'idempotency-key': JSON.stringify(staleKey),
  };
  const staleBody = JSON.stringify({
    revision: beforeStale.revision,
    title: 'Must not win',
  });
  for (let replay = 0; replay < 2; replay++) {
    const staleResponse = await fixture.stack.kernel(
      `/v1/collections/${collectionId}`,
      { method: 'PATCH', headers: staleHeaders, body: staleBody },
      'alice',
    );
    expect(staleResponse.status).toBe(409);
    await staleResponse.body?.cancel();
  }
  expect(await nativeCollection(collectionId)).toEqual(outside.collection);

  const updated = await idempotentCollectionUpdate(
    collectionId,
    outside.collection.revision,
    crypto.randomUUID(),
    `${collectionTitle} final`,
    'private',
  );
  const replayKey = crypto.randomUUID();
  const replayed = await idempotentCollectionUpdate(
    collectionId,
    updated.revision,
    replayKey,
    `${collectionTitle} replay-safe`,
    'private',
  );
  expect(
    await idempotentCollectionUpdate(
      collectionId,
      updated.revision,
      replayKey,
      `${collectionTitle} replay-safe`,
      'private',
    ),
  ).toEqual(replayed);
  expect((await nativeCollection(collectionId)).revision).toBe(replayed.revision);
  await alicePage.reload({ waitUntil: 'domcontentloaded' });
  await pageReady(alicePage);
  await browserExpect(
    alicePage.getByRole('heading', {
      level: 1,
      name: `${collectionTitle} replay-safe`,
    }),
  ).toBeVisible();

  await setVisibility(alicePage, 'unlisted');
  const unlisted = await nativeCollection(collectionId, 'anonymous');
  expect(unlisted.visibility).toBe('unlisted');
  expect(await nativeMembers(collectionId, 'anonymous', 20)).toEqual([]);
  await anonymousPage.goto(new URL(`/en/collections/${collectionId}`, fixture.stack.web).href, {
    waitUntil: 'domcontentloaded',
  });
  await pageReady(anonymousPage);
  await expectCollectionHeader(anonymousPage, replayed.title, 0);
  await browserExpect(readingRows(anonymousPage)).toHaveCount(0);
  await expectNonindexable(anonymousPage);
  const anonymousCatalogue = await json<{
    collections: NativeCollection[];
    next: string | null;
  }>(
    await fixture.stack.kernel(
      `/v1/accounts/${(await fixture.stack.authPersona('alice')).accountId}/collections?limit=100`,
      {},
      'anonymous',
    ),
    200,
    'Read Alice public Collection catalogue while the target is unlisted',
  );
  expect(anonymousCatalogue.collections.some((collection) => collection.id === collectionId)).toBe(false);

  await alicePage.reload({ waitUntil: 'domcontentloaded' });
  await pageReady(alicePage);
  await setVisibility(alicePage, 'public');
  await fixture.hideSubject(hiddenSubject.id);
  const anonymousMembers = await nativeMembers(collectionId, 'anonymous', 2);
  expect(anonymousMembers.map(({ id, subjectId, note }) => [id, subjectId, note])).toEqual([
    [firstOccurrence!.id, firstSubject.id, 'First occurrence note'],
    [secondOccurrence!.id, secondSubject.id, null],
    [duplicateOccurrence!.id, firstSubject.id, 'Duplicate occurrence note'],
  ]);
  const publicCollection = await nativeCollection(collectionId, 'anonymous');
  expect(publicCollection).toMatchObject({ visibility: 'public', title: replayed.title });
  const publicCatalogue = await json<{
    collections: NativeCollection[];
    next: string | null;
  }>(
    await fixture.stack.kernel(
      `/v1/accounts/${(await fixture.stack.authPersona('alice')).accountId}/collections?limit=100`,
      {},
      'anonymous',
    ),
    200,
    'Discover a public Collection through the owner catalogue',
  );
  expect(publicCatalogue.collections.map(({ id }) => id)).toContain(collectionId);

  await anonymousPage.goto(new URL(`/en/collections/${collectionId}`, fixture.stack.web).href, {
    waitUntil: 'domcontentloaded',
  });
  await pageReady(anonymousPage);
  const publicSubjects = [firstSubject, secondSubject];
  await expectPublicCollection(anonymousPage, publicCollection, anonymousMembers, publicSubjects, hiddenSubject);

  const bobBefore = await nativeMembers(collectionId, 'bob', 20);
  const bobCollectionBefore = await nativeCollection(collectionId, 'bob');
  const bobWrites: { path: string; method: string; body?: Record<string, unknown> }[] = [
    {
      path: `/v1/collections/${collectionId}`,
      method: 'PATCH',
      body: { revision: publicCollection.revision, title: 'Bob edit' },
    },
    {
      path: `/v1/collections/${collectionId}?revision=${publicCollection.revision}`,
      method: 'DELETE',
    },
    {
      path: `/v1/collections/${collectionId}/members`,
      method: 'POST',
      body: { subjectId: firstSubject.id },
    },
    {
      path: `/v1/collections/${collectionId}/members/${duplicateOccurrence!.id}`,
      method: 'PATCH',
      body: { note: 'Bob edit' },
    },
    {
      path: `/v1/collections/${collectionId}/members/${duplicateOccurrence!.id}:move`,
      method: 'POST',
      body: { after: null },
    },
    {
      path: `/v1/collections/${collectionId}/members/${duplicateOccurrence!.id}?revision=${bobCollectionBefore.revision}`,
      method: 'DELETE',
    },
  ];
  for (const write of bobWrites) {
    const deniedMutation = await fixture.stack.kernel(
      write.path,
      {
        method: write.method,
        headers: {
          ...(write.body ? { 'content-type': 'application/json' } : {}),
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
        ...(write.body ? { body: JSON.stringify(write.body) } : {}),
      },
      'bob',
    );
    expect([403, 404]).toContain(deniedMutation.status);
    await deniedMutation.body?.cancel();
    expect(await nativeMembers(collectionId, 'bob', 20)).toEqual(bobBefore);
    expect(await nativeCollection(collectionId, 'bob')).toEqual(bobCollectionBefore);
  }

  const costs: number[] = [];
  let seeded = 0;
  for (const size of [1, 8, 64]) {
    while (seeded < size) {
      await fixture.createPrivateCollection(`unrelated ${++seeded} ${crypto.randomUUID().slice(0, 6)}`);
    }
    await fixture.stack.syncKernelRequests();
    const start = fixture.stack.kernelRequests().length;
    await anonymousPage.reload({ waitUntil: 'domcontentloaded' });
    await pageReady(anonymousPage);
    await expectCollectionHeader(anonymousPage, publicCollection.title, anonymousMembers.length);
    await fixture.stack.syncKernelRequests();
    const target = `/v1/collections/${collectionId}`;
    const cost = fixture.stack
      .kernelRequests()
      .slice(start)
      .filter(({ fixtureRequest, method, url }) => {
        const path = new URL(url, fixture.stack.kernelOrigin).pathname;
        return !fixtureRequest && method === 'GET' && (path === target || path.startsWith(`${target}/`));
      }).length;
    expect(cost).toBeGreaterThan(0);
    costs.push(cost);
  }
  console.info(`native-curated-collections-growth page-kernel-requests: 1=${costs[0]} 8=${costs[1]} 64=${costs[2]}`);
  expect(costs[1]).toBe(costs[0]);
  expect(costs[2]).toBe(costs[0]);

  const collectionBeforeRemoval = await nativeCollection(collectionId);
  const publicMembersBeforeRemoval = await nativeMembers(collectionId, 'alice', 100);
  const removeOccurrence = publicMembersBeforeRemoval.find((member) => member.id === duplicateOccurrence!.id)!;
  const row = occurrenceRow(alicePage, removeOccurrence.id);
  await row.getByRole('checkbox', { name: 'Remove this member', exact: true }).check();
  await clickServerAction(alicePage, () => row.getByRole('button', { name: 'Remove member', exact: true }).click());
  await browserExpect(occurrenceRow(alicePage, removeOccurrence.id)).toHaveCount(0);
  const remainingOwnerMembers = await nativeMembers(collectionId, 'alice', 100);
  expect(remainingOwnerMembers.map(({ id }) => id)).not.toContain(removeOccurrence.id);
  expect((await nativeCollection(collectionId)).memberCount).toBe(collectionBeforeRemoval.memberCount - 1);
  await anonymousPage.reload({ waitUntil: 'domcontentloaded' });
  await pageReady(anonymousPage);
  const retained = await nativeMembers(collectionId, 'anonymous', 2);
  expect(retained).toEqual(anonymousMembers.filter(({ id }) => id !== removeOccurrence.id));
  await expectPublicCollection(anonymousPage, publicCollection, retained, publicSubjects, hiddenSubject);
  await browserExpect(anonymousPage.locator('body')).not.toContainText('Duplicate occurrence note');

  await setVisibility(alicePage, 'private');
  const privateBob = await fixture.stack.kernel(`/v1/collections/${collectionId}`, {}, 'bob');
  const missingBob = await fixture.stack.kernel('/v1/collections/00000000-0000-8000-8000-000000000999', {}, 'bob');
  expect(privateBob.status).toBe(404);
  expect(missingBob.status).toBe(404);
  expect(withoutRequestId(await readProblem(privateBob))).toEqual(withoutRequestId(await readProblem(missingBob)));
  const privateAnonymous = await fixture.stack.kernel(`/v1/collections/${collectionId}`, {}, 'anonymous');
  const missingAnonymous = await fixture.stack.kernel(
    '/v1/collections/00000000-0000-8000-8000-000000000999',
    {},
    'anonymous',
  );
  expect(privateAnonymous.status).toBe(404);
  expect(missingAnonymous.status).toBe(404);
  expect(withoutRequestId(await readProblem(privateAnonymous))).toEqual(
    withoutRequestId(await readProblem(missingAnonymous)),
  );

  const privateBobPage = await bobPage.goto(new URL(`/en/collections/${collectionId}`, fixture.stack.web).href, {
    waitUntil: 'domcontentloaded',
  });
  expect(privateBobPage?.status()).toBe(404);
  const privateBobText = await bobPage.locator('body').innerText();
  const missingBobPage = await bobPage.goto(
    new URL('/en/collections/00000000-0000-8000-8000-000000000999', fixture.stack.web).href,
    { waitUntil: 'domcontentloaded' },
  );
  expect(missingBobPage?.status()).toBe(404);
  expect(await bobPage.locator('body').innerText()).toBe(privateBobText);
  const privateAnonymousPage = await anonymousPage.goto(
    new URL(`/en/collections/${collectionId}`, fixture.stack.web).href,
    { waitUntil: 'domcontentloaded' },
  );
  expect(privateAnonymousPage?.status()).toBe(404);
  const privateAnonymousText = await anonymousPage.locator('body').innerText();
  const missingAnonymousPage = await anonymousPage.goto(
    new URL('/en/collections/00000000-0000-8000-8000-000000000999', fixture.stack.web).href,
    { waitUntil: 'domcontentloaded' },
  );
  expect(missingAnonymousPage?.status()).toBe(404);
  expect(await anonymousPage.locator('body').innerText()).toBe(privateAnonymousText);

  await setVisibility(alicePage, 'public');

  await alicePage.getByRole('button', { name: 'More actions', exact: true }).click();
  await alicePage.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  const dialog = alicePage.getByRole('alertdialog');
  await clickServerAction(alicePage, () =>
    dialog.getByRole('button', { name: 'Delete collection', exact: true }).click(),
  );
  await alicePage.waitForURL((url) => url.pathname.endsWith('/library/collections'));
  const deleted = await fixture.stack.kernel(`/v1/collections/${collectionId}`, {}, 'alice');
  expect(deleted.status).toBe(404);
  await deleted.body?.cancel();
  const anonymousAfterDelete = await anonymousPage.goto(
    new URL(`/en/collections/${collectionId}`, fixture.stack.web).href,
    { waitUntil: 'domcontentloaded' },
  );
  expect(anonymousAfterDelete?.status()).toBe(404);
  const bobAfterDelete = await fixture.stack.kernel(`/v1/collections/${collectionId}/members`, {}, 'bob');
  expect(bobAfterDelete.status).toBe(404);
  await bobAfterDelete.body?.cancel();

  await browserExpect(anonymousPage.locator(structuredData)).toHaveCount(0);
  expect(
    pageResponses.some(({ method, path, status }) => method === 'POST' && path.includes('_serverFn') && status < 400),
  ).toBe(true);
  expect(pageResponses.filter(({ status }) => status === 0 || status >= 500)).toEqual([]);
  await bobPage.close();
  await anonymousPage.close();
  await alicePage.close();
}

async function openCollectionEditor(page: Page) {
  await page.getByRole('button', { name: 'More actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  await browserExpect(page.getByRole('button', { name: 'Save collection', exact: true })).toBeEnabled();
}

async function saveCollectionDraft(page: Page) {
  await page.getByRole('button', { name: 'Save collection', exact: true }).click();
  try {
    await browserExpect(page.locator('[data-collection-save]')).toHaveCount(0, { timeout: 30_000 });
  } catch (cause) {
    const outcomes = await page
      .locator('[data-save-outcome]')
      .evaluateAll((elements) => elements.map((element) => element.getAttribute('data-save-outcome')));
    const departurePrompt = await page.getByRole('alertdialog').isVisible();
    throw new Error(
      `Collection editor did not close after Save. Outcomes: ${JSON.stringify(outcomes)}. Departure prompt: ${departurePrompt}`,
      { cause },
    );
  }
}

async function moveToCollectionBoundary(page: Page, member: NativeMember, boundary: 'start' | 'end') {
  const row = occurrenceRow(page, member.id);
  await row.getByRole('button', { name: /^More actions:/ }).click();
  await clickServerAction(page, () => page.getByRole('menuitem', { name: `Move to ${boundary}`, exact: true }).click());
  await browserExpect(page.locator('[data-collection-boundary]')).toContainText(`to the Collection ${boundary}.`);
}

async function padCollectionForMountedPagination(collectionId: string, subjectId: string) {
  let { revision } = await nativeCollection(collectionId);
  // The exact Book occurrences are authored in the browser. The unannotated rows fill its first page.
  for (let index = 1; index < LIBRARY_PAGE_LIMIT; index++) {
    const response = await fixture.stack.kernel(
      `/v1/collections/${collectionId}/members`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
          'if-match': JSON.stringify(String(revision)),
        },
        body: JSON.stringify({ subjectId }),
      },
      'alice',
    );
    await json<unknown>(response, 201, `Append pagination fixture row ${index}`);
    const currentRevision = Number(response.headers.get('Library-Collection-Revision'));
    if (!Number.isSafeInteger(currentRevision) || currentRevision <= revision)
      throw new Error(`Pagination fixture row ${index} returned no advanced Collection revision`);
    revision = currentRevision;
  }
}

async function sharePublishedBookOccurrence() {
  const owner = await fixture.page('alice');
  const marker = crypto.randomUUID().slice(0, 8);
  const title = `Book occurrence notes ${marker}`;
  const book = await fixture.createSubject(`Shared Book ${marker}`);
  const filler = await fixture.createSubject(`Pagination Book ${marker}`);
  const firstNote = 'First copy has the illustrated introduction.';
  const sharedNote = 'Second copy includes the annotated map and the complete index.';
  const collectionId = await createPrivateCollectionInLibrary(owner, title);
  const listUrl = new URL(`/en/collections/${collectionId}?layout=list`, fixture.stack.web);
  await addSubjectFromSubjectPage(owner, book, title, 2);
  const [first, shared] = await nativeMembers(collectionId);
  if (!first || !shared) throw new Error('Expected two separately saved Book occurrences');
  expect([first.subjectId, shared.subjectId]).toEqual([book.id, book.id]);
  expect(first.id).not.toBe(shared.id);

  await owner.goto(listUrl.href, { waitUntil: 'domcontentloaded' });
  await pageReady(owner);
  await openCollectionEditor(owner);
  const review = owner.locator('[data-collection-edit-review]');
  for (const [member, note] of [
    [first, firstNote],
    [shared, sharedNote],
  ] as const) {
    const row = occurrenceRow(owner, member.id);
    await row.locator('[data-collection-note-editor] > summary').click();
    await row.getByRole('textbox', { name: `Note: ${book.label}`, exact: true }).fill(note);
    await browserExpect(review.locator(`[data-operation-kind="note"][data-member-id="${member.id}"]`)).toContainText(
      note,
    );
  }
  expect((await nativeMembers(collectionId)).map(({ note }) => note)).toEqual([null, null]);
  await saveCollectionDraft(owner);
  expect((await nativeMembers(collectionId)).map(({ id, note }) => [id, note])).toEqual([
    [first.id, firstNote],
    [shared.id, sharedNote],
  ]);

  await padCollectionForMountedPagination(collectionId, filler.id);
  await owner.reload({ waitUntil: 'domcontentloaded' });
  await pageReady(owner);
  await openCollectionEditor(owner);
  await moveToCollectionBoundary(owner, shared, 'end');
  const ordered = await nativeMembers(collectionId, 'alice', LIBRARY_PAGE_LIMIT);
  expect(ordered).toHaveLength(LIBRARY_PAGE_LIMIT + 1);
  expect(ordered[0]?.id).toBe(first.id);
  expect(ordered.at(-1)?.id).toBe(shared.id);

  await owner.goto(listUrl.href, { waitUntil: 'domcontentloaded' });
  await pageReady(owner);
  await openCollectionEditor(owner);
  await owner.locator('[data-collection-details] > summary').click();
  await owner.locator('[data-collection-advanced-settings] > summary').click();
  await owner.getByRole('radio', { name: /^Public/ }).click();
  await browserExpect(
    review.locator('[data-metadata-field="visibility"] [data-metadata-after="public"]'),
  ).toBeVisible();
  expect((await nativeCollection(collectionId)).visibility).toBe('private');
  await saveCollectionDraft(owner);
  expect((await nativeCollection(collectionId, 'anonymous')).visibility).toBe('public');

  const sender = await fixture.page('anonymous');
  await sender.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: listUrl.origin });
  await sender.goto(listUrl.href, { waitUntil: 'domcontentloaded' });
  await pageReady(sender);
  await browserExpect(sender.locator(`#collection-member-${first.id}`)).toBeVisible();
  await browserExpect(sender.locator(`#collection-member-${shared.id}`)).toHaveCount(0);
  await sender.getByRole('link', { name: 'More', exact: true }).click();
  await browserExpect(sender).toHaveURL((url) => url.searchParams.has('cursor'));
  await expectNonindexable(sender);
  const shareRow = sender.locator(`#collection-member-${shared.id}`);
  await shareRow.getByRole('button', { name: /^Inspect details:/ }).click();
  const detail = shareRow.getByRole('region', { name: `${book.label} (item 1 on this page)`, exact: true });
  await browserExpect(detail.getByText(sharedNote, { exact: true })).toBeVisible();
  await sender.bringToFront();
  await detail.getByRole('button', { name: 'Copy collection link from this item', exact: true }).click();
  await browserExpect(detail.getByText('Link copied.', { exact: true })).toBeVisible();
  const sharedUrl = new URL(await sender.evaluate(() => navigator.clipboard.readText()));
  expect(sharedUrl.origin).toBe(listUrl.origin);
  expect(sharedUrl.pathname).toBe(`${listUrl.pathname}/members/${shared.id}`);
  expect(sharedUrl.searchParams.has('cursor')).toBe(false);
  expect(sharedUrl.hash).toBe(`#collection-member-${shared.id}`);
  const returnAddress = sharedUrl.pathname + sharedUrl.search + sharedUrl.hash;

  const readerContext = await fixture.auth.newContext('anonymous', {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const reader = await readerContext.newPage();
  await reader.goto(sharedUrl.href, { waitUntil: 'domcontentloaded' });
  await pageReady(reader);
  const landing = reader.locator('[data-collection-shared-member]');
  const chosen = landing.locator(`#collection-member-${shared.id}`);
  const note = chosen.locator('[data-slot="collection-member-note"]');
  await browserExpect(note).toHaveText(sharedNote);
  await browserExpect(landing.getByText(sharedNote, { exact: true })).toHaveCount(1);
  await browserExpect(landing.getByText(firstNote, { exact: true })).toHaveCount(0);
  const bookLink = chosen.getByRole('link', { name: book.label, exact: true });
  const bookTitle = chosen.getByRole('heading', { name: book.label, exact: true });
  await bookTitle.scrollIntoViewIfNeeded();
  // The row's stretched link leaves its independent Inspect button above the center of the row.
  const titleTarget = await bookTitle.evaluate((heading) => {
    const text = heading.ownerDocument.createRange();
    text.selectNodeContents(heading);
    const bounds = text.getClientRects()[0];
    if (!bounds?.width || !bounds.height) return null;
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    const link = heading.ownerDocument.elementFromPoint(x, y)?.closest('a');
    return { x, y, href: link?.getAttribute('href') };
  });
  if (!titleTarget?.href) throw new Error('The visible Book title does not reach the share row link');
  expect(titleTarget.href).toBe(await bookLink.getAttribute('href'));
  await reader.touchscreen.tap(titleTarget.x, titleTarget.y);
  await browserExpect(reader).toHaveURL(
    (url) => url.pathname === book.href && url.searchParams.get('via') === returnAddress,
  );
  await browserExpect(reader.getByRole('heading', { name: book.label, level: 1, exact: true })).toBeVisible();

  await owner.bringToFront();
  await owner.getByRole('link', { name: 'More', exact: true }).click();
  await browserExpect(owner).toHaveURL((url) => url.searchParams.has('cursor'));
  await pageReady(owner);
  await browserExpect(owner.locator(`#collection-member-${shared.id}`)).toBeVisible();
  // The public shell's More actions can render before the owner session is admitted.
  await browserExpect(owner.getByText('Filter by applied subject', { exact: true })).toBeVisible({ timeout: 15_000 });
  await browserExpect(owner.getByRole('button', { name: 'Add items', exact: true })).toBeEnabled();
  await openCollectionEditor(owner);
  await moveToCollectionBoundary(owner, shared, 'start');
  const reordered = await nativeMembers(collectionId, 'anonymous', LIBRARY_PAGE_LIMIT);
  expect(reordered.slice(0, 2).map(({ id, note }) => [id, note])).toEqual([
    [shared.id, sharedNote],
    [first.id, firstNote],
  ]);

  await reader.bringToFront();
  await reader
    .getByRole('link', { name: 'Return to the source page', exact: true })
    .and(reader.locator(`a[href=${JSON.stringify(returnAddress)}]`))
    .click();
  await browserExpect(reader).toHaveURL(sharedUrl.href);
  await browserExpect(note).toHaveText(sharedNote);
  await landing.getByRole('link', { name: 'Find this entry in the Collection', exact: true }).click();
  await browserExpect(reader).toHaveURL(
    (url) => url.pathname === sharedUrl.pathname && url.searchParams.get('view') === 'context',
  );
  await browserExpect(chosen).toBeFocused();
  await browserExpect(landing.locator('li[id^="collection-member-"]').first()).toHaveAttribute(
    'id',
    `collection-member-${shared.id}`,
  );
  await browserExpect(chosen.locator('[data-collection-note-available]')).toContainText(sharedNote);
  await browserExpect(landing.locator(`#collection-member-${first.id} [data-collection-note-available]`)).toContainText(
    firstNote,
  );
}

nativeTest(
  'first-public Collection shares the owner-published Book occurrence across reorder',
  480_000,
  sharePublishedBookOccurrence,
  lifecycle,
);
