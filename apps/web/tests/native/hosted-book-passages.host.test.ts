import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Locator, Page } from 'playwright';
import { hostedBookHref } from '../../src/books/reader/address';
import { SESSION_COOKIE } from '../../src/session/cookies';
import { startAuthStack, type NativeAuthStack } from './auth-stack';
import { createPrepublishedReaderControl, type HostedReaderControl } from './hosted-book-journey-fixture';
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

type SavedPassage = { name: string; blockId: string };

async function checkPassageReport(
  page: Page,
  fixture: HostedReaderControl,
  chapterPath: string,
  stored: SavedPassage[],
  privateSources: string[],
) {
  const library = stack.web + '/en/library/continue?section=bookmarks';
  await page.goto(library, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  const directory = page.locator('#account-bookmarks');
  const report = page.getByRole('dialog', { name: /^Reading report/ });
  const included = 'The return trip takes place at dusk.';
  const omitted = 'Check the tide before sharing this observation.';
  const title = 'Harbor crossings in reverse order';

  async function add(passage: SavedPassage, ordinal: number, comment: string) {
    await directory.getByRole('button', { name: passage.name }).click();
    await directory.getByText(fixture.chapterTitle, { exact: true }).waitFor();
    await directory.getByRole('button', { name: 'Add to report', exact: true }).click();
    const entry = report.locator('[data-entry]').nth(ordinal - 1);
    await entry.getByText(passage.name, { exact: true }).waitFor();
    const include = entry.getByRole('checkbox');
    await include.click();
    await entry.getByRole('textbox').fill(comment);
    return include;
  }

  // Reverse the save order. Both paragraphs contain the same quotation.
  await add(stored[1]!, 1, included);
  await report.getByRole('button', { name: 'Add more' }).click();
  const second = await add(stored[0]!, 2, omitted);
  await second.click();
  await report.getByText(omitted, { exact: true }).waitFor();
  await report.getByRole('button', { name: 'Preview report' }).click();
  await report.getByRole('textbox', { name: 'Memo title' }).fill(title);
  const lines = await report.locator('ol > li > p').allTextContents();
  expect(lines.length).toBe(3);
  expect(lines[0]!.startsWith('1. ') && lines[0]!.endsWith('Visible passage 26 / 40')).toBe(true);
  expect(lines[1] === included).toBe(true);
  expect(lines[2]!.startsWith('2. ') && lines[2]!.endsWith('Visible passage 12 / 40')).toBe(true);
  await report.getByRole('button', { name: 'Save as private memo' }).click();
  await report.getByRole('button', { name: 'Open in Notes' }).click();

  const notes = stack.web + '/en/knowledge';
  const sources = page.getByRole('button', { name: /^Open in Reader · / });
  async function checkMemo() {
    await page.waitForURL(notes);
    await sources.nth(1).waitFor();
    expect(await sources.count()).toBe(2);
    for (const [index, position] of ['26 / 40', '12 / 40'].entries()) {
      await sources
        .nth(index)
        .getByText(String(index + 1), { exact: true })
        .waitFor();
      await sources.nth(index).getByText(position, { exact: true }).waitFor();
    }
    const editor = page.locator('.ProseMirror');
    await editor.getByText(title, { exact: true }).waitFor();
    await editor.getByText(included, { exact: true }).waitFor();
    expect(await editor.getByText(omitted).count()).toBe(0);
  }

  await checkMemo();
  const entry = await page.evaluate(() => history.state.__TSR_key);
  expect(entry).toBeTruthy();
  await sources.first().click();
  await page.waitForFunction((id) => document.activeElement?.getAttribute('data-block-id') === id, stored[1]!.blockId);
  expect(page.url() === stack.web + chapterPath, 'Only the published chapter pins travel to Reader').toBe(true);
  await page.getByRole('button', { name: 'Back to memos', exact: true }).click();
  await checkMemo();
  expect(await page.evaluate(() => history.state.__TSR_key)).toBe(entry);

  // The Reader visit ended the direct return to the unsaved Library draft.
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.waitForURL(library);
  await directory.getByRole('button', { name: stored[1]!.name }).waitFor();
  expect(await directory.getByRole('button', { name: /^Reading report/ }).count()).toBe(0);
  await page.goForward({ waitUntil: 'domcontentloaded' });
  await page.waitForURL(notes);
  const timeline = page.getByRole('button', { name: title });
  await timeline.waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  await timeline.click();
  await checkMemo();

  const owner = { accountId: fixture.memberAccountId };
  const memos = fixture.member.accounts(owner).knowledge.memos;
  const list = await memos.get({ query: { limit: 2 } });
  expect(list.status).toBe(200);
  expect(list.data?.items.length).toBe(1);
  const memoId = list.data!.items[0]!.memoId;
  const saved = await memos({ memoId }).get({ query: {} });
  expect(saved.status).toBe(200);
  const content = saved.data!.body.doc.content!;
  const expected = [title, ...lines];
  expect(content.length).toBe(expected.length);
  expect(content[0]!.type).toBe('heading');
  expect(
    content.every((node, i) => node.content?.length === 1 && node.content[0]!.text === expected[i]),
    'Saved memo matches the reviewed references and included comment in order',
  ).toBe(true);
  const origin = await page.evaluate(
    () => new URL(document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? location.href).origin,
  );
  for (const index of [1, 3]) {
    const link = content[index]!.content![0]!.marks?.[0];
    expect(link?.type === 'link' && link.attrs?.href === origin + chapterPath).toBe(true);
  }
  const privateValues = [omitted, ...privateSources, ...stored.flatMap(({ name, blockId }) => [name, blockId])];
  const body = JSON.stringify(saved.data!.body);
  expect(
    privateValues.some((value) => body.includes(value)),
    'Private source data stayed out of the memo',
  ).toBe(false);
  const alice = fixture.author.accounts({ accountId: fixture.authorAccountId }).knowledge.memos;
  const own = await alice.get({ query: { limit: 1 } });
  expect(own.status).toBe(200);
  expect(own.data?.items.length).toBe(0);
  const crossAccount = await fixture.author.accounts(owner).knowledge.memos({ memoId }).get({ query: {} });
  expect(crossAccount.status).toBe(404);
}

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
    const chapter = {
      view: 'chapter' as const,
      release: exact.publicationRevisionId,
      occurrence: exact.occurrenceId,
      bodyPost: exact.targetPostId,
      bodyRevision: exact.targetRevisionId,
      bodySha256: exact.targetSha256,
    };
    const href = hostedBookHref(exact.catalogueId, 'en', {
      view: 'contents',
      release: exact.publicationRevisionId,
      subject: fixture.subjectId,
    });
    const journey = await auth.signIn('bob', { returnTo: href });
    const page = journey.continueOnPage();
    page.setDefaultTimeout(24_000);
    await page.setViewportSize({ width: 960, height: 1000 });
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await page
      .locator(`[data-occurrence="${exact.occurrenceId}"]`)
      .getByRole('link', { name: `Read chapter · ${fixture.chapterTitle}`, exact: true })
      .click();
    await page.waitForURL((url) => url.searchParams.get('bodyRevision') === chapter.bodyRevision);
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({
      ...chapter,
      subject: fixture.subjectId,
    });
    const article = page.locator('article.book-reading-display');
    const panel = page.locator('[data-slot="reading-position"]');
    const selectedBlock = await article
      .getByText(paragraphs[25]!, { exact: true })
      .evaluate((node) => node.closest('[data-block-id]')?.getAttribute('data-block-id'));
    if (!selectedBlock) throw new Error('The second quotation needs a stable reading block');
    const admittedHref = page.url();
    const places = panel.locator('[data-slot="checkpoint-panel"]');
    const summary = places.locator(':scope > summary');
    const add = places.getByRole('button', { name: 'Add current position', exact: true });
    const source = places.locator('[data-slot="bookmark-source"]');
    const filter = places.getByRole('combobox', { name: 'Filter bookmarks', exact: true });
    await summary.press('Enter');
    await add.click();
    await source.selectOption('device');
    await places.getByRole('textbox', { name: 'Bookmark name' }).fill('Original evening quote');
    await places.getByRole('textbox', { name: 'Quotation (optional)' }).fill(quotation);
    await places.getByRole('button', { name: 'Find matches' }).click();
    const choices = places.getByRole('button', { name: 'Save this occurrence' });
    await choices.nth(1).waitFor();
    expect(await choices.count()).toBe(2);
    await choices.nth(1).click();
    const savedQuotation = places.getByRole('button', { name: 'Original evening quote', exact: true });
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

    const name = places.getByRole('textbox', { name: 'Bookmark name' });
    const save = places.getByRole('button', { name: 'Save this passage' });
    const stored: SavedPassage[] = [];

    async function openAccount() {
      await summary.press('Enter');
      if ((await add.getAttribute('aria-expanded')) !== 'true') await add.click();
      await source.selectOption('account');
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
        const observed = await places.evaluate((element) => ({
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
      // Capture the visible passage before the bookmarks panel expands over the text.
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
      await places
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
      await places.getByRole('button', { name: label, exact: true }).waitFor();
      if (!stored.length) {
        // Filtering changes only the shared list. Each place stays with the source that saved it.
        const rows = places.locator('[data-slot="bookmark-list"]');
        await rows.getByText('This device', { exact: true }).waitFor();
        await rows.getByText('Account', { exact: true }).waitFor();
        await filter.selectOption('account');
        expect(await savedQuotation.count()).toBe(0);
        await filter.selectOption('device');
        await savedQuotation.waitFor();
        expect(await rows.getByRole('button', { name: label, exact: true }).count()).toBe(0);
        await filter.selectOption('all');
      }
      stored.push({ name: label, blockId });
      await summary.press('Enter');
    }
    expect(stored[0]!.blockId).not.toBe(stored[1]!.blockId);
    const owner = await stack.kernel(path, {}, 'bob');
    const other = await stack.kernel(path, {}, 'alice');
    expect(owner.status).toBe(200);
    const bookmarks = (await owner.json()) as { state: string; rows: { id: string }[] };
    expect(bookmarks).toMatchObject({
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
      await summary.press('Enter');
      await places.getByRole('button', { name: entry.name, exact: true }).click();
      await page.waitForFunction(
        (blockId) => document.activeElement?.getAttribute('data-block-id') === blockId,
        entry.blockId,
      );
      expect(new URL(page.url()).searchParams.get('bodyRevision')).toBe(exact.targetRevisionId);
    }
    await checkPassageReport(page, fixture, hostedBookHref(exact.catalogueId, 'en', chapter), stored, [
      quotation,
      ...bookmarks.rows.map(({ id }) => id),
    ]);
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

      const device = page.locator('[data-slot="checkpoint-panel"]');
      const summary = device.locator(':scope > summary');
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

      await tap(summary);
      await tap(device.getByRole('button', { name: 'Add current position', exact: true }));
      await device.locator('[data-slot="bookmark-source"]').selectOption('device');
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
        .locator('[data-slot="chapter-footer"] [data-slot="chapter-steps"]')
        .getByRole('link', { name: /^Next chapter\b/ });
      await enter(nextLink);
      await page.waitForURL((url) => url.searchParams.get('occurrence') === next.occurrenceId);
      await article.getByText(nextBody, { exact: true }).waitFor();
      expect(new URL(page.url()).searchParams.get('bodyRevision')).toBe(next.post.revisionId);
      expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('');

      await enter(summary);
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
