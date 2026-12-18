import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { bookAuthor, bookShort, bookShortSynopsis } from '../../../kernel/fixtures/book-showcase';
import { m } from '../../../paraglide/messages.js';
import { BookStory, atView } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Missing Metadata',
  id: 'book-works-a-map-still-unfolding',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  parameters: { __id: 'pages-library-books--sparse-data' },
  render: () => <BookStory state="sparse" />,
  play: async (context) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: 'A Map Still Unfolding' })).toBeVisible();
    await expect(canvas.queryByRole('region', { name: m.subject_about_author() })).toBeNull();
    await expect(canvas.queryByRole('region', { name: 'Readers also enjoyed' })).toBeNull();
  },
};

export const ShortSynopsis: Story = {
  name: 'Guest · Short synopsis and one author',
  render: () => <BookStory state="short" member={false} />,
  play: async (context) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: bookShort.label })).toBeVisible();
    const byline = within(context.canvasElement.querySelector<HTMLElement>('[data-slot="subject-creators"]')!);
    await expect(byline.getAllByRole('link')).toHaveLength(1);
    await expect(byline.getByRole('link', { name: bookAuthor.label })).toBeVisible();
    const author = within(await canvas.findByRole('region', { name: m.subject_about_author() }));
    await expect(author.getByRole('link', { name: bookAuthor.label })).toBeVisible();
    await expect(await author.findByText(m.book_overview_author_books({ count: '68' }))).toBeVisible();
    await expect(author.queryByText(/followers/)).toBeNull();
    await expect(author.queryByRole('button', { name: m.library_follow() })).toBeNull();
    await expect(canvas.getByText(bookShortSynopsis)).toBeVisible();
    await expect(
      context.canvasElement.querySelector('[data-slot="subject-summary"] [data-slot="summary-disclosure"]'),
    ).toBeNull();
    await expect(canvas.queryByRole('combobox', { name: m.library_subject_entry() })).toBeNull();
  },
};
