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
  csrfToken: string | null = 'test',
) {
  const client = new QueryClient();
  client.setQueryData(['session'], { state: 'signed-in', subject: accountId, csrfToken });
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
  const render = (
    section: 'works' | 'overview' | 'history' = 'works',
    locale: Locale = 'en',
    startCreating = false,
  ) => {
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(
      createElement(HostedBookInventory, {
        visit,
        locale,
        section,
        startCreating,
        createBook: () => createElement('button', {}, 'New book'),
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
    expect(page.queryByText(m.studio_workspace_private_help()) !== null).toBe(complete);
    if (!complete) {
      expect(page.getByRole('status').textContent).toBe(
        coverage === 'partial' ? m.studio_books_partial() : m.studio_books_same_home(),
      );
      expect(page.getByRole('link', { name: m.studio_books_reopen() }).getAttribute('href')).toContain('books=1');
    }
    const overview = screen.render('overview');
    expect(overview.getByRole('button', { name: 'New book' })).toBeDefined();
    screen.finish();
  }
  const sparse = await view('complete', 'opaque-sparse');
  const page = sparse.render();
  expect(
    page.getByRole('button', { name: (name) => name.includes(m.library_window_number({ page: 2 })) }),
  ).toBeDefined();
  expect(page.getByText(m.studio_books_empty_page())).toBeDefined();
  expect(sparse.render('overview').getByRole('button', { name: 'New book' })).toBeDefined();
  sparse.finish();
});

test('the direct form and chapter shortcuts require a write session even for an admitted owner', async () => {
  const book = {
    catalogueId: '00000000-0000-8000-8000-000200000001',
    threadId: null,
    title: 'High tide',
    createdAt: '2026-11-12T12:34:56Z',
    visibility: 'draft' as const,
    documentRevisionId: '00000000-0000-8000-8000-000200000003',
    headRevisionId: '00000000-0000-8000-8000-000200000002',
    publicationId: null,
  };
  for (const token of [null, 'write']) {
    const screen = await view('complete', null, [book], token);
    try {
      const overview = screen.render('overview');
      const direct = screen.render('works', 'en', true);
      const href = overview.getByRole('link', { name: book.title }).getAttribute('href');
      expect(direct.queryByRole('list')).toBeNull();
      if (token) {
        expect(direct.getByRole('button', { name: 'New book' })).toBeDefined();
        expect(overview.getByRole('link', { name: 'New chapter — High tide' }).getAttribute('href')).toBe(
          href + '&chapter=new',
        );
      } else {
        expect(direct.getByRole('alert').textContent).toBe(m.studio_book_denied());
        expect(overview.queryByRole('button', { name: 'New book' })).toBeNull();
        expect(overview.getAllByRole('link').some((link) => link.getAttribute('href')?.includes('chapter='))).toBe(
          false,
        );
      }
    } finally {
      screen.finish();
    }
  }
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
        const name =
          title ||
          m.studio_books_open({ id: new Date('2026-11-12T12:34:56.123456Z').toLocaleString(locale) }, { locale });
        expect(page.getByRole('link', { name }).getAttribute('href')).toBe(href);
        expect(
          page.getByRole('button', { name: m.studio_book_organize_title({ title: name }, { locale }) }),
        ).toBeDefined();
        expect(page.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([href, href + '&points=1']);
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
    expect(overview.getByRole('button', { name: 'New book' })).toBeDefined();
    expect(overview.getAllByRole('listitem')).toHaveLength(3);
    expect(overview.getByRole('link', { name: m.studio_account_open_books() }).getAttribute('href')).toContain(
      'books=1',
    );
    const organize = m.studio_book_organize_title({ title: books[0]!.title });
    expect(overview.queryByRole('button', { name: organize })).toBeNull();
    expect(overview.queryByRole('button', { name: m.studio_book_history_show() })).toBeNull();

    const history = screen.render('history');
    expect(history.queryByRole('button', { name: 'New book' })).toBeNull();
    expect(history.getAllByRole('button', { name: m.studio_book_history_show() })).toHaveLength(books.length);
    expect(history.queryByRole('button', { name: organize })).toBeNull();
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
