import { observeStorybook, type StoryPreview } from '../scripts/storybook-outcome.ts';
import { expect, test } from 'playwright/test';

const homeCards = [
  'work-with-cover',
  'work-library-unavailable',
  'work-without-cover',
  'catalogue-subject',
  'collection',
  'collection-without-cover',
  'account',
  'account-without-avatar',
  'discussion',
  'reply',
  'spoiler-reply',
  'review',
  'conversation-activity',
  'continue-reading',
  'space',
  'long-content',
  'following-subject',
  'following-collection',
  'discussion-with-photos',
  'reply-with-photo',
  'review-with-photo',
];
const boardCards = ['text-only', 'single-photo', 'multiple-photos', 'spoiler-photos', 'moderator'];

const stories = [
  { id: 'board-feed-media--subject-discussion', selector: 'li[data-row-key]' },
  ...homeCards.map((name) => ({ id: `patterns-feed-card-reading--${name}`, selector: 'li[data-feed-id]' })),
  ...['reading-journey', 'long-keyboard'].map((name) => ({
    id: `patterns-feed-card-reading--${name}`,
    selector: ':is(ol,ul):has(> li[data-feed-id])',
  })),
  ...boardCards.map((name) => ({
    id: `board-feed-media--${name}`,
    selector: '[data-feed-card-visual] li[data-thread-id]',
  })),
];

test.beforeAll(async ({ request }) => {
  const index = await request.get('/index.json');
  expect(index.ok()).toBe(true);
  const { entries } = (await index.json()) as { entries: Record<string, { id: string; type: string }> };
  const indexed = Object.values(entries).filter(
    ({ id, type }) =>
      type === 'story' && (id.startsWith('patterns-feed-card-reading--') || id.startsWith('board-feed-media--')),
  );
  expect(indexed.map(({ id }) => id).sort()).toEqual(stories.map(({ id }) => id).sort());
});

for (const { id, selector } of stories) {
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
    const card = page.locator('#storybook-root').locator(selector);
    await expect(card).toHaveCount(1, { timeout: 30_000 });
    await expect(card.getByRole('heading').first()).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await card.evaluate(async (element) => {
      await document.fonts.ready;
      await Promise.all([...element.querySelectorAll('img')].map((image) => image.decode()));
    });
    await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${colorScheme}\\b`));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const footers = card.locator('[data-content-item-slot="footer"]');
    const votes = card.locator('[data-slot="feed-reaction-cluster"]');
    // An account card can expose just its primary link and header menu.
    if (await votes.count()) expect(await footers.count()).toBeGreaterThan(0);
    expect(await footers.locator('[data-slot="feed-reaction-cluster"]').count()).toBe(await votes.count());
    for (const footer of await footers.all()) {
      const positioned = await footer.evaluate((element) => {
        const row = element.closest('li')!;
        const reading = row.querySelector('[data-content-item-slot="reading"]')!.getBoundingClientRect();
        const visual = row.querySelector('[data-content-item-slot="visual"]')?.getBoundingClientRect();
        const footer = element.getBoundingClientRect();
        if (!footer.height) return !element.querySelector('[data-slot="feed-reaction-cluster"]');
        const left = Math.min(reading.left, visual?.left ?? reading.left);
        const votes = element.querySelector('[data-slot="feed-reaction-cluster"]')?.getBoundingClientRect();
        return (
          footer.top >= Math.max(reading.bottom, visual?.bottom ?? 0) - 1 &&
          Math.abs(footer.left - left) <= 1 &&
          Math.abs(footer.right - reading.right) <= 1 &&
          (!votes || Math.abs(votes.left - footer.left) <= 1)
        );
      });
      expect(positioned, 'Place the shared footer below the artwork and reading column, with votes at its start').toBe(
        true,
      );
    }
    await expect(card).toHaveScreenshot(`${id}.png`);
    if (id === 'board-feed-media--multiple-photos') {
      const gallery = card.locator('[data-slot="post-image-gallery"]');
      await gallery.getByRole('button', { name: 'Next photo' }).click();
      await expect(gallery.locator('output')).toHaveText('2 / 3');
      await expect
        .poll(() =>
          gallery.evaluate((element) => {
            const viewport = element.querySelector('[data-slot="carousel-content"]')!;
            const slide = element.querySelectorAll('[data-slot="carousel-item"]')[1]!;
            return Math.abs(viewport.getBoundingClientRect().left - slide.getBoundingClientRect().left);
          }),
        )
        .toBeLessThan(1);
      await expect(card).toHaveScreenshot(`${id}-second.png`);
    }
    if (id === 'board-feed-media--moderator') {
      const shield = card.locator('[data-board-pin-focus="manage"]');
      await shield.click();
      const reports = page.getByRole('link', { name: 'Moderation reports' });
      await expect(reports).toBeVisible();
      await expect(reports).toHaveAttribute('href', /\/boards\/[^/]+\/moderation\?thread=/);
      await page.keyboard.press('Escape');
      await expect(shield).toHaveAttribute('aria-expanded', 'false');
    }
    expect(errors).toEqual([]);
  });
}
