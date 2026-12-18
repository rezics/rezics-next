import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { bookLong, bookSummary } from '../../../kernel/fixtures/book-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { BookStory, atView, tabs } from '../../support/book-showcase-story';

const meta = {
  title: 'Book/Works/Long Multilingual Titles',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Home: Story = {
  parameters: { __id: 'pages-library-books--long-multilingual-text' },
  render: () => <BookStory state="long" />,
  play: async (context) => {
    await atView(context, 'overview');
    const title = await within(context.canvasElement).findByRole('heading', { level: 1 });
    await expect(title).toHaveTextContent(bookSummary(bookLong.id, getLocale()).label.value);
  },
};

export const ExpandLongSynopsis: Story = {
  name: 'Interaction · read the long synopsis alongside the cover controls',
  tags: ['!dev', 'interaction'],
  render: () => <BookStory state="long" />,
  play: async (context) => {
    await atView(context, 'overview');
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    const title = await canvas.findByRole('heading', { level: 1 });
    await expect(title).toHaveTextContent(bookSummary(bookLong.id, getLocale()).label.value);
    const lead = canvasElement.querySelector<HTMLElement>('[data-book-lead]')!;
    const creators = lead.querySelector<HTMLElement>('[data-slot="subject-creators"]')!;
    const toggle = within(creators).getByRole('button');
    await expect(within(creators).getAllByRole('link')).toHaveLength(3);
    await userEvent.click(toggle);
    await expect(within(creators).getAllByRole('link')).toHaveLength(5);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(toggle);
    await expect(within(creators).getAllByRole('link')).toHaveLength(3);
    await expect(lead.querySelector('[data-slot="book-tags"] > a')).toHaveAttribute(
      'href',
      expect.stringContaining('/details#work-tags'),
    );
    const rail = lead.querySelector<HTMLElement>('[data-slot="book-cover-rail"]')!;
    const summary = lead.querySelector<HTMLElement>('[data-slot="subject-summary"]')!;
    const bar = tabs(canvasElement);
    const view = canvasElement.ownerDocument.defaultView!;
    await canvasElement.ownerDocument.fonts.ready;
    const expand = within(summary).getByText(m.disclosure_show_more(), { exact: true });
    const closedHeight = summary.getBoundingClientRect().height;
    await userEvent.click(expand);
    await waitFor(() => expect(summary.getBoundingClientRect().height).toBeGreaterThan(closedHeight + 20));
    const scroll = (top: number) => view.scrollTo({ top, behavior: 'instant' });
    scroll(0);
    try {
      const leadBox = lead.getBoundingClientRect();
      const railBox = rail.getBoundingClientRect();
      const titleBox = title.getBoundingClientRect();
      const tabsBox = bar.getBoundingClientRect();
      await expect(Math.abs(tabsBox.width - leadBox.width)).toBeLessThan(2);
      await expect(tabsBox.top).toBeGreaterThanOrEqual(leadBox.bottom);
      if (view.matchMedia('(min-width: 1024px)').matches) {
        await expect(railBox.right).toBeLessThan(titleBox.left);
        const stickyTop = parseFloat(view.getComputedStyle(rail).top);
        const release = leadBox.bottom - railBox.height - stickyTop;
        const entry = Math.max(0, railBox.top - stickyTop);
        await expect(release).toBeGreaterThan(entry + 32);
        scroll((entry + release) / 2);
        await waitFor(() => expect(Math.abs(rail.getBoundingClientRect().top - stickyTop)).toBeLessThan(2));
        scroll(release + 24);
        await waitFor(() => {
          expect(rail.getBoundingClientRect().top).toBeLessThan(stickyTop - 12);
          expect(rail.getBoundingClientRect().bottom).toBeLessThanOrEqual(lead.getBoundingClientRect().bottom + 1);
        });
      } else {
        const cover = lead.querySelector('[data-slot="book-lead-cover"]')!.getBoundingClientRect();
        const identity = lead.querySelector('[data-slot="subject-identity"]')!.getBoundingClientRect();
        const actions = lead.querySelector('[data-slot="subject-primary-actions"]')!.getBoundingClientRect();
        await expect(view.getComputedStyle(rail).display).toBe('contents');
        await expect(cover.width).toBeGreaterThan(0);
        await expect(cover.right).toBeLessThan(identity.left);
        await expect(Math.abs(cover.top - identity.top)).toBeLessThan(2);
        await expect(cover.bottom).toBeLessThan(actions.top);
        await expect(identity.bottom).toBeLessThan(actions.top);
        await expect(Math.abs(actions.width - leadBox.width)).toBeLessThan(2);
        await expect(summary.getBoundingClientRect().top).toBeGreaterThan(actions.bottom);
        await expect(canvasElement.ownerDocument.documentElement.scrollWidth).toBeLessThanOrEqual(view.innerWidth);
      }
    } finally {
      scroll(0);
      const disclosure = expand.closest('details');
      if (disclosure?.open) disclosure.open = false;
    }
  },
};
