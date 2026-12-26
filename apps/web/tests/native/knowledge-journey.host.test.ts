import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { afterAll, setDefaultTimeout } from 'bun:test';
import { buffer } from 'node:stream/consumers';
import type { Page, Request, Response } from 'playwright';
import { knowledgeMediaSource, parseKnowledgeMediaSource } from '@rezics/definitions/knowledge-media';
import { lanternFerryCoverPng } from './hosted-book-journey-fixture';
import { expect } from 'playwright/test';
import { m } from '../../src/paraglide/messages.js';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest, settledWithin } from './lifecycle.ts';
import {
  isKnowledgeJourneyId,
  knowledgeJourneyClick,
  knowledgeJourneyCopy,
  knowledgeJourneyText as text,
  startKnowledgeJourneyFixture,
  type KnowledgeJourneyDocument,
  type KnowledgeJourneyFixture,
  type KnowledgeJourneyPublicDocument,
} from './knowledge-journey-fixture.ts';

setDefaultTimeout(600_000);

const lifecycle = new NativeTestLifecycle('native knowledge journey suite');
const copy = knowledgeJourneyCopy();
let fixture: KnowledgeJourneyFixture;

nativeBeforeAll(lifecycle, 360_000, async () => {
  fixture = await startKnowledgeJourneyFixture();
});

afterAll(async () => {
  await fixture?.close();
}, 240_000);
nativeAfterAll(lifecycle, 240_000);

async function expectAbsent(page: Page, ...values: string[]): Promise<void> {
  const body = await page.locator('body').innerText();
  for (const value of values) expect(body, `page leaked ${value}`).not.toContain(value);
}

async function expectPrivateTextsAbsent(page: Page, extra: string[] = []): Promise<void> {
  await expectAbsent(page, text.parentBody, text.firstBody, text.laterBody, text.reuseSeedBody, ...extra);
}

async function submitReuseSeed(page: Page, accountId: string, notebookId: string): Promise<void> {
  const main = page.getByRole('main');
  const preview = main.getByText(m.knowledge_private_review(), { exact: true });
  await preview.click();
  const review = preview.locator('xpath=ancestor::details[1]');
  const pending = main.getByRole('button', { name: m.knowledge_private_creating_document(), exact: true });
  const status = main.getByRole('status');
  const acknowledged = status.and(main.getByText(copy.documentAcknowledged, { exact: true }));
  const current = status.and(main.getByText(copy.currentHead, { exact: true }));
  const webOrigin = new URL(fixture.stack.web).origin;
  const browserWrites = new Map<Request, number | null>();
  const trackRequest = (request: Request) => {
    const url = new URL(request.url());
    if (request.method() !== 'POST' || url.origin !== webOrigin || !url.pathname.startsWith('/_serverFn/')) return;
    const data = request.postData();
    if (data?.includes(notebookId) && data.includes(text.reuseSeedTitle)) browserWrites.set(request, null);
  };
  const trackResponse = (response: Response) => {
    const request = response.request();
    if (browserWrites.has(request)) browserWrites.set(request, response.status());
  };
  page.on('request', trackRequest);
  page.on('response', trackResponse);
  try {
    await expect(review).toContainText(text.reuseSeedTitle);
    await expect(review).toContainText(text.reuseSeedBody);
    await fixture.waitEnabled(page, copy.createDocument);
    await knowledgeJourneyClick(page, copy.createDocument);
    await expect(pending.or(acknowledged).or(current).first()).toBeVisible();
    await expect(current).toBeVisible();
    await expect(main.getByRole('heading', { name: text.reuseSeedTitle, level: 1, exact: true })).toBeVisible();
  } catch (cause) {
    const [view, seedPlacements, observed] = await Promise.all([
      settledWithin(
        Promise.all([
          main.getByText(m.knowledge_private_preparing(), { exact: true }).isVisible(),
          pending.isVisible(),
          acknowledged.isVisible(),
          current.isVisible(),
        ]).then(([preparing, creating, acknowledged, current]) => ({ preparing, creating, acknowledged, current })),
        1_500,
      ).catch(() => undefined),
      settledWithin(
        fixture
          .readOutline('reuse', 'alice', accountId, notebookId, null)
          .then((outline) => outline.placements.filter(({ title }) => title === text.reuseSeedTitle).length),
        1_500,
      ).catch(() => undefined),
      settledWithin(
        fixture.stack.refreshKernelRequests().then(() => true),
        1_500,
      ).catch(() => undefined),
    ]);
    const createPath = `/v1/knowledge/notebooks/${notebookId}/documents`;
    const headPrefix = `/v1/accounts/${accountId}/knowledge/notebooks/${notebookId}/documents/`;
    const native = observed
      ? fixture.stack.kernelRequests().flatMap((request) => {
          if (request.fixtureRequest) return [];
          const status = request.responseStatus ?? null;
          if (request.method === 'POST' && request.url === createPath) return [{ operation: 'create', status }];
          if (request.method !== 'GET' || !request.url.startsWith(headPrefix)) return [];
          const [documentId, operation, extra] = request.url.slice(headPrefix.length).split('/');
          return isKnowledgeJourneyId(documentId) && !extra && (operation === undefined || operation === 'lifecycle')
            ? [{ operation: operation ?? 'head', status }]
            : [];
        })
      : null;
    console.info(
      'Knowledge reuse seed creation',
      JSON.stringify({
        view: view ?? null,
        browserWrites: [...browserWrites.values()],
        native,
        seedPlacements: seedPlacements ?? null,
      }),
    );
    throw cause;
  } finally {
    page.off('request', trackRequest);
    page.off('response', trackResponse);
  }
}

