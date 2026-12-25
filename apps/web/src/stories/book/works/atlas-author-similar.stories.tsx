import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { bookAuthor, bookCoauthor } from '../../../kernel/fixtures/book-showcase';
import { atlasSimilarBooks } from '../../../kernel/fixtures/book-overview-atlas';
import { m } from '../../../paraglide/messages.js';
import { atView, BookStory, tabs, visit } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Author and Similar Books',
  id: 'atlas-author-similar',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  name: 'Author profile and recommendations',
  render: () => <BookStory />,
  play: async (context) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    const author = await canvas.findByRole('region', { name: m.subject_about_author() });
    await expect(await canvas.findByRole('region', { name: 'Readers also enjoyed' })).toBeVisible();
    author.scrollIntoView({ block: 'start', behavior: 'instant' });
  },
};

export const FollowAndBrowse: Story = {
  name: 'Interaction · follow the author and browse similar books',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await atView({ canvasElement }, 'overview');
    // The first reading can remount when the member arrives. Locate the author in the settled page.
    const biography = await waitFor(() => {
      const passage = canvasElement.querySelector<HTMLElement>('[data-slot="book-author-biography"]');
      expect(passage).toBeVisible();
      return passage!;
    });
    const author = canvas.getByRole('region', { name: m.subject_about_author() });
    const rail = await canvas.findByRole('region', { name: 'Readers also enjoyed' });
    const isAfter = (before: Element, after: Element) =>
      Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);
    await expect(isAfter(tabs(canvasElement), author)).toBe(true);
    await expect(isAfter(author, rail)).toBe(true);

    const profile = within(author).getByRole('link', { name: bookAuthor.label });
    await expect(profile).toHaveAttribute('href', expect.stringContaining(bookAuthor.id));
    const follow = await within(author).findByRole('button', {
      name: `${m.library_follow()} · ${m.library_visibility_private()}`,
    });
    const avatar = author.querySelector('[data-slot="avatar"]')!;
    const centerY = (element: Element) => {
      const { top, height } = element.getBoundingClientRect();
      return top + height / 2;
    };
    const more = await within(biography).findByText(m.disclosure_more(), { exact: true });
    await userEvent.click(more);
    await expect(biography.getBoundingClientRect().width).toBeCloseTo(author.getBoundingClientRect().width);
    const paragraphs = biography.querySelectorAll('details p');
    await expect(paragraphs).toHaveLength(3);
    await expect(paragraphs[0]!.getBoundingClientRect().width).toBeCloseTo(biography.getBoundingClientRect().width);
    const less = within(biography).getByText(m.disclosure_less(), { exact: true });
    await expect(less.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      paragraphs[2]!.getBoundingClientRect().bottom,
    );
    await expect(Math.abs(centerY(follow) - centerY(avatar))).toBeLessThan(1);
    await userEvent.click(less);
    await expect(more).toBeVisible();
    await expect(await within(author).findByText(m.book_overview_author_books({ count: '68' }))).toBeVisible();
    await expect(await within(author).findByText(m.book_overview_author_followers({ count: '275' }))).toBeVisible();
    await waitFor(() => expect(follow).toBeEnabled());
    await expect(Math.abs(centerY(follow) - centerY(avatar))).toBeLessThan(1);
    await userEvent.click(follow);
    await userEvent.click(await within(author).findByRole('button', { name: m.library_following() }));
    const unfollow = await within(author.ownerDocument.body).findByRole('button', {
      name: m.library_follow_unfollow(),
    });
    await userEvent.click(unfollow);
    await expect(
      await within(author).findByRole('button', { name: `${m.library_follow()} · ${m.library_visibility_private()}` }),
    ).toBeEnabled();

    const shelf = rail.querySelector('[data-slot="carousel-content"]')!;
    const viewport = shelf.parentElement!;
    const cards = [...shelf.querySelectorAll('[data-slot="cover-card"]')];
    const fullyVisible = () => {
      const area = viewport.getBoundingClientRect();
      return cards.filter((card) => {
        const box = card.getBoundingClientRect();
        return box.width > 0 && box.left >= area.left - 1 && box.right <= area.right + 1;
      });
    };
    await expect(cards).toHaveLength(atlasSimilarBooks.length);
    const hero = canvasElement.querySelector('[data-slot="book-lead-cover"]')!;
    const cover = cards[0]!.querySelector('[data-slot="cover"]')!;
    await waitFor(() => expect(fullyVisible().length).toBeGreaterThanOrEqual(3));
    await expect(cover.getBoundingClientRect().height).toBeGreaterThan(0);
    await expect(cover.getBoundingClientRect().height).toBeLessThan(hero.getBoundingClientRect().height);
    await expect(fullyVisible()[0]).toHaveTextContent(atlasSimilarBooks[0]!.title);
    await expect(await within(rail).findByText('Ada Finch')).toBeVisible();
    await expect(await within(rail).findByText('6,174')).toBeVisible();
    const next = await within(rail).findByRole('button', { name: 'Next similar books' });
    await userEvent.click(next);
    await waitFor(() => expect(fullyVisible()).not.toContain(cards[0]));
    await userEvent.click(more);
    await visit({ canvasElement }, 'classification');
    await expect(author).not.toBeVisible();
    await visit({ canvasElement }, 'overview');
    await expect(less).toBeVisible();
    await expect(author).toBeVisible();
    await expect(fullyVisible()).not.toContain(cards[0]);
    const previous = await within(rail).findByRole('button', { name: 'Previous similar books' });
    await userEvent.click(previous);
    await waitFor(() => expect(fullyVisible()[0]).toBe(cards[0]));
    const all = within(rail).getByRole('link', { name: 'All similar books' });
    const destination = new URL(all.getAttribute('href')!, window.location.origin);
    await expect(destination.pathname).toContain('/relations');
    await expect(destination.searchParams.get('property')).toBe('rezics:bangumiRelatedTo');
    await expect(destination.searchParams.get('node')).toBe('out-related');
  },
};

export const WithheldFirstAuthor: Story = {
  render: () => <BookStory state="withheld-author" />,
  play: async (context) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    const byline = within(context.canvasElement.querySelector<HTMLElement>('[data-slot="subject-creators"]')!);
    await expect(byline.getByRole('link', { name: bookCoauthor.label })).toBeVisible();
    await expect(byline.queryByRole('link', { name: bookAuthor.label })).toBeNull();
    await expect(canvas.queryByRole('region', { name: m.subject_about_author() })).toBeNull();
    await expect(canvas.getByRole('region', { name: 'Readers also enjoyed' })).toBeVisible();
  },
};

export const UnavailableBiography: Story = {
  render: () => <BookStory state="unavailable-author" />,
  play: async (context) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    const region = await canvas.findByRole('region', { name: m.subject_about_author() });
    const author = within(region);
    await expect(author.getByRole('link', { name: bookAuthor.label })).toBeVisible();
    await expect(await author.findByText(m.book_overview_author_books({ count: '68' }))).toBeVisible();
    await expect(
      await author.findByRole('button', { name: `${m.library_follow()} · ${m.library_visibility_private()}` }),
    ).toBeEnabled();
    await expect(region.querySelector('[data-slot="book-author-biography"]')).toBeNull();
    await expect(canvas.getByRole('region', { name: 'Readers also enjoyed' })).toBeVisible();
  },
};
