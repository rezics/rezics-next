import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Locator } from 'playwright';
import { hostedBookHref } from '../../src/books/reader/address';
import { SESSION_COOKIE } from '../../src/session/cookies';
import { startAuthStack, type NativeAuthStack } from './auth-stack';
import { createPrepublishedReaderControl } from './hosted-book-journey-fixture';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle';
import { startNativeBookStack } from './book-stack.ts';
import { bundledWebFixtureTimeoutMs, type NativeWebStack } from './stack';

const lifecycle = new NativeTestLifecycle('hosted Book passage bookmarks');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeBookStack({ bundledClient: true, localShowcaseBoardCreation: true });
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
    const tools = panel.locator('[data-slot="chapter-tools"] > summary');
    const device = panel
      .locator('details[data-bookmarks]')
      .filter({ has: page.getByText('Device bookmarks', { exact: true }) });
    await tools.click();
    await device.locator('summary').first().click();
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

    const account = panel
      .locator('details[data-bookmarks]')
      .filter({ has: page.getByText('Account bookmarks', { exact: true }) });
    const summary = account.locator('summary').first();
    const name = account.getByRole('textbox', { name: 'Bookmark name' });
    const save = account.getByRole('button', { name: 'Save current passage' });
    const stored: { name: string; blockId: string }[] = [];

    async function openAccount() {
      if (!(await tools.evaluate((element) => element.parentElement?.hasAttribute('open')))) await tools.click();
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

    for (const { index, label } of [
      { index: 11, label: 'At the marker' },
      { index: 25, label: 'Beyond the crossing' },
    ]) {
      const passage = article.getByText(paragraphs[index]!, { exact: true });
      const blockId = await passage.evaluate((node) => node.closest('[data-block-id]')?.getAttribute('data-block-id'));
      if (!blockId) throw new Error('The authored passage needs a stable reading block');
      // Tools captures the visible passage before expanding over the text.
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
      await openAccount();
      await account
        .locator('[data-slot="bookmark-passage"]')
        .filter({ hasText: 'Harbor marker ' + (index + 1) + '.' })
        .waitFor();
      await name.fill(label);
      expect(
        await save.evaluate((button) => {
          const box = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }),
      ).toBe(true);
      await save.click();
      await account.getByRole('button', { name: label, exact: true }).waitFor();
      await tools.click();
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
      await openAccount();
      await account.getByRole('button', { name: entry.name, exact: true }).click();
      await page.waitForFunction(
        (blockId) => document.activeElement?.getAttribute('data-block-id') === blockId,
        entry.blockId,
      );
      expect(new URL(page.url()).searchParams.get('bodyRevision')).toBe(exact.targetRevisionId);
    }
  },
);

