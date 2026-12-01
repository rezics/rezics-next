import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { BookStory, atView } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/A Map Still Unfolding',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  parameters: { __id: 'pages-library-books--sparse-data' },
  render: () => <BookStory state="sparse" member={false} />,
  play: async (context) => {
    await atView(context, 'overview');
    await expect(
      await within(context.canvasElement).findByRole('heading', { level: 1, name: 'A Map Still Unfolding' }),
    ).toBeVisible();
  },
};
