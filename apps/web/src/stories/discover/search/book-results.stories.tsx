import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useRef } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { bookReviewCursor, selectBookListReview } from '../../../kernel/fake/a-collection-review';
import { fantasyBookCondition } from '../../../kernel/fake/search-link';
import { bookEditions, editionSpecs } from '../../../kernel/fixtures/book-showcase';
import { reviewGenres, reviewLiterary } from '../../../kernel/fixtures/collection-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { BookListVisit } from '../../book/book-list-visit';
import { PageStory, pageReady, type PageStoryContext } from '../../page';
import { searchStoryResults, searchPageAction } from './search-results-story';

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
  render: () => <BookListVisit key={getLocale()} path={bookSearchPath} />,
};
export const MemberCriteria: Story = {
  name: 'Save a book search',
  render: () => (
    <BookListVisit
      member
      key={getLocale()}
      scenario="large"
      path={`${bookSearchPath}&f.schema%3Agenre=${reviewGenres[0].id}`}
    />
  ),
};
export const SharedBookSearch: Story = {
  name: 'Reopen a book search link',
  render: () => (
    <BookListVisit
      key={getLocale()}
      scenario="large"
      path={`/search?${new URLSearchParams({ condition: JSON.stringify(fantasyBookCondition), language: getLocale() })}`}
    />
  ),
};

export const Empty: Story = {
  name: 'Find an edition after a Book miss',
  render: () => <BookResultsReturn path="/search?q=Illustrated+English&type=schema%3ABook" />,
  play: async ({ canvasElement, userEvent }) => {
    const results = within(await searchStoryResults(canvasElement));
    const empty = await results.findByRole('heading', { name: m.search_no_results() });
    await expect(empty.closest('[role="status"]')).toBeVisible();
    await expect(results.queryByRole('link', searchPageAction(m.search_window_next()))).toBeNull();
    const { router } = bookVisit(canvasElement);
    const origin = router.state.location.publicHref;
    const family = { name: m.search_empty_book_family() };
    await userEvent.click(results.getByRole('link', family));
    const edition = reviewLiterary.find((entry) => entry.type === 'bf:Instance')!;
    const editionLink = () =>
      canvasElement.querySelector<HTMLAnchorElement>(
        `[data-search-results] a[data-slot="list-row-link"][href*="/subjects/${edition.id}/"]`,
      );
    await waitFor(() => expect(editionLink()).toBeVisible());
    const expanded = router.state.location.publicHref;
    await userEvent.click(editionLink()!);
    await expect(
      await within(canvasElement).findByRole('heading', { level: 1, name: edition.labels.en }),
    ).toBeVisible();
    router.history.back();
    await waitFor(() => {
      expect(router.state.location.publicHref).toBe(expanded);
      expect(editionLink()).toHaveFocus();
    });
    router.history.back();
    await waitFor(() => expect(router.state.location.publicHref).toBe(origin));
    await expect(await within(canvasElement).findByRole('link', family)).toBeVisible();
  },
};
export const IsbnEdition: Story = {
  name: 'Look up an ISBN after a title miss',
  render: () => <BookResultsReturn path="/search?q=4-9910000-2-5&type=schema%3ABook" />,
  play: async ({ canvasElement, userEvent }) => {
    const results = within(await searchStoryResults(canvasElement));
    const lookup = await results.findByRole('link', { name: m.books_catalogue_isbn() });
    await expect(lookup).toHaveAttribute('href', `/${getLocale()}/books?isbn=${editionSpecs[2][4]}`);
    await userEvent.click(lookup);
    const edition = bookEditions[2]!;
    const match = await within(canvasElement).findByRole('link', { name: edition.labels.en });
    await expect(match).toBeVisible();
    await expect(match.getAttribute('href')).toContain(`/subjects/${edition.id}/`);
    await expect(within(canvasElement).getByRole('searchbox')).toHaveValue(editionSpecs[2][4]);
    const add = canvasElement.querySelector<HTMLAnchorElement>('[data-isbn-action="copy"]')!;
    await waitFor(() => expect(new URL(add.href).pathname).toBe('/auth/sign-in'));
    const signIn = new URL(add.href);
    await expect(signIn.searchParams.get('return_to')).toBe(`/${getLocale()}/library/copies?subjectId=${edition.id}`);

    // A direct link stops at the match. Only a fresh submission opens a unique Edition.
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.header_search_clear() }));
    await waitFor(() => expect(canvas.getByRole('searchbox')).toHaveFocus());
    await userEvent.paste('ISBN-10: 4-9910000-2-5');
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: edition.labels.en })).toBeVisible();
    // The Books return target belongs to the browser entry, which is restored on popstate.
    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => expect(canvas.getByRole('link', { name: edition.labels.en })).toHaveFocus());
  },
};
export const Sparse: Story = {
  render: () => <BookListVisit key={getLocale()} path={bookSearchPath} scenario="sparse" />,
};
export const LargeBookList: Story = {
  name: 'Book list with 240 results',
  render: () => <BookListVisit key={getLocale()} path={bookSearchPath} scenario="large" />,
};
export const UnavailableRecovery: Story = {
  render: () => (
    <BookListVisit
      key={getLocale()}
      path={`${bookSearchPath}&cursor=${encodeURIComponent(bookReviewCursor)}`}
      scenario="unavailable"
    />
  ),
};

