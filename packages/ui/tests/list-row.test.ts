import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { chromium, type Locator } from 'playwright';
import { uiStylesheet } from './theme-contrast.ts';

test('shelf selection, reading links and actions retain their own targets on desktop and touch', async () => {
  const built = await Bun.build({
    entrypoints: [join(import.meta.dir, 'fixtures/reading-shelf.tsx')],
    target: 'browser',
    format: 'iife',
  });
  expect(built.success, built.logs.map(String).join('\n')).toBe(true);
  const script = await built.outputs[0]!.text();
  const css = await uiStylesheet();
  const browser = await chromium.launch();
  try {
    for (const [width, touch] of [
      [1024, false],
      [390, true],
      [1024, true],
    ] as const) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        hasTouch: touch,
        reducedMotion: 'reduce',
      });
      await page.route('https://reading.test/', (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><html lang="fr-CA"><body><div id="app"></div></body></html>',
        }),
      );
      await page.goto('https://reading.test/');
      await page.addStyleTag({ content: css });
      await page.addScriptTag({ content: script });
      const activate = (target: Locator) => (touch ? target.tap() : target.click());
      const row = page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: 'Select The Lake' }) });
      const title = row.getByRole('link', { name: 'The Lake' });
      const selected = row.getByRole('checkbox', { name: 'Select The Lake' });
      await title.waitFor();
      if (!touch) await page.mouse.move(width - 1, 899);
      const frame = row.locator('[data-slot="cover"]');
      const box = (await frame.boundingBox())!;
      // Selection also handles bubbled clicks. Verify the cover reaches the actual navigation link.
      expect(
        await title.evaluate(
          (link, { x, y, width, height }) =>
            document.elementFromPoint(x + width / 2, y + height / 2)?.closest('a') === link,
          box,
        ),
      ).toBe(true);
      expect(box.width).toBe(width === 390 ? 72 : 96);
      expect(box.width / box.height).toBeCloseTo(5 / 7, 2);
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(box.height);
      expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const overlay = (target: Locator) =>
        target.evaluate((el) => {
          const style = getComputedStyle(el, '::before');
          return style.content === 'none' || style.backgroundColor === 'rgba(0, 0, 0, 0)' ? '0' : style.opacity;
        });
      expect(await overlay(title)).toBe('0');
      if (!touch) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        expect(await overlay(title)).toBe('1');
        await row.getByRole('link', { name: 'A. Author' }).hover();
        expect(await overlay(title)).toBe('0');
        expect(await overlay(row)).toBe('0');
        await page.mouse.move(width - 1, 899);
        await page.keyboard.press('Tab');
        expect(await title.evaluate((el) => el === document.activeElement)).toBe(true);
        expect(await overlay(title)).toBe('1');
        await page.keyboard.press('Enter');
      } else {
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      }
      expect(await selected.isChecked()).toBe(true);
      expect(page.url()).toBe('https://reading.test/');
      await activate(selected);
      expect(await selected.isChecked()).toBe(false);
      await activate(row.getByRole('link', { name: 'A. Author' }));
      expect(new URL(page.url()).hash).toBe('#author');
      await activate(row.getByRole('link', { name: 'Reading' }));
      expect(new URL(page.url()).hash).toBe('#reading');
      const next = row.getByRole('button', { name: 'Next chapter' });
      expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(24);
      await activate(next);
      expect(await row.getByRole('progressbar', { name: 'Chapter 3' }).getAttribute('aria-valuenow')).toBe('75');

      const actions = row.getByRole('button', { name: 'Book actions' });
      await activate(actions);
      const panel = page.getByRole(touch ? 'dialog' : 'menu');
      await panel.waitFor();
      if (touch) {
        await panel.locator('[data-slot="drawer-swipe-handle"]').waitFor();
        const body = panel.locator('[data-slot="bottom-sheet-body"]');
        expect(await body.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom))).toBeGreaterThanOrEqual(16);
        await activate(panel.getByRole('button', { name: 'Terminé' }));
        await panel.waitFor({ state: 'hidden' });
        await activate(actions);
      }
      await activate(panel.getByRole(touch ? 'button' : 'menuitem', { name: 'Save for later' }));
      await panel.waitFor({ state: 'hidden' });
      expect(await page.locator('output').innerText()).toBe('Saved');
      expect(await selected.isChecked()).toBe(false);
      expect(new URL(page.url()).hash).toBe('#reading');

      const card = page.getByRole('article');
      expect((await card.boundingBox())!.width).toBeLessThanOrEqual(120);
      const surface = await card.evaluate((el) => {
        const style = getComputedStyle(el);
        return [style.backgroundColor, style.borderWidth, style.boxShadow];
      });
      expect(surface).toEqual(['rgba(0, 0, 0, 0)', '0px', 'none']);
      const placeholder = card.locator('[data-slot="cover-placeholder-title"]');
      const colour = await placeholder.evaluate((el) => getComputedStyle(el).color);
      await page.evaluate(() => document.documentElement.classList.add('dark'));
      expect(await placeholder.evaluate((el) => getComputedStyle(el).color)).toBe(colour);
      await activate(card.getByRole('link', { name: 'Series' }));
      await activate(card.getByRole('button', { name: 'Restart' }));
      expect(new URL(page.url()).hash).toBe('#series');
      expect(await row.getByRole('progressbar', { name: 'Chapter 1' }).getAttribute('aria-valuenow')).toBe('25');
      const related = page.getByRole('list', { name: 'Related works' });
      const reveal = related.getByRole('button', { name: 'Show cover' });
      const film = related.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Film adaptation' }) });
      const poster = film.locator('[data-slot="cover"]');
      expect((await poster.boundingBox())!.width).toBe(width === 390 ? 128 : 192);
      expect(await poster.locator('img').count()).toBe(0);
      expect((await reveal.boundingBox())!.height).toBeGreaterThanOrEqual(24);
      await activate(reveal);
      const artwork = poster.locator('img');
      await artwork.waitFor();
      expect(await artwork.evaluate((el) => getComputedStyle(el).objectFit)).toBe('contain');
      const backdrop = poster.locator('[data-slot="cover-backdrop"]');
      expect(await backdrop.evaluate((el) => getComputedStyle(el).filter)).toContain('blur(');
      expect(new URL(page.url()).hash).toBe('#series');

      const item = related.getByRole('listitem', { name: 'Translation, item 2' });
      const portrait = item.locator('[data-slot="cover"]');
      expect((await portrait.boundingBox())!.width).toBe(width === 390 ? 72 : 96);
      const text = item.locator('[data-content-item-slot="metadata"]');
      const lines = await text.evaluate((el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight));
      expect(lines).toBeCloseTo(4, 1);
      expect(await item.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
      const inspect = item.getByRole('button', { name: 'Inspect: Translation, item 2' });
      await activate(inspect);
      await item.getByText('Translator notes').waitFor();
      expect(new URL(page.url()).hash).toBe('#series');
      const review = page.getByRole('region', { name: 'Reader review' });
      const discussion = review.getByRole('link', { name: 'Closing discussion' });
      if (!touch) {
        await review.getByText('Reading the last chapter again changed my mind.').hover();
        expect(await overlay(review)).toBe('0');
        const heading = review.getByRole('link', { name: 'The two endings' });
        await heading.hover();
        expect(await overlay(heading)).toBe('0');
        expect(await overlay(review)).toBe('0');
        const archived = review.getByRole('listitem').filter({ hasText: 'Archived discussion' });
        await archived.hover();
        expect(await overlay(archived)).toBe('0');
      }
      const preview = review.getByText('Read the replies');
      await preview.scrollIntoViewIfNeeded();
      const bounds = (await preview.boundingBox())!;
      const x = bounds.x + 5;
      const y = bounds.y + bounds.height / 2;
      if (!touch) {
        await page.mouse.move(x, y);
        expect(await overlay(discussion)).toBe('1');
        expect(await overlay(review)).toBe('0');
        await page.mouse.click(x, y);
      } else {
        await page.touchscreen.tap(x, y);
      }
      expect(new URL(page.url()).hash).toBe('#discussion');
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 120_000);
