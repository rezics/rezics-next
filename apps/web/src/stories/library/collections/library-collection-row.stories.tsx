import { collectionItemCount } from '../../../shell/collection-item-count';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  CollectionBrowseRow,
  CollectionCopyMenu,
  type CollectionBrowseRecord,
} from '../../../library/collections/directory/collection-browser';
import recording from '../../../kernel/recorded/library-collection.json';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';
import { recordedBrowseCollection } from './recorded-browse-collection';

const meta = {
  title: 'Library/Collections/Collection Row',
  id: 'patterns-collection-row',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The Collection title names the row link. Its count, cover and copy action use the supplied recording.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function renderCollection(visibility: 'public' | 'private', count?: number) {
  const recorded = recordedBrowseCollection();
  const collection: CollectionBrowseRecord = {
    ...recorded,
    visibility,
    ...(count !== undefined && recorded.preview.state === 'loaded'
      ? { memberCount: count, preview: { state: 'loaded', members: recorded.preview.members.slice(0, count) } }
      : {}),
  };
  return (
    <PatternStory>
      <ul className="w-full p-4">
        <CollectionBrowseRow
          collection={collection}
          menu={
            <CollectionCopyMenu
              title={collection.title!}
              onCopy={() => navigator.clipboard.writeText(`${location.origin}/collections/${collection.id}`)}
            />
          }
        />
      </ul>
    </PatternStory>
  );
}

export const Public: Story = {
  render: () => renderCollection('public'),
  play: async ({ canvasElement }) => {
    const link = await within(canvasElement).findByRole('link', { name: recording.collection.title });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', `/${getLocale()}/collections/${recording.collection.id}`);
    await expect(within(canvasElement).getByText(m.library_collection_item_count({ count: 4 }))).toBeVisible();
  },
};
export const Private: Story = {
  render: () => renderCollection('private', 1),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.library_visibility_private())).toBeVisible();
    await expect(within(canvasElement).getByText(m.library_collection_item_count_one({ count: 1 }))).toBeVisible();
  },
};
export const Empty: Story = {
  render: () => renderCollection('public', 0),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(collectionItemCount(0))).toBeVisible();
  },
};
export const MenuOpen: Story = {
  render: () => renderCollection('public'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: `${m.library_collection_actions()}: ${recording.collection.title}` }),
    );
    const copy = await within(document.body).findByText(m.library_collection_copy(), { exact: true });
    await waitFor(() => expect(copy).toBeVisible());
  },
};
