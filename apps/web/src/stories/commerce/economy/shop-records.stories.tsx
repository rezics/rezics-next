import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { AccountPicker } from '../../../accounts/account-picker';
import { AssetShop } from '../../../economy/asset-shop-view';
import type { MembershipPage, ShopOrder, ShopPage } from '../../../economy/asset-shop';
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

const refund: ShopOrder = {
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
  support: {
    issue: 'file',
    diagnostic: 'none',
    status: 'answered',
    deliverable: false,
    updatedAt: createdAt,
    reply: 'This order was refunded. Check your newer purchase for access.',
  },
  downloadable: false,
  transactions,
};
const expired: MembershipPage['subscriptions'][number] = {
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
};
const studio: ShopOrder['offer'] = {
  ...offer,
  id: 'team-textures',
  license: {
    ...offer.license,
    name: 'Studio use',
    seats: 5,
    commercial: true,
    terms: 'Include these textures in finished client work. Keep the source files within your team.',
  },
};
const offers: ShopPage['offers'] = [offer, studio].map((item, index) => ({
  ...item,
  owned: true,
  active: true,
  stamp: String(index).repeat(64),
  delivery:
    index === 0
      ? {
          kind: 'order' as const,
          orderId: '01a1a000-0000-7000-8100-000000000203',
          status: 'settled' as const,
          transactionId: '80000000-0000-4000-8c00-000000000002',
        }
      : { kind: 'claim' as const, subscriptionId, transactionId: expired.transactionId },
  sale: null,
}));
const earlierRefund: ShopOrder = {
  ...refund,
  offer: {
    ...offer,
    license: {
      ...offer.license,
      name: 'Personal use (first edition)',
      terms: 'Use this texture in a single personal project.',
    },
  },
};
const purchase: ShopOrder = {
  ...refund,
  orderId: '01a1a000-0000-7000-8100-000000000203',
  createdAt: '2026-12-01T07:00:00Z',
  status: 'settled',
  support: {
    issue: 'launch',
    diagnostic: 'launcher',
    status: 'pending',
    deliverable: true,
    updatedAt: '2026-12-02T10:00:00Z',
  },
  downloadable: true,
  refunded: '0',
  proceeds: offer.price,
  transactions: ['80000000-0000-4000-8c00-000000000002'],
};
const older = Array.from({ length: 11 }, (_, index): ShopOrder => ({
  ...refund,
  orderId: '01a1a000-0000-7000-8000-000000000' + (202 - index),
  createdAt: new Date(Date.parse(createdAt) - (index + 1) * 86400000).toISOString(),
  offer: {
    ...offer,
    id: 'paper-' + index,
    targetId: '01a1a000-0000-7000-8000-000000000' + (401 + index),
    version: 'Archive ' + (11 - index),
  },
  transactions: [0, 1].map((n) => '80000000-0000-4000-8000-000000000' + (200 - index * 2 - n)),
}));
const club = {
  ...expired,
  plan: { ...expired.plan, access: [offer.id, studio.id], keep: 1 },
  contents: [offer, studio],
  claimed: [studio.id],
  downloadable: [studio.id],
};

// The retained kit and returned locale have independent terms and payment records.
const kit = {
  ...offer,
  id: 'festival-kit',
  title: 'Festival kit',
  version: '1.0',
  kind: 'bundle' as const,
  price: '200',
  requires: ['quay-locale'],
  owned: true,
  active: false,
  stamp: '3'.repeat(64),
  sale: null,
  delivery: {
    kind: 'order' as const,
    status: 'settled' as const,
    orderId: purchase.orderId,
    transactionId: purchase.transactions[0]!,
  },
};
const localePack = {
  ...offer,
  id: 'quay-locale',
  title: 'Quay lights',
  license: { ...offer.license, terms: 'Use this language pack in your personal game.' },
  version: '1.0',
  kind: 'package' as const,
  productId: '01a1a000-0000-7000-8000-000000000801',
  targetId: '01a1a000-0000-7000-8000-000000000802',
  price: '120',
  owned: false,
  active: true,
  stamp: '5'.repeat(64),
  sale: null,
  files: [{ name: 'lights.zip', sha256: '9'.repeat(64), size: 33 * 1024 ** 2 }],
};
const returnedLocale = {
  ...refund,
  offer: localePack,
  paid: '108',
  discount: '12',
  promotion: 'Quay sale',
  refunded: '108',
};

