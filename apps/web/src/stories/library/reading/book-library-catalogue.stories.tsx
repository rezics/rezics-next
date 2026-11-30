import type { Meta, StoryObj } from '@storybook/react-vite';
import { getLocale } from '../../../paraglide/runtime.js';
import { BookListVisit } from '../../book-list-visit';

const meta = {
  title: 'Library/Reading/Book Library Visit',
  id: 'pages-books-catalogue',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The Book Library entry opens the application Search, Subject and Library routes in the same preview. Book, Series and Edition results use illustrative responses with original local artwork. The personal shelf uses recorded Library responses.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const PublicEntry: Story = {
  render: () => <BookListVisit key={getLocale()} />,
};
export const MemberShelfHandoff: Story = {
  render: () => <BookListVisit key={getLocale()} member />,
};
