import { applyPlacementTitle, documentBar, reviewCommand } from './manuscript-controls.ts';
import { expect } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { documentText, serializeDocument } from '@rezics/document';
import { compileChapter } from '@rezics/narrata';
import type { Locator, Page } from 'playwright';
import type { ManuscriptPage, ManuscriptReceipt, ManuscriptView } from '../../src/studio/manuscript-contract.ts';
import { startBookCatalogueJourneyFixture, type BookShelfBoundaryFixture } from './book-catalogue-journey-fixture.ts';
import { hydrate } from './catalogue-relations-fixture.ts';
import { createJourneyPost, nativeKernelClient } from './hosted-book-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { checkPublicLink, resumeChapter } from './manuscript-journey-reader.ts';
import { bundledWebFixtureTimeoutMs } from './stack.ts';
import { repairPrivateChoice } from './gamebook-author.ts';
import { reviewStory, writePilot } from './gamebook-pilot.ts';
import { readAcrossDevices } from './gamebook-devices.ts';
import { compareEditions } from './gamebook-scale.ts';
import { reopenAfterWithdrawal } from './gamebook-disclosure.ts';

// The manuscript journey keeps three distinct decisions observable in the mounted Studio.
// Saving a document leaves the outline alone. Placing a version leaves the release alone.
// Only the reviewed selection can change the public chapter bytes. The separate Post journey
// checks that an author's explicit reuse still depends on live, Book-scoped consent.
const lifecycle = new NativeTestLifecycle('Studio original Books');
let fixture: BookShelfBoundaryFixture;
nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  fixture = await startBookCatalogueJourneyFixture('shelf-boundary');
});
nativeAfterAll(lifecycle, 180_000);

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });
const editor = (page: Page) => page.locator('[data-slot="manuscript-editor"]');
const chapterText = (page: Page) => editor(page).getByRole('textbox', { name: 'Chapter text', exact: true });
const openBook = (page: Page) => editor(page).getByRole('link', { name: 'Open book', exact: true });
const catalogue = (id: string) => `/v1/hostedCatalogues/${id}`;
const documents = (id: string) => `/v1/manuscripts/${id}/documents`;
const key = () => ({ 'idempotency-key': JSON.stringify(crypto.randomUUID()) });

async function read<T>(path: string, persona = 'alice'): Promise<T> {
  const result = await fixture.stack.kernel(path, {}, persona);
  expect(result.status, path).toBe(200);
  return (await result.json()) as T;
}

async function expectWithheld(path: string, occurrenceId: string) {
  const result = await read<{ occurrence: unknown; document: unknown }>(path, 'anonymous');
  expect(result.occurrence).toEqual({
    occurrenceId,
    parentId: null,
    kind: 'chapter',
    position: 0,
    availability: 'unavailable',
  });
  expect(result.document).toBeNull();
}

async function createBook(page: Page, title: string, introduction = 'A journal from the tide pools.') {
  const inventory = page.getByRole('region', { name: 'Your books', exact: true });
  await inventory.getByRole('link', { name: 'Manage books', exact: true }).click();
  await page.waitForURL((url) => url.searchParams.get('books') === '1');
  await button(inventory, 'New book').waitFor();
  const start = (await fixture.stack.sampleKernelRequests()).length;
  await button(inventory, 'New book').click();
  await editor(page).getByLabel('Book title', { exact: true }).fill(title);
  await editor(page).getByRole('textbox', { name: 'Opening text', exact: true }).fill(introduction);
  await button(documentBar(page), 'Create private book').click();
  await openBook(page).click();
  await button(page, 'New chapter').waitFor();
  const url = new URL(page.url());
  const id = url.searchParams.get('catalogueId');
  if (!id) throw new Error('Studio lost the new Book identity');
  const opening = await read<ManuscriptView>(`${documents(id)}/${id}`);
  expect(opening).toMatchObject({
    catalogueId: id,
    documentId: id,
    title,
    visibility: 'draft',
    subjectIds: [],
    authorId: url.searchParams.get('ownerAccount'),
  });
  expect(documentText(opening.body)).toContain(introduction);
  const owner = await read<{ item: unknown }>(`/v1/accounts/${opening.authorId}/hostedCatalogues/${id}`);
  expect(owner.item).toMatchObject({ threadId: null, documentRevisionId: opening.revisionId, publicationId: null });
  return { opening, start };
}

