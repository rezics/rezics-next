import { afterAll, expect, test } from 'bun:test';
import { within } from '@testing-library/dom';
import { installPostReadingDom } from './post-reading-dom';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient } from '@tanstack/react-query';
import { historicalReaderSource } from '../src/threads/historical-reader-provenance';
import { HostedInventoryVisit } from '../src/studio/hosted-inventory';
import { HostedBookInventory } from '../src/studio/workspace';
import type { HostedOwnerInventory } from '../src/studio/hosted-contract';
import { m } from '../src/paraglide/messages.js';
import { setLocale, type Locale } from '../src/paraglide/runtime.js';

const dom = installPostReadingDom();
afterAll(() => dom.restore());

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
  const render = (section: 'works' | 'overview' | 'history' = 'works', locale: Locale = 'en') => {
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(
      createElement(HostedBookInventory, {
        visit,
        locale,
        section,
        createBook: () => section === 'overview' ? createElement('button', {}, 'First book') : null,
        historyNative: {
          listHistory: async () => {
            throw new Error('History requires explicit selection');
          },
        },
      }),
    );
    return within(host);
  };
  return {
    render,
    finish: () => {
      visit.dispose();
      client.clear();
    },
  };
}

test('coverage and sparse empty pages are distinct from a complete empty inventory', async () => {
  for (const coverage of ['partial', 'unavailable', 'complete'] as const) {
    const screen = await view(coverage);
    const page = screen.render();
    const complete = coverage === 'complete';
    expect(page.queryByRole('link', { name: m.studio_account_create() }) !== null).toBe(complete);
    expect(page.queryByText(m.studio_books_empty()) !== null).toBe(complete);
    if (!complete) {
      expect(page.getByRole('status').textContent).toBe(
        coverage === 'partial' ? m.studio_books_partial() : m.studio_books_same_home(),
      );
      expect(page.getByRole('link', { name: m.studio_books_reopen() }).getAttribute('href')).toContain('books=1');
    }
    const overview = screen.render('overview');
    expect(overview.queryByRole('button', { name: 'First book' }) !== null).toBe(complete);
    screen.finish();
  }
  const sparse = await view('complete', 'opaque-sparse');
  const page = sparse.render();
  expect(page.getByRole('button', { name: m.studio_books_more() })).toBeDefined();
  expect(page.queryByText(m.studio_books_empty())).toBeNull();
  expect(sparse.render('overview').queryByRole('button', { name: 'First book' })).toBeNull();
  sparse.finish();
});

test('localized title fallbacks and native titles preserve the exact owner and book destinations', async () => {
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
      for (const locale of ['en', 'zh-Hant'] as const) {
        const page = screen.render('works', locale);
        const href = `/${locale}/studio?catalogueId=${catalogueId}&ownerAccount=${accountId}&ownerEpoch=1`;
        const name = title || m.studio_books_open({ id: new Date('2026-11-12T12:34:56.123456Z').toLocaleString(locale) }, { locale });
        expect(page.getByRole('link', { name }).getAttribute('href')).toBe(href);
        const destinations = page.getAllByRole('link').map((link) => link.getAttribute('href'));
        expect(destinations).toContain(href + '&append=1');
        expect(destinations).toContain(href + '&points=1');
        expect(destinations).toContain(`/${locale}/insights/studio?catalogueId=${catalogueId}`);
      }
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
    const overview = screen.render('overview');
    expect(overview.getAllByRole('listitem')).toHaveLength(3);
    expect(overview.getByRole('link', { name: m.studio_account_open_books() }).getAttribute('href')).toContain(
      'books=1',
    );
    expect(overview.queryByRole('link', { name: m.studio_root_append_entry() })).toBeNull();
    expect(overview.queryByRole('button', { name: m.studio_book_history_show() })).toBeNull();

    const history = screen.render('history');
    expect(history.getAllByRole('button', { name: m.studio_book_history_show() })).toHaveLength(books.length);
    expect(history.queryByRole('link', { name: m.studio_root_append_entry() })).toBeNull();
    expect(history.getByText(m.rw_studio_record_help())).toBeDefined();
    for (const book of books) {
      const row = within(history.getByRole('link', { name: book.title }).closest('li')!);
      expect(row.getByText(book.publicationId ? m.rw_studio_release_record() : m.rw_studio_no_release())).toBeDefined();
      expect(row.getByText(m.rw_studio_catalogue({ visibility: m.studio_books_protected() }))).toBeDefined();
      expect(row.getAllByRole('link').some((link) => link.getAttribute('href')?.includes('/read?'))).toBe(false);
    }
  } finally {
    screen.finish();
  }
});
