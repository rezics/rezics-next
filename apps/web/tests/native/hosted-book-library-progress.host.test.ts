import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { hostedBookHref } from '../../src/books/reader/address.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { createPrepublishedReaderControl } from './hosted-book-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { startNativeBookStack } from './book-stack.ts';
import { bundledWebFixtureTimeoutMs, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('Hosted Book private Library Progress');
let stack: NativeWebStack;
let auth: NativeAuthStack;

function idempotency(key = randomUUID()) {
  return { 'idempotency-key': JSON.stringify(key) };
}

function admitted<T>(response: { status: number; data: T | null; error: unknown }, status: number, operation: string) {
  if (response.status !== status || response.error || response.data == null)
    throw new Error(`${operation} returned HTTP ${response.status}`);
  return response.data;
}

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeBookStack({ localShowcaseBoardCreation: true, bundledClient: true });
  for (const group of ['personal_library', 'reading_progress']) {
    const opened = await stack.kernel(
      `/v1/platform/exposure/${group}:open`,
      { method: 'POST', headers: idempotency() },
      'governor',
    );
    expect(opened.status).toBe(200);
  }
  auth = await startAuthStack(stack);
});
nativeAfterAll(lifecycle, 180_000);

nativeTest(
  'an explicit Book Progress completion reopens the exact chapter from a second signed-in device',
  240_000,
  async () => {
    const text = 'Mara alluma une lanterne pour le dernier bac.';
    const title = 'La lanterne du bac';
    const fixture = await createPrepublishedReaderControl(stack, text);
    const { catalogueId, occurrenceId, subjectId, author, chapter, disclosureId, member } = fixture;
    const target = {
      threadId: chapter.threadId,
      postId: chapter.postId,
      revisionId: chapter.revisionId,
      sha256: chapter.sha256,
    };
    const catalogue = author.hostedCatalogues({ id: catalogueId });
    const translated = admitted(
      await catalogue
        .occurrences({ occurrenceId })
        .$bindLanguage.post(
          { expectedRevisionId: fixture.structureRevisionId, language: 'fr', title, target, makeDefault: true },
          { headers: idempotency() },
        ),
      200,
      'Bind the original French chapter',
    );
    const publication = admitted(
      await catalogue.$publish.post(
        {
          expectedRevisionId: translated.revisionId,
          expectedPublicationId: fixture.publicationRevisionId,
          occurrenceIds: [occurrenceId],
        },
        { headers: idempotency() },
      ),
      200,
      'Publish the French chapter',
    );
    const source = {
      catalogueId,
      publicationRevisionId: publication.revisionId,
      occurrenceId,
      bodyLanguage: 'fr',
      targetPostId: target.postId,
      targetRevisionId: target.revisionId,
      targetSha256: target.sha256,
    };
    const href = hostedBookHref(catalogueId, 'en', {
      view: 'chapter',
      subject: subjectId,
      release: source.publicationRevisionId,
      occurrence: occurrenceId,
      bodyLanguage: source.bodyLanguage,
      bodyPost: source.targetPostId,
      bodyRevision: source.targetRevisionId,
      bodySha256: source.targetSha256,
    });
    const checkpointBefore = admitted(
      await member.libraryHostedReading.metadata.get({ query: { subjectId } }),
      200,
      'Read the current checkpoint',
    );

    const unrelated = admitted(
      await author.subjects.post(
        { type: 'schema:Book', labels: { en: 'Unrelated Progress Book' } },
        { headers: idempotency() },
      ),
      201,
      'Create an unrelated Subject with the same Book progress profile',
    ).subject.id;
    const otherBooks = await stack.kernel(`/v1/subjects/${unrelated}/hostedCatalogues?limit=1`, {}, 'bob');
    expect(otherBooks.status).toBe(200);
    expect((await otherBooks.json()).items).toEqual([]);

    async function rejectStart(subject: string, digest: string) {
      const response = await stack.kernel(
        '/v1/progressSessions',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...idempotency() },
          body: JSON.stringify({
            subjectId: subject,
            mode: 'scalar_amount',
            unit: 'page',
            hostedSource: { ...source, targetSha256: digest },
          }),
        },
        'bob',
      );
      expect(response.status).toBe(404);
    }
    await rejectStart(unrelated, source.targetSha256);
    await rejectStart(subjectId, '0'.repeat(64));

    await stack.syncKernelRequests();
    const beforeOpen = stack.kernelRequests().length;
    const first = await auth.signIn('bob', { returnTo: href, context: await auth.newContext('bob') });
    const page = first.continueOnPage();
    page.setDefaultTimeout(30_000);
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await page.locator('article.book-reading-display').getByText(text, { exact: true }).waitFor();
    await stack.syncKernelRequests();
    expect(
      stack
        .kernelRequests()
        .slice(beforeOpen)
        .filter(
          ({ url, fixtureRequest }) =>
            !fixtureRequest && new URL(url, stack.web).pathname.startsWith('/v1/progressSessions'),
        ),
    ).toEqual([]);

    await page.getByText('Library reading progress', { exact: true }).click();
    await page.getByRole('button', { name: 'Start tracking', exact: true }).click();
    await page.waitForURL(/\/en\/library\/progress\/[0-9a-f-]{36}$/);
    const sessionId = new URL(page.url()).pathname.split('/').at(-1)!;
    await page.getByRole('button', { name: 'Complete', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm completion', exact: true }).click();
    await page.getByText('Completed', { exact: true }).first().waitFor();
    await stack.syncKernelRequests();
    const writes = stack
      .kernelRequests()
      .slice(beforeOpen)
      .filter(({ method, fixtureRequest }) => method === 'POST' && !fixtureRequest);
    expect(writes.filter(({ url }) => url === '/v1/progressSessions')).toHaveLength(1);
    expect(writes.filter(({ url }) => url === `/v1/progressSessions/${sessionId}:complete`)).toHaveLength(1);

    const detailPath = `/v1/progressSessions/${sessionId}?view=FULL&presentation=FULL`;
    async function readCompletion() {
      const response = await stack.kernel(detailPath, {}, 'bob');
      expect(response.status).toBe(200);
      return (await response.json()).progressSession;
    }
    const completed = await readCompletion();
    expect(completed).toMatchObject({ id: sessionId, subjectId, state: 'completed', hostedSource: source });
    expect(completed.completedAt).toBeString();
    expect((await stack.kernel(detailPath, {}, 'alice')).status).toBe(404);

    const revised = admitted(
      await catalogue.occurrences({ occurrenceId }).$bindLanguage.post(
        {
          expectedRevisionId: translated.revisionId,
          language: 'fr',
          title: `${title} · Nouvelle édition`,
          target,
          makeDefault: true,
        },
        { headers: idempotency() },
      ),
      200,
      'Revise the published chapter title for a newer release',
    );
    const latest = admitted(
      await catalogue.$publish.post(
        {
          expectedRevisionId: revised.revisionId,
          expectedPublicationId: publication.revisionId,
          occurrenceIds: [occurrenceId],
        },
        { headers: idempotency() },
      ),
      200,
      'Publish another release while retaining the recorded chapter',
    );
    expect(latest.revisionId).not.toBe(publication.revisionId);

    const second = await auth.signIn('bob', {
      returnTo: `/en/library/progress?subjectId=${subjectId}`,
      context: await auth.newContext('bob'),
    });
    const otherPage = second.continueOnPage();
    otherPage.setDefaultTimeout(30_000);
    const rows = otherPage.locator('[data-progress-session-id]');
    const completedRow = rows.and(otherPage.locator(`[data-progress-session-id="${sessionId}"]`));
    await completedRow.getByText('Completed', { exact: true }).first().waitFor();
    expect(await rows.count()).toBe(1);
    // The stretched link shares the row with controls above its center.
    const completedLink = completedRow.locator(`a[data-slot="list-row-link"][href$="/library/progress/${sessionId}"]`);
    await completedLink.focus();
    await completedLink.press('Enter');
    await otherPage.waitForURL(`**/library/progress/${sessionId}`);
    const read = otherPage.getByRole('link', { name: 'Read chapter', exact: true });
    await read.waitFor();
    const reopened = new URL((await read.getAttribute('href'))!, stack.web);
    const expected = new URL(href, stack.web);
    expect(reopened.pathname).toBe(expected.pathname);
    expect(Object.fromEntries(reopened.searchParams)).toEqual(Object.fromEntries(expected.searchParams));
    const detailUrl = otherPage.url();
    await read.click();
    await otherPage.waitForURL(reopened.href);
    await otherPage.getByRole('heading', { name: title, exact: true }).waitFor();
    await otherPage.locator('article.book-reading-display').getByText(text, { exact: true }).waitFor();
    expect(await otherPage.locator('[lang="fr"]').filter({ hasText: text }).count()).toBeGreaterThan(0);
    expect((await member.libraryHostedReading.metadata.get({ query: { subjectId } })).data).toEqual(checkpointBefore);

    admitted(
      await author
        .posts({ id: target.postId })
        .$revokeRevisionDisclosure.post({ catalogueId, disclosureId, target }, { headers: idempotency() }),
      200,
      'Revoke the exact chapter disclosure',
    );
    await otherPage.goto(detailUrl);
    await otherPage.getByText('Completed', { exact: true }).first().waitFor();
    expect(await read.count()).toBe(0);
    const withheld = await readCompletion();
    expect(withheld).toMatchObject({
      id: sessionId,
      state: 'completed',
      completedAt: completed.completedAt,
      revision: completed.revision,
    });
    expect(withheld.hostedSource).toBeUndefined();
    await otherPage.goto(reopened.href, { waitUntil: 'domcontentloaded' });
    await otherPage
      .getByText('This reading is not available to the current viewer.', { exact: true })
      .first()
      .waitFor();
    expect(await otherPage.locator('article.book-reading-display').getByText(text, { exact: true }).count()).toBe(0);
  },
);
