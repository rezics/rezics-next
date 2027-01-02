import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useId, useRef, useState } from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import type { EconomyAdmission, PredictionViewData, SpotViewData } from '../../../economy/native';
import { EconomyFrame, EconomyNotice } from '../../../economy/frame';
import { storyViewerId } from '../../../kernel/fake/identities';
import { preparePrivateRoute } from './private-route-fixture';
import { SpotOrderForm } from '../../../economy/spot-order-form';
import type { EconomyCommand } from '../../../economy/commands';
import { PredictionView } from '../../../economy/prediction';
import { formatEconomyAmount } from '../../../economy/amount';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import {
  currentPurchaseItemId,
  expiredPurchaseItemId,
  itemPurchaseAttempts,
  prepareItemBuyerFixture,
  sellerAssetId,
  sellerListingId,
  sellerPrice,
  sellerTradeId,
} from '../../../kernel/fake/economy-item-seller';
import {
  prepareWalletFixture,
  repeatedOperations,
  walletFixtureLongAsset,
  walletFixtureLongOperation,
} from '../../../kernel/fake/economy-wallet';
import { PageStory, PatternStory } from '../../page';
import { AppShell } from '../../../shell/shell';

const meta = {
  title: 'Commerce/Economy/Private Economy',
  id: 'pages-economy-private',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Synthetic assets, orders and statements. Wallet mounts the private route with 241 assets and 257 entries in the large case, one asset and three entries in the sparse case, and an empty wallet.',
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
  readOwnedItem: false,
  listItem: false,
  cancelListing: false,
  prediction: false,
  place: true,
  cancel: true,
};
const posted = '2026-11-22T07:24:10Z';
const walletPath = '/economy/wallet?asset=TEST-CREDIT';
const largeWallet = prepareWalletFixture('large');
const sparseWallet = prepareWalletFixture('sparse');
const emptyWallet = prepareWalletFixture('empty');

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
const spot = {
  directory: { instruments: [instrument], next: null },
  selected: {
    instrument,
    quote: {
      revision: '7',
      bestBid: '575',
      bestAsk: null,
      bids: [{ price: '575', remainingLots: '3' }],
      asks: [],
      latestTrade: trade,
    },
    orders: { orders: [order], next: null },
    trades: { trades: [trade], next: null },
    order,
    fills: {
      fills: [
        {
          ...trade,
          quoteFeeUnits: '0',
          status: 'settled',
          statementOperations: {
            base: '5e67d0b6-590f-4f9e-b7c7-9d5aa154b8ba',
            quote: '5446187a-6c17-426a-8e8f-4b9b2dd49411',
          },
        },
      ],
      next: null,
    },
  },
} satisfies SpotViewData;

const repeated = prepareWalletFixture('repeated');
export const RepeatedTransfers: Story = {
  render: () => <PageStory visitor="Signed In" path={walletPath} prepareFixture={repeated} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = m.economy_statement_asset({ asset: 'TEST-CREDIT' });
    const transfers = within(await canvas.findByRole('region', { name }));
    const cue = shortenIdentifier(repeatedOperations[1]!, repeatedOperations.slice(0, 2));
    const link = transfers.getByRole('link', { name: new RegExp(cue) });
    await expect(transfers.getByText(cue)).toBeVisible();
    await expect(transfers.getByRole('link', { name: m.economy_wallet_view_receipt() })).toBeVisible();
    await userEvent.click(link);
    await canvas.findByRole('link', { name: m.economy_first_page() });
    const receipt = within(canvas.getByRole('region', { name }));
    await expect(receipt.getByText(cue)).toBeVisible();
  },
};

export const Wallet: Story = {
  name: 'Wallet with a large history',
  render: () => <PageStory visitor="Signed In" path={walletPath} prepareFixture={largeWallet} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('region', { name: m.economy_statement_asset({ asset: 'TEST-CREDIT' }) });
    await expect(canvas.queryByText(shortenIdentifier(walletFixtureLongOperation))).toBeNull();
    await expect(canvas.getByRole('link', { name: walletFixtureLongAsset })).toBeVisible();
    const page = canvas.getByRole('heading', { name: m.economy_wallet(), level: 1 }).closest('article')!;
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth + 1);
    await expect(canvas.getByRole('link', { name: m.payment_methods_back() })).toHaveAttribute(
      'href',
      `/${getLocale()}/settings#account`,
    );
    await expect(canvas.queryByRole('link', { name: m.economy_spot() })).toBeNull();
    for (const title of [m.economy_balances(), m.economy_statement_asset({ asset: 'TEST-CREDIT' })]) {
      await expect(within(canvas.getByRole('region', { name: title })).getAllByRole('listitem')).toHaveLength(12);
    }
  },
};

