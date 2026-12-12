import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient } from '@tanstack/react-query';
import { historicalReaderSource } from '../src/threads/historical-reader-provenance';
import { HostedInventoryVisit } from '../src/studio/hosted-inventory';
import { HostedBookInventory } from '../src/studio/workspace';
import type { HostedOwnerInventory } from '../src/studio/hosted-contract';
import { m } from '../src/paraglide/messages.js';
import { setLocale, type Locale } from '../src/paraglide/runtime.js';

const accountId = '00000000-0000-8000-8000-000100000001';
async function view(
  crossHome: 'partial' | 'complete' | 'unavailable',
  nextCursor: string | null = null,
  items: HostedOwnerInventory['items'] = [],
) {
  const client = new QueryClient();
  client.setQueryData(['session'], { state: 'signed-in', subject: accountId, csrfToken: 'test' });
  const page: HostedOwnerInventory = {
    scope:
      crossHome === 'unavailable'
        ? { kind: 'same-home', route: 1, crossHome }
        : { kind: 'all-homes', route: 1, crossHome },
    viewer: { accountId, authnEpoch: 1 },
    items,
    nextCursor,
  };
  const visit = new HostedInventoryVisit(
    { listOwn: async () => ({ ok: true, value: page }) },
    historicalReaderSource(client),
    accountId,
  );
  await visit.load();
  setLocale('en', { reload: false });
  const html = (section: 'works' | 'overview' | 'history' = 'works', locale: Locale = 'en') =>
    renderToStaticMarkup(
      createElement(HostedBookInventory, {
        visit,
        locale,
        section,
        historyNative: {
          listHistory: async () => {
            throw new Error('History requires explicit selection');
          },
        },
      }),
    );
  return {
    html,
    finish: () => {
      visit.dispose();
      client.clear();
    },
  };
}

test('coverage and sparse empty pages are distinct from a complete empty inventory', async () => {
  for (const [coverage, expected] of [
    ['partial', 'Some homes are still being indexed.'],
    ['unavailable', 'Cross-home coverage is unavailable.'],
    ['complete', 'You have no hosted books.'],
  ] as const) {
    const screen = await view(coverage);
    const html = screen.html();
    expect(html).toContain(expected);
    expect(html.includes('section=create')).toBe(coverage === 'complete');
    if (coverage !== 'complete') {
      expect(html).toContain('No books are available on this page.');
      expect(html).not.toContain('You have no hosted books.');
      expect(html).toContain('Reopen your books');
    }
    screen.finish();
  }
  const sparse = await view('complete', 'opaque-sparse');
  expect(sparse.html()).toContain('More books');
  expect(sparse.html()).toContain('No books are available on this page.');
  expect(sparse.html()).not.toContain('You have no hosted books.');
  sparse.finish();
});

test('native titles and absent-title labels open the same exact Book with unchanged metadata', async () => {
  const catalogueId = '00000000-0000-8000-8000-000200000001';
  for (const title of [undefined, '', 'Native Book ' + 'x'.repeat(500)]) {
    const screen = await view('complete', null, [
      {
        catalogueId,
        threadId: '00000000-0000-8000-8000-000200000004',
        createdAt: '2026-11-12T12:34:56.123456Z',
        postRevisionId: '00000000-0000-8000-8000-000200000005',
        postVisibility: 'draft',
        headRevisionId: '00000000-0000-8000-8000-000200000002',
        publicationId: null,
        ...(title === undefined ? {} : { title }),
      },
    ]);
    try {
      const query = `catalogueId=${catalogueId}&amp;ownerAccount=${accountId}&amp;ownerEpoch=1`;
      for (const locale of ['en', 'zh-Hant'] as const) {
        const html = screen.html('works', locale);
        const href = `/${locale}/studio?${query}`;
        const fallback =
          locale === 'en' ? `Book · ${catalogueId}` : m.studio_books_open({ id: catalogueId }, { locale });
        expect(html).toContain(`href="${href}">${title ?? fallback}</a>`);
        if (title === '') expect(html).toContain(`aria-label="${fallback}"`);
        expect(html).toContain(`href="${href}&amp;append=1"`);
        expect(html).toContain(`href="${href}&amp;points=1"`);
        expect(html).toContain(`href="/${locale}/insights/studio?catalogueId=${catalogueId}"`);
      }
      const html = screen.html();
      expect(html).toContain('Private draft');
      expect(html).toContain('<time dateTime="2026-11-12T12:34:56.123456Z">11/12/2026</time>');
    } finally {
      screen.finish();
    }
  }
});

test('overview stays short and history separates catalogue visibility from release records', async () => {
  const books = Array.from({ length: 4 }, (_, i) => ({
    catalogueId: `00000000-0000-8000-8000-00020000000${i}`,
    threadId: '00000000-0000-8000-8000-000200000004',
    title: `Night crossing ${i}`,
    createdAt: '2026-11-12T12:34:56.123456Z',
    postRevisionId: '00000000-0000-8000-8000-000200000005',
    postVisibility: 'protected' as const,
    headRevisionId: '00000000-0000-8000-8000-000200000002',
    publicationId: i === 0 ? null : '00000000-0000-8000-8000-000200000009',
  }));
  const screen = await view('partial', 'older', books);
  try {
    const overview = screen.html('overview');
    expect(overview).toContain('Night crossing 2');
    expect(overview).not.toContain('Night crossing 3');
    expect(overview).toContain('Open hosted books');
    expect(overview).not.toContain('Append a saved chapter');
    expect(overview).not.toContain('Browse book history');
    const history = screen.html('history');
    expect(history.match(/Browse book history/g)).toHaveLength(4);
    expect(history).not.toContain('Append a saved chapter');
    expect(history).toContain('Some homes are still being indexed.');
    expect(history).toContain('Release records include withdrawals.');
    expect(history).toContain('More books');
    expect(history).not.toContain('Published');
    expect(history).not.toContain('/read?');
    expect(screen.html()).toContain(`/insights/studio?catalogueId=${books[0]!.catalogueId}`);
    expect(screen.html()).toContain('Append a saved chapter');
  } finally {
    screen.finish();
  }
});
