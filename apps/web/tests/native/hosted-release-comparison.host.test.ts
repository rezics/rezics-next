import { fromPlainText, serializeDocument } from '@rezics/document';
import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Locator } from 'playwright';
import { hostedOccurrenceId } from '../../src/studio/hosted-structure.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { createPrepublishedReaderControl } from './hosted-book-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('Studio Hosted Book release comparison');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack({ localShowcaseBoardCreation: true, bundledClient: true });
  auth = await startAuthStack(stack, { traceModules: true });
});
nativeAfterAll(lifecycle, 180_000);

function writeOptions() {
  return { headers: { 'idempotency-key': JSON.stringify(randomUUID()) } };
}

function admitted<T>(response: { status: number; data: T | null; error: unknown }, status: number, operation: string) {
  if (response.status !== status || response.error || response.data == null) {
    throw new Error(`${operation} returned HTTP ${response.status}`);
  }
  return response.data;
}

async function visiblePin(
  row: Locator,
  side: 'Current release' | 'Prepared release',
  title: string,
  target: { postId: string; revisionId: string; sha256: string },
) {
  const pin = row.getByRole('heading', { name: side, exact: true }).locator('..');
  for (const value of [title, target.postId, target.revisionId, target.sha256]) {
    await pin.getByText(value, { exact: true }).waitFor({ state: 'visible' });
  }
}

