import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import type {
  EconomyAdmission,
  ItemViewData,
  PredictionViewData,
  SpotViewData,
  WalletViewData,
} from '../economy/native';
import { EconomyFrame, EconomyNotice } from '../economy/frame';
import { SpotView } from '../economy/spot';
import { SpotOrderForm } from '../economy/spot-order-form';
import type { EconomyCommand } from '../economy/commands';
import { WalletView } from '../economy/wallet';
import { PredictionView } from '../economy/prediction';
import { ItemView } from '../economy/items';
import { formatEconomyAmount } from '../economy/amount';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

const meta = {
  title: 'Commerce/Economy/Private Economy',
  id: 'pages-economy-private',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Fixture views for qualified private routes. The example uses synthetic assets, orders and statements.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const admission: EconomyAdmission = {
  wallet: true,
  spot: true,
  items: false,
  buyItem: false,
  prediction: false,
  place: true,
  cancel: true,
};
const balance = {
  asset: { id: 'TEST-CREDIT', scale: 2, transferable: true },
  available: '7125',
  posted: '8850',
  held: '1725',
  restricted: '0',
  pending: '0',
};
const posted = '2026-11-22T07:24:10Z';
const wallet: WalletViewData = {
  directory: { balances: [balance], next: null },
  balance,
  statement: {
    entries: [
      {
        operationId: 'example-fill-quote',
        position: '3',
        kind: 'capture',
        postedDelta: '-1150',
        heldDelta: '-1150',
        recordedAt: posted,
      },
      {
        operationId: 'example-hold',
        position: '2',
        kind: 'reserve',
        postedDelta: '0',
        heldDelta: '2875',
        recordedAt: posted,
      },
      {
        operationId: 'example-award',
        position: '1',
        kind: 'issue',
        postedDelta: '10000',
        heldDelta: '0',
        recordedAt: posted,
      },
    ],
    next: null,
  },
};

const instrument = {
  instrumentId: 'fixture-spot',
  baseAssetId: 'TEST-TOKEN',
  quoteAssetId: 'TEST-CREDIT',
  policyVersion: '1',
  baseUnitsPerLot: '100',
  quoteUnitsPerPriceTick: '5',
  makerFeeBps: '0',
  takerFeeBps: '0',
  revision: '7',
};
const order = {
  instrumentId: instrument.instrumentId,
  policyVersion: instrument.policyVersion,
  orderId: 'fixture-order',
  sequence: '12',
  side: 'buy',
  price: '575',
  lots: '5',
  remainingLots: '3',
  status: 'resting',
} as const;
const trade = { price: '575', lots: '2', baseUnits: '200', quoteUnits: '1150', settledAt: posted };
const spot: SpotViewData = {
  directory: { instruments: [instrument], next: null },
  selected: {
    instrument,
    quote: { revision: '7', bestBid: '575', bestAsk: null, latestTrade: trade },
    orders: { orders: [order], next: null },
    trades: { trades: [trade], next: null },
    order,
    fills: {
      fills: [
        {
          ...trade,
          quoteFeeUnits: '0',
          status: 'settled',
          statementOperations: { base: 'example-fill-base', quote: 'example-fill-quote' },
        },
      ],
      next: null,
    },
  },
};

export const Wallet: Story = {
  render: () => (
    <EconomyFrame current="wallet" locale={getLocale()} admission={admission}>
      <WalletView
        data={wallet}
        search={{ asset: 'TEST-CREDIT', operation: 'example-fill-quote' }}
        locale={getLocale()}
      />
    </EconomyFrame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(formatEconomyAmount(getLocale(), '7125', 2))).toBeVisible();
    await expect(canvas.getByText(formatEconomyAmount(getLocale(), '1725', 2))).toBeVisible();
    await expect(canvas.getByText('example-fill-quote')).toBeVisible();
  },
};

export const PartialFill: Story = {
  render: () => (
    <EconomyFrame current="spot" locale={getLocale()} admission={admission}>
      <SpotView
        data={spot}
        search={{ instrument: instrument.instrumentId, order: order.orderId }}
        locale={getLocale()}
        subject="economy-story-spot"
        admission={{ ...admission, place: false }}
        submit={async () => ({ kind: 'uncertain' })}
        refresh={() => undefined}
        readAccepted={() => undefined}
      />
    </EconomyFrame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.economy_partially_filled(), { exact: true })).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: m.economy_statement_asset({ asset: 'TEST-CREDIT' }) }),
    ).toHaveAttribute('href', `/${getLocale()}/economy/wallet?asset=TEST-CREDIT&operation=example-fill-quote`);
  },
};

