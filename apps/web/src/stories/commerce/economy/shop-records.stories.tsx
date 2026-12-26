import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { AssetShop } from '../../../economy/asset-shop-view';
import type { ShopOrder } from '../../../economy/asset-shop';
import { EconomyFrame } from '../../../economy/frame';
import { storyViewerId } from '../../../kernel/fake/identities';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const currency = { assetId: 'TEST-CREDIT', scale: 2, feeBps: 0, next: null };
const offer: ShopOrder['offer'] = {
  id: 'studio-textures',
  title: 'Paper textures',
  version: 'Autumn edition',
  kind: 'asset',
  price: '750',
  requires: [],
  productId: '01a1a000-0000-7000-8000-000000000201',
  targetId: '01a1a000-0000-7000-8000-000000000202',
  files: [{ name: 'paper.png', size: 10623, sha256: '4'.repeat(64) }],
  license: {
    name: 'Personal use',
    terms: 'Use this texture in your personal projects.',
    commercial: false,
    modify: true,
    redistribute: false,
    attribution: false,
    training: false,
    seats: 1,
  },
};
const transactions = ['80000000-0000-4000-8a00-000000000002', '80000000-0000-4000-8b00-000000000002'];
const subscriptionId = '01a1a000-0000-7000-8000-000000000301';
const createdAt = '2026-11-22T07:00:00Z';

function ShopRecords() {
  const locale = getLocale();
  return (
    <PatternStory visitor="Signed In" path="/economy/wallet">
      <AppShell>
        <EconomyFrame current="wallet" locale={locale}>
          <AssetShop
            subject={storyViewerId}
            shopSubject={undefined}
            locale={locale}
            admission={{
              browse: true,
              sales: false,
              buy: false,
              decide: false,
              listing: false,
              credit: false,
              file: false,
              submissions: false,
              publish: false,
              subscriptions: true,
              subscribe: false,
              benefit: false,
            }}
            stillOwns={() => true}
            refreshWallet={() => {}}
            request={async (request) => {
              if (request.kind === 'page')
                return {
                  kind: 'page',
                  page: {
                    ...currency,
                    offers: [],
                    orders: [
                      {
                        offer,
                        orderId: '01a1a000-0000-7000-8000-000000000203',
                        revision: 2,
                        createdAt,
                        paid: offer.price,
                        discount: '0',
                        promotion: null,
                        refunded: offer.price,
                        fee: '0',
                        proceeds: '0',
                        ownShare: null,
                        status: 'refunded',
                        downloadable: false,
                        transactions,
                      },
                    ],
                  },
                };
              if (request.kind === 'subscriptions')
                return {
                  kind: 'subscriptions',
                  page: {
                    ...currency,
                    plans: [],
                    subscriptions: [
                      {
                        subscriptionId,
                        revision: 1,
                        plan: {
                          id: 'paper-club',
                          title: 'Paper club',
                          terms: 'One month of studio textures.',
                          cadence: 'month',
                          price: '125',
                          access: [offer.id],
                          keep: 0,
                          discountTargets: [],
                          discountBps: 0,
                          credits: '0',
                        },
                        contents: [offer],
                        review: 'b'.repeat(64),
                        periodId: '01a1a000-0000-7000-8000-000000000302',
                        transactionId: '80000000-0000-4000-8000-000000000003',
                        startsAt: createdAt,
                        endsAt: '2026-12-22T07:00:00Z',
                        renewing: false,
                        active: false,
                        due: false,
                        remainingClaims: 0,
                        remainingCredits: '0',
                        claimed: [],
                        downloadable: [],
                        claimable: [],
                      },
                    ],
                  },
                };
              throw new Error('Receipt inspection must be read-only.');
            }}
          />
        </EconomyFrame>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Commerce/Economy/Shop records',
  id: 'pages-economy-shop-records',
  component: ShopRecords,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ShopRecords>;
export default meta;
type Story = StoryObj<typeof meta>;

export const RefundedPurchase: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.economy_shop_purchases() }));
    for (const [index, id] of transactions.entries()) {
      const label = index === 0 ? m.economy_shop_payment_receipt() : m.economy_shop_refund_receipt();
      const name = label + ' · ' + shortenIdentifier(id, transactions);
      await expect(await canvas.findByRole('link', { name })).toHaveAttribute(
        'href',
        '/' + getLocale() + '/economy/wallet?asset=TEST-CREDIT&transaction=' + id + '#wallet-statement',
      );
    }
  },
};
export const ExpiredSubscription: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.economy_membership_title() }));
    await expect(await canvas.findByText(shortenIdentifier(subscriptionId))).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.economy_membership_cancel() })).toBeNull();
  },
};