nativeTest(
  'CI-READ-01 exact device quote returns across chapters at the second offset in one paragraph',
  180_000,
  async () => {
    const quotation = 'The ferry came back after dusk.';
    const paragraph = `The keeper wrote: ${quotation} On the next line she repeated: ${quotation} The tide was still low.`;
    const secondOffset = paragraph.lastIndexOf(quotation);
    const nextTitle = 'The morning tide';
    const nextBody = 'The first morning boat carried an empty lantern back across the harbor.';
    const fixture = await createPrepublishedReaderControl(
      stack,
      Array.from({ length: 18 }, (_, index) =>
        index === 11 ? paragraph : `Harbor entry ${index + 1}. The keeper watched the boats cross by the breakwater.`,
      ).join('\n'),
      {
        publicationTitle: 'Two chapters at the ferry',
        chapterTitle: 'The evening notes',
        nextChapter: { title: nextTitle, body: nextBody },
      },
    );
    const next = fixture.nextChapter;
    if (!next) throw new Error('The quotation witness requires two published chapters');
    const exact = {
      view: 'chapter' as const,
      subject: fixture.subjectId,
      release: fixture.publicationRevisionId,
      occurrence: fixture.occurrenceId,
      bodyPost: fixture.chapter.postId,
      bodyRevision: fixture.chapter.revisionId,
      bodySha256: fixture.chapter.sha256,
    };
    const href = hostedBookHref(fixture.catalogueId, 'en', exact);
    const target = new URL(href, stack.web);
    const browser = (await auth.context('bob')).browser();
    if (!browser) throw new Error('The native Auth fixture needs its Chromium browser');
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: 'en',
      reducedMotion: 'reduce',
      ignoreHTTPSErrors: new URL(auth.origin).hostname === 'auth.native.rezics.com',
    });
    try {
      // The mobile Reader hides the shell account button. Check its own signed-in arrival instead.
      const journey = await auth.signIn('bob', { context: phone, returnTo: href, sessionOnly: true });
      expect((await journey.response()).status()).toBe(200);
      const page = journey.continueOnPage();
      page.setDefaultTimeout(24_000);
      await page.waitForURL(target.href, { waitUntil: 'domcontentloaded' });
      expect(
        (await phone.cookies(target.href)).some(
          ({ name, secure, httpOnly, value }) => name === SESSION_COOKIE && secure && httpOnly && value.length > 0,
        ),
        'The phone received an HttpOnly, Secure website session for the exact Reader address',
      ).toBe(true);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      expect(await page.evaluate(() => navigator.maxTouchPoints)).toBeGreaterThan(0);
      const article = page.locator('article.book-reading-display');
      const original = article.getByText(paragraph, { exact: true });
      await original.waitFor();
      console.info('CI-READ-01 signed-in phone opened the exact hydrated chapter');
      const blockId = await original.evaluate((node) =>
        node.closest('p[data-block-id]')?.getAttribute('data-block-id'),
      );
      if (!blockId) throw new Error('The two quotation occurrences need the same stable paragraph');

      const device = page
        .locator('details[data-bookmarks]')
        .filter({ has: page.getByText('Device bookmarks', { exact: true }) });
      const summary = device.locator('summary').first();
      const bookmark = 'Second evening quote';
      const saved = device.getByRole('button', { name: bookmark, exact: true });
      const clearSelection = () => page.evaluate(() => document.getSelection()?.removeAllRanges());
      const tap = async (control: Locator) => {
        await control.scrollIntoViewIfNeeded();
        await page.evaluate(
          () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
        );
        await control.tap();
      };
      const enter = async (control: Locator) => {
        await control.focus();
        expect(await control.evaluate((element) => document.activeElement === element)).toBe(true);
        await control.press('Enter');
      };
      const expectExactRange = async (stage: string) => {
        try {
          await page.waitForFunction(
            ({ id, text, start }) => {
              const paragraph = document.activeElement;
              if (!(paragraph instanceof HTMLParagraphElement) || paragraph.getAttribute('data-block-id') !== id)
                return false;
              const selection = document.getSelection();
              if (!selection?.rangeCount || selection.isCollapsed || selection.toString() !== text) return false;
              const range = selection.getRangeAt(0);
              if (!paragraph.contains(range.startContainer) || !paragraph.contains(range.endContainer)) return false;
              const rect = range.getBoundingClientRect();
              if (!rect.height || rect.bottom <= 0 || rect.top >= window.innerHeight) return false;
              const prefix = range.cloneRange();
              prefix.selectNodeContents(paragraph);
              prefix.setEnd(range.startContainer, range.startOffset);
              if (prefix.toString().length !== start) return false;
              prefix.setEnd(range.endContainer, range.endOffset);
              return prefix.toString().length === start + text.length;
            },
            { id: blockId, text: quotation, start: secondOffset },
            { timeout: 8_000 },
          );
        } catch (error) {
          throw new Error(`CI-READ-01 ${stage} did not focus and select the exact second quotation range`, {
            cause: error,
          });
        }
      };

      const tools = page.locator('[data-slot="chapter-tools"] > summary');
      await tap(tools);
      await tap(summary);
      await device.getByRole('textbox', { name: 'Bookmark name' }).fill(bookmark);
      await device.getByRole('textbox', { name: 'Quotation (optional)' }).fill(quotation);
      await tap(device.getByRole('button', { name: 'Find matches', exact: true }));
      const candidates = device.getByRole('listitem').filter({
        has: page.getByRole('button', { name: 'Save this occurrence', exact: true }),
      });
      await candidates.nth(1).waitFor();
      expect(await candidates.count()).toBe(2);
      expect(await candidates.nth(1).textContent()).toContain('On the next line she repeated:');
      await tap(candidates.nth(1).getByRole('button', { name: 'Save this occurrence', exact: true }));
      await saved.waitFor();
      await clearSelection();
      await tap(saved);
      await expectExactRange('same-chapter touch reopen');
      console.info('CI-READ-01 same-paragraph second range and focus verified by touch');

      const nextLink = page
        .getByRole('navigation', { name: 'Chapter navigation', exact: true })
        .getByRole('link', { name: /^Next chapter\b/ });
      await enter(nextLink);
      await page.waitForURL((url) => url.searchParams.get('occurrence') === next.occurrenceId);
      await article.getByText(nextBody, { exact: true }).waitFor();
      expect(new URL(page.url()).searchParams.get('bodyRevision')).toBe(next.post.revisionId);
      expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('');

      await enter(tools);
      if (!(await device.evaluate((element) => (element as HTMLDetailsElement).open))) await enter(summary);
      await saved.waitFor();
      await enter(saved);
      await page.waitForURL((url) => url.searchParams.get('occurrence') === fixture.occurrenceId);
      await original.waitFor();
      await expectExactRange('cross-chapter keyboard reopen');
      const returned = new URL(page.url());
      expect(returned.pathname).toBe(target.pathname);
      for (const [name, value] of Object.entries(exact)) expect(returned.searchParams.get(name)).toBe(value);
      expect(returned.href).not.toContain(blockId);
      expect(returned.href).not.toContain(encodeURIComponent(quotation));
      await stack.syncKernelRequests();
      const nativeBodies = stack.kernelRequests().flatMap(({ fixtureRequest, url, responseStatus }) => {
        const address = new URL(url, stack.kernelOrigin);
        return !fixtureRequest &&
          responseStatus === 200 &&
          address.pathname.startsWith(`/v1/hostedCatalogues/${fixture.catalogueId}/occurrences/`) &&
          address.pathname.endsWith('/body') &&
          address.searchParams.get('revisionId') === exact.release
          ? [address.searchParams.get('targetSha256')]
          : [];
      });
      expect(nativeBodies).toContain(exact.bodySha256);
      expect(nativeBodies).toContain(next.post.sha256);
      console.info('CI-READ-01 exact original chapter and second range returned by keyboard');
    } finally {
      await phone.close();
    }
  },
);
