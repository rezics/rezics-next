import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useRef } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { bookReviewCursor, selectBookListReview } from '../../../kernel/fake/a-collection-review';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { searchOverlayAt, searchOverlayHref } from '../../../search/search-overlay-address';
import { BookListVisit } from '../../book-list-visit';
import { PageStory, pageReady, type PageStoryContext } from '../../page';
import { searchStoryResults } from './search-results-story';

const meta = {
  title: 'Discover/Search/Book Results',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Global Search results for the exact Book type, with sourced public-domain classics and separate generated stress cases.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const bookSearchPath = '/search?type=schema%3ABook';

export const CompleteBookList: Story = {
  name: 'Book Results',
  parameters: { __id: 'pages-books-catalogue--complete-book-list' },
  render: () => <BookListVisit key={getLocale()} path={bookSearchPath} />,
};
export const Empty: Story = {
  parameters: { __id: 'pages-books-catalogue--empty' },
  render: () => <BookListVisit key={getLocale()} path="/search?q=unwritten&type=schema%3ABook" scenario="empty" />,
  play: async ({ canvasElement }) => {
    const results = within(await searchStoryResults(canvasElement));
    const empty = await results.findByRole('heading', { name: m.search_no_results() });
    await expect(empty.closest('[role="status"]')).toBeVisible();
    await expect(results.queryByRole('link', { name: m.search_more() })).toBeNull();
  },
};
export const Sparse: Story = {
  parameters: { __id: 'pages-books-catalogue--sparse' },
  render: () => <BookListVisit key={getLocale()} path={bookSearchPath} scenario="sparse" />,
};
export const LargeBookList: Story = {
  name: 'Book list with 240 results',
  parameters: { __id: 'pages-books-catalogue--large-book-list' },
  render: () => <BookListVisit key={getLocale()} path={bookSearchPath} scenario="large" />,
};
export const UnavailableRecovery: Story = {
  parameters: { __id: 'pages-books-catalogue--unavailable-recovery' },
  render: () => (
    <BookListVisit
      key={getLocale()}
      path={`${bookSearchPath}&cursor=${encodeURIComponent(bookReviewCursor)}`}
      scenario="unavailable"
    />
  ),
};

const bookOverlayEntry = searchOverlayHref('/', new URLSearchParams({ q: 'Weather Ledger', type: 'schema:Book' }));
const resultVisits = new WeakMap<HTMLDivElement, PageStoryContext>();

function prepareBookOverlay() {
  selectBookListReview('large');
  return () => selectBookListReview(undefined, false);
}

function BookOverlayReturn() {
  const host = useRef<HTMLDivElement>(null);
  const onReady = useCallback((visit: PageStoryContext) => {
    const element = host.current;
    if (!element) return;
    resultVisits.set(element, visit);
    return () => {
      resultVisits.delete(element);
    };
  }, []);
  return (
    <div ref={host} data-book-overlay-return-story>
      <PageStory visitor="Signed Out" path={bookOverlayEntry} prepareFixture={prepareBookOverlay} onReady={onReady} />
    </div>
  );
}

async function tabTo(target: () => HTMLElement | null, tab: () => Promise<void>) {
  for (let step = 0; step < 80; step++) {
    const element = target();
    if (element && element.ownerDocument.activeElement === element) return element;
    await tab();
  }
  throw new Error('Tab did not reach the current Search control.');
}

const bookOverlayReturn: Story = {
  render: () => <BookOverlayReturn />,
  play: async ({ canvasElement, userEvent }) => {
    await pageReady({ canvasElement });
    const visit = await waitFor(() => {
      const host = canvasElement.querySelector<HTMLDivElement>('[data-book-overlay-return-story]');
      const current = host && resultVisits.get(host);
      if (!current) throw new Error('The Book overlay router has not mounted');
      return current;
    });
    const { router } = visit;
    const canvas = within(canvasElement);
    const resultName = { name: m.search_results() };
    const subjectId = '0193c000-0000-7000-8000-000000001150';
    const resultLink = `a[data-slot="list-row-link"][href*="/subjects/${subjectId}/"]`;
    const dialogName = { name: m.search_label() };
    const dialog = within(await canvas.findByRole('dialog', dialogName));
    const first = await dialog.findByRole('region', resultName);
    await expect(first.querySelector(resultLink)).toBeNull();
    const moreName = { name: m.search_more() };
    await dialog.findByRole('link', moreName);
    // Storybook's Tab simulation can stall on a nested summary inside the closed coverage disclosure.
    const refreshName = { name: m.search_context_refresh() };
    const refresh = dialog.queryByRole('button', refreshName) ?? dialog.getByRole('link', refreshName);
    refresh.focus();
    const tab = () => userEvent.tab();
    const more = await tabTo(() => dialog.queryByRole('link', moreName), tab);
    const cursor = new URLSearchParams(searchOverlayAt(more.getAttribute('href')!)?.search).get('cursor');
    await expect(cursor).toBeTruthy();
    await userEvent.keyboard('{Enter}');

    const bookLink = () =>
      canvas.queryByRole('region', resultName)?.querySelector<HTMLAnchorElement>(resultLink) ?? null;
    await waitFor(() => expect(bookLink()).toBeVisible());
    const original = await tabTo(bookLink, tab);
    const title = original.textContent!.trim();
    const detail = original.getAttribute('href');
    const origin = router.state.location.publicHref;
    await expect(new URLSearchParams(searchOverlayAt(origin)?.search).get('cursor')).toBe(cursor);
    const detailReady = () =>
      waitFor(() => {
        expect(router.state.location.publicHref).toBe(detail);
        expect(canvas.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      });
    await userEvent.keyboard('{Enter}');
    await detailReady();

    router.history.back();
    await waitFor(() => {
      expect(router.state.location.publicHref).toBe(origin);
      expect(bookLink()).toHaveFocus();
    });

    router.history.forward();
    await detailReady();
    router.history.back();
    await waitFor(() => {
      expect(router.state.location.publicHref).toBe(origin);
      expect(bookLink()).toBeVisible();
      expect(within(canvas.getByRole('dialog', dialogName)).getByRole('combobox', dialogName)).toHaveFocus();
    });
  },
};

export const OverlayBookReturnDesktop: Story = {
  ...bookOverlayReturn,
  globals: { locale: 'en', viewport: { value: 'desktop1440' } },
};

export const OverlayBookReturnPhone: Story = {
  ...bookOverlayReturn,
  globals: { locale: 'en', viewport: { value: 'phone390' } },
};