export const WalletSparse: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={`${walletPath}&operation=example-fill-quote`} prepareFixture={sparseWallet} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const balances = within(await canvas.findByRole('region', { name: m.economy_balances() }));
    await expect(balances.getByText(formatEconomyAmount(getLocale(), '7125', 2))).toBeVisible();
    await expect(balances.getByRole('link', { name: 'TEST-CREDIT', current: 'page' })).toBeVisible();
    await expect(canvas.getByText(formatEconomyAmount(getLocale(), '1725', 2))).toBeVisible();
    await expect(canvas.getByText('example-fill-quote')).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.economy_next_page() })).toBeNull();
  },
};

export const WalletEmpty: Story = {
  render: () => <PageStory visitor="Signed In" path="/economy/wallet" prepareFixture={emptyWallet} />,
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.economy_no_balances())).toBeVisible();
  },
};

export const WalletLastPages: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={`${walletPath}&after=TEST-CREDIT-238&before=6`} prepareFixture={largeWallet} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('link', { name: 'TEST-CREDIT-239' })).toBeVisible();
    await inspectWalletOperation(canvasElement, -1, 'fixture-operation-1');
    await expect(canvas.queryByRole('link', { name: m.economy_next_page() })).toBeNull();
  },
};

async function inspectWalletOperation(canvasElement: HTMLElement, index: number, expected: string) {
  const statement = await within(canvasElement).findByRole('region', {
    name: m.economy_statement_asset({ asset: 'TEST-CREDIT' }),
  });
  const trigger = within(statement)
    .getAllByRole('button', {
      name: (label) => label.includes(m.economy_transaction_references()),
    })
    .at(index)!;
  await userEvent.click(trigger);
  const panel = await screen.findByRole('dialog', { name: m.economy_transaction_references() });
  await waitFor(() => expect(within(panel).getByText(expected)).toBeVisible());
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
}

export const WalletPagination: Story = {
  tags: ['!dev'],
  render: () => <PageStory visitor="Signed In" path={walletPath} prepareFixture={largeWallet} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const statementTitle = m.economy_statement_asset({ asset: 'TEST-CREDIT' });
    const balancesTitle = m.economy_balances();
    const move = (section: string, direction: string) =>
      userEvent.click(within(canvas.getByRole('navigation', { name: section })).getByRole('link', { name: direction }));
    await inspectWalletOperation(canvasElement, 0, walletFixtureLongOperation);
    await move(statementTitle, m.economy_next_page());
    await waitFor(() => expect(canvas.getByRole('heading', { name: statementTitle })).toHaveFocus());
    await inspectWalletOperation(canvasElement, 0, 'fixture-operation-245');
    await move(balancesTitle, m.economy_next_page());
    await expect(await canvas.findByRole('link', { name: 'TEST-CREDIT-011' })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: balancesTitle })).toHaveFocus();
    await inspectWalletOperation(canvasElement, 0, 'fixture-operation-245');
    await move(statementTitle, m.economy_first_page());
    await waitFor(() => expect(canvas.getByRole('heading', { name: statementTitle })).toHaveFocus());
    await inspectWalletOperation(canvasElement, 0, walletFixtureLongOperation);
    await expect(canvas.getByRole('link', { name: 'TEST-CREDIT-011' })).toBeVisible();
  },
};

