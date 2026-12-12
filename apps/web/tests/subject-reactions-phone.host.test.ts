import { expect, test } from 'bun:test';
import type { Locator, Page } from 'playwright';
import { m } from '../src/paraglide/messages.js';

import {
  createSubjectReactionPages,
  createThreadReactionPages,
  post,
  subjectPath,
  threadPath,
  thread,
} from './support/reaction-pages';

const { open, reset } = await createSubjectReactionPages();
const crowdedThread = thread(2, 'A shared reading');
crowdedThread.thread.reactions = { upvote: 9, downvote: 8, like: 7, love: 6, laugh: 5, insightful: 4, sad: 3 };
const { open: openThread } = await createThreadReactionPages({
  calls: [],
  refusal: undefined,
  releaseRefusal: undefined,
  reactionGate: undefined,
  current: crowdedThread,
  posts: {
    posts: [
      {
        ...post(12),
        reactions: { upvote: 9, downvote: 8, like: 7, love: 6, laugh: 5, insightful: 4, sad: 3 },
        viewerReaction: 'sad',
      },
    ],
    next: null,
  },
});

const kinds = { like: 9, love: 8, laugh: 7, insightful: 6, sad: 5 };
const timeout = 300_000;
type VisitLocale = 'en' | 'zh-Hans';

function readingActions(page: Page, locale: VisitLocale) {
  const rail = page.locator('[data-slot="subject-primary-actions"]');
  const summary = rail.locator('summary').filter({ hasText: m.subject_book_reading_actions({}, { locale }) });
  const menu = page.locator('[data-slot="book-more-actions"]').getByRole('button', {
    name: m.report_more({}, { locale }),
    exact: true,
  });
  const reactions = rail.locator('[data-slot="reactions"]');
  return { rail, summary, menu, reactions };
}

async function inside(container: Locator, target: Locator) {
  const outer = await container.boundingBox();
  const box = await target.boundingBox();
  expect(outer).not.toBeNull();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(outer!.x - 1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(outer!.x + outer!.width + 1);
}

async function insideViewport(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
}

async function checkCounts(reactions: Locator, locale: VisitLocale, populated: boolean, signedIn: boolean) {
  const names = [
    m.reaction_like({}, { locale }),
    m.reaction_love({}, { locale }),
    m.reaction_laugh({}, { locale }),
    m.reaction_insightful({}, { locale }),
    m.reaction_sad({}, { locale }),
  ];
  expect(await reactions.locator('a, button').count()).toBe(0);
  expect(await reactions.getByRole('img').count()).toBe(populated ? names.length : 0);
  if (!populated) return;
  for (const [index, name] of names.entries()) {
    const chip = reactions.getByRole('img', { name: `${name} ${9 - index}`, exact: true });
    await inside(reactions, chip);
    expect(await chip.getAttribute('data-pressed')).toBe(String(signedIn && index === names.length - 1));
  }
}

test(
  'historical Subject reaction counts and their overflow menu stay inside the phone viewport in both locales and session states',
  async () => {
    for (const locale of ['en', 'zh-Hans'] as const) {
      for (const signedIn of [true, false]) {
        for (const counts of [{}, kinds]) {
          reset(counts, counts === kinds ? 'sad' : null);
          const { page } = await open(`/${locale}${subjectPath.slice(3)}`, { width: 390, signedIn });
          try {
            const { rail, summary, menu, reactions } = readingActions(page, locale);
            await insideViewport(page, menu);
            await insideViewport(page, summary);
            expect(await reactions.isVisible()).toBe(false);
            await summary.click();
            await insideViewport(page, rail);
            await inside(page.locator('[data-book-lead]'), menu);
            await inside(rail, reactions);
            await checkCounts(reactions, locale, counts === kinds, signedIn);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
          } finally {
            await page.context().close();
          }
        }
      }
    }
  },
  timeout,
);

test(
  'desktop reading actions and historical counts stay in the column below the book cover',
  async () => {
    reset(kinds, 'sad');
    const { page } = await open(subjectPath, { width: 1280 });
    try {
      const { rail, summary, menu, reactions } = readingActions(page, 'en');
      const column = page.locator('[data-slot="book-cover-rail"]');
      const cover = await column.locator('[data-slot="book-lead-cover"]').boundingBox();
      await summary.click();
      expect((await rail.boundingBox())!.y).toBeGreaterThanOrEqual(cover!.y + cover!.height - 1);
      await inside(page.locator('[data-book-lead]'), menu);
      const title = await page.locator('[data-book-lead] h1').boundingBox();
      const overflow = await menu.boundingBox();
      expect(overflow!.x).toBeGreaterThanOrEqual(title!.x + title!.width - 1);
      expect(Math.abs(overflow!.y - title!.y)).toBeLessThan(8);
      await inside(column, reactions);
      await checkCounts(reactions, 'en', true, true);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'the phone overflow menu stays reachable by keyboard and inside the viewport',
  async () => {
    reset(kinds, 'sad');
    const { page } = await open(subjectPath, { width: 390 });
    try {
      const { summary, menu, reactions } = readingActions(page, 'en');
      await summary.press('Enter');
      await reactions.waitFor({ state: 'visible' });
      await summary.press('Escape');
      await reactions.waitFor({ state: 'hidden' });
      expect(await summary.evaluate((node) => node === document.activeElement)).toBe(true);
      await menu.focus();
      await page.keyboard.press('Enter');
      const overflow = page.getByRole('dialog', { name: m.report_more({}, { locale: 'en' }) });
      await overflow.waitFor({ state: 'visible' });
      await page.waitForFunction((node) => node?.contains(document.activeElement), await overflow.elementHandle());
      await insideViewport(page, overflow);
      await insideViewport(page, overflow.getByRole('button', { name: m.report_copy({}, { locale: 'en' }) }));
      const menuItems = overflow.getByRole('button');
      for (let index = 0; index < (await menuItems.count()); index += 1)
        await insideViewport(page, menuItems.nth(index));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      await page.keyboard.press('Escape');
      await overflow.waitFor({ state: 'hidden' });
      const menuHandle = await menu.elementHandle();
      await page.waitForFunction((element) => document.activeElement === element, menuHandle);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a thread post reaction row stays within a 390 px viewport',
  async () => {
    const { page } = await openThread(threadPath(), false);
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      const reactions = page.locator('[data-slot="post-conversation-actions"] [data-slot="reactions"]');
      await reactions.waitFor({ state: 'visible' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      await insideViewport(page, reactions);
      expect(await reactions.locator('[data-slot="reaction-chip"]').count()).toBe(0);
      expect(await reactions.locator('[data-slot="vote-control"] output').textContent()).toBe('1');
      const arrows = reactions.locator('[data-slot="reaction-vote-button"]');
      expect(await arrows.count()).toBe(2);
      await insideViewport(page, arrows.nth(0));
      await insideViewport(page, arrows.nth(1));
    } finally {
      await page.context().close();
    }
  },
  timeout,
);
