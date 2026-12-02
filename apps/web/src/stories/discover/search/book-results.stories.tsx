import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useRef } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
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

async function tabTo(element: HTMLElement) {
  for (let step = 0; step < 160 && element.ownerDocument.activeElement !== element; step++) await userEvent.tab();
  await expect(element).toHaveFocus();
}

const bookOverlayReturn: Story = {
  render: () => <BookOverlayReturn />,
  play: async ({ canvasElement }) => {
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
    const first = await canvas.findByRole('region', resultName);
    await expect(first.querySelector(resultLink)).toBeNull();
    const more = await canvas.findByRole('link', { name: m.search_more() });
    const cursor = new URLSearchParams(searchOverlayAt(more.getAttribute('href')!)?.search).get('cursor');
    await expect(cursor).toBeTruthy();
    await tabTo(more);
    await userEvent.keyboard('{Enter}');

    const findBook = () => waitFor(() => {
      const link = canvas.getByRole('region', resultName).querySelector<HTMLAnchorElement>(resultLink);
      if (!link) throw new Error('The exact page-two Book has not rendered');
      return link;
    });
    const original = await findBook();
    const origin = router.state.location.publicHref;
    await expect(new URLSearchParams(searchOverlayAt(origin)?.search).get('cursor')).toBe(cursor);
    await tabTo(original);
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { name: original.textContent!.trim(), level: 1 });

    router.history.back();
    const restored = await findBook();
    await expect(router.state.location.publicHref).toBe(origin);
    await expect(restored).toHaveFocus();

    router.history.forward();
    await canvas.findByRole('heading', { name: original.textContent!.trim(), level: 1 });
    router.history.back();
    await expect(await findBook()).not.toHaveFocus();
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