function spotFixture(
  quote: NonNullable<SpotViewData['selected']>['quote'],
  canPlace = false,
  fills = spot.selected.fills,
  trades?: typeof spot.selected.trades.trades,
  settling = false,
) {
  return () => {
    let reads = 0;
    let fillReads = 0;
    return preparePrivateRoute(async (path, request) => {
      if (path === '/v1/viewerActions' && request.method === 'POST') {
        const resource = { type: 'access.account', id: storyViewerId };
        if (JSON.stringify(await request.json()) !== JSON.stringify({ resources: [resource] })) return;
        return Response.json({
          resources: [
            {
              ...resource,
              viewerActions: [
                { action: 'spot:read', operations: ['spot.list_instruments'] },
                { action: 'wallet:read', operations: ['wallet.list'] },
                ...(canPlace ? [{ action: 'spot:place', operations: ['spot.place_order'] }] : []),
              ],
            },
          ],
        });
      }
      const base = '/v1/economy/spot';
      if (request.method !== 'GET') return;
      if (path === base) return Response.json(spot.directory);
      const selected = base + '/' + instrument.instrumentId;
      if (path === selected) return Response.json(instrument);
      if (path === selected + '/orders') return Response.json(spot.selected.orders);
      if (path === selected + '/trades') {
        if (!trades) return Response.json(spot.selected.trades);
        const query = new URL(request.url).searchParams;
        const start = Number(query.get('cursor'));
        const end = start + Number(query.get('limit'));
        return Response.json({ trades: trades.slice(start, end), next: end < trades.length ? String(end) : null });
      }
      if (path === selected + '/quote') {
        if (canPlace && ++reads > 1) {
          await new Promise((resolve) => setTimeout(resolve, 350));
          return Response.json({ ...quote, revision: '9' });
        }
        return Response.json(quote);
      }
      if (path === selected + '/orders/' + order.orderId) return Response.json(order);
      if (path === selected + '/orders/' + order.orderId + '/fills') {
        if (!settling) return Response.json(fills);
        const initial = {
          next: null,
          fills: fills.fills.map(({ settledAt: _time, statementOperations: _legs, ...terms }) => ({
            ...terms,
            status: 'pending',
          })),
        };
        return Response.json(fillReads++ ? fills : initial, {
          headers: { 'rezics-spot-fills-revision': 'a'.repeat(64) },
        });
      }
    });
  };
}

const partialFill = spotFixture(spot.selected.quote);
const matchedFills = {
  next: null,
  fills: ['a', 'b'].map((letter) => ({
    ...spot.selected.fills.fills[0]!,
    baseUnits: '100',
    quoteUnits: '575',
    lots: '1',
    statementOperations: {
      base: '5e67d0b6-590f-4f9e-b7c' + letter + '-9d5aa154b8ba',
      quote: '5446187a-6c17-426a-8e8' + letter + '-4b9b2dd49411',
    },
  })),
};
const samePriceFills = spotFixture(spot.selected.quote, false, matchedFills, undefined, true);
const spotPath = `/economy/market?instrument=${instrument.instrumentId}`;

const tradeHistory = spotFixture(
  spot.selected.quote,
  false,
  spot.selected.fills,
  [
    '10.000000',
    '09.500001',
    '09.500000',
    '09.004912',
    '08.102034',
    '08.000000',
    '07.994201',
    '06.500000',
    '05.400000',
    '04.300000',
    '03.200000',
    '02.100000',
    '01.000000',
  ].map((seconds) => ({
    ...trade,
    settledAt: '2026-11-22T07:24:' + seconds + 'Z',
  })),
);

export const SpotTradeHistory: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path={spotPath + '&order=' + order.orderId + '&orders=earlier'}
      prepareFixture={tradeHistory}
    />
  ),
};

export const SamePriceFills: Story = {
  render: () => (
    <PageStory visitor="Signed In" path={spotPath + '&order=' + order.orderId} prepareFixture={samePriceFills} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.economy_your_fills());
    await expect(canvas.getAllByText(m.economy_settlement_pending())).toHaveLength(2);
    await waitFor(() => expect(canvas.queryByText(m.economy_settlement_pending())).toBeNull(), { timeout: 8000 });
    for (const leg of ['base', 'quote'] as const) {
      const asset = leg === 'base' ? instrument.baseAssetId : instrument.quoteAssetId;
      const ids = matchedFills.fills.map((fill) => fill.statementOperations[leg]);
      for (const id of ids) {
        const name = m.economy_statement_asset({ asset }) + ' · ' + shortenIdentifier(id, ids);
        await expect(canvas.getByRole('link', { name })).toHaveAttribute(
          'href',
          '/' + getLocale() + '/economy/wallet?asset=' + asset + '&transaction=' + id + '#wallet-statement',
        );
      }
    }
  },
};

