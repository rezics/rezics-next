import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  missingSellerItemId,
  prepareItemSellerFixture,
  releaseSellerFixtureCustody,
  sellerAssetId,
  sellerItemId,
  sellerListingId,
  sellerPrice,
  sellerProceeds,
  sellerTradeId,
} from '../../../kernel/fake/economy-item-seller';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Commerce/Economy/Fixed-price Seller',
  id: 'pages-economy-item-seller',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Synthetic test-credit and custody scenarios on the mounted private item market.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const marketPath = '/economy/market?panel=items';
const available = prepareItemSellerFixture('available');
const sold = prepareItemSellerFixture('sold');
const denied = prepareItemSellerFixture('denied');

export const SellerLifecycle: Story = {
  render: () => <PageStory visitor="Signed In" path={marketPath} prepareFixture={available} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const seller = () => canvas.getByRole('region', { name: m.economy_sell_item() });
    const search = within(await canvas.findByRole('region', { name: m.economy_sell_item() }));
    await userEvent.type(search.getByLabelText(m.economy_owned_item_id()), sellerItemId);
    await userEvent.click(search.getByRole('button', { name: m.economy_find_owned_item() }));

    // Editing the lookup must retire the previous copy's sale form before a second lookup.
    await canvas.findByLabelText(m.economy_listing_asset());
    const lookup = within(seller()).getByLabelText(m.economy_owned_item_id());
    await userEvent.clear(lookup);
    await expect(within(seller()).queryByRole('button', { name: m.economy_list_item() })).toBeNull();
    await userEvent.type(lookup, sellerItemId);
    const asset = await canvas.findByLabelText(m.economy_listing_asset());
    await userEvent.type(asset, sellerAssetId);
    await userEvent.type(within(seller()).getByLabelText(m.economy_listing_price()), sellerPrice);
    await userEvent.click(within(seller()).getByRole('button', { name: m.economy_list_item() }));
    await expect(await canvas.findByText(m.economy_command_uncertain())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.economy_retry_listing() }));
    const cancel = await canvas.findByRole('button', { name: m.economy_cancel_listing() });
    await expect(within(seller()).getByText(sellerListingId)).toBeVisible();

    await userEvent.click(cancel);
    await expect(await canvas.findByText(m.economy_cancelled(), { exact: true })).toBeVisible();
    await expect(within(seller()).getByText(sellerListingId)).toBeVisible();
    await expect(within(seller()).getByText(m.economy_releasing_item())).toBeVisible();
    await expect(within(seller()).queryByRole('button', { name: m.economy_list_item() })).toBeNull();
    await expect(within(seller()).queryByRole('button', { name: m.economy_cancel_listing() })).toBeNull();
    await expect(
      within(canvas.getByRole('region', { name: m.economy_open_listings() })).getByText(m.economy_no_listings()),
    ).toBeVisible();

    releaseSellerFixtureCustody();
    await userEvent.click(canvas.getByRole('button', { name: m.economy_refresh() }));
    await expect(await canvas.findByLabelText(m.economy_listing_asset())).toBeVisible();
    await expect(within(seller()).getByText(m.economy_cancelled(), { exact: true })).toBeVisible();
    await expect(within(seller()).getByText(sellerListingId)).toBeVisible();
    await expect(within(seller()).queryByText(m.economy_releasing_item())).toBeNull();
  },
};

export const SellerReceipt: Story = {
  render: () => <PageStory visitor="Signed In" path={marketPath} prepareFixture={sold} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trades = within(await canvas.findByRole('region', { name: m.economy_your_item_trades() }));
    await userEvent.click(trades.getByRole('link', { name: sellerTradeId }));
    const receipt = within(await canvas.findByRole('region', { name: m.economy_selected_trade() }));
    await expect(receipt.getByText(m.economy_completed_item())).toBeVisible();
    await expect(receipt.getByText(sellerTradeId)).toBeVisible();
    await expect(receipt.getByText(m.economy_seller_net())).toBeVisible();
    await expect(receipt.getByText(sellerProceeds)).toBeVisible();
  },
};

export const SellerDenied: Story = {
  render: () => <PageStory visitor="Signed In" path={`${marketPath}&item=${sellerItemId}`} prepareFixture={denied} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.economy_denied())).toBeVisible();
    await expect(canvas.queryByRole('region', { name: m.economy_sell_item() })).toBeNull();
    await expect(canvas.queryByText(sellerItemId)).toBeNull();
  },
};

export const SellerItemMissing: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={`${marketPath}&item=${missingSellerItemId}`} prepareFixture={available} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.economy_item_not_found())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.economy_list_item() })).toBeNull();
    await expect(canvas.getByRole('region', { name: m.economy_your_item_trades() })).toBeVisible();
  },
};
