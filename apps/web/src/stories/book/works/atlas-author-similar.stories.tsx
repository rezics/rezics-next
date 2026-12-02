import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { bookAuthor } from '../../../kernel/fixtures/book-showcase';
import { atlasSimilarBooks } from '../../../kernel/fixtures/book-overview-atlas';
import { m } from '../../../paraglide/messages.js';
import { atView, BookStory, tabs } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/The Atlas of Borrowed Days · Author and similar books',
  id: 'atlas-author-similar',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => <BookStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await atView({ canvasElement }, 'overview');
    const author = await canvas.findByRole('region', { name: m.subject_about_author() });
    const rail = await canvas.findByRole('region', { name: 'Readers also enjoyed' });
    const isAfter = (before: Element, after: Element) =>
      Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);
    await expect(isAfter(tabs(canvasElement), author)).toBe(true);
    await expect(isAfter(author, rail)).toBe(true);

    const profile = within(author).getByRole('link', { name: bookAuthor.label });
    await expect(profile).toHaveAttribute('href', expect.stringContaining(bookAuthor.id));
    await waitFor(() => expect(author.querySelectorAll('[data-slot="book-author-biography"] p')).toHaveLength(3));
    await expect(await within(author).findByText('68 books')).toBeVisible();
    await expect(await within(author).findByText('275 followers')).toBeVisible();
    const follow = await within(author).findByRole('button', { name: m.library_follow() });
    await waitFor(() => expect(follow).toBeEnabled());
    await userEvent.click(follow);
    await expect(await within(author).findByRole('button', { name: m.library_follow_unfollow() })).toBeVisible();

    const shelf = rail.querySelector('[data-slot="carousel-content"]')!;
    const viewport = shelf.parentElement!;
    const slides = [...shelf.querySelectorAll('[data-slot="carousel-item"]')];
    const fullyVisible = () => {
      const area = viewport.getBoundingClientRect();
      return slides.filter((slide) => {
        const box = slide.getBoundingClientRect();
        return box.width > 0 && box.left >= area.left - 1 && box.right <= area.right + 1;
      });
    };
    await expect(slides).toHaveLength(atlasSimilarBooks.length);
    const wide = window.innerWidth >= 1024;
    await waitFor(() => expect(fullyVisible()).toHaveLength(wide ? 4 : 2));
    await expect(fullyVisible()[0]).toHaveTextContent(atlasSimilarBooks[0]!.title);
    await expect(await within(rail).findByText('Ada Finch')).toBeVisible();
    await expect(await within(rail).findByText('6,174')).toBeVisible();
    const next = await within(rail).findByRole('button', { name: 'Next similar books' });
    await userEvent.click(next);
    await waitFor(() => expect(fullyVisible()).not.toContain(slides[0]));
    await expect(within(rail).getByRole('button', { name: 'Previous similar books' })).toBeVisible();
    const all = within(rail).getByRole('link', { name: 'All similar books' });
    const destination = new URL(all.getAttribute('href')!, window.location.origin);
    await expect(destination.pathname).toContain('/relations');
    await expect(destination.searchParams.get('property')).toBe('rezics:bangumiRelatedTo');
  },
};
