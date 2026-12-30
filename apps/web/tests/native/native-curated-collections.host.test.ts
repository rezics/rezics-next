import { shortenIdentifier } from '@rezics/ui/identifier-text';
import { expect } from 'bun:test';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { expect as browserExpect } from 'playwright/test';
import type { Page } from 'playwright';
import type { DiscoveryHttpPage } from '../../../../services/kernel/src/search/http/discovery/page.ts';
import { requestLanguages } from '../../src/kernel/languages.ts';
import { LIBRARY_PAGE_LIMIT } from '../../src/library/read-query.ts';
import { searchLoaderDeps } from '../../src/search/search-params.ts';
import { discoveryRequest } from '../../src/search/search-request.ts';
import { prepareNativeWebSearch } from './search-fixture.ts';
import {
  startNativeCuratedCollectionsFixture,
  type NativeCuratedCollectionsFixture,
  type NativeCuratedSubject,
} from './native-curated-collections-fixture.ts';

const lifecycle = new NativeTestLifecycle('native curated Collections');

let fixture: NativeCuratedCollectionsFixture;
const pageFailures: { path: string; method: string; status: number }[] = [];

nativeBeforeAll(lifecycle, 900_000, async () => {
  await prepareNativeWebSearch('curated-collections');
  fixture = await startNativeCuratedCollectionsFixture({ mixedDiscovery: true });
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
  page.on('response', (response) => {
    if (response.status() >= 500) {
      pageFailures.push({
        path: new URL(response.url()).pathname,
        method: response.request().method(),
        status: response.status(),
      });
    }
  });
  page.on('requestfailed', (request) => {
    // Navigation can cancel background reads. A failed write is never an expected cancellation.
    if (request.method() === 'GET' && request.failure()?.errorText === 'net::ERR_ABORTED') return;
    pageFailures.push({ path: new URL(request.url()).pathname, method: request.method(), status: 0 });
  });
}

async function pageReady(page: Page): Promise<void> {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

function occurrenceRow(page: Page, id: string) {
  return page.locator(`[data-member="${id}"]`);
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
    for (const { id, subjectId, note, addedAt } of response.members) result.push({ id, subjectId, note, addedAt });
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
  collectionId: string,
  collectionTitle: string,
  times = 1,
): Promise<void> {
  const path = `/v1/collections/${collectionId}/members`;
  const start = fixture.stack.kernelRequests().length;
  for (let index = 0; index < times; index++) {
    await page.goto(new URL(subject.href, fixture.stack.web).href, { waitUntil: 'domcontentloaded' });
    await pageReady(page);
    const beforeChooser = fixture.stack.kernelRequests().length;
    await page
      .locator('[data-add-to-collection]')
      .and(page.getByRole('button', { name: /^Collections(?: |$)/ }))
      .click();
    const sheet = page.getByRole('dialog', { name: 'Collections', exact: true });
    await browserExpect(sheet.getByRole('heading', { name: 'Your collections', exact: true })).toBeVisible();
    const prefix = sheet.getByRole('searchbox', { name: 'Search by title prefix' });
    const rows = sheet.locator('[data-collection-rows]');
    try {
      await browserExpect(rows.or(prefix).first()).toBeVisible();
    } catch (error) {
      // Keep the original assertion. Record only the chooser state and bounded response metadata.
      const reads = (await collectionRequestsSince(beforeChooser)).filter(({ method }) => method === 'GET');
      const state = (await sheet.getByRole('alert').first().isVisible())
        ? 'alert'
        : (await sheet.getByText('Loading collections…', { exact: true }).isVisible())
          ? 'loading'
          : (await sheet
                .getByText('You have no curated collections to add this subject to.', { exact: true })
                .isVisible())
            ? 'empty'
            : (await sheet.getByRole('button', { name: 'Load collections', exact: true }).isVisible())
              ? 'unhydrated'
              : 'other';
      console.info(`[Collections] chooser ${state} reads=${reads.length} last=${reads.at(-1)?.status ?? 0}`);
      throw error;
    }
    if (await prefix.isVisible()) {
      await prefix.fill(collectionTitle);
      await prefix.press('Enter');
    }
    await rows.getByRole('button', { name: `Inspect ${collectionTitle}`, exact: true }).click();
    await page.getByRole('button', { name: 'Choose this collection', exact: true }).click();
    const review = page.locator('[data-add-collection-review]');
    await browserExpect(review).toContainText(collectionTitle);
    await Promise.all([
      page.getByText('Added to collection.', { exact: true }).waitFor({ state: 'visible' }),
      review
        .getByRole('button', { name: index ? 'Add another entry' : 'Add to private collection', exact: true })
        .click(),
    ]);
  }
  await fixture.stack.syncKernelRequests();
  const adds = fixture.stack
    .kernelRequests()
    .slice(start)
    .filter(
      (request) =>
        !request.fixtureRequest &&
        request.method === 'POST' &&
        new URL(request.url, fixture.stack.kernelOrigin).pathname === path,
    );
  expect(adds.map(({ responseStatus }) => responseStatus)).toEqual(Array(times).fill(201));
  expect(new Set(adds.map(({ idempotencyKey }) => idempotencyKey).filter(Boolean)).size).toBe(times);
}

async function setVisibility(page: Page, collectionId: string, visibility: NativeCollection['visibility']) {
  const before = await nativeCollection(collectionId);
  await openCollectionEditor(page);
  await page.locator('[data-collection-details] > summary').click();
  await page.locator('[data-collection-advanced-settings] > summary').click();
  await page.getByRole('radio', { name: new RegExp(`^${visibility}`, 'i') }).click();
  const review = page.locator('[data-collection-edit-review]');
  await browserExpect(
    review.locator(`[data-metadata-field="visibility"] [data-metadata-after="${visibility}"]`),
  ).toBeVisible();
  expect((await nativeCollection(collectionId)).visibility).toBe(before.visibility);
  await saveCollectionDraft(page);
  // Save closes the editor before the refreshed reader replaces the old visibility and share menu.
  const header = await collectionHeader(page, before.title);
  await browserExpect(header.locator(`[data-visibility="${visibility}"]`)).toBeVisible();
  await browserExpect(header.getByRole('button', { name: 'Edit', exact: true })).toBeEnabled();
  expect((await nativeCollection(collectionId)).visibility).toBe(visibility);
  return header;
}

async function draftNote(
  page: Page,
  member: NativeMember,
  subject: NativeCuratedSubject,
  position: number,
  note: string,
) {
  const row = occurrenceRow(page, member.id);
  await row.locator('[data-collection-note-editor] > summary').click();
  const name = `Note: ${subject.label} (item ${position} on this page)`;
  await row.getByRole('textbox', { name, exact: true }).fill(note);
  await browserExpect(
    page.locator(`[data-collection-edit-review] [data-operation-kind="note"][data-member-id="${member.id}"]`),
  ).toContainText(note);
}

async function readProblem(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

function withoutRequestId(problem: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(problem).filter(([name]) => name !== 'request_id'));
}

function readingRows(page: Page) {
  return page.locator('[data-collection-members] [data-collection-member-id][id]');
}

async function expectReadingRows(page: Page, members: readonly NativeMember[]) {
  const rows = readingRows(page);
  await browserExpect(rows).toHaveCount(members.length);
  for (const [index, member] of members.entries()) {
    const row = rows.nth(index);
    await browserExpect(row).toHaveAttribute('data-collection-member-id', member.id);
    const note = row.locator('[data-collection-note-available]');
    if (member.note) {
      await browserExpect(note).toBeVisible();
      await browserExpect(note).toContainText(member.note);
    } else await browserExpect(note).toHaveCount(0);
  }
  return rows;
}

async function expectNonindexable(page: Page) {
  await browserExpect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await browserExpect(page.locator(structuredData)).toHaveCount(0);
}

async function concealedPage(page: Page, id: string, title: string) {
  const response = await page.goto(new URL(`/en/collections/${id}`, fixture.stack.web).href, {
    waitUntil: 'domcontentloaded',
  });
  expect(response?.status()).toBe(404);
  await pageReady(page);
  const missing = page.locator('#main-content [data-route-state="missing"]');
  await browserExpect(missing.getByRole('heading', { level: 1 })).toBeVisible();
  await browserExpect(page.locator('body')).not.toContainText(title);
  await browserExpect(readingRows(page)).toHaveCount(0);
  await browserExpect(page.locator(structuredData)).toHaveCount(0);
  return missing.innerText();
}

async function collectionHeader(page: Page, title: string) {
  const heading = page.getByRole('heading', { name: title, level: 1, exact: true });
  await browserExpect(heading).toBeVisible();
  return page.locator('header').filter({ has: heading });
}

async function expectCollectionHeader(page: Page, title: string, count: number) {
  const header = await collectionHeader(page, title);
  await browserExpect(header.getByText(`· ${count} ${count === 1 ? 'item' : 'items'}`, { exact: true })).toBeVisible();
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
  await browserExpect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  await browserExpect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
  const rows = await expectReadingRows(page, members);
  const items = [];
  for (const [index, member] of members.entries()) {
    const subject = subjects.find(({ id }) => id === member.subjectId);
    if (!subject) throw new Error(`Unexpected public subject ${member.subjectId}`);
    const row = rows.nth(index);
    const link = row.getByRole('link', { name: subject.label, exact: true });
    await browserExpect(link).toBeVisible();
    const href = new URL((await link.getAttribute('href')) ?? '', page.url());
    expect(href.origin).toBe(new URL(page.url()).origin);
    expect(href.pathname).toBe(subject.href);
    expect(href.searchParams.get('via')).toBe(`/en/collections/${collection.id}#collection-member-${member.id}`);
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
  expect(data['@graph']).toHaveLength(2);
  expect(data).toMatchObject({
    '@context': 'https://schema.org',
    '@graph': [{ '@type': 'CollectionPage', name: collection.title, url: canonical }, { '@type': 'BreadcrumbList' }],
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
  await browserExpect(createCollectionLink).toHaveAttribute('href', '/en/collections/new');
  await createCollectionLink.click();
  await pageReady(alicePage);
  const titleInput = alicePage.getByRole('textbox', {
    name: 'Title',
    exact: true,
  });
  await titleInput.fill(collectionTitle);
  const privateRadio = alicePage.getByRole('radio', { name: /^Private/ });
  await privateRadio.click();
  await browserExpect(titleInput).toHaveValue(collectionTitle);
  await browserExpect(privateRadio).toBeChecked();
  await alicePage.getByRole('button', { name: 'Create collection', exact: true }).click();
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

async function openCollectionFromSearch(page: Page, collection: NativeCollection, q: string, signal: AbortSignal) {
  // Wait for this public hit in the guest's first window before the one browser visit.
  const body = JSON.stringify(discoveryRequest(searchLoaderDeps({ q }), requestLanguages('en')));
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    const response = await fixture.stack.kernel(
      '/v1/subjects:search',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        signal,
      },
      'anonymous',
    );
    if (response.status === 503) await response.body?.cancel();
    else {
      const { hits } = await json<DiscoveryHttpPage>(response, 200, 'Find the public Collection in Search');
      if (hits.some(({ key }) => key.owner === 'library' && key.kind === 'collection' && key.id === collection.id))
        break;
    }
    if (attempt === 12) throw new Error(`Public Collection missing from guest Search (HTTP ${response.status})`);
    await Bun.sleep(Math.min(500 * 2 ** attempt, 5000));
  }

  await page.goto(new URL(`/en/search?q=${q}`, fixture.stack.web).href, { waitUntil: 'domcontentloaded' });
  await pageReady(page);
  const result = page
    .locator(`[data-discovery-collection="${collection.id}"]`)
    .getByRole('link', { name: collection.title });
  const path = `/en/collections/${collection.id}`;
  await browserExpect(result).toHaveAttribute('href', path);
  await browserExpect(result).toBeVisible();
  await result.press('Enter');
  await browserExpect(page).toHaveURL(new URL(path, fixture.stack.web).href);
  await pageReady(page);
}

async function comparePublishedEditions(
  page: Page,
  members: NativeMember[],
  left: NativeCuratedSubject,
  right: NativeCuratedSubject,
) {
  const [first, other, repeated] = members;
  if (!first?.note || !other || !repeated?.note) throw new Error('Expected both annotations in the public reading');
  const collection = new URL(page.url());
  const origin = collection.origin;
  const compare = await fixture.page('anonymous');
  observePage(compare);
  const chooser = compare.getByRole('main');
  const submit = chooser.getByRole('button', { name: 'Compare entries', exact: true });
  const row = (member: NativeMember) => page.locator(`#collection-member-${member.id}`);
  async function pick(member: NativeMember, edition: NativeCuratedSubject, field: 'First entry' | 'Second entry') {
    await page.bringToFront();
    const item = row(member);
    await item.getByRole('button', { name: /^Details:/ }).click();
    const detail = item.getByRole('region', { name: edition.label });
    if (member.note) await browserExpect(detail.getByText(member.note, { exact: true })).toBeVisible();
    await detail
      .getByRole('button', { name: `Copy reference link: ${edition.label} (${edition.id})`, exact: true })
      .click();
    await browserExpect(detail.getByText('Link copied.', { exact: true })).toBeVisible();

    // Paste the real clipboard. A local browse link, via return or occurrence share must fail here.
    await compare.bringToFront();
    const input = chooser.getByRole('combobox', { name: field, exact: true });
    await input.click();
    await input.press('ControlOrMeta+v');
    await browserExpect(input).toHaveValue(new URL(edition.href, publicOrigin).href);
    await chooser.getByRole('option', { name: edition.label }).click();
  }

  await page.context().grantPermissions(['clipboard-write'], { origin });
  try {
    await compare.goto(new URL('/en/catalogue/compare', origin).href, { waitUntil: 'domcontentloaded' });
    await pageReady(compare);
    await pick(repeated, left, 'First entry');
    await browserExpect(chooser.locator('dl dd')).toHaveText(['248']);
    await browserExpect(submit).toBeDisabled();
    // Both annotated occurrences select the same edition. Correct just the refused side.
    await pick(first, left, 'Second entry');
    await browserExpect(chooser.getByRole('alert')).toContainText('Choose two different entries');
    await browserExpect(submit).toBeDisabled();
    await chooser.getByRole('button', { name: 'Change second entry' }).click();
    await pick(other, right, 'Second entry');

    const ids = [left.id, right.id];
    await browserExpect(chooser.getByRole('button', { name: /Copy full ID · Subject ID/ })).toHaveText(
      ids.map((id) => shortenIdentifier(id, ids)),
    );
    const pages = ['248', '384'];
    await browserExpect(chooser.locator('dl dd')).toHaveText(pages);
    const view = chooser.getByRole('combobox', { name: 'Facts to show' });
    await view.click();
    await compare.getByRole('option', { name: 'Different values', exact: true }).click();
    await browserExpect(view).toContainText('Different values');
    await submit.click();
    const table = chooser.getByRole('table', { name: 'Compare entries' });
    await browserExpect(table.getByRole('cell')).toHaveText(pages);
    const columns = table.getByRole('columnheader');
    for (const [index, edition] of [left, right].entries()) {
      const links = columns.nth(index).getByRole('link', { name: edition.label });
      await browserExpect(links.and(compare.locator(`a[href="${edition.href}"]`))).toBeVisible();
    }
    const address = new URL(compare.url());
    expect(address.pathname).toBe('/en/catalogue/compare');
    expect(address.searchParams.size).toBe(3);
    expect(Object.fromEntries(address.searchParams)).toEqual({ left: left.id, right: right.id, view: 'different' });
  } finally {
    await compare.close();
    await page.context().clearPermissions();
  }

  // The local navigation link still returns to the second annotation after the comparison.
  await page.bringToFront();
  const chosen = row(repeated);
  const back = collection.pathname + `#collection-member-${repeated.id}`;
  await chosen.getByRole('button', { name: /^Details:/ }).click();
  await chosen.getByRole('region', { name: left.label }).getByRole('link', { name: left.label, exact: true }).click();
  await browserExpect(page).toHaveURL(
    (url) => url.origin === origin && url.pathname === left.href && url.searchParams.get('via') === back,
  );
  await pageReady(page);
  await browserExpect(page.getByRole('heading', { level: 1, name: left.label, exact: true })).toBeVisible();
  await page
    .getByRole('link', { name: 'Back to collection', exact: true })
    .and(page.locator(`a[href=${JSON.stringify(back)}]`))
    .click();
  await browserExpect(page).toHaveURL(origin + back);
  await pageReady(page);
  await browserExpect(chosen).toBeFocused();
  await browserExpect(chosen.locator('[data-collection-note-available]')).toContainText(repeated.note);
}

async function editAndPublishCollections(signal: AbortSignal) {
  const alicePage = await fixture.page('alice');
  const bobPage = await fixture.page('bob');
  const anonymousPage = await fixture.page('anonymous');
  observePage(alicePage);
  observePage(bobPage);
  observePage(anonymousPage);

  const token = `lantern${crypto.randomUUID().slice(0, 8)}`;
  const collectionTitle = `Lantern shelf ${token}`;
  const edition = (pages: number) =>
    fixture.createSubject('The Lantern Atlas', {
      type: 'bf:Instance',
      statements: {
        'schema:numberOfPages': [
          {
            property: { id: 'schema:numberOfPages' },
            value: { type: 'value', content: { amount: `+${pages}`, unit: '1' } },
          },
        ],
      },
    });
  const [firstSubject, secondSubject, hiddenSubject] = await Promise.all([
    edition(248),
    edition(384),
    fixture.createSubject(`Native curated hidden ${crypto.randomUUID().slice(0, 6)}`),
  ]);

  const collectionId = await createPrivateCollectionInLibrary(alicePage, collectionTitle);
  await addSubjectFromSubjectPage(alicePage, firstSubject, collectionId, collectionTitle, 2);
  await addSubjectFromSubjectPage(alicePage, secondSubject, collectionId, collectionTitle);
  await addSubjectFromSubjectPage(alicePage, hiddenSubject, collectionId, collectionTitle);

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
  await expectNonindexable(alicePage);
  await expectReadingRows(alicePage, initialMembers);
  const [firstOccurrence, duplicateOccurrence, secondOccurrence, hiddenOccurrence] = initialMembers;
  if (!firstOccurrence || !duplicateOccurrence || !secondOccurrence || !hiddenOccurrence)
    throw new Error('Expected four authored occurrences');

  await openCollectionEditor(alicePage);
  const duplicate = occurrenceRow(alicePage, duplicateOccurrence.id);
  await duplicate.getByRole('button', { name: /^Move up:/ }).click();
  await browserExpect(duplicate.getByRole('button', { name: /^Move up:/ })).toBeDisabled();
  for (let step = 0; step < 3; step++) await duplicate.getByRole('button', { name: /^Move down:/ }).click();
  await browserExpect(duplicate.getByRole('button', { name: /^Move down:/ })).toBeDisabled();
  const hidden = occurrenceRow(alicePage, hiddenOccurrence.id);
  for (let step = 0; step < 2; step++) await hidden.getByRole('button', { name: /^Move up:/ }).click();
  const review = alicePage.locator('[data-collection-edit-review]');
  await browserExpect(review.locator('[data-operation-kind="move"]').first()).toBeVisible();
  await draftNote(alicePage, firstOccurrence, firstSubject, 2, 'First occurrence note');
  await draftNote(alicePage, duplicateOccurrence, firstSubject, 4, 'Duplicate occurrence note');
  expect(await nativeMembers(collectionId)).toEqual(initialMembers);
  await saveCollectionDraft(alicePage);
  const ordered = await nativeMembers(collectionId, 'alice', 2);
  expect(ordered.map((member) => member.id)).toEqual([
    hiddenOccurrence.id,
    firstOccurrence.id,
    secondOccurrence.id,
    duplicateOccurrence.id,
  ]);
  expect(ordered.find((member) => member.id === firstOccurrence.id)?.note).toBe('First occurrence note');
  expect(ordered.find((member) => member.id === duplicateOccurrence.id)?.note).toBe('Duplicate occurrence note');

  await openCollectionEditor(alicePage);
  await alicePage.locator('[data-collection-details] > summary').click();
  const titleField = alicePage.getByRole('textbox', { name: 'Title', exact: true });
  await titleField.fill(`${collectionTitle} stale`);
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
  await submitCollectionDraft(alicePage);
  await browserExpect(review.locator('[data-save-outcome="conflict"]')).toBeVisible();
  await browserExpect(titleField).toHaveValue(`${collectionTitle} stale`);
  await browserExpect(review.locator(`[data-collection-basis="${outside.collection.revision}"]`)).toContainText(
    outside.collection.title,
  );
  await alicePage.getByRole('button', { name: 'Load the current version', exact: true }).click();
  await browserExpect(titleField).toHaveCount(0);
  await browserExpect(
    alicePage.getByRole('heading', { level: 1, name: outside.collection.title, exact: true }),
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
  expect(await nativeCollection(collectionId)).toMatchObject({
    title: outside.collection.title,
    revision: outside.collection.revision,
    visibility: beforeStale.visibility,
  });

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

  await setVisibility(alicePage, collectionId, 'unlisted');
  const unlisted = await nativeCollection(collectionId, 'anonymous');
  expect(unlisted.visibility).toBe('unlisted');
  // Direct links disclose readable occurrences and their notes before the later Subject withdrawal.
  expect(await nativeMembers(collectionId, 'anonymous', 20)).toEqual(ordered);
  await anonymousPage.goto(new URL(`/en/collections/${collectionId}`, fixture.stack.web).href, {
    waitUntil: 'domcontentloaded',
  });
  await pageReady(anonymousPage);
  await expectCollectionHeader(anonymousPage, replayed.title, ordered.length);
  await expectReadingRows(anonymousPage, ordered);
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
  await setVisibility(alicePage, collectionId, 'public');
  await fixture.hideSubject(hiddenSubject.id);
  const anonymousMembers = await nativeMembers(collectionId, 'anonymous', 2);
  expect(anonymousMembers.map(({ id, subjectId, note }) => [id, subjectId, note])).toEqual([
    [firstOccurrence.id, firstSubject.id, 'First occurrence note'],
    [secondOccurrence.id, secondSubject.id, null],
    [duplicateOccurrence.id, firstSubject.id, 'Duplicate occurrence note'],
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

  await openCollectionFromSearch(anonymousPage, publicCollection, token, signal);
  const publicSubjects = [firstSubject, secondSubject];
  await expectPublicCollection(anonymousPage, publicCollection, anonymousMembers, publicSubjects, hiddenSubject);
  await comparePublishedEditions(anonymousPage, anonymousMembers, firstSubject, secondSubject);

  const bobBefore = await nativeMembers(collectionId, 'bob', 20);
  const bobCollectionBefore = await nativeCollection(collectionId, 'bob');
  const duplicatePath = `/v1/collections/${collectionId}/members/${duplicateOccurrence.id}`;
  const bobWrites: { path: string; method: string; body?: Record<string, unknown> }[] = [
    {
      path: `/v1/collections/${collectionId}`,
      method: 'PATCH',
      body: { revision: bobCollectionBefore.revision, title: 'Bob edit' },
    },
    {
      path: `/v1/collections/${collectionId}?revision=${bobCollectionBefore.revision}`,
      method: 'DELETE',
    },
    {
      path: `/v1/collections/${collectionId}/members`,
      method: 'POST',
      body: { target: { family: 'subject', id: firstSubject.id } },
    },
    {
      path: duplicatePath,
      method: 'PATCH',
      body: { note: 'Bob edit' },
    },
    {
      path: `${duplicatePath}:move`,
      method: 'POST',
      body: { after: null },
    },
    {
      path: `${duplicatePath}?revision=${bobCollectionBefore.revision}`,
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
  await openCollectionEditor(alicePage);
  await occurrenceRow(alicePage, duplicateOccurrence.id)
    .getByRole('button', { name: /^Remove member:/ })
    .click();
  const removal = review.locator(`[data-operation-kind="remove"][data-member-id="${duplicateOccurrence.id}"]`);
  await browserExpect(removal).toContainText(firstSubject.label);
  await browserExpect(removal).toContainText('Duplicate occurrence note');
  await submitCollectionDraft(alicePage);
  const confirmation = alicePage.getByRole('alertdialog', { name: 'Remove selected · 1', exact: true });
  const removed = confirmation.getByRole('listitem');
  await browserExpect(removed).toHaveCount(1);
  // The curator's original positions include the hidden first item.
  await browserExpect(removed.getByText(`${firstSubject.label} · Was #4 on this page`, { exact: true })).toBeVisible();
  await browserExpect(removed.getByText('Duplicate occurrence note', { exact: true })).toBeVisible();
  expect((await nativeCollection(collectionId)).revision).toBe(collectionBeforeRemoval.revision);
  await confirmation.getByRole('button', { name: 'Save collection', exact: true }).click();
  await expectEditorClosed(alicePage);
  await browserExpect(alicePage.locator(`#collection-member-${firstOccurrence.id}`)).toBeVisible();
  await browserExpect(alicePage.locator(`#collection-member-${duplicateOccurrence.id}`)).toHaveCount(0);
  const remainingOwnerMembers = await nativeMembers(collectionId, 'alice', 100);
  expect(remainingOwnerMembers.map(({ id }) => id)).not.toContain(duplicateOccurrence.id);
  expect((await nativeCollection(collectionId)).memberCount).toBe(collectionBeforeRemoval.memberCount - 1);
  await anonymousPage.reload({ waitUntil: 'domcontentloaded' });
  await pageReady(anonymousPage);
  const retained = await nativeMembers(collectionId, 'anonymous', 2);
  expect(retained).toEqual(anonymousMembers.filter(({ id }) => id !== duplicateOccurrence.id));
  await expectPublicCollection(anonymousPage, publicCollection, retained, publicSubjects, hiddenSubject);
  await browserExpect(anonymousPage.locator('body')).not.toContainText('Duplicate occurrence note');

  await setVisibility(alicePage, collectionId, 'private');
  const missingId = '00000000-0000-8000-8000-000000000999';
  for (const [persona, page] of [
    ['bob', bobPage],
    ['anonymous', anonymousPage],
  ] as const) {
    const concealed = await fixture.stack.kernel(`/v1/collections/${collectionId}`, {}, persona);
    const missing = await fixture.stack.kernel(`/v1/collections/${missingId}`, {}, persona);
    expect(concealed.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(withoutRequestId(await readProblem(concealed))).toEqual(withoutRequestId(await readProblem(missing)));
    const privateText = await concealedPage(page, collectionId, replayed.title);
    expect(await concealedPage(page, missingId, replayed.title)).toBe(privateText);
  }

  const header = await setVisibility(alicePage, collectionId, 'public');
  await header.getByRole('button', { name: 'More actions', exact: true }).click();
  const menu = alicePage.getByRole('menu');
  await browserExpect(menu).toBeVisible();
  const remove = menu.getByRole('menuitem', { name: 'Delete', exact: true });
  await browserExpect(remove).toBeEnabled();
  await remove.click();
  const dialog = alicePage.getByRole('alertdialog', { name: 'Delete this collection?', exact: true });
  await dialog.getByRole('button', { name: 'Delete collection', exact: true }).click();
  await alicePage.waitForURL((url) => url.pathname === '/en/library/collections');
  const deleted = await fixture.stack.kernel(`/v1/collections/${collectionId}`, {}, 'alice');
  expect(deleted.status).toBe(404);
  await deleted.body?.cancel();
  await concealedPage(anonymousPage, collectionId, replayed.title);
  const bobAfterDelete = await fixture.stack.kernel(`/v1/collections/${collectionId}/members`, {}, 'bob');
  expect(bobAfterDelete.status).toBe(404);
  await bobAfterDelete.body?.cancel();

  expect(pageFailures).toEqual([]);
  await bobPage.close();
  await anonymousPage.close();
  await alicePage.close();
}

async function openCollectionEditor(page: Page) {
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const save = page.getByRole('button', { name: 'Save collection', exact: true });
  await browserExpect(save).toBeVisible();
  await browserExpect(save).toBeDisabled();
}

async function submitCollectionDraft(page: Page) {
  const save = page.getByRole('button', { name: 'Save collection', exact: true });
  await browserExpect(save).toBeEnabled();
  await save.click();
}

async function saveCollectionDraft(page: Page) {
  await submitCollectionDraft(page);
  await expectEditorClosed(page);
}

async function expectEditorClosed(page: Page) {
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
  await page.getByRole('menuitem', { name: `Move to ${boundary} now`, exact: true }).click();
  await browserExpect(page.locator('[data-collection-boundary]')).toContainText(`to the Collection ${boundary}.`);
  await expectEditorClosed(page);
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
        body: JSON.stringify({ target: { family: 'subject', id: subjectId } }),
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
  await addSubjectFromSubjectPage(owner, book, collectionId, title, 2);
  const [first, shared] = await nativeMembers(collectionId);
  if (!first || !shared) throw new Error('Expected two separately saved Book occurrences');
  expect([first.subjectId, shared.subjectId]).toEqual([book.id, book.id]);
  expect(first.id).not.toBe(shared.id);

  await owner.goto(listUrl.href, { waitUntil: 'domcontentloaded' });
  await pageReady(owner);
  await openCollectionEditor(owner);
  await draftNote(owner, first, book, 1, firstNote);
  await draftNote(owner, shared, book, 2, sharedNote);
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
  await setVisibility(owner, collectionId, 'public');
  expect((await nativeCollection(collectionId, 'anonymous')).visibility).toBe('public');

  const sender = await fixture.page('anonymous');
  await sender.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: listUrl.origin });
  await sender.goto(listUrl.href, { waitUntil: 'domcontentloaded' });
  await pageReady(sender);
  await browserExpect(sender.locator(`#collection-member-${first.id}`)).toBeVisible();
  await browserExpect(sender.locator(`#collection-member-${shared.id}`)).toHaveCount(0);
  await sender.getByRole('link', { name: 'More', exact: true }).click();
  await browserExpect(sender).toHaveURL(
    (url) => url.origin === listUrl.origin && url.pathname === listUrl.pathname && !!url.searchParams.get('cursor'),
  );
  await expectNonindexable(sender);
  const shareRow = sender.locator(`#collection-member-${shared.id}`);
  await shareRow.getByRole('button', { name: /^Details:/ }).click();
  const detail = shareRow.getByRole('region', { name: `${book.label} (item 1 on this page)`, exact: true });
  await browserExpect(detail.getByText(sharedNote, { exact: true })).toBeVisible();
  await sender.bringToFront();
  await detail.getByRole('button', { name: 'Copy collection link from this item', exact: true }).click();
  await browserExpect(detail.getByText('Link copied.', { exact: true })).toBeVisible();
  const copied = new URL(await sender.evaluate(() => navigator.clipboard.readText()));
  expect(copied.origin).toBe(publicOrigin);
  expect(copied.pathname).toBe(`${listUrl.pathname}/members/${shared.id}`);
  // The default list layout drops its selector, along with the sender's cursor.
  expect(copied.search).toBe('');
  expect(copied.hash).toBe(`#collection-member-${shared.id}`);
  const returnAddress = copied.pathname + copied.search + copied.hash;
  // The native stack serves the public route on its own transport, separate from PUBLIC_ORIGIN.
  const sharedUrl = new URL(returnAddress, listUrl.origin);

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
    (url) =>
      url.origin === listUrl.origin && url.pathname === book.href && url.searchParams.get('via') === returnAddress,
  );
  await browserExpect(reader.getByRole('heading', { name: book.label, level: 1, exact: true })).toBeVisible();

  await owner.bringToFront();
  await owner.getByRole('link', { name: 'More', exact: true }).click();
  await browserExpect(owner).toHaveURL(
    (url) => url.origin === listUrl.origin && url.pathname === listUrl.pathname && !!url.searchParams.get('cursor'),
  );
  await pageReady(owner);
  await browserExpect(owner.locator(`#collection-member-${shared.id}`)).toBeVisible();
  await openCollectionEditor(owner);
  await moveToCollectionBoundary(owner, shared, 'start');
  const reordered = await nativeMembers(collectionId, 'anonymous', LIBRARY_PAGE_LIMIT);
  expect(reordered.slice(0, 2).map(({ id, note }) => [id, note])).toEqual([
    [shared.id, sharedNote],
    [first.id, firstNote],
  ]);

  await reader.bringToFront();
  await reader
    .getByRole('link', { name: 'Back to collection', exact: true })
    .and(reader.locator(`a[href=${JSON.stringify(returnAddress)}]`))
    .click();
  await browserExpect(reader).toHaveURL(sharedUrl.href);
  await browserExpect(note).toHaveText(sharedNote);
  await landing.getByRole('link', { name: 'Find this entry in the Collection', exact: true }).click();
  await browserExpect(reader).toHaveURL(`${sharedUrl.origin}${sharedUrl.pathname}?view=context`);
  await browserExpect(chosen).toBeFocused();
  await browserExpect(readingRows(reader).first()).toHaveAttribute('data-collection-member-id', shared.id);
  await browserExpect(chosen.locator('[data-collection-note-available]')).toContainText(sharedNote);
  await browserExpect(landing.locator(`#collection-member-${first.id} [data-collection-note-available]`)).toContainText(
    firstNote,
  );
  await readerContext.close();
  await sender.close();
  await owner.close();
}

nativeTest(
  'first-public Collection shares the owner-published Book occurrence across reorder',
  480_000,
  sharePublishedBookOccurrence,
  lifecycle,
);