export const PartialFill: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      path={`${spotPath}&order=${order.orderId}&orders=earlier`}
      prepareFixture={partialFill}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const depth = within(await canvas.findByRole('region', { name: m.economy_spot_depth_heading() }));
    await expect(canvas.queryByRole('region', { name: m.economy_new_order() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.economy_cancel_order() })).toBeNull();
    await expect(
      within(depth.getByRole('table', { name: m.economy_spot_depth_asks() })).getByText(m.economy_empty_ask()),
    ).toBeVisible();
    await expect(canvas.getByText(m.economy_partially_filled(), { exact: true })).toBeVisible();
    await expect(
      canvas.getByRole('link', { name: m.economy_statement_asset({ asset: 'TEST-CREDIT' }) }),
    ).toHaveAttribute(
      'href',
      `/${getLocale()}/economy/wallet?asset=TEST-CREDIT&transaction=5446187a-6c17-426a-8e8f-4b9b2dd49411#wallet-statement`,
    );
    const back = canvas.getByRole('link', { name: m.economy_your_orders() });
    await expect(back).toHaveAttribute('href', `/${getLocale()}${spotPath}&orders=earlier#market-orders`);
    await userEvent.click(back);
    await waitFor(() => expect(canvas.getByRole('heading', { name: m.economy_your_orders() })).toHaveFocus());
    await expect(canvas.queryByText(m.economy_your_fills())).toBeNull();
  },
};

const populatedDepth = {
  revision: '8',
  bestBid: '9007199254740995',
  bestAsk: '9007199254741000',
  bids: [
    { price: '9007199254740995', remainingLots: '18446744073709551614' },
    { price: '9007199254740990', remainingLots: '15' },
    { price: '9007199254740985', remainingLots: '23' },
    { price: '9007199254740980', remainingLots: '4' },
    { price: '9007199254740975', remainingLots: '2' },
  ],
  asks: [
    { price: '9007199254741000', remainingLots: '9' },
    { price: '9007199254741005', remainingLots: '15' },
    { price: '9007199254741010', remainingLots: '24' },
    { price: '9007199254741015', remainingLots: '13' },
    { price: '9007199254741020', remainingLots: '1' },
  ],
  latestTrade: trade,
} satisfies NonNullable<SpotViewData['selected']>['quote'];

const fullBook = spotFixture(populatedDepth, true);

export const SpotDepth: Story = {
  render: () => <PageStory visitor="Signed In" path={spotPath} prepareFixture={fullBook} />,
  play: async ({ canvasElement }) => {
    const book = await within(canvasElement).findByRole('region', { name: m.economy_spot_depth_heading() });
    const depth = within(book);
    const units = (amount: string) => formatEconomyAmount(getLocale(), amount);
    await expect(depth.getByText(m.economy_spot_depth_revision({ revision: units('8') }))).toBeVisible();
    for (const [label, levels] of [
      [m.economy_spot_depth_bids(), populatedDepth.bids],
      [m.economy_spot_depth_asks(), populatedDepth.asks],
    ] as const) {
      const table = depth.getByRole('table', { name: label });
      await expect(table).toHaveAccessibleDescription(m.economy_price_units({ asset: instrument.quoteAssetId }));
      const rows = within(table).getAllByRole('row').slice(1);
      const cells = rows.map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent),
      );
      await expect(cells).toEqual(levels.map(({ price, remainingLots }) => [units(price), units(remainingLots)]));
    }
    await expect(book.scrollWidth).toBeLessThanOrEqual(book.clientWidth + 1);
    const canvas = within(canvasElement);
    const form = within(canvas.getByRole('region', { name: m.economy_new_order() }));
    const side = form.getByRole('combobox', { name: m.economy_side() });
    await userEvent.click(side);
    const options = within(await within(canvasElement.ownerDocument.body).findByRole('listbox'));
    await userEvent.click(options.getByRole('option', { name: m.economy_sell() }));
    const lots = form.getByRole('textbox', { name: m.economy_lots() });
    await userEvent.type(lots, '7');
    const refresh = canvas.getByRole('button', { name: m.economy_refresh() });
    await userEvent.click(refresh);
    await waitFor(() => expect(refresh).toHaveAttribute('aria-busy', 'true'));
    await expect(refresh).toHaveFocus();
    await expect(lots).toBeVisible();
    await expect(await depth.findByText(m.economy_spot_depth_revision({ revision: units('9') }))).toBeVisible();
    await expect(refresh).toHaveAttribute('aria-busy', 'false');
    await expect(side).toHaveTextContent(m.economy_sell());
    await expect(lots).toHaveValue('7');
  },
};

