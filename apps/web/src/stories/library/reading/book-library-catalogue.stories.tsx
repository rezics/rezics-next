import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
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
  play: async ({ canvas }) => {
    const input = await canvas.findByRole('searchbox', {
      name: (name) => name.startsWith(m.book_curate_search()) && name.includes(m.books_catalogue_new_tab()),
    });
    await expect(input).toBeVisible();
    const type = await canvas.findByRole('combobox', { name: m.books_catalogue_kind() });
    const form = type.closest('form')!;
    await expect(form).toHaveAttribute('action', `/${getLocale()}/search`);
    await expect(new FormData(form).get('type')).toBe('schema:Book');
  },
};
export const MemberShelfHandoff: Story = {
  render: () => <BookListVisit key={getLocale()} member />,
};
