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
  'the Web reader downloads, reopens offline and removes exactly one explicitly offered CC0 chapter',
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
        ({ href }) => {
          let stored: unknown;
          const observe = (
            globalThis as unknown as {
              observeOfflineChapterBridge: (input: string, operation: string) => Promise<void>;
            }
          ).observeOfflineChapterBridge;
          const bridge = {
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
        { href: fixture.href },
      );

      const page = await context.newPage();
      page.setDefaultTimeout(30_000);
      const response = await page.goto(new URL(fixture.href, stack.web).href, { waitUntil: 'domcontentloaded' });
      expect(response?.ok()).toBe(true);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      const body = page.locator('article.book-reading-display').getByText(fixture.chapterText, { exact: true });
      await body.waitFor({ state: 'visible' });
      expect(await page.locator('[data-slot="downloaded-book-chapter"]').count()).toBe(0);
      expect(bridgeCalls).toEqual([]);
      await page.getByRole('button', { name: 'Download chapter', exact: true }).click();
      await page.getByText('Chapter downloaded on this device.', { exact: true }).waitFor();

      const reader = page.locator('[data-slot="hosted-book-reader"]');
      await reader.getByRole('button', { name: 'Contents', exact: true }).first().click();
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
      await chapter.click();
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

      expect(await downloaded.getByRole('button', { name: 'Contents', exact: true }).count()).toBe(0);
      await downloaded.getByRole('button', { name: 'Remove download' }).click();
      await page.getByText('This chapter is not downloaded on this device.', { exact: true }).waitFor();
      await body.waitFor({ state: 'detached' });
      expect(bridgeCalls).toEqual([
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
  },
);
