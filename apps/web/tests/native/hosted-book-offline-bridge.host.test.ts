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
  'the warmed Web reader reopens exactly one authorized CC0 chapter through the disconnected native bridge',
  180_000,
  async () => {
    const fixture = await createHostedBookOfflineFixture(stack);
    const context = await browser.browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en' });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(30_000);
      const response = await page.goto(new URL(fixture.href, stack.web).href, { waitUntil: 'domcontentloaded' });
      expect(response?.ok()).toBe(true);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      const body = page.locator('article.book-reading-display').getByText(fixture.chapterText, { exact: true });
      await body.waitFor({ state: 'visible' });
      expect(await page.locator('[data-slot="downloaded-book-chapter"]').count()).toBe(0);

      const reader = page.locator('[data-slot="hosted-book-reader"]');
      await reader.getByRole('button', { name: 'Contents', exact: true }).first().click();
      const chapter = page
        .locator(`li[data-occurrence="${fixture.manifest.resolution.occurrence.occurrenceId}"]`)
        .locator('a[href*="view=chapter"]')
        .filter({ hasText: fixture.chapterTitle });
      await chapter.waitFor({ state: 'visible' });
      await body.waitFor({ state: 'detached' });

      // Emulate only native storage and the app bridge. Publication bytes and the mounted route remain real.
      const bridgeCalls: { input: string; operation: string }[] = [];
      await page.exposeFunction('observeOfflineChapterBridge', (input: string, operation: string) => {
        bridgeCalls.push({ input, operation });
      });
      await page.evaluate(
        ({ href, manifest }) => {
          let stored = true;
          const observe = (
            globalThis as unknown as {
              observeOfflineChapterBridge: (input: string, operation: string) => Promise<void>;
            }
          ).observeOfflineChapterBridge;
          const bridge = {
            async readExactChapter(input: { href: string }) {
              await observe(input.href, 'read');
              if (navigator.onLine) return { state: 'online' };
              return input.href === href && stored ? { state: 'offline', manifest } : { state: 'offline' };
            },
            async removeExactChapter(input: { href: string }) {
              await observe(input.href, 'remove');
              if (input.href !== href) throw new Error('Unexpected fixture chapter');
              stored = false;
            },
          };
          Object.defineProperty(window, 'Capacitor', {
            value: { isNativePlatform: () => true, Plugins: { RezicsOfflineBook: bridge } },
            configurable: true,
          });
        },
        { href: fixture.href, manifest: fixture.manifest },
      );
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