async function publishOpening(page: Page, id: string) {
  await button(page, 'Book opening').click();
  await button(editor(page), 'Review visibility').click();
  await button(editor(page), 'Publish opening').click();
  await (await reviewCommand(page, 'Hide entire book…')).waitFor();
  await page.keyboard.press('Escape');
  const head = await read<ManuscriptView>(`${documents(id)}/${id}`);
  expect(head).toMatchObject({ visibility: 'published', publishedRevisionId: head.revisionId, openingChanged: false });
  expect(await read(`${catalogue(id)}/opening`, 'anonymous')).toMatchObject({
    revisionId: head.revisionId,
    title: head.title,
    sha256: head.sha256,
  });
  expect((await fixture.stack.kernel(catalogue(id))).status, 'The opening alone has no release').toBe(404);
  await openBook(page).click();
  await button(page, 'New chapter').waitFor();
}

async function newChapter(page: Page, title: string, paragraphs: string[]) {
  await button(page, 'New chapter').click();
  await editor(page).getByLabel('Document title', { exact: true }).fill(title);
  const body = chapterText(page);
  await body.click();
  for (const [index, paragraph] of paragraphs.entries()) {
    if (index > 0) await page.keyboard.press('Enter');
    await page.keyboard.insertText(paragraph);
  }
  await button(documentBar(page), 'Save draft').click();
  await documentBar(page).getByText('Private · Saved', { exact: true }).waitFor();
}

async function append(page: Page, title: string) {
  await applyPlacementTitle(page, title);
  await button(editor(page), 'Review addition to outline').click();
  await button(editor(page), 'Append this saved chapter').click();
  await openBook(page).waitFor();
}

async function review(page: Page, title: string) {
  const region = page.getByRole('region', { name: 'Prepare and publish', exact: true });
  await button(region, 'Prepare and publish').click();
  const choice = region.getByRole('checkbox', { name: `Include ${title} in the next release`, exact: true });
  expect(await choice.isChecked()).toBe(false);
  await choice.click();
  await button(region, 'Review publication…').click();
  await region.getByRole('heading', { name: 'Review this release', exact: true }).waitFor();
  return region;
}

async function publish(region: Locator) {
  await button(region, 'Publish reviewed chapters').click();
  await region
    .getByRole('status')
    .filter({ hasText: /^The reviewed versions were published/ })
    .waitFor();
}

// A Subject is optional for original writing. Supply the shelf fixture's Work only for Library Continue,
// without requiring a search index, a discussion or a second authoring workflow.
async function linkWork(opening: ManuscriptView) {
  const { catalogueId, title, body, licence, revisionId } = opening;
  const response = await fixture.stack.kernel(
    `${documents(catalogueId)}/${catalogueId}`,
    {
      method: 'PUT',
      headers: { ...key(), 'content-type': 'application/json', 'if-match': JSON.stringify(revisionId) },
      body: JSON.stringify({ title, body, licence, subjectIds: [fixture.book.id] }),
    },
    'alice',
  );
  expect(response.status).toBe(200);
  return (await response.json()) as ManuscriptReceipt;
}

type Outline<Target = unknown> = {
  revisionId: string;
  items: { title: string; occurrenceId: string; target: Target }[];
};

