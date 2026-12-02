import { expect, test } from 'playwright/test';
import { observeStorybook, type StoryPreview } from '../scripts/storybook-outcome.ts';

const cases = ['text-only', 'single-photo', 'multiple-photos', 'spoiler-photos'] as const;
const stories = cases.map((name) => `board-feed-media--${name}`);

test.beforeAll(async ({ request }) => {
  const index = await request.get('/index.json');
  expect(index.ok()).toBe(true);
  const { entries } = (await index.json()) as { entries: Record<string, { id: string; type: string }> };
  const indexed = Object.values(entries).filter(
    ({ id, type }) => type === 'story' && id.startsWith('board-feed-media--'),
  );
  expect(indexed.map(({ id }) => id)).toEqual(expect.arrayContaining(stories));
});

for (const id of stories) {
  test(id, async ({ page, colorScheme }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const params = new URLSearchParams({ id, viewMode: 'story', globals: `locale:en;theme:${colorScheme}` });
    await page.addInitScript(observeStorybook);
    await page.goto(`/iframe.html?${params}`, { waitUntil: 'domcontentloaded' });
    const outcome = await page.waitForFunction((storyId) => {
      const result = (globalThis as StoryPreview).__REZICS_STORY_OUTCOME__?.read();
      return result?.storyId === storyId && result.status && result;
    }, id);
    expect(await outcome.jsonValue()).toMatchObject({ phase: 'finished', status: 'success', errors: [] });

    const card = page.locator('#storybook-root li[data-thread-id]');
    await expect(card).toHaveCount(1);
    await expect(card.getByRole('heading')).toBeVisible();
    for (const side of ['top', 'right', 'bottom', 'left']) {
      await expect(card).toHaveCSS(`border-${side}-width`, '0px');
    }
    await expect(card).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await card.scrollIntoViewIfNeeded();
    await card.evaluate(async (element) => {
      await document.fonts.ready;
      await Promise.all(
        [...element.querySelectorAll('img')].filter((img) => !img.closest('[inert]')).map((img) => img.decode()),
      );
    });
    await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${colorScheme}\\b`));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(card).toHaveScreenshot(`${id}.png`);

    if (id.endsWith('--multiple-photos')) {
      const gallery = card.locator('[data-slot="post-image-gallery"]');
      await gallery.getByRole('button', { name: 'Next photo' }).click();
      await expect(gallery.locator('output')).toHaveText('2 / 3');
      await gallery
        .getByRole('img', { name: 'The forested South Rim and Desert View from the air' })
        .evaluate((img) => img.decode());
      await expect(card).toHaveScreenshot(`${id}-second.png`);
    }
    expect(errors).toEqual([]);
  });
}
