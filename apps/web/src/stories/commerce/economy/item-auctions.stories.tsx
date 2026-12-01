import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  auctionFixtureAsset,
  auctionFixtureBid,
  auctionFixtureId,
  prepareAuctionFixture,
} from '../../../kernel/fake/economy-auctions';
import { m } from '../../../paraglide/messages.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Commerce/Economy/Timed Item Auctions',
  id: 'pages-economy-item-auctions',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;

export const SealedBidReceipt: StoryObj<typeof meta> = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`/economy/market?panel=auctions&auction=${auctionFixtureId}`}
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
