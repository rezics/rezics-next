import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { bookAuthor, bookShort, bookShortSynopsis } from '../../../kernel/fixtures/book-showcase';
import { m } from '../../../paraglide/messages.js';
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

export const ShortSynopsis: Story = {
  name: 'Short synopsis and one author',
  render: () => <BookStory state="short" member={false} />,
  play: async (context) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: bookShort.label })).toBeVisible();
    const byline = within(context.canvasElement.querySelector<HTMLElement>('[data-slot="subject-creators"]')!);
    await expect(byline.getAllByRole('link')).toHaveLength(1);
    await expect(byline.getByRole('link', { name: bookAuthor.label })).toBeVisible();
    await expect(canvas.getByText(bookShortSynopsis)).toBeVisible();
    await expect(canvas.queryByText(m.subject_summary_expand(), { exact: true })).toBeNull();
    await expect(canvas.queryByRole('combobox', { name: m.library_subject_entry() })).toBeNull();
  },
};