function asDocument(value: KnowledgeJourneyDocument | { status: number; body: string }): KnowledgeJourneyDocument {
  if ('status' in value) throw new Error(`expected a private document, received HTTP ${value.status}: ${value.body}`);
  return value;
}

async function downloadExactKnowledgeExport(page: Page, path: string, selected: KnowledgeJourneyPublicDocument) {
  const native = await fixture.stack.kernel(path);
  expect(native.status).toBe(200);
  expect(native.headers.get('cache-control')).toBe('private, no-store');
  const nativeBytes = Buffer.from(await native.arrayBuffer());
  const pendingDownload = page.waitForEvent('download');
  await knowledgeJourneyClick(page, m.knowledge_transfer_export());
  const download = await pendingDownload;
  const downloaded = await buffer(await download.createReadStream());
  expect(downloaded.equals(nativeBytes)).toBe(true);
  expect(JSON.parse(downloaded.toString('utf8'))).toMatchObject({
    version: 'knowledge-document-export-v1',
    representation: 'public',
    selection: {
      documentId: selected.documentId,
      revisionId: selected.revisionId,
      publicationId: selected.publicationId,
      sha256: selected.sha256,
      sourceSha256: selected.sourceSha256,
    },
  });
  return downloaded;
}

const imageAlt = 'Original Knowledge scene study';

async function uploadKnowledgeImageInEditor(page: Page, documentId: string): Promise<string> {
  const reserved = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/media' && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  await page
    .getByLabel('Choose image file', { exact: true })
    .setInputFiles({ name: 'knowledge-scene-study.png', mimeType: 'image/png', buffer: lanternFerryCoverPng() });
  await page.getByLabel('Alt text', { exact: true }).fill(imageAlt);
  await page.getByRole('button', { name: 'Insert image', exact: true }).click();
  const response = await reserved;
  expect(response.status()).toBe(201);
  expect(response.request().postDataJSON()).toMatchObject({ purpose: 'knowledge-image', containerId: documentId });
  const body = (await response.json()) as { media?: { id?: string } };
  if (!isKnowledgeJourneyId(body.media?.id)) throw new Error('Knowledge image reservation omitted its native media ID');
  const image = page.locator('.ProseMirror').getByRole('img', { name: imageAlt, exact: true });
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate((element) => element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0),
    )
    .toBe(true);
  return body.media!.id!;
}