nativeTest(
  'Studio releases only the pinned original and Library resumes its exact paragraph',
  360_000,
  async () => {
    const { stack, auth } = fixture;
    const author = await auth.signIn('alice', { returnTo: '/en/studio', context: await auth.newContext('alice') });
    const page = author.continueOnPage();
    const workingTitle = 'Private observations';
    const title = 'The first low tide';
    const paragraphs = Array.from(
      { length: 24 },
      (_, index) =>
        `Pool ${index + 1}. When the tide went out, the little crabs emerged from their shelters among the rocks.`,
    );
    const paragraph = paragraphs[12]!;
    const replacement = 'A private correction to the crab count.';
    const omitted = 'Unreleased field notes';
    const omittedText = 'A hidden sketch of the second cove.';
    try {
      const { opening, start } = await createBook(page, 'Where the waves recede');
      const id = opening.catalogueId;
      const outline = () => read<Outline>(`${catalogue(id)}/children?kind=structure`);
      await newChapter(page, workingTitle, paragraphs);
      expect((await outline()).items).toEqual([]);
      const drafts = await read<ManuscriptPage>(documents(id));
      expect(drafts.items).toHaveLength(1);
      const { catalogueId, documentId, revisionId, sha256 } = drafts.items[0]!;
      const pin = { catalogueId, documentId, revisionId, sha256 };
      expect(catalogueId).toBe(id);
      expect(documentId).not.toBe(id);
      const path = `${documents(id)}/${documentId}`;
      const original = await read<ManuscriptView>(path);
      expect(original).toMatchObject({ ...pin, visibility: 'draft', title: workingTitle });
      expect(documentText(original.body)).toContain(paragraph);

      // Interrupt between save and placement. A fresh visit must recover the unslotted chapter.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await hydrate(page);
      await button(page, 'Chapter drafts').click();
      await button(page, `Edit chapter “${workingTitle}”`).click();
      await chapterText(page).getByText(paragraph, { exact: true }).waitFor();
      await append(page, title);
      const placed = await outline();
      expect(placed.items).toHaveLength(1);
      expect(placed.items[0]!.target).toEqual(pin);
      const { occurrenceId } = placed.items[0]!;
      await editor(page).getByRole('link', { name: 'Edit outline', exact: true }).click();
      await button(page, `Edit chapter “${title}”`).click();
      await chapterText(page).fill(replacement);
      await button(documentBar(page), 'Save draft').click();
      await button(editor(page), 'Review outline change').waitFor();
      await button(editor(page), 'Outline uses another version').click();
      const pinned = editor(page)
        .locator('p')
        .filter({ hasText: /^Pinned version:/ });
      await pinned.getByRole('button').hover();
      await page.getByRole('tooltip').getByText(revisionId, { exact: true }).waitFor();
      const newer = await read<ManuscriptView>(path);
      expect(newer).toMatchObject({ catalogueId: id, documentId, visibility: 'draft' });
      expect(newer.revisionId).not.toBe(revisionId);
      expect(newer.sha256).not.toBe(sha256);
      expect(documentText(newer.body)).toContain(replacement);
      expect(await outline()).toEqual(placed);
      await editor(page).getByRole('article').getByText(paragraph, { exact: true }).waitFor();

      await button(editor(page), 'Close history').click();
      await button(documentBar(page), 'Return to draft changes').click();
      await page.getByRole('link', { name: 'Open full outline', exact: true }).click();
      await newChapter(page, omitted, [omittedText]);
      await append(page, omitted);
      await openBook(page).click();
      const ready = await outline();
      expect(ready.items).toHaveLength(2);
      expect(ready.items[0]).toMatchObject({ occurrenceId, target: pin });
      const unselected = ready.items[1]!;
      expect(unselected.title).toBe(omitted);
      expect((await stack.kernel(catalogue(id))).status).toBe(404);
      await publishOpening(page, id);

      const region = await review(page, title);
      const frozen = region.getByRole('region', { name: 'Frozen release table of contents', exact: true });
      expect(await frozen.getByRole('strong').allTextContents()).toEqual([title]);
      await button(frozen, 'Inspect version').click();
      await frozen.getByText(paragraph, { exact: true }).waitFor();
      expect(await frozen.getByText(replacement, { exact: true }).count()).toBe(0);
      await frozen.locator('summary').filter({ hasText: 'Pinned version' }).click();
      for (const value of Object.values(pin)) await frozen.getByText(value, { exact: true }).waitFor();
      await button(frozen, 'Close preview').click();
      expect((await stack.kernel(catalogue(id))).status, 'Review cannot publish a chapter').toBe(404);
      await publish(region);
      const { revisionId: release, items } = await read<Outline>(`${catalogue(id)}/children`, 'anonymous');
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ occurrenceId, title, target: pin });
      expect(
        (await stack.kernel(`${catalogue(id)}/occurrences/${unselected.occurrenceId}?revisionId=${release}`)).status,
      ).toBe(404);
      expect((await stack.kernel(path, {}, 'bob')).status).toBe(404);
      const query = new URLSearchParams({
        kind: 'publication',
        revisionId: release,
        targetDocumentId: documentId,
        targetRevisionId: newer.revisionId,
        targetSha256: newer.sha256,
      });
      await expectWithheld(`${catalogue(id)}/occurrences/${occurrenceId}/body?${query}`, occurrenceId);
      const exact = await read<{ document: { canonicalBytes: string } }>(
        `${catalogue(id)}/occurrences/${occurrenceId}?revisionId=${release}`,
        'anonymous',
      );
      expect(exact.document.canonicalBytes).toBe(Buffer.from(serializeDocument(original.body)).toString('base64'));

      await stack.syncKernelRequests();
      const requests = stack
        .kernelRequests()
        .slice(start)
        .filter((request) => !request.fixtureRequest);
      const paths = requests.map(({ url }) => new URL(url, stack.kernelOrigin).pathname);
      expect(paths.filter((path) => /^\/v1\/(threads|posts|reactions)(?:$|[:/])/.test(path))).toEqual([]);
      expect(paths).not.toContain(`/v1/accounts/${opening.authorId}/drafts`);
      const writes = requests.flatMap(({ method, url, ifMatch, responseStatus, idempotencyKey }) =>
        url.startsWith('/v1/manuscripts') && method !== 'GET'
          ? [[method, url, ifMatch, responseStatus, Boolean(idempotencyKey)]]
          : [],
      );
      expect(writes).toEqual([
        ['POST', '/v1/manuscripts', null, 201, true],
        ['POST', documents(id), null, 201, true],
        ['PUT', path, JSON.stringify(revisionId), 200, true],
        ['POST', documents(id), null, 201, true],
        ['PUT', `/v1/manuscripts/${id}/visibility`, JSON.stringify(opening.revisionId), 200, true],
      ]);
      expect(paths.filter((path) => path === `${catalogue(id)}:publish`)).toHaveLength(1);
      const link = region.getByRole('link', { name: `Read “${title}”` });
      const href = await link.getAttribute('href');
      if (!href) throw new Error('Studio did not offer the selected chapter');
      const chapter = {
        pin,
        title,
        occurrenceId,
        release,
        paragraph,
        privateText: [replacement, workingTitle, omitted, omittedText],
      };
      await checkPublicLink(fixture, href, chapter, newer);

      // Add the first Subject to an already released Book. The body digest alone cannot distinguish the two.
      const openingPath = `${documents(id)}/${id}`;
      const publicPath = `${catalogue(id)}/opening`;
      const publicOpening = await read<ManuscriptView>(openingPath);
      const linked = await linkWork(publicOpening);
      expect(linked.sha256).toBe(publicOpening.sha256);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await hydrate(page);
      await button(page, 'Book opening').click();
      await button(editor(page), 'Review opening update').click();
      expect(await read(publicPath, 'bob')).toMatchObject({ revisionId: publicOpening.revisionId, subjectIds: [] });
      expect((await stack.kernel(openingPath, {}, 'bob')).status).toBe(404);
      expect(await read(`${catalogue(id)}/children`, 'bob')).toMatchObject({ revisionId: release, items });
      await button(editor(page), 'Publish updated opening').click();
      await editor(page).getByText('The reviewed revision was published.', { exact: true }).waitFor();
      const switched = await read<ManuscriptView>(openingPath);
      expect(switched.revisionId).not.toBe(linked.revisionId);
      expect(await read(publicPath, 'bob')).toMatchObject({
        revisionId: switched.revisionId,
        subjectIds: [fixture.book.id],
      });
      expect(await read(`${catalogue(id)}/children`, 'bob')).toMatchObject({ revisionId: release, items });
      await resumeChapter(fixture, chapter);
    } finally {
      await author.context.close();
    }
  },
  lifecycle,
);

