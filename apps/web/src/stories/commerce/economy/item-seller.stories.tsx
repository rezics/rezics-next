import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { economyAmountInput, formatEconomyAmount } from '../../../economy/amount';
import { getLocale } from '../../../paraglide/runtime.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  missingSellerItemId,
  prepareItemSellerFixture,
  releaseSellerFixtureCustody,
  repeatedTrades,
  sellerAssetId,
  sellerItemId,
  sellerItemName,
  otherSellerItemId,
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
const directLookup = prepareItemSellerFixture('market-only');
const sold = prepareItemSellerFixture('sold');
const denied = prepareItemSellerFixture('denied');

export const SelectedCopy: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={`${marketPath}&item=${sellerItemId}`} prepareFixture={available} />
  ),
};

export const ChooseCopy: Story = {
  render: () => <PageStory visitor="Signed In" path={marketPath} prepareFixture={available} />,
};

export const MarketOnly: Story = {
  render: () => <PageStory visitor="Signed In" path={marketPath} prepareFixture={directLookup} />,
};

export const SellerLifecycle: Story = {
  render: () => <PageStory visitor="Signed In" path={marketPath} prepareFixture={available} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const seller = () => canvas.getByRole('region', { name: m.economy_sell_item() });
    const copies = [sellerItemId, otherSellerItemId];
    const choose = async (id: string) => {
      const copy = await canvas.findByText(shortenIdentifier(id, copies));
      await userEvent.click(
        within(copy.closest('li')!).getByRole('button', { name: new RegExp(m.economy_choose_copy()) }),
      );
    };
    await choose(otherSellerItemId);
    await userEvent.click(await canvas.findByRole('button', { name: m.economy_change_item() }));
    await choose(sellerItemId);
    const price = await canvas.findByLabelText(m.economy_asking_price({ asset: sellerAssetId }));
    await userEvent.type(price, economyAmountInput(getLocale(), sellerPrice, 2) + '1');
    const review = within(seller()).getByRole('button', { name: m.economy_review_listing() });
    await expect(review).toBeDisabled();
    await userEvent.keyboard('{Backspace}');
    await userEvent.click(review);
    const reviewed = within(await canvas.findByRole('region', { name: m.economy_review_listing() }));
    await expect(reviewed.getByText(sellerItemName)).toBeVisible();
    const chosen = shortenIdentifier(sellerItemId, copies);
    await expect(reviewed.getByText(chosen)).toBeVisible();
    await expect(
      reviewed.getByText(`${formatEconomyAmount(getLocale(), sellerPrice, 2)} ${sellerAssetId}`),
    ).toBeVisible();
    await userEvent.click(reviewed.getByRole('button', { name: m.economy_list_item() }));
    await expect(await canvas.findByText(m.economy_command_uncertain())).toBeVisible();
    await expect(within(seller()).getByText(chosen)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.economy_retry_listing() }));
    const cancel = await canvas.findByRole('button', { name: m.economy_cancel_listing() });
    await expect(within(seller()).getByText(shortenIdentifier(sellerListingId))).toBeVisible();

    await userEvent.click(cancel);
    await expect(await canvas.findByText(m.economy_cancelled(), { exact: true })).toBeVisible();
    await expect(within(seller()).getByText(shortenIdentifier(sellerListingId))).toBeVisible();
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
    await expect(within(seller()).getByText(shortenIdentifier(sellerListingId))).toBeVisible();
    await expect(within(seller()).queryByText(m.economy_releasing_item())).toBeNull();
  },
};

const resold = prepareItemSellerFixture('resold');
export const RepeatedTrades: Story = {
  render: () => <PageStory visitor="Signed In" path={marketPath} prepareFixture={resold} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trades = within(await canvas.findByRole('region', { name: m.economy_your_item_trades() }));
    const cue = shortenIdentifier(repeatedTrades[1]!, repeatedTrades.slice(0, 2));
    const link = trades.getByRole('link', { name: new RegExp(cue) });
    await expect(trades.getByText(cue)).toBeVisible();
    await expect(link).toHaveAttribute('href', expect.stringContaining('receipt=' + repeatedTrades[1]));
    await expect(trades.getByRole('link', { name: sellerItemName })).toBeVisible();
    await userEvent.click(link);
    const receipt = within(await canvas.findByRole('region', { name: m.economy_selected_trade() }));
    await expect(receipt.getByText(cue)).toBeVisible();
  },
};

export const SellerReceipt: Story = {
  render: () => <PageStory visitor="Signed In" path={marketPath} prepareFixture={sold} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trades = within(await canvas.findByRole('region', { name: m.economy_your_item_trades() }));
    await userEvent.click(trades.getByRole('link', { name: /Northwind/ }));
    const receipt = within(await canvas.findByRole('region', { name: m.economy_selected_trade() }));
    await expect(receipt.getByText(m.economy_completed_item())).toBeVisible();
    await expect(receipt.getByText(shortenIdentifier(sellerTradeId))).toBeVisible();
    await expect(receipt.getByText(m.economy_auction_seller_proceeds())).toBeVisible();
    await expect(
      receipt.getByText(`${formatEconomyAmount(getLocale(), sellerProceeds, 2)} ${sellerAssetId}`),
    ).toBeVisible();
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
