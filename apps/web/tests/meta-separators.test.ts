import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium } from 'playwright';
import { Byline } from '../src/threads/byline';
import { ResultList } from '../src/search/results';

test('at 390 px, wrapped thread and search metadata never leave a separator at line end', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const thread = renderToStaticMarkup(
      createElement(Byline, {
        author: {
          displayName: 'Mira Okabe',
          handle: 'mira',
          id: 'mira',
          kind: 'actor',
          state: 'available',
          automated: false,
        },
        locale: 'en',
        createdAt: '2026-10-24T00:00:00.000Z',
        now: '2026-10-29T00:00:00.000Z',
        children: createElement('span', null, 'Edited'),
      }),
    );
    const search = renderToStaticMarkup(
      createElement(ResultList, {
        hits: [
          {
            id: 'subject-1',
            type: 'novel',
            labels: { en: 'A long title for a visual novel' },
            facts: {
              authors: [
                { kind: 'item', id: 'author-1', labels: { en: 'A very long author name that wraps at phone width' } },
                { kind: 'item', id: 'author-2', labels: { en: 'Another author name' } },
              ],
            },
          },
        ],
        locale: 'en',
        hitTypes: { novel: { en: 'Visual novel' } },
        yearProperties: [],
      }),
    );
    await page.setContent(
      `<main lang="en" style="width:358px;font:16px/24px Arial,sans-serif"><div id="thread" style="width:235px">${thread}</div><div id="search" style="width:235px;margin-top:24px">${search}</div></main>`,
    );
    for (const selector of ['#thread p', '#search [data-slot="member-list-row-facts"]']) {
      const line = page.locator(selector);
      expect(await line.evaluate((node) => node.getBoundingClientRect().height), `${selector} wraps`).toBeGreaterThan(
        24,
      );
      const separators = line.locator('[aria-hidden="true"]').filter({ hasText: /^·$/u });
      const count = await separators.count();
      expect(count, `${selector} has decorative separators`).toBeGreaterThan(0);
      for (let index = 0; index < count; index++) {
        const [top, following] = await separators.nth(index).evaluate((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          const top = range.getBoundingClientRect().top;
          const walker = document.createTreeWalker(node.closest('p')!, NodeFilter.SHOW_TEXT);
          walker.currentNode = node;
          for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
            if (text.parentElement?.closest('[aria-hidden="true"]')) continue;
            const offset = text.data.search(/\S/u);
            if (offset === -1) continue;
            range.setStart(text, offset);
            range.setEnd(text, offset + 1);
            return [top, range.getBoundingClientRect().top] as const;
          }
          return [top, null] as const;
        });
        expect(following, `${selector} separator ${index} must stay with following metadata`).toBe(top);
      }
    }
  } finally {
    await browser.close();
  }
});
