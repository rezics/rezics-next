import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';
import { chooseSortOption } from '../../support/sort-option';

const meta = {
  title: 'Discover/Collections/Public collection filters',
  id: 'pages-library-public-collection-filters',
  component: PageStory,
} satisfies Meta<typeof PageStory>;
export default meta;
export const Browse: StoryObj<typeof meta> = {
  args: { path: '/collections', visitor: 'Signed Out' },
};
export const RetainAndChange: StoryObj<typeof meta> = {
  args: {
    path: '/collections?curator=0192f3a0-6c1e-7b2a-9d4e-00000000bbbb&subject=0192f3a0-6c1e-7b2a-9d4e-00000000cccc',
    visitor: 'Signed Out',
  },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const orderButton = (label: string) =>
      canvas.findByRole('button', { name: `${m.collection_discovery_order_label()} ${label}` });
    const newest = await orderButton(m.collection_discovery_order_recent());
    const filters = () => canvas.getByRole('button', { name: m.collection_filters() });
    const body = within(canvasElement.ownerDocument.body);
    const applied = () => canvasElement.querySelector('[data-slot="public-collection-discovery-applied-context"]')!;
    const sortTop = newest.getBoundingClientRect().top;
    await userEvent.click(filters());
    await body.findByRole('dialog', { name: m.collection_filters() });
    await expect(applied()).toBeVisible();
    await expect(newest.getBoundingClientRect().top).toBe(sortTop);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(filters()).toHaveFocus());
    await chooseSortOption(newest, m.collection_discovery_order_popular());
    await expect(await orderButton(m.collection_discovery_order_popular())).toBeVisible();
    await userEvent.click(filters());
    const panel = await body.findByRole('dialog', { name: m.collection_filters() });
    const fields = new FormData(panel.querySelector('form')!);
    const selection = new URL(args.path, 'https://rezics.invalid').searchParams;
    await expect(fields.get('curator')).toBe(selection.get('curator'));
    await expect(fields.get('subject')).toBe(selection.get('subject'));
    await expect(fields.get('order')).toBe('popular');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(filters()).toHaveFocus());
    await expect(applied()).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.collection_filter_clear() })).toBeVisible();
  },
};
