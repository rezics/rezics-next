import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';
import {
  auctionFixtureAsset,
  auctionFixtureBid,
  auctionFixtureId,
  prepareAuctionFixture,
  prepareAuctionSellerFixture,
  repeatedAuctions,
  otherAuctionItem,
  sellerAuctionAsset,
  sellerAuctionId,
  sellerAuctionItem,
  sellerAuctionName,
  sellerAuctionOpening,
} from '../../../kernel/fake/economy-auctions';
import { formatEconomyAmount } from '../../../economy/amount';
import { getLocale } from '../../../paraglide/runtime.js';
import { storyViewerId } from '../../../kernel/fake/identities';
import { m } from '../../../paraglide/messages.js';
import { preparePrivateRoute } from './private-route-fixture';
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

type AuctionAccess = 'available' | 'reserved' | 'browse' | 'receipts' | 'unavailable' | 'denied';
function changingAuctionAccess(activate: () => () => void) {
  let access: AuctionAccess;
  function prepare() {
    access = 'available';
    const releaseAuction = activate();
    const releaseRoute = preparePrivateRoute(async (path, request) => {
      if (
        path === '/v1/economy/market/items/' + sellerAuctionItem &&
        request.method === 'GET' &&
        access === 'reserved'
      ) {
        return Response.json({
          itemId: sellerAuctionItem,
          itemName: sellerAuctionName,
          generation: '7',
          marketable: true,
          reserved: true,
          listing: null,
        });
      }
      if (path !== '/v1/viewerActions' || request.method !== 'POST') return;
      const resource = { type: 'access.account', id: storyViewerId };
      if (JSON.stringify(await request.json()) !== JSON.stringify({ resources: [resource] })) return;
      if (access === 'unavailable') return Response.json({ code: 'unavailable' }, { status: 503 });
      if (access === 'receipts' || access === 'browse' || access === 'denied') {
        const operations =
          access === 'receipts'
            ? ['market.read_auctions', 'market.read_my_auctions', 'market.read_auction']
            : ['market.read_auctions'];
        const viewerActions = access === 'denied' ? [] : [{ action: 'market:read', operations }];
        return Response.json({ resources: [{ ...resource, viewerActions }] });
      }
    });
    return () => {
      releaseRoute();
      releaseAuction();
    };
  }
  return {
    prepare,
    set(next: AuctionAccess) {
      access = next;
    },
  };
}

const buyer = changingAuctionAccess(prepareAuctionFixture);
const seller = changingAuctionAccess(unlisted);

async function placeUncertainBid(canvas: ReturnType<typeof within>) {
  await userEvent.type(
    await canvas.findByLabelText(m.economy_auction_bid_input({ asset: auctionFixtureAsset })),
    formatEconomyAmount(getLocale(), '215', 2),
  );
  await userEvent.click(canvas.getByRole('button', { name: m.economy_auction_review_bid() }));
  await expect(canvas.getByText(m.economy_auction_sealed())).toBeVisible();
  await userEvent.click(canvas.getByRole('button', { name: m.economy_auction_confirm_bid() }));
  await expect(await canvas.findByText(m.economy_command_uncertain())).toBeVisible();
}

const relisted = prepareAuctionSellerFixture('relisted');
export const RepeatedAuctions: Story = {
  render: () => <PageStory visitor="Signed In" path={market} prepareFixture={relisted} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const auctions = within(await canvas.findByRole('region', { name: m.economy_auction_mine() }));
    const cue = shortenIdentifier(repeatedAuctions[1]!, repeatedAuctions);
    const link = auctions.getByRole('link', { name: new RegExp(cue) });
    await expect(auctions.getByText(cue)).toBeVisible();
    await expect(link).toHaveAttribute('href', expect.stringContaining('auction=' + repeatedAuctions[1]));
    await userEvent.click(link);
    const receipt = within(await canvas.findByRole('region', { name: m.economy_auction_detail() }));
    await expect(receipt.getByText(cue)).toBeVisible();
  },
};

