import { applyPlacementTitle, documentBar, reviewCommand } from './manuscript-controls.ts';
import { expect } from 'bun:test';
import { documentText, serializeDocument } from '@rezics/document';
import type { Locator, Page, Route } from 'playwright';
import type { ManuscriptPage, ManuscriptReceipt, ManuscriptView } from '../../src/studio/manuscript-contract.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { hydrate } from './catalogue-relations-fixture.ts';
import { nativeTest } from './lifecycle.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });
const editor = (page: Page) => page.locator('[data-slot="manuscript-editor"]');
const text = (page: Page) => editor(page).getByRole('textbox', { name: 'Chapter text', exact: true });
const saved = (page: Page) => documentBar(page).getByText('Private · Saved', { exact: true }).waitFor();
const opening = 'A field guide to the shoreline';
const working = 'Notebook draft';
const title = 'At the waterline';
const paragraph = 'The first pool was bright with anemones.';
const correction = 'The second pool hid a kingfisher.';
const published = 'Hide entire book…';
const clock = () => performance.now();

async function measure<T>(step: string, body: () => Promise<T>): Promise<T> {
  const start = clock();
  let ok = false;
  try {
    const result = await body();
    ok = true;
    return result;
  } finally {
    console.info('manuscript-visit', JSON.stringify({ step, ok, ms: clock() - start }));
  }
}

async function ownerHead(stack: NativeWebStack, path: string, authorId: string) {
  const response = await stack.kernel(path, {}, 'alice');
  expect(response.status).toBe(200);
  const head = await response.json() as ManuscriptView;
  expect(head.authorId === authorId && head.headRevisionId === head.revisionId &&
    response.headers.get('etag') === JSON.stringify(head.revisionId)).toBe(true);
  return head;
}

// Drop the completed Web response only. The browser must deliberately retry the identical command.
async function lostRevision(page: Page, stack: NativeWebStack, path: string, original: ManuscriptView) {
  const bodies: string[] = [];
  let receipt = '';
  const start = (await stack.sampleKernelRequests()).length;
  const intercept = async (route: Route) => {
    const request = route.request();
    const body = request.postData() ?? '';
    if (request.method() !== 'POST' || !body.includes(original.documentId) ||
      !body.includes(original.revisionId) || !body.includes('kingfisher')) return route.continue();
    bodies.push(body);
    if (bodies.length !== 1) return route.continue();
    const from = clock();
    const response = await route.fetch({ maxRetries: 0, maxRedirects: 0 });
    receipt = await response.text();
    if (response.status() !== 200 || !receipt.includes('sha256')) return route.fulfill({ response });
    console.info('manuscript-intercept', JSON.stringify({ completedFetchMs: clock() - from }));
    await route.abort('failed');
  };
  await page.route('**/_serverFn/**', intercept);
  try {
    const retry = button(editor(page), 'Retry the same operation');
    await measure('save-to-uncertain', async () => {
      await button(documentBar(page), 'Save draft').click();
      await retry.waitFor();
      expect(bodies.length).toBe(1);
    });
    const committed = await measure('owner-after-loss', () => ownerHead(stack, path, original.authorId));
    expect(committed.documentId === original.documentId && committed.catalogueId === original.catalogueId &&
      committed.visibility === 'draft' && committed.revisionId !== original.revisionId &&
      committed.sha256 !== original.sha256 && documentText(committed.body).trim() === correction).toBe(true);
    expect([committed.catalogueId, committed.documentId, committed.revisionId, committed.sha256]
      .every((value) => receipt.includes(value))).toBe(true);
    await measure('explicit-retry-to-saved', async () => {
      await retry.click();
      await saved(page);
    });
    expect(bodies.length === 2 && bodies[0] === bodies[1]).toBe(true);
    const writes = (await stack.sampleKernelRequests()).slice(start)
      .filter((r) => !r.fixtureRequest && r.method === 'PUT' && r.url === path);
    expect(writes.length === 2 && writes.every((r) => r.responseStatus === 200 &&
      r.ifMatch === JSON.stringify(original.revisionId) && !!r.idempotencyKey &&
      r.idempotencyKey === writes[0]?.idempotencyKey)).toBe(true);
    const head = await measure('owner-after-retry', () => ownerHead(stack, path, original.authorId));
    expect(head.revisionId === committed.revisionId && head.sha256 === committed.sha256 &&
      documentText(head.body).trim() === correction).toBe(true);
    const history = await stack.kernel(path + '/revisions', {}, 'alice');
    expect(history.status).toBe(200);
    const revisions = await history.json() as ManuscriptPage;
    expect(revisions.nextCursor === null && revisions.items.length === 2 &&
      revisions.items[0]?.revisionId === head.revisionId && revisions.items[1]?.revisionId === original.revisionId).toBe(true);
    return head;
  } finally {
    await page.unroute('**/_serverFn/**', intercept);
  }
}

