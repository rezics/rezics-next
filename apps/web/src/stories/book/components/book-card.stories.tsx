import type { Meta, StoryObj } from '@storybook/react-vite';
import { BookCard } from '../../../books/book-card';
import { classicBooks, classicSummary } from '../../../kernel/fixtures/classic-books';

const work = classicBooks[0]!;
const meta = {
  title: 'Book/Components/Book Card',
  component: BookCard,
  args: {
    book: {
      id: work.id,
      title: work.title.en!,
      author: work.author.label.en!,
      cover: classicSummary(work.id).cover ?? null,
    },
    href: '#book',
  },
} satisfies Meta<typeof BookCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Cover: Story = {};
export const Compact: Story = {
  args: { layout: 'compact', note: '120 chapters in the Cheng–Jia edition' },
};
export const WithoutArtwork: Story = { args: { book: { ...meta.args.book, cover: null } } };