export const Browse: Story = {
  render: () => <PageStory visitor="Signed In" path={market} prepareFixture={prepareAuctionFixture} />,
};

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
    await placeUncertainBid(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.economy_auction_retry_bid() }));
    const receipt = within(await canvas.findByRole('region', { name: m.economy_auction_detail() }));
    await expect(await receipt.findByText(m.economy_reserve())).toBeVisible();
    await expect(receipt.getByText(shortenIdentifier(auctionFixtureBid))).not.toBeVisible();
    await expect(receipt.queryByText(m.economy_command_accepted())).toBeNull();
    await expect(receipt.queryByRole('button', { name: m.economy_cancel_listing() })).toBeNull();
  },
};

export const BidAccessChanges: Story = {
  name: 'Bid permission withdrawn and restored before retry',
  render: () => (
    <PageStory visitor="Signed In" path={`${market}&auction=${auctionFixtureId}`} prepareFixture={buyer.prepare} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await placeUncertainBid(canvas);
    buyer.set('receipts');
    await userEvent.click(canvas.getByRole('button', { name: m.economy_refresh() }));
    await expect(await canvas.findByText(m.economy_reserve())).toBeVisible();
    await expect(canvas.queryByText(m.economy_command_uncertain())).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.economy_auction_retry_bid() })).toBeNull();
    await expect(canvas.queryByLabelText(m.economy_auction_bid_input({ asset: auctionFixtureAsset }))).toBeNull();

    buyer.set('available');
    await userEvent.click(canvas.getByRole('button', { name: m.economy_refresh() }));
    await expect(await canvas.findByText(m.economy_command_uncertain())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.economy_auction_retry_bid() }));
    await waitFor(() => expect(canvas.queryByText(m.economy_command_uncertain())).toBeNull());
    await expect(canvas.queryByRole('button', { name: m.economy_auction_retry_bid() })).toBeNull();
  },
};

async function reviewSellerListing(canvas: ReturnType<typeof within>) {
  await userEvent.type(
    canvas.getByLabelText(m.economy_auction_opening_input({ asset: sellerAuctionAsset })),
    sellerAuctionOpening,
  );
  const tomorrow = new Date(Date.now() + 86_400_000);
  const localClose = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  await fireEvent.change(canvas.getByLabelText(m.economy_auction_local_close()), { target: { value: localClose } });
  await userEvent.click(canvas.getByRole('button', { name: m.economy_auction_review_list() }));
  const review = within(await canvas.findByRole('region', { name: m.economy_auction_review_list() }));
  await expect(review.getByText(sellerAuctionName)).toBeVisible();
  await expect(review.getByText(`${sellerAuctionOpening} ${sellerAuctionAsset}`)).toBeVisible();
  await expect(review.getByText(`${formatEconomyAmount(getLocale(), '0', 2)}%`)).toBeVisible();
  return review;
}

export const SelectedCopy: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={market + '&item=' + sellerAuctionItem} prepareFixture={unlisted} />
  ),
};

