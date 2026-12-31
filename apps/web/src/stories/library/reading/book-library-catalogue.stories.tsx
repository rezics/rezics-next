import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { bookCharacterFilter } from '@rezics/filter';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { setCopiesStoryMode } from '../../../kernel/fake/copies-page-stories';
import { bookReviewCursor, selectBookListReview } from '../../../kernel/fake/a-collection-review';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { bookEditions } from '../../../kernel/fixtures/book-showcase';
import { PageStory, type PageStoryContext } from '../../page';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { reviewLiterary } from '../../../kernel/fixtures/collection-showcase';
import { almanacCatalogue } from '../../discover/search/glass-almanac';
import { BookListVisit, browseBooks } from '../../book/book-list-visit';

const meta = {
  title: 'Book/Catalogue',
  id: 'pages-books-catalogue',
  parameters: {
    layout: 'fullscreen',
    admitted: [...defaultStoryAdmissions, 'search', 'search_advanced'],
    docs: {
      description: {
        component:
          'Browse books, series and editions in the public catalogue. Select a length or tag, then use the header to search by title with those filters. The classics have no recorded character counts. Invented titles cover each length and tag.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const publicBooks = { catalogue: [...browseBooks.catalogue, ...almanacCatalogue, ...reviewLiterary] };
const titles = '[data-search-results] a[data-slot="list-row-link"]';

export const PublicEntry: Story = {
  globals: { visitor: 'guest' },
  render: () => <BookListVisit key={getLocale()} scenario={publicBooks} />,
  play: async ({ canvas, canvasElement }) => {
    const input = await canvas.findByRole('searchbox', {
      name: m.book_curate_search(),
    });
    await expect(input).toBeVisible();
    await expect(canvas.queryByRole('combobox', { name: m.books_catalogue_kind() })).toBeNull();
    const form = canvasElement.querySelector<HTMLFormElement>('[data-slot="book-catalogue-search"]')!;
    await expect(form).not.toBeVisible();
    await expect(
      await canvas.findByRole('link', { name: (name) => name.includes(m.library_sign_in()) }),
    ).toHaveAttribute('href', `/${getLocale()}/library`);
    await expect(form).toHaveAttribute('action', `/${getLocale()}/search`);
    await expect(new FormData(form).get('type')).toBe('schema:Book');
    await waitFor(() => expect(canvasElement.querySelectorAll(titles).length).toBeGreaterThan(3));
  },
};

export const CatalogueFilters: Story = {
  name: 'Choose genres, character ranges and public tags',
  render: () => <BookListVisit key={getLocale()} scenario={publicBooks} />,
  play: async ({ canvasElement, userEvent }) => {
    await waitFor(() => expect(canvasElement.querySelector(titles)).toBeVisible(), { timeout: 15000 });
    const desktop = window.matchMedia('(min-width: 1024px)').matches;
    if (!desktop) await userEvent.click(canvasElement.querySelector<HTMLButtonElement>('#search-filter-entry')!);
    await waitFor(
      () => {
        const stack = canvasElement.ownerDocument.querySelector('[role="dialog"] [data-filter-panel="stack"]');
        const rail = desktop ? canvasElement.querySelector('[data-filter-panel="side"]') : stack;
        const row = desktop ? canvasElement.querySelector('[data-filter-panel="top"]') : stack;
        expect(rail).toHaveTextContent('Archives');
        expect(row).toHaveTextContent(m.search_book_characters());
        if (desktop) expect(rail).not.toHaveTextContent(m.search_book_characters());
      },
      { timeout: 15000 },
    );
  },
};

export const LongBooks: Story = {
  name: 'Browse long books before searching by title',
  render: () => (
    <BookListVisit
      key={getLocale()}
      path={
        '/books?' +
        new URLSearchParams({
          view: 'catalogue',
          type: 'schema:Book',
          condition: JSON.stringify(bookCharacterFilter(['1m-plus'])),
        })
      }
      scenario={publicBooks}
    />
  ),
};

let catalogueVisit: PageStoryContext | undefined;
function rememberVisit(visit: PageStoryContext) {
  catalogueVisit = visit;
  return () => {
    if (catalogueVisit === visit) catalogueVisit = undefined;
  };
}

const pageTwo = new URLSearchParams({
  view: 'catalogue',
  type: 'schema:Book',
  condition: JSON.stringify(bookCharacterFilter(['100k-200k', '500k-1m', '1m-plus'])),
  cursor: bookReviewCursor,
});

export const FilteredTitleReturn: Story = {
  tags: ['!dev', '!autodocs', 'interaction'],
  render: () => <BookListVisit path={'/books?' + pageTwo} scenario={publicBooks} onReady={rememberVisit} />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const links = () => [...canvasElement.querySelectorAll<HTMLAnchorElement>(titles)].map((link) => link.href);
    await waitFor(() => expect(links()).toHaveLength(2));
    const { router } = catalogueVisit!;
    const origin = router.state.location.publicHref;
    const original = links();
    const field = await canvas.findByRole('searchbox', { name: m.book_curate_search() });
    await userEvent.click(field);
    await userEvent.paste('Glass Almanac');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(links()).toHaveLength(4));
    const destination = new URL(router.state.location.publicHref, window.location.href);
    expect(destination.pathname).toBe(`/${getLocale()}/search`);
    expect(destination.searchParams.get('q')).toBe('Glass Almanac');
    expect(destination.searchParams.get('type')).toBe('schema:Book');
    expect(destination.searchParams.get('condition')).toBe(pageTwo.get('condition'));
    expect(destination.searchParams.has('view')).toBe(false);
    expect(destination.searchParams.has('cursor')).toBe(false);
    router.history.back();
    await waitFor(() => {
      expect(router.state.location.publicHref).toBe(origin);
      expect(links()).toEqual(original);
    });
  },
};

export const OneBook: Story = {
  render: () => <BookListVisit key={getLocale()} scenario="sparse" />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll(titles)).toHaveLength(1));
  },
};