nativeTest(
  'Gamebook V1 follows an unsaved choice into a new private chapter and repairs a failed replay at its source',
  240_000,
  async () => {
    const { stack, auth } = fixture;
    const author = await auth.signIn('alice', { returnTo: '/en/studio', context: await auth.newContext('alice') });
    const page = author.continueOnPage();
    try {
      const { opening } = await createBook(page, 'The bell after dark');
      const id = opening.catalogueId;
      const title = 'One minute to curfew';
      const first = 'The square empties as the first bell rings.';
      await newChapter(page, title, [first]);
      await append(page, title);
      const outline = () => read<Outline<ManuscriptReceipt>>(catalogue(id) + '/children?kind=structure');
      const pinned = (await outline()).items[0]!;
      await editor(page).getByRole('link', { name: 'Edit outline', exact: true }).click();
      await button(page, 'Edit chapter “' + title + '”').click();
      const text = chapterText(page);
      await text.getByText(first, { exact: true }).waitFor();
      let playRequests = 0;
      page.on('request', (request) => {
        if (new URL(request.url()).pathname.startsWith('/api/narrata/')) playRequests++;
      });
      await repairPrivateChoice(page, text);
      const { items } = await outline();
      expect(items.map((row) => row.title)).toEqual([title, 'The tower']);
      expect(items[0]).toEqual(pinned);
      // Creating the destination advanced the outline while this editor stayed open.
      // Only an explicit review may replace the source, and it must keep the new destination.
      await button(documentBar(page), 'Save draft').click();
      await button(editor(page), 'Review outline change').click();
      expect((await outline()).items).toEqual(items);
      const { documentId } = pinned.target;
      const saved = await read<ManuscriptView>(documents(id) + '/' + documentId);
      expect(compileChapter(saved.body).choices[0]?.options[0]).toMatchObject({
        outcome: { kind: 'goto', occurrenceId: items[1]!.occurrenceId },
        enabledIf: [{ key: 'curfew', op: 'eq', value: 0 }],
      });
      await button(editor(page), 'Use this version in the outline').click();
      await openBook(page).waitFor();
      expect((await outline()).items).toEqual([
        { ...pinned, target: { catalogueId: id, documentId, revisionId: saved.revisionId, sha256: saved.sha256 } },
        items[1],
      ]);
      expect(playRequests).toBe(0);
      expect((await stack.kernel(catalogue(id), {}, 'anonymous')).status).toBe(404);
      console.info('Gamebook journey', 'Private draft reached both endings and replayed the repaired route');
      await openBook(page).click();
      await button(page, 'New chapter').waitFor();
      await publishOpening(page, id);
      await reviewStory(page, stack, pinned.occurrenceId, {
        first: title,
        count: 2,
        omit: { number: 2, title: 'The tower' },
      });
      expect((await stack.kernel(catalogue(id), {}, 'anonymous')).status, 'The repaired draft stays private').toBe(404);
      console.info('Gamebook journey', 'Included the missing tower directly from the author’s review');
    } finally {
      await author.context.close();
    }
  },
  lifecycle,
);