export const SellerLifecycle: Story = {
  name: 'Seller Lifecycle (zero-fee points pilot)',
  parameters: {
    docs: {
      description: {
        story:
          'Choose Winter light from Inventory, list it for test points, and reopen its receipt to cancel before any bid. The custody acknowledgement arrives separately.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={market} prepareFixture={unlisted} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sellerForm = within(await canvas.findByRole('region', { name: m.economy_auction_list() }));
    const chosen = shortenIdentifier(sellerAuctionItem, [sellerAuctionItem, otherAuctionItem]);
    await userEvent.click(
      sellerForm.getByRole('button', { name: m.economy_choose_copy() + ' ' + sellerAuctionName + ' · ' + chosen }),
    );

    const asset = await canvas.findByRole('combobox', { name: m.economy_listing_asset() });
    await expect(asset).toHaveTextContent(sellerAuctionAsset);
    await expect(canvas.getByRole('heading', { name: m.economy_auction_list() })).toHaveFocus();
    await userEvent.click(asset);
    const options = within(await within(canvasElement.ownerDocument.body).findByRole('listbox'));
    await expect(options.getByRole('option', { name: sellerAuctionAsset, selected: true })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    const review = await reviewSellerListing(canvas);
    await expect(review.getByText(chosen)).toBeVisible();
    await userEvent.click(review.getByRole('button', { name: m.economy_auction_confirm_list() }));

    const initial = within(await canvas.findByRole('region', { name: m.economy_auction_detail() }));
    await expect(initial.getByText(shortenIdentifier(sellerAuctionId))).toBeInTheDocument();
    const navigation = within(canvas.getByRole('navigation', { name: m.economy_navigation() }));
    await userEvent.click(navigation.getByRole('link', { name: m.economy_overview({ page: m.economy_auctions() }) }));
    await waitFor(() => expect(canvas.queryByRole('region', { name: m.economy_auction_detail() })).toBeNull());
    const receipts = within(await canvas.findByRole('region', { name: m.economy_auction_mine() }));
    const auction = receipts.getByRole('link', { name: /Winter light/ });
    await expect(auction).toHaveAttribute('href', expect.stringContaining(`auction=${sellerAuctionId}`));
    await userEvent.click(auction);

    const reopened = within(await canvas.findByRole('region', { name: m.economy_auction_detail() }));
    await expect(reopened.getByText(shortenIdentifier(sellerAuctionId))).toBeInTheDocument();
    await userEvent.click(reopened.getByRole('button', { name: m.economy_cancel_listing() }));
    await expect(await canvas.findByText(m.economy_releasing_item(), { exact: true })).toBeVisible();
    const pending = within(canvas.getByRole('region', { name: m.economy_auction_detail() }));
    await expect(pending.getByText(m.economy_cancelled(), { exact: true })).toBeVisible();
    await expect(pending.getByText(shortenIdentifier(sellerAuctionId))).toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: m.economy_refresh() }));
    await expect(await canvas.findByText(m.economy_auction_item_released())).toBeVisible();
    const released = within(canvas.getByRole('region', { name: m.economy_auction_detail() }));
    await expect(released.getByText(shortenIdentifier(sellerAuctionId))).toBeInTheDocument();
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
    await expect(current.getByText(shortenIdentifier(sellerAuctionId))).toBeInTheDocument();
    await expect(current.getByText(m.economy_resting())).toBeVisible();
    await expect(current.queryByRole('button', { name: m.economy_cancel_listing() })).toBeNull();
    await expect(current.queryByText(m.economy_auction_your_bid())).toBeNull();
    await expect(current.queryByText(m.economy_auction_item_released())).toBeNull();
  },
};

export const SellerAccessChanges: Story = {
  name: 'Reservation and seller access change during review',
  render: () => (
    <PageStory visitor="Signed In" path={market + '&item=' + sellerAuctionItem} prepareFixture={seller.prepare} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const refresh = async (access: AuctionAccess) => {
      seller.set(access);
      await userEvent.click(canvas.getByRole('button', { name: m.economy_refresh() }));
    };
    await canvas.findByRole('combobox', { name: m.economy_listing_asset() });
    await reviewSellerListing(canvas);
    await refresh('reserved');
    await expect(await canvas.findByText(m.economy_item_reserved())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.economy_auction_confirm_list() })).toBeNull();
    await expect(canvas.queryByRole('combobox', { name: m.economy_listing_asset() })).toBeNull();

    await refresh('browse');
    await waitFor(() => expect(canvas.queryByRole('region', { name: m.economy_auction_list() })).toBeNull());
    await expect(canvas.queryByText(sellerAuctionName)).toBeNull();
    await expect(canvas.queryByRole('region', { name: m.economy_auction_mine() })).toBeNull();
    await expect(canvas.getByRole('region', { name: m.economy_open_listings() })).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.payment_methods_back() })).toHaveAttribute(
      'href',
      expect.stringContaining('/settings#account'),
    );

    await refresh('unavailable');
    await expect(await canvas.findByText(m.economy_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('region', { name: m.economy_open_listings() })).toBeNull();
    seller.set('denied');
    await userEvent.click(canvas.getByRole('button', { name: m.economy_retry() }));
    await expect(await canvas.findByText(m.economy_denied())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.economy_retry() })).toBeNull();
    await expect(canvas.queryByRole('region', { name: m.economy_auction_list() })).toBeNull();
    await expect(canvas.queryByRole('region', { name: m.economy_open_listings() })).toBeNull();
  },
};