export const CatalogueUnavailable: Story = {
  render: () => <BookListVisit key={getLocale()} scenario="unavailable" />,
  play: async ({ canvasElement, userEvent }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-search-recovery="unavailable"]')).toBeVisible());
    const scope = canvasElement.querySelector<HTMLButtonElement>('[data-search-scope]')!;
    await userEvent.click(scope);
    await waitFor(() =>
      expect(canvasElement.ownerDocument.querySelectorAll('[data-slot="book-catalogue-types"] a')).toHaveLength(3),
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(scope).toHaveFocus());
  },
};

export const MemberShelfHandoff: Story = {
  globals: { visitor: 'member' },
  render: () => <BookListVisit key={getLocale()} />,
};

function prepareComparison() {
  const releaseRequests = prepareStoryServerRequests();
  setCopiesStoryMode('none');
  const release = prepareBookShowcase('isbn-comparison');
  selectBookListReview('large');
  return () => {
    setCopiesStoryMode('many');
    releaseRequests();
    selectBookListReview(undefined, false);
    release();
  };
}

export const CompareEditions: Story = {
  name: 'Choose a printing for my library',
  render: () => (
    <PageStory
      path="/books?view=catalogue"
      visitor="Signed In"
      credentialMode="session"
      prepareFixture={prepareComparison}
      previewNewTabs
    />
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const input = await canvas.findByRole('searchbox', { name: m.book_curate_search() });
    await userEvent.click(input);
    await userEvent.paste('ISBN-10: 4-9910000-2-5');
    await userEvent.keyboard('{Enter}');
    const rows = await canvas.findAllByRole('button', { name: (name) => name.startsWith(m.changes_current()) });
    await expect(rows).toHaveLength(2);
    await expect(canvasElement.querySelector('[data-search-results]')).toBeNull();
    for (const row of rows) await userEvent.click(row);
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-isbn-edition] dl')).toHaveLength(2));
    for (const edition of [bookEditions[2]!, bookEditions[3]!]) {
      const copy = canvasElement.querySelector(`[data-isbn-edition="${edition.id}"] [data-isbn-action="copy"]`);
      await expect(copy).toHaveAttribute('href', `/${getLocale()}/library/copies?subjectId=${edition.id}`);
    }
  },
};
