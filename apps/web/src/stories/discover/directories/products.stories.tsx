import { env } from 'cloudflare:workers';
import { pickZoneName } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareCollectionDirectory } from '../../../kernel/fake/a-collection-review';
import { holdZoneDirectoryStoryRead, prepareZoneDirectoryStory } from '../../../kernel/fake/zone-directory';
import { editions } from '../../../kernel/fake/zone-static-editions';
import { getLocale } from '../../../paraglide/runtime.js';
import { productName, productsPath } from '../../../shell/product-navigation';
import { PageStory } from '../../page';

function directories() {
  const releaseCollections = prepareCollectionDirectory();
  const releaseZones = prepareZoneDirectoryStory();
  return () => {
    releaseZones();
    releaseCollections();
  };
}

function unavailableDirectory() {
  const worker = env as { ZONES_DIRECTORY_ZONE_ID?: string };
  const previous = worker.ZONES_DIRECTORY_ZONE_ID;
  worker.ZONES_DIRECTORY_ZONE_ID = '';
  return () => {
    if (previous === undefined) delete worker.ZONES_DIRECTORY_ZONE_ID;
    else worker.ZONES_DIRECTORY_ZONE_ID = previous;
  };
}

const meta = {
  title: 'Discover/Products',
  id: 'discover-products',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Choose a product, copy a direct link or explore fictional guides from the public Zone directory.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={productsPath} prepareFixture={directories} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Guest: Story = {};
export const Member: Story = {
  render: () => <PageStory visitor="Signed In" path={productsPath} prepareFixture={directories} />,
};
export const UnavailableGuides: Story = {
  render: () => <PageStory visitor="Signed Out" path={productsPath} prepareFixture={unavailableDirectory} />,
};

// Back can restore the product links before a secondary Zone read settles.
export const WithdrawnGuide: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const locale = getLocale();
    const title = pickZoneName({ labels: editions.book.name, primaryLanguage: 'en' }, locale).text;
    const directory = within(await canvas.findByRole('main'));
    const guide = await directory.findByRole('link', { name: title }, { timeout: 10_000 });
    guide.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: title }, { timeout: 10_000 });
    const read = holdZoneDirectoryStoryRead(editions.book.id);
    try {
      canvasElement.ownerDocument.defaultView!.history.back();
      await read.requested;
      const main = within(await canvas.findByRole('main'));
      const product = main.getByRole('link', { name: (text) => text.startsWith(productName('lists', locale)) });
      await expect(product).toBeVisible();
      await expect(main.queryByRole('link', { name: title })).toBeNull();
      product.focus();
      read.release();
      await waitFor(() => expect(main.getAllByRole('article')).toHaveLength(3));
      await expect(main.queryByRole('link', { name: title })).toBeNull();
      await expect(product).toHaveFocus();
    } finally {
      read.dispose();
    }
  },
};
