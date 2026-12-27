import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { setCopiesStoryMode } from '../../../kernel/fake/copies-page-stories';
import { selectBookListReview } from '../../../kernel/fake/a-collection-review';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { bookEditions } from '../../../kernel/fixtures/book-showcase';
import { PageStory } from '../../page';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { BookListVisit } from '../../book/book-list-visit';

const meta = {
  title: 'Library/Reading/Book Library Visit',
  id: 'pages-books-catalogue',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Book catalogue opens the application Search, Subject and Library routes in the same preview. Book results use the shared public-domain classics with sourced artwork. The personal shelf uses recorded Library responses.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const PublicEntry: Story = {
  render: () => <BookListVisit key={getLocale()} />,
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
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-slot="book-catalogue-sample"] a')).toHaveLength(3),
    );
  },
};
export const OneBook: Story = {
  render: () => <BookListVisit key={getLocale()} scenario="sparse" />,
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-slot="book-catalogue-sample"] a')).toHaveLength(1),
    );
  },
};

export const SampleUnavailable: Story = {
  render: () => <BookListVisit key={getLocale()} scenario="unavailable" />,
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      expect(canvasElement.querySelectorAll('[data-slot="book-catalogue-types"] a')).toHaveLength(3);
      expect(canvasElement.querySelector('[data-slot="book-catalogue-sample"]')).toBeNull();
    });
  },
};

export const MemberShelfHandoff: Story = {
  render: () => <BookListVisit key={getLocale()} member />,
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
    await expect(canvasElement.querySelector('[data-slot="book-catalogue-sample"]')).toBeNull();
    for (const row of rows) await userEvent.click(row);
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-isbn-edition] dl')).toHaveLength(2));
    for (const edition of [bookEditions[2]!, bookEditions[3]!]) {
      const copy = canvasElement.querySelector(`[data-isbn-edition="${edition.id}"] [data-isbn-action="copy"]`);
      await expect(copy).toHaveAttribute('href', `/${getLocale()}/library/copies?subjectId=${edition.id}`);
    }
  },
};