function ShopRecords({
  compare = false,
  pinned = false,
  detail = false,
  repair = false,
  report = false,
}: {
  compare?: boolean;
  pinned?: boolean;
  detail?: boolean;
  repair?: boolean;
  report?: boolean;
}) {
  const locale = getLocale();
  return (
    <PatternStory visitor="Signed In" path="/economy/wallet">
      <AppShell>
        <EconomyFrame current="wallet" locale={locale}>
          <AssetShop
            AccountPicker={AccountPicker}
            subject={storyViewerId}
            shopOrder={detail ? purchase.orderId : undefined}
            shopSubject={repair ? kit.targetId : pinned ? studio.targetId : undefined}
            shopOffer={pinned ? studio.id : undefined}
            shopStamp={pinned ? offers[1]!.stamp : undefined}
            locale={locale}
            admission={{
              browse: true,
              sales: report,
              buy: repair,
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
              if (request.kind === 'page' && request.seller && report) {
                const orders = [purchase, returnedLocale].map(({ support: _, ...row }) => ({
                  ...row,
                  downloadable: false,
                  ownShare: row.status === 'settled' ? row.paid : '0',
                  transactions: row.status === 'settled' ? [expired.transactionId] : [],
                }));
                return { kind: 'page', page: { ...currency, orders, offers: [] } };
              }
              if (request.kind === 'page' && !request.seller) {
                if (repair)
                  return { kind: 'page', page: { ...currency, offers: [kit, localePack], orders: [returnedLocale] } };
                if (request.orderId)
                  return {
                    kind: 'page',
                    page: { ...currency, offers, orders: request.orderId === purchase.orderId ? [purchase] : [] },
                  };
                if (request.before && request.before !== older[9]!.orderId) throw new Error('Unknown order cursor.');
                const more = compare && !request.before;
                return {
                  kind: 'page',
                  page: {
                    ...currency,
                    offers: compare ? offers : [],
                    orders: more
                      ? [purchase, earlierRefund, ...older.slice(0, 10)]
                      : compare
                        ? older.slice(10)
                        : [refund],
                    next: more ? older[9]!.orderId : null,
                  },
                };
              }
              if (repair && request.kind === 'quote' && request.ids.length === 1 && request.ids[0] === kit.id)
                return {
                  kind: 'quote',
                  quote: {
                    assetId: currency.assetId,
                    total: '120',
                    subtotal: '120',
                    discount: '0',
                    promotion: null,
                    cycles: [],
                    quote: '5'.repeat(64),
                    lines: [kit, localePack].map((row) => ({
                      id: row.id,
                      stamp: row.stamp,
                      owned: row.owned,
                      units: row.owned ? '0' : row.price,
                      discount: '0',
                    })),
                  },
                };
              if (request.kind === 'subscriptions')
                return {
                  kind: 'subscriptions',
                  page: { ...currency, plans: [], subscriptions: [compare ? club : expired] },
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

export const ReleaseLicences: Story = {
  args: { compare: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.economy_open_listings() }));
  },
};

export const MissingDependency: Story = { args: { repair: true } };
export const SellerReconciliation: Story = { args: { report: true } };

export const ExactOrder: Story = { args: { detail: true } };

export const SelectedStudioLicence: Story = {
  args: { compare: true, pinned: true },
};

export const ClaimAfterExpiry: Story = {
  args: { compare: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.economy_membership_title() }));
    await userEvent.click(await canvas.findByText(m.economy_membership_claimed()));
    await expect(await canvas.findByText(studio.license.terms)).toBeVisible();
  },
};