const bookResultsEntry = `/search?${new URLSearchParams({ q: 'Weather Ledger', type: 'schema:Book' })}`;
const resultVisits = new WeakMap<HTMLDivElement, PageStoryContext>();

function prepareBookResults() {
  selectBookListReview('large');
  return () => selectBookListReview(undefined, false);
}

function bookVisit(canvasElement: HTMLElement) {
  const host = canvasElement.querySelector<HTMLDivElement>('[data-book-results-return-story]');
  const current = host && resultVisits.get(host);
  if (!current) throw new Error('The Book results router has not mounted');
  return current;
}

function BookResultsReturn({ path = bookResultsEntry }: { path?: string }) {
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
    <div ref={host} data-book-results-return-story>
      <PageStory visitor="Signed Out" path={path} prepareFixture={prepareBookResults} onReady={onReady} />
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

export const BookPageReturn: Story = {
  parameters: { __id: 'discover-search-book-results--overlay-book-return' },
  globals: { locale: 'en' },
  render: () => <BookResultsReturn />,
  play: async ({ canvasElement, userEvent }) => {
    await pageReady({ canvasElement });
    const { router } = await waitFor(() => bookVisit(canvasElement));
    const canvas = within(canvasElement);
    const resultName = { name: m.search_results() };
    const subjectId = '0193c000-0000-7000-8000-000000001150';
    const resultLink = `a[data-slot="list-row-link"][href*="/subjects/${subjectId}/"]`;
    const page = within(await searchStoryResults(canvasElement));
    const first = await page.findByRole('region', resultName);
    await expect(first.querySelector(resultLink)).toBeNull();
    const moreName = searchPageAction(m.search_window_next());
    await page.findByRole('link', moreName);
    // Storybook's Tab simulation can stall on a nested summary inside the closed coverage disclosure.
    await userEvent.click(page.getByText(m.search_context_about()));
    const refreshName = { name: m.search_context_refresh() };
    const refresh = page.queryByRole('button', refreshName) ?? page.getByRole('link', refreshName);
    refresh.focus();
    const tab = () => userEvent.tab();
    const more = await tabTo(() => page.queryByRole('link', moreName), tab);
    const cursor = new URL(more.getAttribute('href')!, 'https://rezics.invalid').searchParams.get('cursor');
    await expect(cursor).toBeTruthy();
    await userEvent.keyboard('{Enter}');

    const bookLink = () =>
      canvas.queryByRole('region', resultName)?.querySelector<HTMLAnchorElement>(resultLink) ?? null;
    await waitFor(() => expect(bookLink()).toBeVisible());
    const original = await tabTo(bookLink, tab);
    const title = original.textContent!.trim();
    const detail = original.getAttribute('href');
    const origin = router.state.location.publicHref;
    await expect(new URL(origin, 'https://rezics.invalid').searchParams.get('cursor')).toBe(cursor);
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
      expect(canvas.queryByRole('dialog', { name: m.search_label() })).toBeNull();
    });
  },
};
