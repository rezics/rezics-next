import { expect } from 'bun:test';
import { fromMarkdown } from '@rezics/document';
import type { Locator, Page } from 'playwright';
import { hostedBookHref } from '../../src/books/reader/address';
import { createPrepublishedReaderControl } from './hosted-book-journey-fixture';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle';
import { launchPrivateBrowser, type PrivateBrowser } from './private-browser';
import { bundledWebFixtureTimeoutMs, startNativeWebStack, type NativeWebStack } from './stack';

const lifecycle = new NativeTestLifecycle('hosted Book mobile tools');
let stack: NativeWebStack;
let browser: PrivateBrowser;

nativeBeforeAll(lifecycle, bundledWebFixtureTimeoutMs + 120_000, async () => {
  stack = await startNativeWebStack({ bundledClient: true, localShowcaseBoardCreation: true });
  browser = await launchPrivateBrowser([stack.web]);
});
nativeAfterAll(lifecycle, 180_000);

async function middle(target: Locator) {
  const point = await target.evaluate((element) => {
    const initial = element.getBoundingClientRect();
    window.scrollBy({ top: initial.top + initial.height / 2 - innerHeight / 2, behavior: 'instant' });
    const rect = element.getBoundingClientRect();
    const left = Math.max(rect.left + 1, innerWidth / 4 + 1);
    const right = Math.min(rect.right - 1, (innerWidth * 3) / 4 - 1);
    const x = Math.round((left + right) / 2);
    const y = Math.round(rect.top + rect.height / 2);
    if (
      left > right ||
      y < innerHeight / 4 ||
      y > (innerHeight * 3) / 4 ||
      !element.contains(document.elementFromPoint(x, y))
    )
      throw new Error('The native touch target could not be centered in the visible reader');
    return { x, y };
  });
  return point;
}

async function expectToolbar(page: Page, expected: 'visible' | 'hidden') {
  await page.waitForFunction((state) => {
    const reader = document.querySelector('[data-slot="hosted-book-reader"]');
    const tools = reader?.querySelector('.reading-navigation');
    const top = reader?.querySelector('[data-slot="reading-position"]');
    return (
      reader?.getAttribute('data-mobile-tools') === state &&
      !!top &&
      getComputedStyle(top).opacity === (state === 'visible' ? '1' : '0') &&
      !!tools &&
      getComputedStyle(tools).opacity === (state === 'visible' ? '1' : '0') &&
      getComputedStyle(top).position === 'fixed'
    );
  }, expected);
}

