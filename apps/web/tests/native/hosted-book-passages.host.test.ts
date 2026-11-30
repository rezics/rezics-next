import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { hostedBookHref } from '../../src/books/reader/address';
import { startAuthStack, type NativeAuthStack } from './auth-stack';
import { createPrepublishedReaderControl } from './hosted-book-journey-fixture';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack';

const lifecycle = new NativeTestLifecycle('hosted Book passage bookmarks');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack({ bundledClient: true, localShowcaseBoardCreation: true });
  for (const group of ['personal_library', 'reading_progress']) {
    const result = await stack.kernel(
      `/v1/platform/exposure/${group}:open`,
      { method: 'POST', headers: { 'idempotency-key': JSON.stringify(randomUUID()) } },
      'governor',
    );
    expect(result.status).toBe(200);
  }
  auth = await startAuthStack(stack);
});
nativeAfterAll(lifecycle, 180_000);

nativeTest(
  'signed-in Book reader reopens two account passages and a deliberately selected device quotation',
  240_000,
  async () => {
    const quotation = 'The ferry came back after dusk.';
    const paragraphs = Array.from({ length: 40 }, (_, index) => {
      const passage = `Harbor marker ${index + 1}. The keeper checked the tide and went back to the crossing.`;
      return index === 11 || index === 25 ? `${passage} ${quotation}` : passage;
    });
    const fixture = await createPrepublishedReaderControl(stack, paragraphs.join('\n'));
    const exact = {
      catalogueId: fixture.catalogueId,
      publicationRevisionId: fixture.publicationRevisionId,
      occurrenceId: fixture.occurrenceId,
      targetPostId: fixture.chapter.postId,
      targetRevisionId: fixture.chapter.revisionId,
      targetSha256: fixture.chapter.sha256,
    };
    const href = hostedBookHref(exact.catalogueId, 'en', {
      view: 'chapter',
      release: exact.publicationRevisionId,
      occurrence: exact.occurrenceId,
      bodyPost: exact.targetPostId,
      bodyRevision: exact.targetRevisionId,
      bodySha256: exact.targetSha256,
      subject: fixture.subjectId,
    });
    const journey = await auth.signIn('bob', { returnTo: href });
    const page = journey.continueOnPage();
    page.setDefaultTimeout(24_000);
    await page.setViewportSize({ width: 960, height: 1000 });
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    const article = page.locator('article.book-reading-display');
    const panel = page.locator('[data-slot="reading-position"]');
    const selectedBlock = await article
      .getByText(paragraphs[25]!, { exact: true })
      .evaluate((node) => node.closest('[data-block-id]')?.getAttribute('data-block-id'));
    if (!selectedBlock) throw new Error('The second quotation needs a stable reading block');
    const admittedHref = page.url();
    const deviceSummary = panel.locator('summary').filter({ hasText: /^Saved on this device\.$/ });
    const device = deviceSummary.locator('xpath=..');
    await deviceSummary.click();
    await device.getByRole('textbox', { name: 'Bookmark name' }).fill('Original evening quote');
    await device.getByRole('textbox', { name: 'Quotation (optional)' }).fill(quotation);
    await device.getByRole('button', { name: 'Find matches' }).click();
    const choices = device.getByRole('button', { name: 'Save this occurrence' });
    await choices.nth(1).waitFor();
    expect(await choices.count()).toBe(2);
    await choices.nth(1).click();
    const savedQuotation = device.getByRole('button', { name: 'Original evening quote', exact: true });
    await savedQuotation.waitFor();
    await page.evaluate(() => document.getSelection()?.removeAllRanges());
    await savedQuotation.click();
    await page.waitForFunction(
      ({ blockId, text }) => {
        const selection = document.getSelection();
        return (
          selection?.toString() === text &&
          selection.anchorNode?.parentElement?.closest('[data-block-id]')?.getAttribute('data-block-id') === blockId
        );
      },
      { blockId: selectedBlock, text: quotation },
    );
    expect(page.url()).toBe(admittedHref);
    console.info('hosted Book passages: selected device quotation reopened the second rendered occurrence');

    const query = new URLSearchParams({
      catalogueId: exact.catalogueId,
      publicationRevisionId: exact.publicationRevisionId,
    });
    const path = `/v1/libraryPassageBookmarks?${query}`;
    const initial = await stack.kernel(path, {}, 'bob');
    expect(initial.status, 'Installed Library list for the signed-in fixture member').toBe(200);
    expect(await initial.json()).toEqual({ state: 'ready', rows: [] });

    const summary = panel.locator('summary').filter({ hasText: /^Passage bookmarks$/ });
    const account = summary.locator('xpath=..');
    const name = account.getByRole('textbox', { name: 'Bookmark name' });
    const save = account.getByRole('button', { name: 'Save current passage' });
    const stored: { name: string; blockId: string }[] = [];

    async function openAccount() {
      if (!(await account.evaluate((details) => (details as HTMLDetailsElement).open))) await summary.click();
      try {
        await name.waitFor({ timeout: 12_000 });
      } catch (cause) {
        await stack.syncKernelRequests();
        const mounted = stack
          .kernelRequests()
          .filter(({ fixtureRequest, url }) => !fixtureRequest && url.startsWith('/v1/libraryPassageBookmarks?'))
          .slice(-3)
          .map(({ responseStatus, access }) => ({
            status: responseStatus,
            authenticated: access?.authenticated,
            authorized: access?.authorized,
          }));
        const observed = await account.evaluate((element) => ({
          open: (element as HTMLDetailsElement).open,
          busy: element.querySelector('[aria-busy]')?.getAttribute('aria-busy'),
          status: element.querySelector('[role="status"]')?.textContent?.trim() ?? null,
        }));
        throw new Error(`Mounted account passage list unavailable: ${JSON.stringify({ mounted, observed })}`, {
          cause,
        });
      }
    }

    await openAccount();
    for (const { index, label } of [
      { index: 11, label: 'At the marker' },
      { index: 25, label: 'Beyond the crossing' },
    ]) {
      const passage = article.getByText(paragraphs[index]!, { exact: true });
      const blockId = await passage.evaluate((node) => node.closest('[data-block-id]')?.getAttribute('data-block-id'));
      if (!blockId) throw new Error('The authored passage needs a stable reading block');
      await name.fill(label);
      await passage.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await passage.evaluate((element) => {
        const frame = document.querySelector('[data-slot="reading-position"]')!;
        window.scrollBy({
          top: element.getBoundingClientRect().top - frame.getBoundingClientRect().bottom - 12,
          behavior: 'instant',
        });
      });
      expect(
        await passage.evaluate((element) => {
          const frame = document.querySelector('[data-slot="reading-position"]')!;
          const edge = frame.getBoundingClientRect().bottom + 16;
          const { top, bottom } = element.getBoundingClientRect();
          return top <= edge && bottom > edge;
        }),
      ).toBe(true);
      expect(
        await save.evaluate((button) => {
          const box = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }),
      ).toBe(true);
      await save.click();
      await account.getByRole('button', { name: label, exact: true }).waitFor();
      stored.push({ name: label, blockId });
    }
    expect(stored[0]!.blockId).not.toBe(stored[1]!.blockId);
    const owner = await stack.kernel(path, {}, 'bob');
    const other = await stack.kernel(path, {}, 'alice');
    expect(owner.status).toBe(200);
    expect(await owner.json()).toMatchObject({
      state: 'ready',
      rows: expect.arrayContaining(
        stored.map(({ name: entryName, blockId }) =>
          expect.objectContaining({
            name: entryName,
            address: expect.objectContaining({ ...exact, documentPosition: { blockId, offset: 0 } }),
          }),
        ),
      ),
    });
    expect(other.status).toBe(200);
    expect(await other.json()).toEqual({ state: 'ready', rows: [] });

    for (const entry of stored) {
      await account.getByRole('button', { name: entry.name, exact: true }).click();
      await page.waitForFunction(
        (blockId) => document.activeElement?.getAttribute('data-block-id') === blockId,
        entry.blockId,
      );
      expect(new URL(page.url()).searchParams.get('bodyRevision')).toBe(exact.targetRevisionId);
    }
  },
);