nativeTest(
  'Gamebook V1 publishes a bilingual story in Studio and keeps the chosen edition across two devices',
  480_000,
  async () => {
    const { stack, auth } = fixture;
    const author = await auth.signIn('alice', { returnTo: '/en/studio', context: await auth.newContext('alice') });
    const page = author.continueOnPage();
    try {
      const { opening } = await createBook(
        page,
        'The Storm Ledger',
        'Seventeen raincoats on a rail. Sixteen names in a ledger.',
      );
      const { catalogueId } = opening;
      const pilot = await writePilot(stack, catalogueId);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await hydrate(page);
      await publishOpening(page, catalogueId);
      const reviewed = await reviewStory(page, stack, pilot.gamebookEntryId, {
        first: 'The seventeenth coat',
        count: 16,
      });
      expect((await stack.kernel(catalogue(catalogueId), {}, 'anonymous')).status, 'Review stays private').toBe(404);
      await publish(reviewed);
      const first = await pilot.read(true);
      expect(first.gamebookEntryId).toBe(pilot.gamebookEntryId);
      await readAcrossDevices(fixture, catalogueId, pilot, first.revisionId);
    } finally {
      await author.context.close();
    }
  },
  lifecycle,
);

for (const [description, title, timeout, observe] of [
  ['protects a reused Post before and after an interrupted save', 'Lost letters', 240_000, reopenAfterWithdrawal],
  [
    'opens a thousand chapters and a long story without downloading either collection',
    'The night timetable',
    720_000,
    compareEditions,
  ],
] as const)
  nativeTest(
    'Gamebook V1 ' + description,
    timeout,
    async () => {
      const { auth } = fixture;
      const author = await auth.signIn('alice', { returnTo: '/en/studio', context: await auth.newContext('alice') });
      const page = author.continueOnPage();
      try {
        const { opening } = await createBook(page, title);
        await publishOpening(page, opening.catalogueId);
        await observe(fixture, opening.catalogueId);
      } finally {
        await author.context.close();
      }
    },
    lifecycle,
  );

