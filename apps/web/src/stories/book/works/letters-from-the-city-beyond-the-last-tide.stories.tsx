import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { bookLong, bookSummary } from '../../../kernel/fixtures/book-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { BookStory, atView } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Letters from the City Beyond the Last Tide',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  parameters: { __id: 'pages-library-books--long-multilingual-text' },
  render: () => <BookStory state="long" />,
  play: async (context) => {
    await atView(context, 'overview');
    await expect(await within(context.canvasElement).findByRole('heading', { level: 1 })).toHaveTextContent(
      bookSummary(bookLong.id, getLocale()).label.value,
    );
  },
};