nativeTest(
  'an author publishes one exact nested revision, public reading stays frozen, and reuse copies that revision into a second notebook',
  600_000,
  async () => {
    const author = await fixture.auth.signIn('alice', { returnTo: fixture.createHref });
    let page = author.continueOnPage();
    page.setDefaultTimeout(60_000);
    const newAuthorPage = async () => {
      const next = await author.context.newPage();
      next.setDefaultTimeout(60_000);
      return next;
    };
    const alice = fixture.alice.accountId;
    const bob = fixture.bob.accountId;
    const subjectId = fixture.subject.id;
    expect(isKnowledgeJourneyId(subjectId)).toBe(true);

    fixture.evidence.stage = 'private-save';
    await expect(page).toHaveURL(new URL(fixture.createHref, fixture.stack.web).href);
    await expect(page.getByLabel(copy.notebookTitle, { exact: true })).toBeVisible();
    await fixture.fillTitle(page, copy.notebookTitle, text.notebook);
    try {
      await knowledgeJourneyClick(page, copy.createNotebook);
      await fixture.waitStatus(page, copy.notebookAcknowledged);
    } catch (cause) {
      const [form] = await Promise.all([
        settledWithin(
          page.getByLabel(copy.notebookTitle, { exact: true }).evaluate(
            (element, title) => {
              const field = element as HTMLInputElement;
              return {
                titleMatches: field.value === title,
                titleDisabled: field.disabled,
                submitDisabled: field.form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled,
              };
            },
            text.notebook,
            { timeout: 1_000 },
          ),
          1_200,
        ).catch(() => undefined),
        settledWithin(fixture.stack.refreshKernelRequests(), 1_200).catch(() => undefined),
      ]);
      const requests = fixture.stack.kernelRequests().flatMap((request) => {
        const path = new URL(request.url, fixture.stack.kernelOrigin).pathname;
        if (request.fixtureRequest) return [];
        if (
          (request.method === 'GET' && path === '/v1/platform/exposure') ||
          (request.method === 'POST' && path === '/v1/knowledge/notebooks')
        )
          return [
            { path, method: request.method, status: request.responseStatus, authenticated: !!request.authorization },
          ];
        return [];
      });
      console.info(
        'Knowledge notebook admission',
        JSON.stringify({ form: form ?? null, requests: requests.slice(-8) }),
      );
      throw cause;
    }
    const sourceNotebookId = await fixture.readNotebookId(page);
    expect(isKnowledgeJourneyId(sourceNotebookId)).toBe(true);
    fixture.evidence.sourceNotebookId = sourceNotebookId;
    const notebooks = await fixture.readOwnedNotebooks('private-save', 'alice', alice);
    expect(notebooks.some((row) => row.notebookId === sourceNotebookId && row.title === text.notebook)).toBe(true);

    await fixture.fillTitle(page, copy.documentTitle, text.parentTitle);
    await fixture.fillBody(page, text.parentBody);
    await fixture.waitEnabled(page, copy.createDocument);
    await knowledgeJourneyClick(page, copy.createDocument);
    await expect(page.getByText(copy.documentAcknowledged).or(page.getByText(copy.currentHead))).toBeVisible();
    const root = await fixture.readOutline('private-save', 'alice', alice, sourceNotebookId, null);
    const parentRow = root.placements.find((row) => row.title === text.parentTitle);
    if (!parentRow) throw new Error(`private-save root outline omitted ${text.parentTitle}: ${JSON.stringify(root)}`);
    const parent = await fixture.requirePrivateDocument(
      'private-save',
      'alice',
      alice,
      sourceNotebookId,
      parentRow.documentId,
    );
    parent.placementId = parentRow.placementId;
    expect(parent.title).toBe(text.parentTitle);
    expect(parent.body).toBe(text.parentBody);
    expect(parent.publicationId).toBeNull();
    fixture.evidence.parent = parent;

    await fixture.open(page, fixture.createHref);
    const existingNotebook = page.getByRole('button', { name: copy.existingNotebook, exact: true });
    await existingNotebook.click();
    await expect(existingNotebook).toHaveAttribute('aria-pressed', 'true');
    const notebookPicker = page.getByRole('region', { name: copy.chooseNotebook, exact: true });
    const notebookRow = notebookPicker
      .getByRole('listitem')
      .filter({ has: page.getByText(text.notebook, { exact: true }) });
    await expect(notebookRow.getByText(text.notebook, { exact: true })).toBeVisible();
    await notebookRow.getByRole('button', { name: copy.notebookDetails, exact: true }).click();
    const notebookDetails = page.getByRole('dialog', { name: copy.notebookDetails });
    await expect(
      notebookDetails.getByRole('button', {
        name: [m.resource_id_copy(), m.knowledge_private_notebook_id(), shortenIdentifier(sourceNotebookId)].join(
          ' · ',
        ),
        exact: true,
      }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(notebookDetails).toBeHidden();
    await notebookRow.getByRole('button', { name: copy.useNotebook, exact: true }).click();
    const outline = page.getByRole('region', { name: copy.outlineDestination, exact: true });
    const parentPlacement = outline
      .getByRole('listitem')
      .filter({ has: page.getByText(text.parentTitle, { exact: true }) });
    await parentPlacement.getByRole('button', { name: copy.openParent, exact: true }).click();
    await knowledgeJourneyClick(page, copy.placeHere);
    const placementReview = page.getByRole('region', { name: copy.reviewPlacement, exact: true });
    await expect(placementReview.getByText(text.parentTitle, { exact: true })).toBeVisible();
    await placementReview.getByText(copy.notebookDetails, { exact: true }).click();
    await expect(placementReview.getByText(shortenIdentifier(sourceNotebookId), { exact: true })).toBeVisible();
    await fixture.fillTitle(page, copy.documentTitle, text.firstTitle);
    await fixture.fillBody(page, text.firstBody);
    await fixture.waitEnabled(page, copy.createDocument);
    await knowledgeJourneyClick(page, copy.createDocument);
    await expect(page.getByText(copy.documentAcknowledged).or(page.getByText(copy.currentHead))).toBeVisible();
    const nested = await fixture.readOutline('private-save', 'alice', alice, sourceNotebookId, parent.placementId);
    const childRow = nested.placements.find((row) => row.title === text.firstTitle);
    if (!childRow) throw new Error(`private-save nested outline omitted ${text.firstTitle}: ${JSON.stringify(nested)}`);
    const firstHead = await fixture.requirePrivateDocument(
      'private-save',
      'alice',
      alice,
      sourceNotebookId,
      childRow.documentId,
    );
    firstHead.placementId = childRow.placementId;
    expect(firstHead.title).toBe(text.firstTitle);
    expect(firstHead.body).toBe(text.firstBody);
    expect(firstHead.publicationId).toBeNull();
    fixture.evidence.child = firstHead;
    fixture.evidence.firstRevisionId = firstHead.revisionId;

    await fixture.open(page, fixture.privateHref(sourceNotebookId, firstHead.documentId));
    await expect(page.getByText(copy.currentHead)).toBeVisible();
    await expect(page.locator('.ProseMirror')).toContainText(text.firstBody);
    await fixture.fillTitle(page, copy.documentTitle, text.selectedTitle);
    await fixture.fillBody(page, text.selectedBody);
    const mediaId = await uploadKnowledgeImageInEditor(page, firstHead.documentId);
    fixture.evidence.mediaId = mediaId;
    await fixture.waitEnabled(page, copy.save);
    await knowledgeJourneyClick(page, copy.save);
    await fixture.waitStatus(page, copy.readbackConfirmed);
    const selectedHead = await fixture.requirePrivateDocument(
      'private-save',
      'alice',
      alice,
      sourceNotebookId,
      firstHead.documentId,
    );
    selectedHead.placementId = firstHead.placementId;
    expect(selectedHead.title).toBe(text.selectedTitle);
    expect(selectedHead.body.trim()).toBe([text.selectedBody, imageAlt].join('\n'));
    const selectedBody = selectedHead.body;
    expect(selectedHead.mediaSources).toEqual([knowledgeMediaSource(mediaId)]);
    expect(selectedHead.revisionId).not.toBe(firstHead.revisionId);
    expect(selectedHead.publicationId).toBeNull();
    fixture.evidence.child = selectedHead;
    fixture.evidence.selectedRevisionId = selectedHead.revisionId;
    const savedHistory = await fixture.readHistory(
      'private-save',
      'alice',
      alice,
      sourceNotebookId,
      firstHead.documentId,
    );
    expect(savedHistory.map((row) => row.revisionId).sort()).toEqual(
      [firstHead.revisionId, selectedHead.revisionId].sort(),
    );

    fixture.evidence.stage = 'publication';
    await page.getByText(m.knowledge_workspace_tools(), { exact: true }).click();
    await knowledgeJourneyClick(page, copy.reviewPublication);
    const publicationReview = page.getByRole('region', { name: copy.reviewPublication, exact: true });
    await expect(publicationReview.getByText(text.selectedTitle, { exact: true })).toBeVisible();
    await expect(publicationReview.getByText(text.selectedBody, { exact: true })).toBeVisible();
    const previewImage = publicationReview.getByRole('img', { name: imageAlt, exact: true });
    await expect(previewImage).toBeVisible();
    await expect
      .poll(() =>
        previewImage.evaluate(
          (element) => element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0,
        ),
      )
      .toBe(true);
    await publicationReview.getByText(m.knowledge_workspace_details(), { exact: true }).click();
    const reviewedRevision = publicationReview.getByText(copy.revisionId, { exact: true }).locator('xpath=..');
    await expect(reviewedRevision.getByText(shortenIdentifier(selectedHead.revisionId), { exact: true })).toBeVisible();
    await expectAbsent(page, text.parentBody, text.firstBody, text.laterBody);
    await knowledgeJourneyClick(page, copy.publishExact);
    await fixture.waitStatus(page, copy.publicationAcknowledged);
    await fixture.waitStatus(page, copy.publicationObserved);
    const publishedPrivate = await fixture.requirePrivateDocument(
      'publication',
      'alice',
      alice,
      sourceNotebookId,
      firstHead.documentId,
    );
    expect(publishedPrivate.revisionId).toBe(selectedHead.revisionId);
    const publicationId = publishedPrivate.publicationId;
    if (!isKnowledgeJourneyId(publicationId))
      throw new Error(`publication private read omitted publication identity: ${JSON.stringify(publishedPrivate)}`);
    expect(publishedPrivate.body).toBe(selectedBody);
    fixture.evidence.selectedPublicationId = publicationId;
    const publicReading = page.getByRole('navigation', { name: copy.publicationLinks, exact: true });
    const publicationReceipt = publicReading.locator('xpath=..').locator('details');
    await publicationReceipt.locator('summary').click();
    await expect(publicationReceipt.getByText(shortenIdentifier(publicationId), { exact: true })).toBeVisible();
    const acknowledgedRevision = publicReading
      .locator('xpath=..')
      .getByText(copy.publishedRevision, { exact: true })
      .locator('xpath=..');
    await expect(
      acknowledgedRevision.getByText(shortenIdentifier(selectedHead.revisionId), { exact: true }),
    ).toBeVisible();
    const nativePublication = await fixture.requirePublicDocument(
      'publication',
      firstHead.documentId,
      selectedHead.revisionId,
    );
    expect(nativePublication).toMatchObject({
      documentId: firstHead.documentId,
      revisionId: selectedHead.revisionId,
      publicationId,
      subjectId,
      title: text.selectedTitle,
      body: selectedBody,
      authorId: null,
    });

    expect(nativePublication.sourceSha256).toBe(selectedHead.sha256);
    const publicImageSource = parseKnowledgeMediaSource(nativePublication.mediaSources[0]);
    expect(publicImageSource).toEqual({
      mediaId,
      selection: {
        representation: 'public',
        documentId: firstHead.documentId,
        revisionId: selectedHead.revisionId,
        sourceSha256: selectedHead.sha256,
        publicationId,
      },
    });

    fixture.evidence.stage = 'public-read';
    await page.close();
    const anonymous = await fixture.auth.newContext('anonymous');
    const newPublicPage = async () => {
      const next = await anonymous.newPage();
      next.setDefaultTimeout(60_000);
      return next;
    };
    let publicPage = await newPublicPage();
    await fixture.open(publicPage, fixture.liveHref(firstHead.documentId));
    await expect(publicPage.getByText(copy.liveKind)).toBeVisible();
    await expect(publicPage.getByRole('heading', { name: text.selectedTitle, level: 1, exact: true })).toBeVisible();
    await expect(publicPage.getByRole('main')).toContainText(text.selectedBody);
    const publicImage = publicPage.getByRole('img', { name: imageAlt, exact: true });
    await expect(publicImage).toBeVisible();
    await expect
      .poll(() =>
        publicImage.evaluate(
          (element) => element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0,
        ),
      )
      .toBe(true);
    const publicImageUrl = new URL((await publicImage.getAttribute('src'))!, publicPage.url()).href;
    const mediaContext = new URL(publicImageUrl).searchParams;
    expect(mediaContext.get('knowledgeDocumentId')).toBe(firstHead.documentId);
    expect(mediaContext.get('knowledgeRevisionId')).toBe(selectedHead.revisionId);
    expect(mediaContext.get('knowledgeSourceSha256')).toBe(selectedHead.sha256);
    expect(mediaContext.get('knowledgePublicationId')).toBe(publicationId);
    expect((await anonymous.request.get(publicImageUrl)).status()).toBe(200);
    await expectPrivateTextsAbsent(publicPage, [text.firstTitle, text.parentTitle, text.laterTitle]);
    await fixture.open(publicPage, fixture.exactHref(firstHead.documentId, selectedHead.revisionId));
    await expect(publicPage.getByText(copy.exactKind)).toBeVisible();
    await expect(publicPage.getByRole('heading', { name: text.selectedTitle, level: 1, exact: true })).toBeVisible();
    await expect(publicPage.getByRole('main')).toContainText(text.selectedBody);
    await expectPrivateTextsAbsent(publicPage, [text.firstTitle, text.laterTitle]);
    const exactExportPath = `/v1/knowledge/documents/${firstHead.documentId}/export?revisionId=${selectedHead.revisionId}`;
    const releasedBytes = await downloadExactKnowledgeExport(publicPage, exactExportPath, nativePublication);
    await publicPage.close();

    const anonymousLive = await fixture.requirePublicDocument('public-read', firstHead.documentId);
    expect(anonymousLive.revisionId).toBe(selectedHead.revisionId);
    expect(anonymousLive.publicationId).toBe(publicationId);
    expect(anonymousLive.body).toBe(selectedBody);
    expect(anonymousLive.authorId).toBeNull();
    const firstPublic = await fixture.readPublicDocument(
      'public-read',
      firstHead.documentId,
      firstHead.revisionId,
      undefined,
      404,
    );
    expect('status' in firstPublic && firstPublic.status).toBe(404);
    const parentPublic = await fixture.readPublicDocument('public-read', parent.documentId, undefined, undefined, 404);
    expect('status' in parentPublic && parentPublic.status).toBe(404);
    await fixture.requireUnauthorizedPrivate(
      'public-read',
      'anonymous private child',
      undefined,
      alice,
      sourceNotebookId,
      firstHead.documentId,
      [401, 403, 404],
    );
    await fixture.requireUnauthorizedPrivate(
      'public-read',
      'bob private child',
      'bob',
      alice,
      sourceNotebookId,
      firstHead.documentId,
      [404],
    );
    await fixture.requireUnauthorizedPrivate(
      'public-read',
      'bob private parent',
      'bob',
      alice,
      sourceNotebookId,
      parent.documentId,
      [404],
    );
    const signedInReturn = new URL(fixture.exactHref(firstHead.documentId, selectedHead.revisionId), fixture.stack.web);
    signedInReturn.searchParams.set('sha256', nativePublication.sourceSha256);
    signedInReturn.searchParams.set('publicationId', publicationId);
    const returnPath = signedInReturn.pathname + signedInReturn.search;
    const bobContext = await fixture.auth.newContext('bob');
    const bobJourney = await fixture.auth.signIn('bob', {
      context: bobContext,
      openSignIn: async (entry) => {
        await fixture.open(entry, fixture.liveHref(firstHead.documentId));
        await expect(entry.getByRole('main')).toContainText(text.selectedBody);
        const reuse = entry.getByRole('region', { name: copy.reuseHeading, exact: true });
        await expect(reuse.getByRole('button', { name: copy.copy, exact: true })).toHaveCount(0);
        const signIn = reuse.getByRole('link', { name: copy.copy, exact: true });
        await expect(signIn).toHaveAttribute('href', `/auth/sign-in?return_to=${encodeURIComponent(returnPath)}`);
        await signIn.click();
        await expect
          .poll(
            () => {
              const url = new URL(entry.url());
              return url.origin + url.pathname;
            },
            { timeout: 15_000 },
          )
          .toBe(new URL('/login', fixture.auth.origin).href);
      },
    });
    const bobPage = bobJourney.continueOnPage();
    bobPage.setDefaultTimeout(60_000);
    await expect(bobPage).toHaveURL(signedInReturn.href);
    await expect(bobPage.getByText(copy.exactKind)).toBeVisible();
    await expect(bobPage.getByRole('main')).toContainText(text.selectedBody);
    await expectPrivateTextsAbsent(bobPage);
    const bobPrivateHref = fixture.privateHref(sourceNotebookId, firstHead.documentId);
    await fixture.open(bobPage, bobPrivateHref);
    await expect(bobPage).toHaveURL(new URL(bobPrivateHref, fixture.stack.web).href);
    const bobPrivateMain = bobPage.getByRole('main');
    const privateDenial = bobPrivateMain
      .getByRole('region', { name: m.knowledge_lifecycle_heading(), exact: true })
      .getByRole('alert');
    await expect(privateDenial).toBeVisible();
    await expect(privateDenial).toHaveText(m.knowledge_lifecycle_missing());
    await expect(bobPrivateMain.getByLabel(copy.documentTitle, { exact: true })).toHaveCount(0);
    await expect(bobPrivateMain.locator('.ProseMirror')).toHaveCount(0);
    await expectPrivateTextsAbsent(bobPage, [
      text.notebook,
      text.parentTitle,
      text.firstTitle,
      text.selectedTitle,
      text.selectedBody,
      text.laterTitle,
      text.reuseSeedTitle,
    ]);
    await fixture.open(bobPage, fixture.liveHref(firstHead.documentId));
    await expect(bobPage.getByRole('main')).toContainText(text.selectedBody);
    await expectAbsent(bobPage, text.parentBody, text.firstBody, text.laterBody);
    await bobContext.close();

    page = await newAuthorPage();
    await fixture.open(page, fixture.privateHref(sourceNotebookId, firstHead.documentId));
    await expect(page.getByText(copy.currentHead)).toBeVisible();
    await page.getByText(m.knowledge_workspace_tools(), { exact: true }).click();
    const reopenedPublication = page.getByRole('region', { name: copy.publicationHeading, exact: true });
    await reopenedPublication.getByText(m.knowledge_publication_details(), { exact: true }).click();
    const reopenedRevision = reopenedPublication.getByText(copy.publishedRevision, { exact: true }).locator('xpath=..');
    const exactLink = reopenedPublication.getByRole('link', { name: copy.exactPublic, exact: true });
    const exactSelectionHref = fixture.exactHref(firstHead.documentId, selectedHead.revisionId);
    await expect(reopenedRevision.getByText(shortenIdentifier(selectedHead.revisionId), { exact: true })).toBeVisible();
    await expect(exactLink).toHaveAttribute('href', exactSelectionHref);
    await fixture.fillTitle(page, copy.documentTitle, text.laterTitle);
    await fixture.fillBody(page, text.laterBody);
    await fixture.waitEnabled(page, copy.save);
    await knowledgeJourneyClick(page, copy.save);
    await fixture.waitStatus(page, copy.readbackConfirmed);
    await expect(reopenedPublication.getByRole('status').filter({ hasText: copy.newerPrivateDraft })).toBeVisible();
    await expect(reopenedRevision.getByText(shortenIdentifier(selectedHead.revisionId), { exact: true })).toBeVisible();
    await expect(exactLink).toHaveAttribute('href', exactSelectionHref);
    await expect(page.getByLabel(copy.documentTitle, { exact: true })).toHaveValue(text.laterTitle);
    await expect(page.locator('.ProseMirror')).toContainText(text.laterBody);
    const ownerExactHref = await exactLink.getAttribute('href');
    if (!ownerExactHref) throw new Error('Published revision link omitted its exact address');
    const laterHead = await fixture.requirePrivateDocument(
      'public-read',
      'alice',
      alice,
      sourceNotebookId,
      firstHead.documentId,
    );
    expect(laterHead.title).toBe(text.laterTitle);
    expect(laterHead.body.trim()).toBe([text.laterBody, imageAlt].join('\n'));
    expect(laterHead.mediaSources).toEqual(selectedHead.mediaSources);
    expect(laterHead.revisionId).not.toBe(selectedHead.revisionId);
    expect(laterHead.publicationId).toBe(publicationId);
    fixture.evidence.laterRevisionId = laterHead.revisionId;
    const frozenPublic = await fixture.requirePublicDocument('public-read', firstHead.documentId);
    expect(frozenPublic.revisionId).toBe(selectedHead.revisionId);
    expect(frozenPublic.body).toBe(selectedBody);
    expect(frozenPublic.sha256).toBe(nativePublication.sha256);
    expect(frozenPublic.mediaSources).toEqual(nativePublication.mediaSources);
    expect(frozenPublic.publicationId).toBe(publicationId);
    const laterPublic = await fixture.readPublicDocument(
      'public-read',
      firstHead.documentId,
      laterHead.revisionId,
      undefined,
      404,
    );
    expect('status' in laterPublic && laterPublic.status).toBe(404);
    publicPage = await newPublicPage();
    await fixture.open(publicPage, fixture.liveHref(firstHead.documentId));
    await expect(publicPage.getByRole('main')).toContainText(text.selectedBody);
    await expectAbsent(publicPage, text.laterBody, text.laterTitle, text.firstBody, text.parentBody);
    await fixture.open(publicPage, ownerExactHref);
    await expect(publicPage.getByText(copy.exactKind)).toBeVisible();
    await expect(publicPage.getByRole('heading', { name: text.selectedTitle, level: 1, exact: true })).toBeVisible();
    await expect(publicPage.getByRole('main')).toContainText(text.selectedBody);
    await expectAbsent(publicPage, text.laterTitle, text.laterBody);
    await page.close();
    const exportPage = publicPage;
    const bytesDuringPrivateR2 = await downloadExactKnowledgeExport(exportPage, exactExportPath, frozenPublic);
    expect(bytesDuringPrivateR2.equals(releasedBytes)).toBe(true);
    page = await newAuthorPage();
    await fixture.open(page, fixture.privateHref(sourceNotebookId, firstHead.documentId));
    await expect(page.locator('.ProseMirror')).toContainText(text.laterBody);
    await expect(page.getByLabel(copy.documentTitle, { exact: true })).toHaveValue(text.laterTitle);
    const history = await fixture.readHistory('public-read', 'alice', alice, sourceNotebookId, firstHead.documentId);
    expect(history.map((row) => row.revisionId).sort()).toEqual(
      [firstHead.revisionId, selectedHead.revisionId, laterHead.revisionId].sort(),
    );

    fixture.evidence.stage = 'reuse';
    await page.close();
    page = await newAuthorPage();
    await fixture.open(page, fixture.createHref);
    await fixture.fillTitle(page, copy.notebookTitle, text.reuseNotebook);
    await knowledgeJourneyClick(page, copy.createNotebook);
    await fixture.waitStatus(page, copy.notebookAcknowledged);
    const reuseNotebookId = await fixture.readNotebookId(page);
    expect(isKnowledgeJourneyId(reuseNotebookId)).toBe(true);
    expect(reuseNotebookId).not.toBe(sourceNotebookId);
    fixture.evidence.reuseNotebookId = reuseNotebookId;
    await fixture.fillTitle(page, copy.documentTitle, text.reuseSeedTitle);
    await fixture.fillBody(page, text.reuseSeedBody);
    await submitReuseSeed(page, alice, reuseNotebookId);
    const reuseRoot = await fixture.readOutline('reuse', 'alice', alice, reuseNotebookId, null);
    const seedRow = reuseRoot.placements.find((row) => row.title === text.reuseSeedTitle);
    if (!seedRow) throw new Error(`reuse outline omitted seed: ${JSON.stringify(reuseRoot)}`);
    const seed = await fixture.requirePrivateDocument('reuse', 'alice', alice, reuseNotebookId, seedRow.documentId);
    expect(seed).toMatchObject({ title: text.reuseSeedTitle, body: text.reuseSeedBody, publicationId: null });
    seed.placementId = seedRow.placementId;
    fixture.evidence.reuseSeed = seed;

    await fixture.open(page, fixture.liveHref(firstHead.documentId));
    await expect(page.getByRole('main')).toContainText(text.selectedBody);
    await expectAbsent(page, text.laterBody, text.parentBody, text.firstBody);
    await knowledgeJourneyClick(page, copy.copy);
    await expect(page.getByRole('button', { name: text.reuseNotebook, exact: true })).toBeVisible();
    await page.getByRole('button', { name: text.reuseNotebook, exact: true }).click();
    await expect(page.getByText(text.reuseSeedTitle)).toBeVisible();
    await knowledgeJourneyClick(page, copy.reviewDestination);
    const confirmCopy = page.getByRole('button', { name: copy.confirmCopy, exact: true });
    const destinationReview = page.getByRole('region', { name: text.reuseNotebook, exact: true });
    await destinationReview.getByText(m.knowledge_workspace_notebook_details(), { exact: true }).click();
    await expect(destinationReview.getByText(shortenIdentifier(reuseNotebookId), { exact: true })).toBeVisible();
    await expect(
      destinationReview.getByText(shortenIdentifier(reuseRoot.structureRevisionId), { exact: true }),
    ).toBeVisible();
    await confirmCopy.click();
    await fixture.waitStatus(page, copy.copied);
    const openCopy = page.getByRole('link', { name: copy.openCopy, exact: true });
    await expect(openCopy).toBeVisible();
    const copyHref = await openCopy.getAttribute('href');
    if (!copyHref) throw new Error('reuse copy editor link omitted href');
    const copyMatch = copyHref.match(/\/knowledge\/notebooks\/([0-9a-f-]+)\/documents\/([0-9a-f-]+)/);
    if (!copyMatch) throw new Error(`reuse copy href was not a private document: ${copyHref}`);
    const copiedNotebookId = copyMatch[1]!;
    const copiedDocumentId = copyMatch[2]!;
    expect(copiedNotebookId).toBe(reuseNotebookId);
    expect(copiedDocumentId).not.toBe(firstHead.documentId);
    const copiedOutline = await fixture.readOutline('reuse', 'alice', alice, reuseNotebookId, null);
    const copyRow = copiedOutline.placements.find((row) => row.documentId === copiedDocumentId);
    if (!copyRow) throw new Error(`reuse outline omitted copied document: ${JSON.stringify(copiedOutline)}`);
    expect(copyRow.parentPlacementId).toBeNull();
    const copied = await fixture.requirePrivateDocument('reuse', 'alice', alice, reuseNotebookId, copiedDocumentId);
    copied.placementId = copyRow.placementId;
    expect(copied.notebookId).toBe(reuseNotebookId);
    expect(copied.documentId).toBe(copiedDocumentId);
    expect(copied.revisionId).not.toBe(selectedHead.revisionId);
    expect(copied.publicationId).toBeNull();
    expect(copied.title).toBe(text.selectedTitle);
    expect(copied.body).toBe(selectedBody);
    expect(copied.mediaSources).toEqual(nativePublication.mediaSources);
    // The copy has its own block IDs and retains the selected text and image authority.
    expect(copied.sha256).not.toBe(nativePublication.sha256);
    expect(copied.body).not.toBe(text.laterBody);
    fixture.evidence.copy = copied;
    await openCopy.click();
    await fixture.hydrate(page);
    await expect(page.getByText(copy.currentHead)).toBeVisible();
    await expect(page.getByLabel(copy.documentTitle, { exact: true })).toHaveValue(text.selectedTitle);
    await expect(page.locator('.ProseMirror')).toContainText(text.selectedBody);
    await expectAbsent(page, text.laterBody, text.parentBody, text.firstBody);
    const reopened = asDocument(
      await fixture.readPrivateDocument('reuse', 'alice', alice, reuseNotebookId, copiedDocumentId, 200),
    );
    expect(reopened.revisionId).toBe(copied.revisionId);
    expect(reopened.body).toBe(selectedBody);
    expect(reopened.sha256).toBe(copied.sha256);
    await fixture.requireUnauthorizedPrivate(
      'reuse',
      'bob copied private document',
      'bob',
      alice,
      reuseNotebookId,
      copiedDocumentId,
      [404],
    );
    const copiedPublic = await fixture.readPublicDocument('reuse', copiedDocumentId, undefined, undefined, 404);
    expect('status' in copiedPublic && copiedPublic.status).toBe(404);

    expect(fixture.evidence).toMatchObject({
      stage: 'reuse',
      subjectId,
      sourceNotebookId,
      selectedRevisionId: selectedHead.revisionId,
      selectedPublicationId: publicationId,
      laterRevisionId: laterHead.revisionId,
      reuseNotebookId,
    });
    expect(fixture.evidence.parent?.documentId).toBe(parent.documentId);
    expect(fixture.evidence.child?.documentId).toBe(firstHead.documentId);
    expect(fixture.evidence.copy?.documentId).toBe(copiedDocumentId);
    expect(bob).not.toBe(alice);

    fixture.evidence.stage = 'withdrawal';
    await fixture.open(page, fixture.privateHref(sourceNotebookId, firstHead.documentId));
    await page.getByText(m.knowledge_workspace_tools(), { exact: true }).click();
    await knowledgeJourneyClick(page, copy.reviewWithdrawal);
    await knowledgeJourneyClick(page, copy.confirmWithdrawal);
    await fixture.waitStatus(page, copy.withdrawn);
    await page.close();
    const exactReaderUrl = new URL(ownerExactHref, fixture.stack.web).href;
    const openExactReader = exportPage.getByRole('main');
    const saveAgain = openExactReader.getByRole('button', { name: m.knowledge_transfer_save_again(), exact: true });
    await expect(openExactReader).toContainText(text.selectedBody);
    await expect(saveAgain).toBeVisible();
    let downloadedAfterWithdrawal = false;
    exportPage.once('download', () => {
      downloadedAfterWithdrawal = true;
    });
    const reuse = openExactReader.getByRole('region', { name: m.knowledge_transfer_heading() });
    await reuse.getByText(m.knowledge_reference_details(), { exact: true }).click();
    await knowledgeJourneyClick(exportPage, m.knowledge_transfer_recheck());
    const sourceLostAlert = openExactReader.getByRole('alert');
    await expect(sourceLostAlert).toBeVisible();
    await expect(sourceLostAlert).toHaveText(m.knowledge_unavailable());
    await expect(exportPage).toHaveURL(exactReaderUrl);
    await expect(openExactReader).not.toContainText(text.selectedTitle);
    await expect(openExactReader).not.toContainText(text.selectedBody);
    await expect(openExactReader.getByRole('region', { name: copy.reuseHeading, exact: true })).toHaveCount(0);
    await expect(openExactReader.getByRole('button', { name: m.knowledge_transfer_export(), exact: true })).toHaveCount(
      0,
    );
    await expect(saveAgain).toHaveCount(0);
    await exportPage.close();
    expect(downloadedAfterWithdrawal).toBe(false);
    expect((await fixture.stack.kernel(exactExportPath)).status).toBe(404);
    publicPage = await newPublicPage();
    await fixture.open(publicPage, ownerExactHref);
    await expect(publicPage).toHaveURL(exactReaderUrl);
    await expect(publicPage.getByText(copy.notFound, { exact: true })).toBeVisible();
    await expect(publicPage.getByRole('main')).not.toContainText(text.selectedBody);
    await expect(publicPage.getByRole('region', { name: copy.reuseHeading, exact: true })).toHaveCount(0);
    await expect(publicPage.getByRole('button', { name: m.knowledge_transfer_export(), exact: true })).toHaveCount(0);
    await expect(publicPage.locator('img')).toHaveCount(0);
    await publicPage.close();
    const withdrawnBytes = await anonymous.request.get(publicImageUrl);
    expect(withdrawnBytes.status()).toBe(404);
    const presented = await fixture.stack.kernel('/v1/media/presentations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids: [mediaId], knowledge: publicImageSource!.selection }),
    });
    expect(presented.status).toBe(200);
    expect(((await presented.json()) as { images: unknown[] }).images).toEqual([]);
    page = await newAuthorPage();
    await fixture.open(page, fixture.privateHref(reuseNotebookId, copiedDocumentId));
    await expect(page.locator('.ProseMirror')).toContainText(text.selectedBody);
    await expect(page.locator('.ProseMirror img')).toHaveCount(0);
    expect(
      (await fixture.requirePrivateDocument('withdrawal', 'alice', alice, reuseNotebookId, copiedDocumentId))
        .mediaSources,
    ).toEqual(copied.mediaSources);
    fixture.evidence.withdrawnMediaUnavailable = true;
    await page.close();
  },
  lifecycle,
);
