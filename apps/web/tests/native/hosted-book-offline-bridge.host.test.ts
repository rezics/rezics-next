import { expect } from 'bun:test';
import { createHostedBookOfflineFixture } from './hosted-book-offline-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { launchPrivateBrowser, type PrivateBrowser } from './private-browser.ts';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('hosted Book offline bridge');
let stack: NativeWebStack;
let browser: PrivateBrowser;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack({ bundledClient: true, localShowcaseBoardCreation: true });
  browser = await launchPrivateBrowser([stack.web]);
});
nativeAfterAll(lifecycle, 180_000);

nativeTest(
  'the Web reader lists, reopens and removes an explicitly downloaded CC0 chapter',
  240_000,
  async () => {
    const fixture = await createHostedBookOfflineFixture(stack);
    await stack.restartWeb({
      publicOrigin: 'https://rezics.example.test',
      nativeOfflineBookOffer: { href: fixture.href, authorId: fixture.authorId },
    });
    const context = await browser.browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en' });
    try {
      // Keep real Website admission, fixture bytes and rendering. Only device storage and connectivity are controlled.
      const bridgeCalls: { input: string; operation: string }[] = [];
      await context.exposeFunction('observeOfflineChapterBridge', (input: string, operation: string) => {
        bridgeCalls.push({ input, operation });
      });
      await context.addInitScript(
        ({ href, publicationTitle, chapterTitle }) => {
          let stored: unknown;
          const observe = (
            globalThis as unknown as {
              observeOfflineChapterBridge: (input: string, operation: string) => Promise<void>;
            }
          ).observeOfflineChapterBridge;
          const bridge = {
            async listExactChapters() {
              await observe('', 'list');
              return { chapters: stored ? [{ href, publicationTitle, chapterTitle }] : [] };
            },
            async storeExactChapter(input: { href: string; manifest: unknown }) {
              if (input.href !== href) throw new Error('Unexpected fixture chapter');
              await observe(input.href, 'store');
              stored = input.manifest;
            },
            async readExactChapter(input: { href: string }) {
              if (navigator.onLine) return { state: 'online' };
              await observe(input.href, 'read');
              return { state: 'offline', ...(input.href === href && stored ? { manifest: stored } : {}) };
            },
            async removeExactChapter(input: { href: string }) {
              if (input.href !== href) throw new Error('Unexpected fixture chapter');
              await observe(input.href, 'remove');
              stored = undefined;
            },
          };
          Object.defineProperty(window, 'Capacitor', {
            value: { isNativePlatform: () => true, Plugins: { RezicsOfflineBook: bridge } },
            configurable: true,
          });
        },
        {
          href: fixture.href,
          publicationTitle: fixture.manifest.publicationTitle,
          chapterTitle: fixture.chapterTitle,
        },
      );

      const page = await context.newPage();
      page.setDefaultTimeout(30_000);
      const response = await page.goto(new URL(fixture.href, stack.web).href, { waitUntil: 'domcontentloaded' });
      expect(response?.ok()).toBe(true);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      const body = page.locator('article.book-reading-display').getByText(fixture.chapterText, { exact: true });
      await body.waitFor({ state: 'visible' });
      expect(await page.locator('[data-slot="downloaded-book-chapter"]').count()).toBe(0);
      expect(bridgeCalls.filter(({ operation }) => operation !== 'list')).toEqual([]);
      const library = page.locator('[data-slot="downloaded-chapters"]');
      const summary = library.locator('summary', { hasText: 'Downloaded chapters' });
      const empty = library.getByText('No chapters downloaded on this device.', { exact: true });
      const openLibrary = async () => {
        await summary.waitFor({ state: 'visible' });
        if ((await library.getAttribute('open')) === null) await summary.click();
      };
      await page.locator('[data-slot="chapter-tools"] > summary').click();
      await openLibrary();
      await empty.waitFor();
      await page.getByRole('button', { name: 'Download chapter', exact: true }).click();
      await page.getByText('Chapter downloaded on this device.', { exact: true }).waitFor();
      await library.getByText(fixture.manifest.publicationTitle, { exact: true }).waitFor();
      const localChapter = library.getByRole('link', { name: fixture.chapterTitle })
        .filter({ hasText: fixture.manifest.publicationTitle });
      expect(await localChapter.getAttribute('href')).toBe(fixture.href);

      const reader = page.locator('[data-slot="hosted-book-reader"]');
      await reader.getByRole('link', { name: 'Contents', exact: true }).click();
      const chapter = page
        .locator(`li[data-occurrence="${fixture.manifest.resolution.occurrence.occurrenceId}"]`)
        .locator('a[href*="view=chapter"]')
        .filter({ hasText: fixture.chapterTitle });
      await chapter.waitFor({ state: 'visible' });
      await body.waitFor({ state: 'detached' });

      await stack.syncKernelRequests();
      const onlineHostedReads = stack
        .kernelRequests()
        .filter((request) => !request.fixtureRequest && request.url.includes('/hostedCatalogues/')).length;

      await context.setOffline(true);
      expect(await page.evaluate(() => navigator.onLine)).toBe(false);
      await openLibrary();
      await localChapter.click();
      const downloaded = page.locator('[data-slot="downloaded-book-chapter"]');
      await downloaded.getByRole('heading', { name: fixture.chapterTitle, exact: true }).waitFor();
      await downloaded
        .locator('article.book-reading-display')
        .getByText(fixture.chapterText, { exact: true })
        .waitFor();
      const url = new URL(page.url());
      const expected = new URL(fixture.href, stack.web);
      expect(url.pathname).toBe(expected.pathname);
      for (const [key, value] of expected.searchParams) expect(url.searchParams.get(key)).toBe(value);

      expect(await downloaded.locator('[data-slot="chapter-footer"] :is(a,button), [data-slot="chapter-steps"]').count()).toBe(0);
      await openLibrary();
      await localChapter.waitFor();
      expect(await localChapter.getAttribute('aria-current')).toBe('page');
      expect(await localChapter.getAttribute('href')).toBe(fixture.href);
      await library.getByRole('button', { name: 'More actions' }).click();
      const actions = page.getByRole('dialog', { name: 'More actions' });
      const remove = actions.getByRole('button', { name: 'Remove download', exact: true });
      await remove.click();
      const review = actions.getByRole('group', { name: fixture.chapterTitle });
      await review.getByText(/for everyone using this site/).waitFor();
      await review.getByRole('button', { name: 'Cancel' }).press('Escape');
      expect(await remove.evaluate((element) => element === document.activeElement)).toBe(true);
      expect(bridgeCalls.some(({ operation }) => operation === 'remove')).toBe(false);
      await remove.click();
      await review.getByRole('button', { name: 'Remove download' }).click();
      await empty.waitFor();
      await page.getByText('This chapter is not downloaded on this device.', { exact: true }).waitFor();
      await body.waitFor({ state: 'detached' });
      expect(bridgeCalls.filter(({ operation }) => operation === 'list').length).toBeGreaterThanOrEqual(3);
      expect(bridgeCalls.filter(({ operation }) => operation !== 'list')).toEqual([
        { input: fixture.href, operation: 'store' },
        { input: fixture.href, operation: 'read' },
        { input: fixture.href, operation: 'remove' },
      ]);
      await stack.syncKernelRequests();
      expect(
        stack
          .kernelRequests()
          .filter((request) => !request.fixtureRequest && request.url.includes('/hostedCatalogues/')).length,
      ).toBe(onlineHostedReads);
    } finally {
      await context.close();
    }

    const browserOnly = await browser.browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en' });
    try {
      const page = await browserOnly.newPage();
      const response = await page.goto(new URL(fixture.href, stack.web).href, { waitUntil: 'domcontentloaded' });
      expect(response?.ok()).toBe(true);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      await page.locator('article.book-reading-display').getByText(fixture.chapterText, { exact: true }).waitFor();
      expect(await page.locator('[data-slot="downloaded-chapters"]').count()).toBe(0);
    } finally {
      await browserOnly.close();
    }
  },
);