nativeTest(
  '08A Studio reviews exact chapter language changes before an independent reader sees the activated release',
  300_000,
  async () => {
    const englishText = 'The lantern at the last ferry marks the way home.';
    const frenchText = 'Une lanterne indique le chemin au dernier bac.';
    const oldTitle = 'Lantern at the ferry';
    const frenchTitle = 'La lanterne du bac';
    const newTitle = 'Lantern at the last ferry';
    const addedTitle = 'The evening crossing';
    const control = await createPrepublishedReaderControl(stack, englishText);
    const { author, authorAccountId, anonymous, catalogueId, occurrenceId, subjectId } = control;
    const book = author.hostedCatalogues({ id: catalogueId });
    const occurrence = book.occurrences({ occurrenceId });
    const readOwner = async () =>
      admitted(
        await author.accounts({ accountId: authorAccountId }).hostedCatalogues({ id: catalogueId }).get(),
        200,
        'Read exact owned Book',
      );
    const { thread } = admitted(
      await author.threads({ id: control.opening.threadId }).get(),
      200,
      'Read fixture opening',
    );
    const frenchDocument = fromPlainText(frenchText);
    const source = admitted(
      await author.threads.post(
        {
          boardId: thread.boardId,
          title: frenchTitle,
          body: frenchDocument,
          licence: 'LicenseRef-rezics-terms',
          subjectIds: [subjectId],
          visibility: 'draft',
        },
        writeOptions(),
      ),
      201,
      'Create private French source',
    ).thread;
    if (source.firstPost.availability !== 'available') throw new Error('The private French source has no saved body');
    const french = {
      threadId: source.id,
      postId: source.firstPost.id,
      revisionId: source.firstPost.revisionId,
      sha256: source.firstPost.sha256,
    };
    const { threadId, postId, revisionId, sha256 } = control.chapter;
    const english = { threadId, postId, revisionId, sha256 };
    admitted(
      await author
        .posts({ id: french.postId })
        .$issueRevisionDisclosure.post({ catalogueId, target: french }, writeOptions()),
      200,
      'Permit this French revision for this Book',
    );
    const englishDefault = admitted(
      await occurrence.$bindLanguage.post(
        {
          expectedRevisionId: control.structureRevisionId,
          language: 'en',
          title: oldTitle,
          target: english,
          makeDefault: true,
        },
        writeOptions(),
      ),
      200,
      'Declare English as the default',
    );
    const bilingual = admitted(
      await occurrence.$bindLanguage.post(
        { expectedRevisionId: englishDefault.revisionId, language: 'fr', title: frenchTitle, target: french },
        writeOptions(),
      ),
      200,
      'Attach the French body',
    );
    const previous = admitted(
      await book.$publish.post(
        {
          expectedRevisionId: bilingual.revisionId,
          expectedPublicationId: control.publicationRevisionId,
          occurrenceIds: [occurrenceId],
        },
        writeOptions(),
      ),
      200,
      'Publish the starting bilingual release',
    );
    const frenchFrom = (release: string) =>
      anonymous
        .hostedCatalogues({ id: catalogueId })
        .occurrences({ occurrenceId })
        .body.get({
          query: {
            kind: 'publication',
            revisionId: release,
            language: 'fr',
            targetPostId: french.postId,
            targetRevisionId: french.revisionId,
            targetSha256: french.sha256,
          },
        });
    const previousFrench = admitted(await frenchFrom(previous.revisionId), 200, 'Read the public French body');
    expect(previousFrench).toMatchObject({
      selectedLanguage: 'fr',
      document: {
        canonicalBytes: Buffer.from(serializeDocument(frenchDocument)).toString('base64'),
        sha256: french.sha256,
      },
    });

    const addedId = await hostedOccurrenceId(catalogueId, randomUUID());
    const extra = admitted(
      await book.$appendRootChapter.post(
        { expectedRevisionId: bilingual.revisionId, occurrenceId: addedId, title: addedTitle, target: english },
        writeOptions(),
      ),
      200,
      'Stage a new draft chapter',
    );
    const studio = `/en/studio?catalogueId=${catalogueId}`;
    const visit = await auth.signIn('alice', { returnTo: studio, context: await auth.newContext('alice') });
    const page = visit.continueOnPage();
    page.setDefaultTimeout(45_000);
    try {
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      const outline = page.getByRole('region', { name: 'Book table of contents', exact: true });
      await outline.getByRole('button', { name: `Organize ${oldTitle}`, exact: true }).click();
      await page.getByRole('menuitem', { name: 'Chapter body languages', exact: true }).click();
      const languages = page.getByRole('form', { name: 'Chapter body languages', exact: true });
      // Drive the explicit removal in the mounted form against the exact saved draft head.
      await languages.getByLabel('Language code', { exact: true }).fill('fr');
      await languages.getByRole('button', { name: 'Review language removal', exact: true }).click();
      const removal = languages.getByRole('region', { name: 'Remove a language from the draft?', exact: true });
      await removal.getByRole('button', { name: 'Remove draft language', exact: true }).click();
      await languages.waitFor({ state: 'hidden' });
      const removed = await readOwner();
      expect(removed.item.headRevisionId).not.toBe(extra.revisionId);
      expect(removed.item.publicationId).toBe(previous.revisionId);
      const draft = admitted(
        await book.$updateDraftPoint.post(
          { expectedRevisionId: removed.item.headRevisionId, occurrenceId, title: newTitle, target: english },
          writeOptions(),
        ),
        200,
        'Stage a title-only change for the same English body',
      );
      const draftLanguages = admitted(
        await occurrence.languages.get({ query: { kind: 'structure', revisionId: draft.revisionId, limit: '20' } }),
        200,
        'Read the resulting private language list',
      );
      expect(draftLanguages.items.map(({ language }) => language)).toEqual(['en']);

      const stageId = await hostedOccurrenceId(catalogueId, randomUUID());
      const stage = book.publicationPreparations({ stageId });
      let preparation = admitted(
        await book.$prepareRelease.post(
          { stageId, expectedRevisionId: draft.revisionId, expectedPublicationId: previous.revisionId, mode: 'whole' },
          writeOptions(),
        ),
        202,
        'Prepare both chapters with the exact draft and public revisions',
      );
      for (let count = 0; !preparation.candidate?.coverageComplete; count++) {
        expect(count).toBeLessThan(10);
        const stepId = await hostedOccurrenceId(catalogueId, randomUUID());
        preparation = admitted(
          await stage.$advance.post({ stepId }, writeOptions()),
          200,
          'Advance the private candidate',
        );
      }
      const sealed = admitted(await stage.$seal.post({}, writeOptions()), 200, 'Seal the private candidate');
      if (!sealed.candidate?.sealed) throw new Error('The prepared candidate did not seal');
      const generation = sealed.candidate.generationId;
      const stageVisit = new URL(studio, stack.web);
      stageVisit.searchParams.set('prepare', '1');
      stageVisit.searchParams.set('stageId', stageId);
      stageVisit.searchParams.set('ownerAccount', removed.viewer.accountId);
      stageVisit.searchParams.set('ownerEpoch', String(removed.viewer.authnEpoch));
      await page.goto(stageVisit.href, { waitUntil: 'domcontentloaded' });
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      const panel = page.getByRole('region', { name: 'Activate this prepared Book release', exact: true });
      const review = panel.getByRole('button', { name: 'Review release changes', exact: true });

      const stagePath = `/v1/hostedCatalogues/${catalogueId}/publicationPreparations/${stageId}`;
      await review.waitFor({ state: 'visible' });
      await stack.syncKernelRequests();
      const beforeReview = stack.kernelRequests().length;
      await review.click();
      const changes = panel.getByRole('region', { name: 'Chapter and language changes', exact: true });
      const replaced = changes
        .getByRole('listitem')
        .filter({ has: page.getByRole('heading').filter({ hasText: 'Details changed' }) });
      const added = changes
        .getByRole('listitem')
        .filter({ has: page.getByRole('heading', { name: /^Newly visible/u }) });
      const deleted = changes
        .getByRole('listitem')
        .filter({ has: page.getByRole('heading').filter({ hasText: 'Removed' }) });
      await replaced.getByText(occurrenceId, { exact: true }).waitFor({ state: 'visible' });
      await added.getByText(addedId, { exact: true }).waitFor({ state: 'visible' });
      await deleted.getByText(occurrenceId, { exact: true }).waitFor({ state: 'visible' });
      await replaced.getByText('en', { exact: true }).waitFor({ state: 'visible' });
      await added.getByText('No language declared', { exact: true }).waitFor({ state: 'visible' });
      await deleted.getByText('fr', { exact: true }).waitFor({ state: 'visible' });
      expect(await changes.getByRole('listitem').count()).toBe(3);
      await visiblePin(replaced, 'Current release', oldTitle, english);
      await visiblePin(replaced, 'Prepared release', newTitle, english);
      await visiblePin(added, 'Prepared release', addedTitle, english);
      await visiblePin(deleted, 'Current release', frenchTitle, french);
      expect(await added.getByRole('heading', { name: 'Current release', exact: true }).count()).toBe(0);
      expect(await deleted.getByRole('heading', { name: 'Prepared release', exact: true }).count()).toBe(0);
      await stack.syncKernelRequests();
      const browserReview = stack
        .kernelRequests()
        .slice(beforeReview)
        .filter((request) => !request.fixtureRequest);
      const comparison = browserReview.filter(({ url }) => url.startsWith(`${stagePath}/comparison?`));
      expect(comparison).toHaveLength(1);
      expect(comparison[0]).toMatchObject({ method: 'GET', responseStatus: 200 });
      const query = new URL(comparison[0]!.url, stack.kernelOrigin).searchParams;
      expect(query.get('candidateGenerationId')).toBe(generation);
      expect(query.get('expectedPublicationId')).toBe(previous.revisionId);
      expect(
        browserReview.filter(({ url }) =>
          [':startActivation', ':advanceActivation', ':activate'].some((action) => url === stagePath + action),
        ),
      ).toEqual([]);
      expect((await readOwner()).item.publicationId).toBe(previous.revisionId);
      expect(admitted(await frenchFrom(previous.revisionId), 200, 'Read the unchanged public French body')).toEqual(
        previousFrench,
      );
      console.info(`08A compared sealed generation ${generation} with intact public release ${previous.revisionId}`);

      await panel.getByRole('button', { name: 'Check this sealed candidate', exact: true }).click();
      const activationReady = panel.locator(':scope > div[aria-busy="false"]');
      const next = panel.getByRole('button', { name: 'Check next targets', exact: true });
      const activate = panel.getByRole('button', { name: 'Activate this exact release', exact: true });
      for (let check = 0; ; check++) {
        await next.or(activate).first().waitFor({ state: 'visible' });
        if (await activate.isVisible()) break;
        expect(check).toBeLessThan(4);
        await next.click();
        await activationReady.waitFor({ state: 'visible' });
      }
      await activate.click();
      await panel
        .getByText('Activation acknowledged for this exact release.', { exact: true })
        .first()
        .waitFor({ state: 'visible' });
      const current = (await readOwner()).item.publicationId;
      if (!current || current === previous.revisionId) throw new Error('The exact candidate did not become public');
      await panel.getByRole('button', { name: 'Read current publication and verify reader', exact: true }).click();
      const publicReader = panel.getByRole('link', { name: /^View published Book/u });
      await publicReader.waitFor({ state: 'visible' });
      const publishedHref = await publicReader.getAttribute('href');
      if (!publishedHref) throw new Error('The verified release has no reader destination');
      const destination = new URL(publishedHref, stack.web);
      expect(destination.pathname).toBe(`/en/books/${catalogueId}/read`);
      expect(destination.searchParams.get('release')).toBe(current);
      const publicLanguages = admitted(
        await anonymous
          .hostedCatalogues({ id: catalogueId })
          .occurrences({ occurrenceId })
          .languages.get({
            query: { kind: 'publication', revisionId: current, limit: '20' },
          }),
        200,
        'Read the replacement public language list',
      );
      expect(publicLanguages.items.map(({ language }) => language)).toEqual(['en']);
      expect(
        admitted(await frenchFrom(current), 200, 'Read the omitted French language in the new release').document,
      ).toBeNull();
      expect(admitted(await frenchFrom(previous.revisionId), 200, 'Reopen the exact older French body')).toEqual(
        previousFrench,
      );

      const reader = await (await auth.context('anonymous')).newPage();
      try {
        await reader.goto(destination.href, { waitUntil: 'domcontentloaded' });
        const placedChapter = reader
          .locator(`[data-occurrence="${occurrenceId}"] a[href*="view=chapter"]`)
          .filter({ hasText: newTitle });
        await placedChapter.click();
        await reader.getByRole('heading', { name: newTitle, exact: true }).waitFor({ state: 'visible' });
        const body = reader.locator('article.book-reading-display');
        await body.getByText(englishText, { exact: true }).waitFor({ state: 'visible' });
        expect(await body.getAttribute('lang')).toBe('en');
        const selected = new URL(reader.url()).searchParams;
        expect(selected.get('release')).toBe(current);
        expect(selected.get('occurrence')).toBe(occurrenceId);
        expect(selected.get('bodyRevision')).toBe(english.revisionId);
        console.info(
          `08A opened public release ${current}, occurrence ${occurrenceId}, English revision ${english.revisionId}; French revision ${french.revisionId} stayed in ${previous.revisionId}`,
        );
      } finally {
        await reader.close();
      }
    } finally {
      await page.close();
    }
  },
  lifecycle,
);
