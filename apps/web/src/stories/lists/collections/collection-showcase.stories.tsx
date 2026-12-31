import { memberPageLabel } from '../../../library/collections/directory/collection-page-trail';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { collectionReviewCursor } from '../../../kernel/fake/a-collection-review';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { reviewBooks, reviewGenres, reviewId } from '../../../kernel/fixtures/collection-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { CollectionVisit } from './collection-visit-fixture';
import { m } from '../../../paraglide/messages.js';
import { pageReady } from '../../page';

const meta = {
  title: 'Lists/Collections/Collection Visit',
  id: 'pages-collections-showcase',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Read a complete Book or mixed-media Collection through the Collection and Subject routes. These synthetic fixtures supply original covers, facts and separate occurrences for repeated Subjects. Use Filters, switch List and Grid, follow a continuation, or open a Subject and return to its exact occurrence.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Books: Story = {
  name: 'Book collection',
  render: () => <CollectionVisit key={getLocale()} kind="books" />,
};
export const MixedMedia: Story = {
  name: 'Mixed books, games and animation',
  render: () => <CollectionVisit key={getLocale()} />,
};
export const GameReturn: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <CollectionVisit key={getLocale()} />,
  play: async (context) => {
    await pageReady(context);
    const root = context.canvasElement;
    const canvas = within(root);
    const games = () => root.querySelector<HTMLButtonElement>('[data-page-type="schema:VideoGame"]')!;
    const rows = () => [...root.querySelectorAll<HTMLElement>('[data-collection-member-id]')];
    await waitFor(() => expect(games()).toBeVisible());
    await userEvent.click(games());
    const views = within(canvas.getByRole('group', { name: m.library_layout() }));
    await userEvent.click(views.getByRole('button', { name: m.library_layout_grid() }));
    await waitFor(() => expect(root.querySelector('[data-collection-layout="grid"]')).toBeVisible());
    await expect(rows()).toHaveLength(2);
    await userEvent.click(within(rows()[1]!).getByRole('link'));
    await userEvent.click(await canvas.findByRole('link', { name: m.rw_collections_back() }));
    await waitFor(() => expect(root.querySelector(`#collection-member-${reviewId(505)}`)).toHaveFocus());
    await expect(games()).toHaveAttribute('aria-pressed', 'true');
    await expect(rows()).toHaveLength(2);
    await userEvent.click(
      canvas.getByRole('link', { name: (name) => name.startsWith(memberPageLabel(m.library_next_page())) }),
    );
    await waitFor(() => expect(root.querySelector(`#collection-member-${reviewId(513)}`)).toBeVisible());
    await expect(games()).toHaveAttribute('aria-pressed', 'false');
    await expect(rows()).toHaveLength(8);
  },
};
export const Member: Story = {
  render: () => <CollectionVisit key={getLocale()} member />,
};
export const Owner: Story = {
  render: () => <CollectionVisit key={getLocale()} kind="owner" member />,
};
export const Grid: Story = {
  render: () => <CollectionVisit key={getLocale()} query="layout=grid" />,
};
export const Empty: Story = {
  render: () => <CollectionVisit key={getLocale()} kind="empty" />,
};
export const SparseContinuation: Story = {
  render: () => <CollectionVisit key={getLocale()} kind="sparse" />,
};
export const BrowseSparseWindow: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <CollectionVisit key={getLocale()} kind="sparse" query="layout=grid" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const empty = () => canvas.findByRole('heading', { name: m.library_dynamic_page_reader_empty() });
    await expect(await empty()).toBeVisible();
    await expect(canvas.queryByText(m.library_collection_empty())).toBeNull();
    const more = canvas.getByRole('link', { name: (name) => name.startsWith(memberPageLabel(m.library_next_page())) });
    const address = new URL(more.getAttribute('href')!, window.location.origin);
    await expect(address.searchParams.get('cursor')).toBe(collectionReviewCursor);
    await expect(address.searchParams.get('layout')).toBe('grid');
    await userEvent.click(more);
    await expect(await canvas.findByRole('link', { name: reviewBooks[0]!.labels.en! })).toBeVisible();
    const first = canvas.getByRole('link', {
      name: (name) => name.startsWith(memberPageLabel(m.library_dynamic_page_reader_first_page())),
    });
    const firstAddress = new URL(first.getAttribute('href')!, window.location.origin);
    await expect(firstAddress.searchParams.get('cursor')).toBeNull();
    await expect(firstAddress.searchParams.get('layout')).toBe('grid');
    await userEvent.click(first);
    await expect(await empty()).toBeVisible();
  },
};
export const UnavailableRetry: Story = {
  render: () => <CollectionVisit key={getLocale()} kind="unavailable" />,
};
export const RetryLaterPage: Story = {
  tags: ['!dev', 'interaction'],
  ...UnavailableRetry,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const retry = () => canvas.findByRole('button', { name: m.library_collection_reload() });
    await userEvent.click(await retry());
    await userEvent.click(
      await canvas.findByRole('link', { name: memberPageLabel(m.subject_connections_page_status({ page: 2 })) }),
    );
    await userEvent.click(await retry());
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-collection-pager] [aria-current="page"]')).toHaveAccessibleName(
        memberPageLabel(m.subject_connections_page_status({ page: 2 })),
      ),
    );
    await expect(context.canvasElement.querySelector(`#collection-member-${reviewId(513)}`)).toBeVisible();
  },
};
export const FilteredBooks: Story = {
  render: () => (
    <CollectionVisit
      key={getLocale()}
      kind="books"
      query={new URLSearchParams({
        type: 'schema:Book',
        'f.schema:genre': reviewGenres[0].id,
        'l.schema:genre': reviewGenres[0].label,
      }).toString()}
    />
  ),
};
