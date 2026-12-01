import type { Meta, StoryObj } from '@storybook/react-vite';
import { bookReviewCursor } from '../../../kernel/fake/a-collection-review';
import { getLocale } from '../../../paraglide/runtime.js';
import { BookListVisit } from '../../book-list-visit';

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