export const InterruptedOrder: Story = {
  render: () => {
    const subject = 'economy-story-retry';
    window.sessionStorage.removeItem(`rezics:economy:place:${subject}`);
    const received: EconomyCommand[] = [];
    return (
      <SpotOrderForm
        instrument={{ ...instrument, makerFeeBps: '25', takerFeeBps: '50' }}
        subject={subject}
        locale={getLocale()}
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
    const price = canvas.getByLabelText(new RegExp(m.economy_limit_price()));
    await userEvent.type(price, '574');
    const reviewButton = () => canvas.getByRole('button', { name: m.economy_spot_review_order() });
    await expect(reviewButton()).toBeDisabled();
    await userEvent.clear(price);
    await userEvent.type(price, '575');
    await userEvent.click(reviewButton());
    const review = within(canvas.getByRole('region', { name: m.economy_spot_review_order() }));
    await expect(review.getByRole('heading')).toHaveFocus();
    await expect(
      review.getByText(
        m.economy_amount_and_asset({ amount: formatEconomyAmount(getLocale(), '2890'), asset: 'TEST-CREDIT' }),
      ),
    ).toBeVisible();
    await userEvent.click(review.getByRole('button', { name: m.economy_spot_edit_order() }));
    await expect(canvas.getByRole('combobox', { name: m.economy_side() })).toHaveFocus();
    await userEvent.click(reviewButton());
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

const predictionPosition = {
  side: 'yes',
  stake: '100',
  allocationTransactionId: '80000000-0000-4000-8000-000000000001',
  result: null,
} as const;
const predictionDecision = 'prediction/fixture-release/resolution';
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
  acceptingOrders: false,
  order: null,
  offer: null,
  observations: [
    {
      observationId: 'fixture-observation',
      sourceReference: 'fixture-release-log',
      sourceSha256: 'a'.repeat(64),
      observedOutcome: 'yes',
      observedAt: '2026-11-22T06:44:00Z',
    },
  ],
  resolution: { id: predictionDecision, outcome: 'yes', reason: 'source_confirmed', resolvedAt: posted },
  position: predictionPosition,
};

const predictionPath = '/economy/market?panel=prediction&prediction=' + prediction.marketId;
function predictionReadback(market: PredictionViewData, wallet: boolean) {
  return () =>
    preparePrivateRoute(async (path, request) => {
      if (path === '/v1/viewerActions' && request.method === 'POST') {
        const resource = { type: 'access.account', id: storyViewerId };
        if (JSON.stringify(await request.json()) !== JSON.stringify({ resources: [resource] })) return;
        return Response.json({
          resources: [
            {
              ...resource,
              viewerActions: [
                { action: 'spot:read', operations: ['prediction.read_market'] },
                ...(wallet ? [{ action: 'wallet:read', operations: ['wallet.list'] }] : []),
              ],
            },
          ],
        });
      }
      if (request.method === 'GET' && path === '/v1/economy/prediction/' + market.marketId)
        return Response.json(market);
    });
}
const repeatedObservations = predictionReadback(
  {
    ...prediction,
    observations: ['00.125', '00.625', '00.625', '32.000'].map((seconds, index) => ({
      ...prediction.observations[0]!,
      observationId: 'fixture-release-observation-' + index + '-report',
      observedAt: '2026-11-22T06:44:' + seconds + 'Z',
      sourceReference: index === 3 ? 'fixture-release-log/' + 'candidate-'.repeat(10) + 'final' : 'fixture-release-log',
      sourceSha256: 'a'.repeat(31) + (index === 2 ? 1 : index) + 'b'.repeat(32),
    })),
  },
  false,
);

export const PredictionObservationHistory: Story = {
  render: () => <PageStory visitor="Signed In" path={predictionPath} prepareFixture={repeatedObservations} />,
};

const waitingForSettlement = predictionReadback(prediction, false);
export const DecisionBeforeSettlement: Story = {
  render: () => <PageStory visitor="Signed In" path={predictionPath} prepareFixture={waitingForSettlement} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.economy_source_confirmed())).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'release.example.test' })).toHaveAttribute('rel', 'noreferrer');
    await expect(canvas.getByText(m.economy_settlement_pending())).toBeVisible();
    const position = within(canvas.getByRole('region', { name: m.economy_prediction_your_position() }));
    await expect(position.queryByRole('link')).toBeNull();
    await userEvent.click(position.getByText(m.economy_transaction_references()));
    await expect(position.getByText(predictionPosition.allocationTransactionId)).toBeVisible();
    await expect(position.queryByText(m.economy_trade_receipt())).toBeNull();
    await userEvent.click(position.getByText(m.economy_transaction_references()));
  },
};

