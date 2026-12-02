import { expect, test } from 'bun:test';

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
const pathFor = (locale: string) => `/${locale}${subjectPath.slice(3)}`;

async function insideViewport(page: import('playwright').Page, locator: import('playwright').Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(391);
}

test(
  'historical Subject reaction counts and their overflow menu stay inside the phone viewport in both locales and session states',
  async () => {
    for (const locale of ['en', 'zh-Hans']) {
      for (const signedIn of [true, false]) {
        for (const counts of [{}, kinds]) {
          reset(counts, counts === kinds ? 'sad' : null);
          const { page } = await open(pathFor(locale), { width: 390, signedIn });
          try {
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
            const actions = page.locator('[data-slot="subject-header-actions"]');
            const reactions = actions.locator('[data-slot="reactions"]');
            const chips = reactions.locator('[data-slot="reaction-chip"]:visible');
            for (let index = 0; index < (await chips.count()); index += 1) await insideViewport(page, chips.nth(index));
            expect(await reactions.locator('a, button').count()).toBe(0);
            const menu = actions.locator(':scope > div:last-child button');
            await insideViewport(page, menu);
            expect(await reactions.evaluate((node) => getComputedStyle(node).flexWrap)).toBe('wrap');
            const menuBox = (await menu.boundingBox())!;
            const actionsBox = (await actions.boundingBox())!;
            expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(actionsBox.x + actionsBox.width + 1);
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
  'subject actions keep the reaction cluster and overflow menu at the top right on desktop',
  async () => {
    reset(kinds, 'sad');
    const { page } = await open(pathFor('en'), { width: 1280 });
    try {
      const header = page.locator('main header');
      const actions = header.locator('[data-slot="subject-header-actions"]');
      const reactions = actions.locator('[data-slot="reactions"]');
      expect(await reactions.locator('a, button').count()).toBe(0);
      const menu = actions.locator(':scope > div:last-child button');
      const menuBox = (await menu.boundingBox())!;
      const headerBox = (await header.boundingBox())!;
      expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width + 1);
      expect(menuBox.x).toBeGreaterThan(headerBox.x + headerBox.width / 2);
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
    const { page } = await open(pathFor('en'), { width: 390 });
    try {
      const actions = page.locator('[data-slot="subject-header-actions"]');
      const reactions = actions.locator('[data-slot="reactions"]');
      expect(await reactions.locator('a, button').count()).toBe(0);
      const menu = actions.locator(':scope > div:last-child button');
      await menu.focus();
      await page.keyboard.press('Enter');
      const overflow = page.locator('[data-slot="drawer-popup"]:visible, [data-slot="dropdown-menu-content"]:visible');
      await overflow.waitFor({ state: 'visible' });
      expect(await overflow.evaluate((node) => node.contains(document.activeElement))).toBe(true);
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
      const reactions = page.locator('main ol > li').first().locator('[data-slot="reactions"]');
      await reactions.waitFor({ state: 'visible' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      const box = (await reactions.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(-1);
      expect(box.x + box.width).toBeLessThanOrEqual(391);
      expect(await reactions.evaluate((node) => getComputedStyle(node).flexWrap)).toBe('wrap');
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
