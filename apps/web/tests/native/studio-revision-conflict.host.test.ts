import { expect } from 'bun:test';
import { documentText, fromPlainText } from '@rezics/document';
import type { Page, Request, Route } from 'playwright';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { nativeKernelClient, readNativePost } from './hosted-book-journey-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest, settledWithin } from './lifecycle.ts';
import { createPublishAttachmentWorkPlace } from './publish-attachment-reply-fixture.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';
import { studioDraftSaved } from './studio-details.ts';

const lifecycle = new NativeTestLifecycle('native Studio revision conflict');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, 600_000, async () => {
  stack = await startNativeWebStack();
  auth = await startAuthStack(stack);
});

nativeAfterAll(lifecycle, 180_000);

const editorSelector = '.ProseMirror[contenteditable="true"]';
const originalText = 'The ferry waited at the harbor steps.';
const workingSuffix = ' Visit A kept this line.';
const savedSuffix = ' Visit B saved this line.';
const serverFunction = '**/_serverFn/**';

function paragraph(page: Page) {
  return page.locator(editorSelector).last().locator('p[data-block-id]');
}

async function appendToParagraph(page: Page, suffix: string) {
  const text = paragraph(page);
  await text.click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(suffix);
  expect(await text.innerText()).toBe(originalText + suffix);
}

