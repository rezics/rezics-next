import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';
import {
  auctionFixtureAsset,
  auctionFixtureBid,
  auctionFixtureId,
  prepareAuctionFixture,
  prepareAuctionSellerFixture,
  sellerAuctionAsset,
  sellerAuctionId,
  sellerAuctionItem,
  sellerAuctionOpening,
} from '../../../kernel/fake/economy-auctions';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Commerce/Economy/Timed Item Auctions',
  id: 'pages-economy-item-auctions',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const market = '/economy/market?panel=auctions';
const unlisted = prepareAuctionSellerFixture('unlisted');
const firstBid = prepareAuctionSellerFixture('first-bid');

export const SealedBidReceipt: Story = {
  name: 'Sealed Bid Receipt (250 bps example)',
  parameters: {
    docs: {
      description: {
        story:
          'General multi-asset example using scale-two test credit and a 250 bps fee. Seller pilot stories instead use scale-zero points with zero fees.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`${market}&auction=${auctionFixtureId}`}
      prepareFixture={prepareAuctionFixture}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      await canvas.findByLabelText(m.economy_auction_bid_input({ asset: auctionFixtureAsset })),
      '215',
    );
    await userEvent.click(canvas.getByRole('button', { name: m.economy_auction_review_bid() }));
    await expect(canvas.getByText(m.economy_auction_sealed())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.economy_auction_confirm_bid() }));
    await expect(await canvas.findByText(m.economy_command_uncertain())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.economy_retry() }));
    const receipt = within(await canvas.findByRole('region', { name: m.economy_auction_detail() }));
    await expect(await receipt.findByText(auctionFixtureBid)).toBeVisible();
    await expect(receipt.queryByRole('button', { name: m.economy_cancel_listing() })).toBeNull();
  },
};

export const SellerLifecycle: Story = {
  name: 'Seller Lifecycle (zero-fee points pilot)',
  parameters: {
    docs: {
      description: {
        story:
          'Find the owned item fixture-auction-seller-release, list it for test points, and reopen its receipt to cancel before any bid. The custody acknowledgement arrives separately.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={market} prepareFixture={unlisted} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const seller = within(await canvas.findByRole('region', { name: m.economy_auction_list() }));
    await userEvent.type(seller.getByLabelText(m.economy_owned_item_id()), sellerAuctionItem);
    await userEvent.click(seller.getByRole('button', { name: m.economy_find_owned_item() }));

    const asset = await canvas.findByRole('combobox', { name: m.economy_listing_asset() });
    await expect(asset).toHaveTextContent(sellerAuctionAsset);
    await expect(canvas.getByRole('heading', { name: m.economy_auction_list() })).toHaveFocus();
    await userEvent.click(asset);
    const options = within(await within(canvasElement.ownerDocument.body).findByRole('listbox'));
    await expect(options.getByRole('option', { name: sellerAuctionAsset, selected: true })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await userEvent.type(
      canvas.getByLabelText(m.economy_auction_opening_input({ asset: sellerAuctionAsset })),
      sellerAuctionOpening,
    );
    const tomorrow = new Date(Date.now() + 86_400_000);
    const localClose = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    await fireEvent.change(canvas.getByLabelText(m.economy_auction_local_close()), { target: { value: localClose } });
    await userEvent.click(canvas.getByRole('button', { name: m.economy_auction_review_list() }));
    const review = within(await canvas.findByRole('region', { name: m.economy_auction_review_list() }));
    await expect(review.getByText(sellerAuctionItem)).toBeVisible();
    await expect(review.getByText(`${sellerAuctionOpening} ${sellerAuctionAsset}`)).toBeVisible();
    await expect(review.getByText(m.economy_basis_points({ units: '0' }))).toBeVisible();
    await userEvent.click(review.getByRole('button', { name: m.economy_auction_confirm_list() }));

    const initial = within(await canvas.findByRole('region', { name: m.economy_auction_detail() }));
    await expect(initial.getByText(sellerAuctionId)).toBeVisible();
    const navigation = within(canvas.getByRole('navigation', { name: m.economy_navigation() }));
    await userEvent.click(navigation.getByRole('link', { name: m.economy_auctions() }));
    await waitFor(() => expect(canvas.queryByRole('region', { name: m.economy_auction_detail() })).toBeNull());
    const receipts = within(await canvas.findByRole('region', { name: m.economy_auction_mine() }));
    const auction = receipts.getByRole('link', { name: sellerAuctionItem });
    await expect(auction).toHaveAttribute('href', expect.stringContaining(`auction=${sellerAuctionId}`));
    await userEvent.click(auction);

    const reopened = within(await canvas.findByRole('region', { name: m.economy_auction_detail() }));
    await expect(reopened.getByText(sellerAuctionId)).toBeVisible();
    await userEvent.click(reopened.getByRole('button', { name: m.economy_cancel_listing() }));
    await expect(await canvas.findByText(m.economy_releasing_item(), { exact: true })).toBeVisible();
    const pending = within(canvas.getByRole('region', { name: m.economy_auction_detail() }));
    await expect(pending.getByText(m.economy_cancelled(), { exact: true })).toBeVisible();
    await expect(pending.getByText(sellerAuctionId)).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: m.economy_refresh() }));
    await expect(await canvas.findByText(m.economy_auction_item_released())).toBeVisible();
    const released = within(canvas.getByRole('region', { name: m.economy_auction_detail() }));
    await expect(released.getByText(sellerAuctionId)).toBeVisible();
    await expect(released.queryByRole('button', { name: m.economy_cancel_listing() })).toBeNull();
    await expect(released.queryByText(m.economy_trade_receipt())).toBeNull();
    await expect(
      within(canvas.getByRole('region', { name: m.economy_open_listings() })).getByText(m.economy_no_listings()),
    ).toBeVisible();
  },
};

export const SellerCancellationRejected: Story = {
  name: 'Seller Cancellation Rejected (first bid accepted)',
  parameters: {
    docs: {
      description: {
        story:
          'A valid sealed bid arrives while the seller has an earlier view. The cancellation is rejected. Refreshing shows the same open test-points auction without a cancellation action or private bid details.',
      },
    },
  },
  render: () => (
    <PageStory visitor="Signed In" path={`${market}&auction=${sellerAuctionId}`} prepareFixture={firstBid} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const detail = within(await canvas.findByRole('region', { name: m.economy_auction_detail() }));
    const cancel = detail.getByRole('button', { name: m.economy_cancel_listing() });
    await expect(cancel).toBeEnabled();
    await userEvent.click(cancel);
    await expect(await canvas.findByText(m.economy_command_conflict())).toBeVisible();

    await userEvent.click(canvas.getByRole('button', { name: m.economy_refresh() }));
    await waitFor(() => expect(canvas.queryByRole('button', { name: m.economy_cancel_listing() })).toBeNull());
    const current = within(await canvas.findByRole('region', { name: m.economy_auction_detail() }));
    await expect(current.getByText(sellerAuctionId)).toBeVisible();
    await expect(current.getByText(m.economy_resting())).toBeVisible();
    await expect(current.queryByRole('button', { name: m.economy_cancel_listing() })).toBeNull();
    await expect(current.queryByText(m.economy_auction_your_bid())).toBeNull();
    await expect(current.queryByText(m.economy_auction_item_released())).toBeNull();
  },
};