nativeTest(
  'mobile hosted reader touches hide and reveal its existing toolbar without swallowing document gestures',
  240_000,
  async () => {
    const prose = Array.from(
      { length: 32 },
      (_, index) => `Lantern passage ${index + 1}. The harbor wind carried the small boats past the breakwater.`,
    );
    const body = fromMarkdown(
      [
        ...prose.slice(0, 12),
        'The harbor note appears here[^Source-1] beside the lantern.',
        'The next tide conceals >!an empty ferry!< until the reader opens it.',
        ...prose.slice(12),
        '[^Source-1]: This is a note in the original chapter.',
      ].join('\n\n'),
      'text',
    );
    const chapter = await createPrepublishedReaderControl(stack, body, { publicationTitle: 'Mobile reading controls' });
    const href = hostedBookHref(chapter.catalogueId, 'en', {
      view: 'chapter',
      release: chapter.publicationRevisionId,
      occurrence: chapter.occurrenceId,
      bodyPost: chapter.chapter.postId,
      bodyRevision: chapter.chapter.revisionId,
      bodySha256: chapter.chapter.sha256,
    });
    const context = await browser.browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'en',
      isMobile: true,
      hasTouch: true,
    });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(24_000);
      const response = await page.goto(new URL(href, stack.web).href, { waitUntil: 'domcontentloaded' });
      expect(response?.ok()).toBe(true);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
      const article = page.locator('article.book-reading-display');
      const passage = article.getByText(prose[8]!, { exact: true });
      await passage.waitFor({ state: 'visible' });
      expect(
        await passage.evaluate((element) =>
          element.closest('[tabindex]')?.matches('[data-slot="post-reading-body"][tabindex="-1"]'),
        ),
      ).toBe(true);
      await expectToolbar(page, 'hidden');
      const first = article.getByText(prose[0]!, { exact: true });
      expect(await first.evaluate((node) => {
        const top = document.querySelector('[data-slot="reading-position"]')!.getBoundingClientRect();
        const bottom = document.querySelector('[data-slot="chapter-footer"]')!.getBoundingClientRect();
        const text = node.getBoundingClientRect();
        return text.top >= top.bottom && text.bottom <= Math.min(bottom.top, innerHeight);
      })).toBe(true);

      let point = await middle(passage);
      await expectToolbar(page, 'hidden');
      const baseline = await page.evaluate(() => scrollY);
      await page.touchscreen.tap(point.x, point.y);
      await expectToolbar(page, 'visible');
      await page.touchscreen.tap(point.x, point.y);
      await expectToolbar(page, 'hidden');
      expect(await page.evaluate(() => scrollY)).toBe(baseline);
      const keyboardTools = page.locator('[data-slot="chapter-tools"] > summary');
      await keyboardTools.focus();
      await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-slot="reading-position"]')!).opacity === '1');
      await keyboardTools.blur();
      await expectToolbar(page, 'hidden');

      const reference = article.getByRole('link', { name: 'Go to footnote Source-1' });
      const referenceHash = await reference.getAttribute('href');
      expect(referenceHash?.startsWith('#')).toBe(true);
      point = await middle(reference);
      await page.touchscreen.tap(point.x, point.y);
      await page.waitForFunction((target) => document.activeElement?.id === target, referenceHash?.slice(1));
      await article.getByRole('button', { name: 'Return to reference' }).waitFor({ state: 'visible' });
      await expectToolbar(page, 'hidden');

      const spoiler = article.getByRole('button', { name: 'Reveal spoiler' }).first();
      point = await middle(spoiler);
      await page.touchscreen.tap(point.x, point.y);
      await article.getByText('an empty ferry', { exact: true }).waitFor({ state: 'visible' });
      await expectToolbar(page, 'hidden');

      point = await middle(passage);
      await passage.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(range);
      });
      expect(await page.evaluate(() => window.getSelection()?.isCollapsed)).toBe(false);
      await page.touchscreen.tap(point.x, point.y);
      await expectToolbar(page, 'hidden');
      await page.evaluate(() => window.getSelection()?.removeAllRanges());

      point = await middle(passage);
      const beforeScroll = await page.evaluate(() => scrollY);
      const touch = await context.newCDPSession(page);
      try {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
        for (const distance of [35, 85, 140]) {
          await touch.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: point.x, y: point.y - distance }],
          });
        }
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForFunction((previous) => scrollY > previous + 20, beforeScroll);
      } finally {
        await touch.detach();
      }
      await expectToolbar(page, 'hidden');

      await page.setViewportSize({ width: 844, height: 390 });
      point = await middle(passage);
      await page.touchscreen.tap(point.x, point.y);
      await expectToolbar(page, 'visible');
      await page.locator('[data-slot="book-display-settings"] > summary').tap();
      await page.getByRole('button', { name: 'Page turns' }).tap();
      const sheet = page.locator('[data-slot="chapter-sheet"][data-paged="true"]');
      await sheet.waitFor();
      await page.locator('[data-slot="book-display-settings"] > summary').tap();
      const beforeTurn = await sheet.evaluate((element) => element.scrollLeft);
      await page.touchscreen.tap(745, 180);
      await page.waitForFunction((left) => document.querySelector('[data-slot="chapter-sheet"]')!.scrollLeft > left, beforeTurn);
      await page.touchscreen.tap(95, 180);
      await page.waitForFunction((left) => document.querySelector('[data-slot="chapter-sheet"]')!.scrollLeft === left, beforeTurn);
    } finally {
      await context.close();
    }
  },
);