nativeTest(
  'Studio can deliberately select a private Post but its bytes require live exact consent',
  240_000,
  async () => {
    const { stack, auth } = fixture;
    const author = await auth.signIn('alice', { returnTo: '/en/studio', context: await auth.newContext('alice') });
    const page = author.continueOnPage();
    try {
      const { opening: book } = await createBook(page, 'Letters from a naturalist');
      const id = book.catalogueId;
      await publishOpening(page, id);
      const client = nativeKernelClient(stack, 'alice');
      const post = await createJourneyPost(
        client,
        PAGE_GLOBAL_CONTEXT,
        null,
        'Private letter',
        'A note about anemones.',
      );
      const { threadId, postId, revisionId, sha256 } = post;
      const target = { threadId, postId, revisionId, sha256 };
      await page.getByRole('link', { name: 'Works', exact: true }).click();
      const row = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: book.title, exact: true }) });
      await row.getByRole('button', { name: `Organize ${book.title}`, exact: true }).click();
      await page.getByRole('link', { name: 'Add a discussion draft as a chapter', exact: true }).click();
      await button(page, 'Open a saved account draft').click();
      const picker = page.getByRole('region', { name: 'Server-saved drafts', exact: true });
      const draft = button(picker, post.title);
      const deadline = AbortSignal.timeout(30_000);
      while (true) {
        deadline.throwIfAborted();
        await picker.and(page.locator('[aria-busy="false"]')).waitFor();
        if (await draft.isVisible()) break;
        await Bun.sleep(500);
        await button(picker, 'Restart list').click();
      }
      await draft.click();
      const title = 'An unexpected visitor';
      await page.getByLabel('Chapter title', { exact: true }).fill(title);
      await button(page, 'Review append').click();
      await button(page, 'Append this saved chapter').click();
      await page.getByText('Chapter append acknowledged', { exact: true }).waitFor();
      const draftOutline = await read<Outline>(`${catalogue(id)}/children?kind=structure`);
      expect(draftOutline.items).toHaveLength(1);
      const placement = draftOutline.items[0]!;
      expect(placement.target).toEqual(target);
      expect(placement.title).toBe(title);
      await page.getByRole('link', { name: 'Book Studio', exact: true }).click();
      const region = await review(page, title);
      await button(region, 'Inspect version').click();
      await region.getByText('A note about anemones.', { exact: true }).waitFor();
      expect(await button(region, 'Publish reviewed chapters').isDisabled()).toBe(true);
      await region
        .getByRole('checkbox', {
          name: 'I have reviewed these exact versions and want to publish this release.',
          exact: true,
        })
        .click();
      await publish(region);

      // Direct publication records a reference. Only the Post author can grant the selected bytes.
      const { revisionId: release } = await read<Outline>(`${catalogue(id)}/children`, 'anonymous');
      const path = `${catalogue(id)}/occurrences/${placement.occurrenceId}?revisionId=${release}`;
      await expectWithheld(path, placement.occurrenceId);
      const source = client.posts({ id: postId });
      const scope = { catalogueId: id, target };
      const consent = await source.$issueRevisionDisclosure.post(scope, { headers: key() });
      expect(consent.status).toBe(200);
      expect(consent.data).toMatchObject({ catalogueId: id, state: 'issued' });
      expect(await read(path, 'anonymous')).toMatchObject({
        occurrence: { availability: 'available', title, target },
        document: { sha256, canonicalBytes: Buffer.from(serializeDocument(post.body)).toString('base64') },
      });
      expect((await stack.kernel(`/v1/posts/${postId}`)).status).toBe(404);
      const revoked = await source.$revokeRevisionDisclosure.post(
        { ...scope, disclosureId: consent.data!.disclosureId },
        { headers: key() },
      );
      expect(revoked.status).toBe(200);
      expect(revoked.data?.state).toBe('revoked');
      await expectWithheld(path, placement.occurrenceId);
    } finally {
      await author.context.close();
    }
  },
  lifecycle,
);