nativeTest(
  '07A compares the same paragraph after a native revision conflict and preserves unsaved text and Undo',
  180_000,
  async () => {
    const { placeId, conceptId } = await createPublishAttachmentWorkPlace(stack);
    const writer = nativeKernelClient(stack, 'alice');
    const title = 'Native Studio revision conflict';
    const created = await writer.threads.post(
      {
        placeId,
        title,
        body: fromPlainText(originalText, 'blocks'),
        licence: 'LicenseRef-rezics-terms',
        subjectIds: [conceptId],
        visibility: 'draft',
      },
      { headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } },
    );
    if (created.status !== 201 || created.error || !created.data?.thread.firstPost.id) {
      const problem = created.error?.value;
      const code = problem && typeof problem === 'object' && 'code' in problem ? String(problem.code) : 'no code';
      throw new Error(`Native Studio conflict draft creation returned HTTP ${created.status} (${code})`);
    }
    const { thread } = created.data;
    expect(thread).toMatchObject({ placeId, kind: 'discussion', visibility: 'draft', subjectIds: [conceptId] });
    const opening = thread.firstPost;
    if (opening.availability !== 'available') throw new Error('The Studio conflict draft has no saved body');
    const postId = opening.id;
    const original = await readNativePost(writer, postId);
    expect(original).toMatchObject({
      threadId: thread.id,
      revisionId: opening.revisionId,
      sha256: opening.sha256,
      visibility: 'draft',
      subjectIds: [conceptId],
    });
    const studio = `/en/studio?postId=${encodeURIComponent(postId)}`;
    const signedIn = await auth.signIn('alice', { returnTo: studio, context: await auth.newContext('alice') });
    const visitA = signedIn.continueOnPage();
    // Independent devices must not share the browser's pending draft or save coordinator.
    const other = await auth.signIn('alice', { returnTo: studio, context: await auth.newContext('alice') });
    const visitB = other.continueOnPage();
    for (const page of [visitA, visitB]) page.setDefaultTimeout(30_000);
    await Promise.all(
      [visitA, visitB].map((page) => page.locator('html[data-hydrated]').waitFor({ state: 'attached' })),
    );
    await Promise.all([visitA, visitB].map((page) => paragraph(page).waitFor({ state: 'visible' })));
    expect(await paragraph(visitA).innerText()).toBe(originalText);
    expect(await paragraph(visitB).innerText()).toBe(originalText);
    const block = await paragraph(visitA).getAttribute('data-block-id');
    if (!block) throw new Error('Studio draft omitted the original paragraph identity');
    expect(await paragraph(visitB).getAttribute('data-block-id')).toBe(block);
    const editor = visitA.locator(editorSelector).last();
    const originalEditor = await editor.elementHandle();
    await appendToParagraph(visitA, workingSuffix);
    await appendToParagraph(visitB, savedSuffix);

    function isSave(request: Request, suffix: string) {
      if (request.method() !== 'POST' || !new URL(request.url()).pathname.startsWith('/_serverFn/')) return false;
      const data = request.postData();
      return data?.includes(postId) && data.includes(original.revisionId) && data.includes(suffix.trim());
    }
    const arrived = Promise.withResolvers<true>();
    const release = Promise.withResolvers<void>();
    let held = false;
    const continued = Promise.withResolvers<void>();
    let step = 'edit A';
    const holdVisitA = async (route: Route) => {
      if (!held && isSave(route.request(), workingSuffix)) {
        // Studio dispatches this write only after its separate revision pre-read.
        held = true;
        arrived.resolve(true);
        await release.promise;
        try {
          await route.continue();
        } finally {
          continued.resolve();
        }
        return;
      }
      await route.continue();
    };
    await visitA.route(serverFunction, holdVisitA);
    try {
      await visitA.getByRole('button', { name: 'Save draft', exact: true }).click();
      if (!(await settledWithin(arrived.promise, 30_000)))
        throw new Error('Visit A did not dispatch its original revise');
      step = 'save B';
      let received: number | undefined;
      visitB.on('response', (response) => {
        if (isSave(response.request(), savedSuffix)) received = performance.now();
      });
      const start = performance.now();
      await visitB.getByRole('button', { name: 'Save draft', exact: true }).click();
      step = 'confirm B';
      await studioDraftSaved(visitB, title).waitFor({ state: 'visible' });
      const visible = performance.now();
      if (received === undefined) throw new Error('Saved draft confirmation lacks the matching response');
      step = 'read back B';
      const saved = await readNativePost(writer, postId);
      expect(saved.revisionId).not.toBe(original.revisionId);
      expect(documentText(saved.body)).toBe(originalText + savedSuffix);

      const released = performance.now();
      release.resolve();
      step = 'receive A conflict';
      await visitA
        .getByText('The saved draft changed. Your unsaved changes are still in the editor.', { exact: true })
        .waitFor({ state: 'visible' });
      const conflict = performance.now();
      const writes = async () =>
        (await stack.sampleKernelRequests()).filter(
          ({ method, url, fixtureRequest }) =>
            !fixtureRequest &&
            method === 'POST' &&
            new URL(url, stack.kernelOrigin).pathname === `/v1/posts/${postId}/revisions`,
        );
      const conflicts = await writes();
      expect(conflicts.map(({ responseStatus }) => responseStatus)).toEqual([200, 412]);
      const ifMatch = JSON.stringify(original.revisionId);
      expect(conflicts.map((request) => request.ifMatch)).toEqual([ifMatch, ifMatch]);
      const keys = conflicts.map(({ idempotencyKey }) => idempotencyKey);
      expect(keys.every(Boolean) && new Set(keys).size === 2).toBe(true);
      const problem = JSON.parse(conflicts[1]?.failure?.body ?? 'null') as { code?: unknown } | null;
      expect(problem?.code).toBe('precondition_failed');

      step = 'compare and undo';
      const reviewStarted = performance.now();
      await visitA.bringToFront();
      const review = visitA.getByRole('region', { name: 'Review revision conflict', exact: true });
      const copyWriting = review.getByText('Copy my writing', { exact: true });
      await copyWriting.waitFor({ state: 'visible' });
      if (!(await copyWriting.evaluate((node) => node.closest('details')?.open))) await copyWriting.click();
      const savedParagraph = review
        .getByRole('region', { name: 'Current saved draft', exact: true })
        .locator('p[data-block-id]');
      const unsavedParagraph = review
        .getByRole('region', { name: 'Your unsaved text', exact: true })
        .locator('p[data-block-id]');
      await Promise.all([savedParagraph, unsavedParagraph].map((text) => text.waitFor({ state: 'visible' })));
      expect(await savedParagraph.innerText()).toBe(originalText + savedSuffix);
      expect(await unsavedParagraph.innerText()).toBe(originalText + workingSuffix);
      expect(await savedParagraph.getAttribute('data-block-id')).toBe(block);
      expect(await unsavedParagraph.getAttribute('data-block-id')).toBe(block);
      const compared = performance.now();
      await signedIn.context.grantPermissions(['clipboard-read', 'clipboard-write'], {
        origin: new URL(stack.web).origin,
      });
      await review.getByRole('button', { name: 'Copy unsaved text', exact: true }).click();
      await review.getByText('Text copied.', { exact: true }).waitFor({ state: 'visible' });
      expect(await visitA.evaluate(() => navigator.clipboard.readText())).toBe(originalText + workingSuffix);
      await review.getByRole('button', { name: 'Cancel', exact: true }).click();
      await review.waitFor({ state: 'hidden' });
      expect(await editor.evaluate((node, original) => node === original, originalEditor)).toBe(true);
      expect(await paragraph(visitA).innerText()).toBe(originalText + workingSuffix);
      await paragraph(visitA).click();
      await visitA.keyboard.press('Control+z');
      expect(await paragraph(visitA).innerText()).toBe(originalText);
      const current = await readNativePost(writer, postId);
      expect(current.revisionId).toBe(saved.revisionId);
      expect(current.sha256).toBe(saved.sha256);
      expect((await writes()).map(({ responseStatus }) => responseStatus)).toEqual([200, 412]);
      console.info(
        'studio-conflict',
        JSON.stringify({
          saveResponseMs: received - start,
          confirmationMs: visible - received,
          readbackMs: released - visible,
          staleWriteToWarningMs: conflict - released,
          reviewBothVersionsMs: compared - reviewStarted,
        }),
      );
      console.info(
        'Studio 07A confirmed native 200 and 412, shared If-Match, stable paragraph and unchanged saved head',
      );
    } finally {
      release.resolve();
      step = 'receive A conflict';
      await visitA.unroute(serverFunction, holdVisitA);
      await signedIn.context.close();
    }
  },
  lifecycle,
);
