import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { bookAuthor, bookCoauthor, bookSummary, sideStories } from '../../../kernel/fixtures/book-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { atView, BookStory, tabs, visit } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Author and Related Works',
  id: 'atlas-author-related',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  name: 'Author profile and related works',
  render: () => <BookStory />,
  play: async (context) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    const author = await canvas.findByRole('region', { name: m.subject_about_author() });
    await expect(await canvas.findByRole('region', { name: m.work_franchise_title() })).toBeVisible();
    author.scrollIntoView({ block: 'start', behavior: 'instant' });
  },
};

export const Realm: Story = {
  name: 'Related works in a Realm',
  render: () => <BookStory realm />,
  play: async (context) => {
    await atView(context, 'overview');
    const shelf = await within(context.canvasElement).findByRole('region', { name: m.work_franchise_title() });
    shelf.scrollIntoView({ block: 'center', behavior: 'instant' });
  },
};

export const FollowAndBrowse: Story = {
  name: 'Interaction · follow the author and browse related works',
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
    const rail = await canvas.findByRole('region', { name: m.work_franchise_title() });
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
    await waitFor(() =>
      expect(less.getBoundingClientRect().top).toBeGreaterThanOrEqual(paragraphs[2]!.getBoundingClientRect().bottom),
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

    const rows = within(rail).getAllByRole('listitem');
    await expect(rows).toHaveLength(12);
    const first = bookSummary(sideStories[0]!.id, getLocale());
    await expect(rows[0]).toHaveTextContent(first.label.value);
    await expect(rows[0]).toHaveTextContent(first.description!.value.split('. ')[0]!);
    const all = within(rail).getByRole('link', { name: m.work_franchise_title() });
    const destination = new URL(all.getAttribute('href')!, window.location.origin);
    await expect(destination.pathname).toContain('/relations');
    await expect(destination.searchParams.has('cursor')).toBe(false);
    await expect(destination.searchParams.has('property')).toBe(false);
    await userEvent.click(more);
    await visit({ canvasElement }, 'classification');
    await expect(author).not.toBeVisible();
    await visit({ canvasElement }, 'overview');
    await expect(less).toBeVisible();
    await expect(rail).toBeVisible();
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
    await expect(canvas.getByRole('region', { name: m.work_franchise_title() })).toBeVisible();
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
    await expect(canvas.getByRole('region', { name: m.work_franchise_title() })).toBeVisible();
  },
};

export const UnavailableWorks: Story = {
  render: () => <BookStory state="related-unavailable" />,
  play: async (context) => {
    await atView(context, 'overview');
    const canvas = within(context.canvasElement);
    const shelf = await canvas.findByRole('region', { name: m.work_franchise_title() });
    await expect(within(shelf).getByText(m.subject_section_failed())).toBeVisible();
    await expect(await canvas.findByRole('region', { name: m.subject_about_author() })).toBeVisible();
    shelf.scrollIntoView({ block: 'center' });
  },
};

export const ChangedDirectory: Story = {
  render: () => <BookStory view="relations" relatedCursor="withdrawn" />,
  play: async (context) => {
    await atView(context, 'relations');
    const canvas = within(context.canvasElement);
    const shelf = await canvas.findByRole('region', { name: m.work_franchise_title() });
    await expect(within(shelf).getByText(m.subject_relation_changed())).toBeVisible();
    await expect(within(shelf).getByRole('link', { name: m.subject_relation_restart() })).toBeVisible();
  },
};