function PredictionOrderFixture() {
  const locale = getLocale();
  const subject = useId();
  const [market, setMarket] = useState<PredictionViewData>(() => ({
    ...prediction,
    state: 'open',
    acceptingOrders: true,
    closesAt: new Date(Date.now() + 86_400_000).toISOString(),
    challengeEndsAt: new Date(Date.now() + 90_000_000).toISOString(),
    offer: { side: 'yes', stake: '70', expectedOpposingStake: '100' },
    observations: [],
    resolution: null,
    position: null,
  }));
  const previous = useRef<EconomyCommand | null>(null);
  const [visit, setVisit] = useState(0);

  return (
    <EconomyFrame current="prediction" locale={locale} admission={{ ...admission, prediction: true }}>
      <Button size="sm" variant="outline" onClick={() => setVisit((current) => current + 1)}>
        {m.economy_refresh()}
      </Button>
      <PredictionView
        key={visit}
        market={market}
        locale={locale}
        subject={subject}
        submit={async (command) => {
          await expect(command).toEqual({
            kind: 'place-prediction',
            market: prediction.marketId,
            side: 'no',
            stake: '100',
            expectedOpposingStake: '70',
          });
          const prior = previous.current;
          previous.current = command;
          if (!prior) return { kind: 'uncertain' };
          await expect(command).toEqual(prior);
          return { kind: 'accepted', id: prediction.marketId };
        }}
        refresh={() =>
          setMarket((current) => ({
            ...current,
            acceptingOrders: false,
            order: { side: 'no', stake: '100', expectedOpposingStake: '70', status: 'matched' },
            offer: null,
            position: { ...predictionPosition, side: 'no' },
          }))
        }
      />
    </EconomyFrame>
  );
}

export const PredictionOrderSubmission: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path={predictionPath}>
      <AppShell>
        <PredictionOrderFixture />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const review = within(await canvas.findByRole('region', { name: m.economy_prediction_order_preview() }));
    const returns = review.getByText(m.economy_prediction_preview_no()).parentElement!;
    const value = m.economy_amount_and_asset({
      amount: formatEconomyAmount(getLocale(), '170'),
      asset: prediction.assetId,
    });
    await expect(within(returns).getByText(value)).toBeVisible();
    await userEvent.click(review.getByRole('button', { name: m.economy_place_order() }));
    await expect(await review.findByRole('alert')).toHaveTextContent(m.economy_command_uncertain());
    await userEvent.click(canvas.getByRole('button', { name: m.economy_refresh() }));
    const resumed = within(canvas.getByRole('region', { name: m.economy_prediction_order_preview() }));
    await userEvent.click(resumed.getByRole('button', { name: m.economy_retry_order() }));
    const order = within(await canvas.findByRole('region', { name: m.economy_prediction_your_order() }));
    await expect(order.getByRole('status')).toHaveTextContent(m.economy_prediction_order_matched());
    await expect(canvas.getByText(m.economy_prediction_stake_held())).toBeVisible();
  },
};