async function visit(stack: NativeWebStack, auth: NativeAuthStack) {
  const { accountId } = await stack.authPersona('alice', 'renew');
  await stack.authPersona('bob');
  const context = await auth.newContext('alice');
  const author = await measure('sign-in', () => auth.signIn('alice', { returnTo: '/en/studio', context }));
  const page = author.continueOnPage();
  // Browser transport durations are distinct from Studio's confirmed status and independent owner reads.
  page.on('requestfinished', (request) => {
    if (request.method() !== 'POST' || !new URL(request.url()).pathname.startsWith('/_serverFn/')) return;
    if (!request.postData()?.includes('idempotencyKey')) return;
    const timing = request.timing();
    console.info('manuscript-web-write', JSON.stringify({ firstByteMs: timing.responseStart, endMs: timing.responseEnd }));
  });
  const form = editor(page);
  const open = form.getByRole('link', { name: 'Open book', exact: true });
  const inventory = page.getByRole('region', { name: 'Your books', exact: true });
  await inventory.getByRole('link', { name: 'Manage books', exact: true }).click();
  const start = (await stack.sampleKernelRequests()).length;
  await button(inventory, 'New book').click();
  await form.getByLabel('Book title', { exact: true }).fill(opening);
  await form.getByRole('textbox', { name: 'Opening text', exact: true }).fill('Observations on the coast.');
  await measure('private-book', async () => {
    await button(documentBar(page), 'Create private book').click();
    await open.waitFor();
  });
  await open.click();
  await button(page, 'New chapter').waitFor();
  const studio = page.url();
  const id = new URL(studio).searchParams.get('catalogueId');
  if (!id || new URL(studio).searchParams.get('ownerAccount') !== accountId) throw new Error('Unexpected Book owner');
  const base = '/v1/manuscripts/' + id;
  const documents = base + '/documents';
  const book = documents + '/' + id;
  const catalogue = '/v1/hostedCatalogues/' + id;
  const openingDraft = await ownerHead(stack, book, accountId);
  expect(openingDraft.visibility === 'draft' && openingDraft.documentId === id &&
    openingDraft.catalogueId === id && openingDraft.title === opening && !openingDraft.subjectIds.length).toBe(true);
  await button(page, 'New chapter').click();
  await form.getByLabel('Document title', { exact: true }).fill(working);
  await text(page).click();
  await page.keyboard.insertText(paragraph);
  await measure('chapter-save', async () => {
    await button(documentBar(page), 'Save draft').click();
    await saved(page);
  });
  const list = await stack.kernel(documents, {}, 'alice');
  expect(list.status).toBe(200);
  const drafts = await list.json() as ManuscriptPage;
  expect(drafts.items.length === 1 && drafts.nextCursor === null).toBe(true);
  const { documentId, revisionId, sha256 } = drafts.items[0]!;
  const path = documents + '/' + documentId;
  const original = await measure('chapter-readback', () => ownerHead(stack, path, accountId));
  expect(original.catalogueId === id && original.documentId === documentId && documentId !== id &&
    original.revisionId === revisionId && original.sha256 === sha256 && original.visibility === 'draft' &&
    original.title === working && documentText(original.body).trim() === paragraph).toBe(true);
  const edit = async () => {
    await button(page, 'Chapter drafts').click();
    await button(page, 'Edit chapter “' + working + '”').click();
    await text(page).getByText(paragraph, { exact: true }).waitFor();
  };
  await measure('reopen-unslotted', async () => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await hydrate(page);
    await edit();
  });
  await applyPlacementTitle(page, title);
  await button(form, 'Review addition to outline').click();
  await measure('append', async () => {
    await button(form, 'Append this saved chapter').click();
    await open.waitFor();
  });
  await open.click();
  await button(page, 'Book opening').click();
  await button(form, 'Review visibility').click();
  await measure('publish-opening', async () => {
    await button(form, 'Publish opening').click();
    await (await reviewCommand(page, published)).waitFor();
    await page.keyboard.press('Escape');
  });
  const live = await ownerHead(stack, book, accountId);
  expect(
    live.visibility === 'published' &&
      live.revisionId !== openingDraft.revisionId &&
      live.sha256 === openingDraft.sha256,
  ).toBe(true);
  await open.click();
  await button(page, 'New chapter').waitFor();
  const release = page.getByRole('region', { name: 'Prepare and publish', exact: true });
  await measure('prepare', async () => {
    await button(release, 'Prepare and publish').click();
    const choice = release.getByRole('checkbox', { name: 'Include ' + title + ' in the next release', exact: true });
    await choice.waitFor({ timeout: 90_000 });
    expect(await choice.isChecked()).toBe(false);
    await choice.click();
  });
  await measure('review', async () => {
    await button(release, 'Review publication…').click();
    await release.getByRole('heading', { name: 'Review this release', exact: true }).waitFor();
    const outline = release.getByRole('region', { name: 'Frozen release table of contents' });
    await button(outline, 'Inspect version').click();
    await outline.getByText(paragraph, { exact: true }).waitFor();
    await outline.locator('summary').filter({ hasText: 'Pinned version' }).click();
    for (const value of [id, documentId, revisionId, sha256]) await outline.getByText(value, { exact: true }).waitFor();
  });
  expect((await stack.kernel(catalogue)).status).toBe(404);
  await measure('publish-reviewed', async () => {
    await button(release, 'Publish reviewed chapters').click();
    await release.getByRole('status').filter({ hasText: /^The reviewed versions were published/ }).waitFor();
  });
  const acknowledged = clock();
  const contents = await stack.kernel(catalogue + '/children');
  expect(contents.status).toBe(200);
  type PublicItem = { occurrenceId: string; title: string; target: ManuscriptReceipt };
  const { revisionId: publication, items } = await contents.json() as { revisionId: string; items: PublicItem[] };
  const item = items[0]!;
  expect(items.length === 1 && item.title === title && item.target.catalogueId === id &&
    item.target.documentId === documentId && item.target.revisionId === revisionId && item.target.sha256 === sha256).toBe(true);
  const occurrence = catalogue + '/occurrences/' + item.occurrenceId;
  const exact = occurrence + '?revisionId=' + publication;
  const publicBytes = async () => {
    const response = await stack.kernel(exact);
    expect(response.status).toBe(200);
    const { document } = await response.json() as { document: { canonicalBytes: string; sha256: string } };
    expect(document.sha256 === sha256 &&
      document.canonicalBytes === Buffer.from(serializeDocument(original.body)).toString('base64')).toBe(true);
  };
  await publicBytes();
  console.info('manuscript-public', JSON.stringify({ afterReviewedStatusMs: clock() - acknowledged }));
  const href = await release.getByRole('link', { name: 'Read “' + title + '”' }).getAttribute('href');
  if (!href) throw new Error('No selected release link');
  const url = new URL(href, stack.web);
  expect(url.origin === new URL(stack.web).origin && url.pathname === '/en/books/' + id + '/read' &&
    !url.searchParams.has('bodyPost')).toBe(true);
  const fields = { view: 'chapter', release: publication, occurrence: item.occurrenceId,
    bodyDocument: documentId, bodyRevision: revisionId, bodySha256: sha256 };
  const guest = async (label: string, withdrawn = false) => {
    const session = await auth.newContext('anonymous');
    try {
      const reader = await session.newPage();
      const start = clock();
      await reader.goto(url.href, { waitUntil: 'domcontentloaded' });
      await hydrate(reader);
      const address = new URL(reader.url());
      expect(address.pathname === url.pathname && Object.entries(fields).every(([key, value]) =>
        address.searchParams.getAll(key).length === 1 && address.searchParams.get(key) === value)).toBe(true);
      const article = reader.locator('article.book-reading-display');
      if (withdrawn) {
        await reader.locator('[data-slot="hosted-book-visit"]').getByText(
          'This publication, occurrence or exact revision was not found.', { exact: true }).waitFor();
        expect(await article.count()).toBe(0);
      } else {
        await reader.getByRole('heading', { name: title, exact: true }).waitFor();
        await article.getByText(paragraph, { exact: true }).waitFor();
      }
      await reader.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      const shown = await reader.getByRole('main').innerText();
      expect(!shown.includes(working) && !shown.includes(correction) &&
        (withdrawn ? !shown.includes(paragraph) : shown.includes(paragraph))).toBe(true);
      console.info('manuscript-guest', JSON.stringify({ label, navigationMs: clock() - start }));
    } finally {
      await session.close();
    }
  };
  await measure('guest-selected', () => guest('selected'));

  await stack.authPersona('alice', 'renew');
  await page.goto(studio, { waitUntil: 'domcontentloaded' });
  await hydrate(page);
  await edit();
  await text(page).fill(correction);
  const latest = await lostRevision(page, stack, path, original);
  await stack.authPersona('bob', 'renew');
  expect((await stack.kernel(path, {}, 'bob')).status).toBe(404);
  const guess = new URLSearchParams({ kind: 'publication', revisionId: publication, targetDocumentId: documentId,
    targetRevisionId: latest.revisionId, targetSha256: latest.sha256 });
  const denied = await stack.kernel(occurrence + '/body?' + guess.toString());
  expect(denied.status).toBe(200);
  const withheld = await denied.json() as { occurrence: unknown; document: unknown };
  expect(withheld.occurrence).toEqual({
    occurrenceId: item.occurrenceId, availability: 'unavailable', parentId: null, position: 0, kind: 'chapter',
  });
  expect(withheld.document === null).toBe(true);
  await measure('retained-public-bytes', publicBytes);
  await measure('guest-after-private-save', () => guest('private-save'));

  await stack.authPersona('alice', 'renew');
  await page.goto(studio, { waitUntil: 'domcontentloaded' });
  await hydrate(page);
  await button(page, 'Book opening').click();
  await (await reviewCommand(page, published)).click();
  await measure('withdraw-opening', async () => {
    await button(form, 'Hide book and all releases').click();
    await documentBar(page).getByText('Book hidden. Your draft and releases are saved.', { exact: true }).waitFor();
  });
  await measure('old-release-closed', async () => {
    expect((await stack.kernel(exact)).status).toBe(404);
    expect((await stack.kernel(catalogue)).status).toBe(404);
  });
  await measure('guest-after-withdrawal', () => guest('withdrawal', true));
  const hidden = await ownerHead(stack, book, accountId);
  expect(hidden.visibility === 'draft' && hidden.revisionId !== live.revisionId && hidden.sha256 === live.sha256).toBe(true);
  const kept = await ownerHead(stack, path, accountId);
  expect(kept.revisionId === latest.revisionId && kept.sha256 === latest.sha256).toBe(true);
  await stack.syncKernelRequests();
  const sample = stack.kernelRequests().slice(start);
  const rows = sample.filter((r) => !r.fixtureRequest);
  const commands = rows.filter((r) => r.method !== 'GET' && r.url.startsWith('/v1/manuscripts'));
  const expected = [
    ['POST', '/v1/manuscripts', null, 201], ['POST', documents, null, 201],
    ['PUT', base + '/visibility', JSON.stringify(openingDraft.revisionId), 200],
    ['PUT', path, JSON.stringify(revisionId), 200], ['PUT', path, JSON.stringify(revisionId), 200],
    ['PUT', base + '/visibility', JSON.stringify(live.revisionId), 200],
  ];
  const publications = rows.filter((r) => r.url === catalogue + ':publish');
  const appends = rows.filter((r) => r.url === catalogue + ':appendRootChapter');
  console.info('manuscript-cost', JSON.stringify({ requests: rows.length, probes: sample.length - rows.length,
    commands: commands.length, appends: appends.length, publications: publications.length,
    statuses: rows.map((r) => r.responseStatus ?? 0) }));
  expect(commands.length === expected.length && commands.every((r, i) => !!r.idempotencyKey &&
    r.method === expected[i]?.[0] && r.url === expected[i]?.[1] && r.ifMatch === expected[i]?.[2] &&
    r.responseStatus === expected[i]?.[3])).toBe(true);
  expect(new Set(commands.map((r) => r.idempotencyKey)).size).toBe(5);
  for (const group of [appends, publications]) {
    expect(group.length === 1 && !!group[0]?.idempotencyKey &&
      group[0]?.method === 'POST' && group[0]?.responseStatus === 200).toBe(true);
  }
  expect(rows.some((r) => /^\/v1\/(threads|posts|reactions)(?:$|[:/])/.test(r.url) ||
    r.url === '/v1/accounts/' + accountId + '/drafts')).toBe(false);
}

nativeTest('Original Studio save, exact replay, selected public revision and withdrawal',
  bundledWebFixtureTimeoutMs + 480_000, async () => {
    const stack = await startNativeWebStack({ bundledClient: true });
    try {
      const auth = await startAuthStack(stack);
      try {
        await visit(stack, auth);
      } finally {
        await auth.stop();
      }
    } finally {
      await stack.stop();
    }
  });