export const InterruptedOrder: Story = {
  render: () => {
    const subject = 'economy-story-retry';
    window.sessionStorage.removeItem(`rezics:economy:place:${subject}`);
    const received: EconomyCommand[] = [];
    return (
      <SpotOrderForm
        instrument={instrument.instrumentId}
        subject={subject}
        locale={getLocale()}
        minorPerTick="5"
        submit={async (command) => {
          received.push(command);
          if (received.length === 1) return { kind: 'uncertain' };
          await expect(command).toEqual(received[0]);
          return { kind: 'accepted', id: order.orderId };
        }}
        readAccepted={() => undefined}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText(m.economy_lots()), '5');
    await userEvent.type(canvas.getByLabelText(new RegExp(m.economy_limit_price())), '575');
    await userEvent.click(canvas.getByRole('button', { name: m.economy_place_order() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.economy_command_uncertain());
    await userEvent.click(canvas.getByRole('button', { name: m.economy_retry_order() }));
    await expect(await canvas.findByRole('status')).toHaveTextContent(m.economy_command_accepted());
  },
};

export const Denied: Story = {
  render: () => (
    <EconomyFrame current="wallet" locale={getLocale()}>
      <EconomyNotice kind="denied" />
    </EconomyFrame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toBeVisible();
    await expect(canvas.queryByRole('navigation')).toBeNull();
    await expect(canvas.queryByText('TEST-CREDIT')).toBeNull();
  },
};

const prediction: PredictionViewData = {
  marketId: 'fixture-release',
  assetId: 'TEST-CREDIT',
  question: 'Will the example release be published by the cutoff?',
  resolutionRule: 'Resolve Yes if the named release appears in the source by the close. Otherwise resolve No.',
  sourceUrl: 'https://release.example.test/fixture',
  closeZone: 'UTC',
  closesAt: '2026-11-22T06:00:00Z',
  challengeSeconds: 3600,
  challengeEndsAt: '2026-11-22T07:00:00Z',
  collateralCap: '200',
  state: 'resolved',
  observations: [
    {
      observationId: 'fixture-observation',
      sourceReference: 'fixture-release-log',
      sourceSha256: 'a'.repeat(64),
      observedOutcome: 'yes',
      observedAt: '2026-11-22T06:44:00Z',
    },
  ],
  resolution: { id: 'fixture-decision', outcome: 'yes', reason: 'source_confirmed', resolvedAt: posted },
  position: {
    side: 'yes',
    stake: '100',
    allocationTransactionId: '80000000-0000-4000-8000-000000000001',
    result: null,
  },
};

export const DecisionBeforeSettlement: Story = {
  render: () => (
    <EconomyFrame current="prediction" locale={getLocale()} admission={{ ...admission, prediction: true }}>
      <PredictionView market={prediction} locale={getLocale()} />
    </EconomyFrame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.economy_source_confirmed())).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'release.example.test' })).toHaveAttribute('rel', 'noreferrer');
    await expect(canvas.getByText(m.economy_settlement_pending())).toBeVisible();
  },
};

const itemMarket: ItemViewData = {
  listings: {
    listings: [
      {
        listingId: 'a'.repeat(64),
        itemId: 'fixture-item',
        generation: '1',
        assetId: 'TEST-CREDIT',
        amount: '500',
        expiresAt: '1795937460000',
        revision: '1',
        status: 'open',
      },
    ],
    next: null,
  },
  trades: { trades: [], next: null },
  selected: null,
};

export const ItemPurchaseReview: Story = {
  render: () => (
    <EconomyFrame current="items" locale={getLocale()} admission={{ ...admission, items: true, buyItem: true }}>
      <ItemView
        data={itemMarket}
        search={{ panel: 'items' }}
        locale={getLocale()}
        subject="economy-item-story"
        canBuy
        submit={async () => ({ kind: 'accepted', id: 'b'.repeat(64) })}
        readAccepted={() => undefined}
      />
    </EconomyFrame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.economy_review_purchase() }));
    await expect(canvas.getByText(m.economy_purchase_terms({ amount: '500', asset: 'TEST-CREDIT' }))).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.economy_confirm_purchase() })).toBeVisible();
  },
};