const settledPosition = {
  receiptId: predictionDecision + '/yes',
  returnedUnits: '100',
  paidUnits: '70',
  terminalTransactionId: '80000000-0000-4000-8a00-000000000001',
  payoutTransactionId: '80000000-0000-4000-8b00-000000000001',
};
const settledPrediction = predictionReadback(
  {
    ...prediction,
    order: { side: 'yes', stake: '100', expectedOpposingStake: '70', status: 'matched' },
    position: { ...predictionPosition, result: settledPosition },
  },
  true,
);
export const PredictionSettledReceipt: Story = {
  render: () => <PageStory visitor="Signed In" path={predictionPath} prepareFixture={settledPrediction} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const receipt = within(await canvas.findByRole('region', { name: m.economy_prediction_your_position() }));
    await expect(receipt.getByText(settledPosition.receiptId)).not.toBeVisible();
    await expect(canvas.getByText(m.economy_source_confirmed())).toBeVisible();
    await userEvent.click(receipt.getByText(m.economy_transaction_references()));
    await expect(receipt.getByText(settledPosition.receiptId)).toBeVisible();
    for (const [label, id] of [
      [m.economy_prediction_allocation(), predictionPosition.allocationTransactionId],
      [m.economy_prediction_terminal_transaction(), settledPosition.terminalTransactionId],
      [m.economy_prediction_payout_transaction(), settledPosition.payoutTransactionId],
    ] as const) {
      await expect(receipt.getByRole('link', { name: label })).toHaveAttribute(
        'href',
        '/' + getLocale() + '/economy/wallet?asset=TEST-CREDIT&transaction=' + id + '#wallet-statement',
      );
      await expect(receipt.getByText(id)).toBeVisible();
    }
    await userEvent.click(receipt.getByText(m.economy_transaction_references()));
  },
};

export const PredictionLinkedFills: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path={predictionPath}>
      <AppShell>
        <EconomyFrame current="prediction" locale={getLocale()}>
          <PredictionView
            market={prediction}
            locale={getLocale()}
            activity={{
              ...spot.selected,
              marketId: prediction.marketId,
              side: 'yes',
              fills: matchedFills,
            }}
          />
        </EconomyFrame>
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const list = within(await within(canvasElement).findByRole('list', { name: m.economy_your_fills() }));
    const ids = matchedFills.fills.map((fill) => fill.statementOperations.quote);
    for (const fill of matchedFills.fills) {
      const code = list.getByText(shortenIdentifier(fill.statementOperations.quote, ids));
      await expect(code).toBeVisible();
      const row = within(code.closest('li')!);
      await expect(row.getByText(formatEconomyAmount(getLocale(), fill.price))).toBeVisible();
    }
    await expect(list.queryByRole('link')).toBeNull();
  },
};

export const ItemPurchaseReview: Story = {
  render: () => (
    <PageStory visitor="Signed In" path="/economy/market?panel=items" prepareFixture={prepareItemBuyerFixture} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const expired = within((await canvas.findByText(expiredPurchaseItemId)).closest('li')!);
    const current = within(canvas.getByText(currentPurchaseItemId).closest('li')!);
    await expect(expired.getByText(m.economy_listing_expired())).toBeVisible();
    await expect(expired.queryByRole('button', { name: m.economy_review_purchase() })).toBeNull();
    await expect(expired.queryByRole('button', { name: m.economy_confirm_purchase() })).toBeNull();
    await expect(itemPurchaseAttempts()).toEqual([]);

    await userEvent.click(current.getByRole('button', { name: m.economy_review_purchase() }));
    await expect(
      current.getByText(
        m.economy_purchase_terms({ amount: formatEconomyAmount(getLocale(), sellerPrice, 2), asset: sellerAssetId }),
      ),
    ).toBeVisible();
    await expect(
      current.getByText(
        m.economy_purchase_terms({ amount: formatEconomyAmount(getLocale(), sellerPrice, 2), asset: sellerAssetId }),
      ),
    ).toHaveFocus();
    await userEvent.click(current.getByRole('button', { name: m.economy_back() }));
    const review = current.getByRole('button', { name: m.economy_review_purchase() });
    await expect(review).toHaveFocus();
    await userEvent.click(review);
    await expect(itemPurchaseAttempts()).toEqual([]);
    await userEvent.click(current.getByRole('button', { name: m.economy_confirm_purchase() }));

    const receipt = within(await canvas.findByRole('region', { name: m.economy_selected_trade() }));
    await expect(receipt.getByText(shortenIdentifier(sellerTradeId))).toBeVisible();
    await expect(receipt.getByText(m.economy_delivering_item())).toBeVisible();
    await expect(await receipt.findByText(m.economy_completed_item(), {}, { timeout: 8000 })).toBeVisible();
    await expect(canvas.getAllByText(m.economy_completed_item())).toHaveLength(2);
    await expect(itemPurchaseAttempts()).toEqual([
      { listingId: sellerListingId, key: expect.stringMatching(/^"[a-f0-9-]{36}"$/), body: { revision: '1' } },
    ]);
  },
};
