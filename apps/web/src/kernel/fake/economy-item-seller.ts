import { isPositiveUnits } from '../../economy/address';
import type { ItemViewData } from '../../economy/native';
import type { FakeRoute } from '../fake-modules';
import { storyViewerId } from './identities';

type Listing = ItemViewData['listings']['listings'][number];
type Trade = ItemViewData['trades']['trades'][number];
type SellerState = 'resold' | 'market-only' | 'available' | 'sold' | 'denied';

export const sellerItemId = 'fixture-private-release-with-a-long-identifier';
export const sellerItemName = 'Northwind · 2.3.1';
export const otherSellerItemId = 'fixture-private-release-with-b-long-identifier';
export const missingSellerItemId = 'fixture-unowned-item';
export const sellerListingId = 'a'.repeat(64);
export const sellerTradeId = 'b'.repeat(64);
export const repeatedTrades = [
  sellerTradeId,
  'b'.repeat(20) + '2' + 'b'.repeat(43),
  'b'.repeat(20) + '3' + 'b'.repeat(43),
];
export const sellerAssetId = 'TEST-CREDIT';
export const sellerPrice = '500';
export const sellerProceeds = '475';
export const currentPurchaseItemId = 'fixture-item';
export const expiredPurchaseItemId = 'fixture-expired-item';
const hourMs = 60 * 60 * 1000;
const generation = '7';

const listingTerms = {
  itemName: sellerItemName,
  scale: 2,
  listingId: sellerListingId,
  itemId: sellerItemId,
  generation,
  assetId: sellerAssetId,
  amount: sellerPrice,
};
const completedTrade = {
  itemId: sellerItemId,
  itemName: sellerItemName,
  scale: 2,
  tradeId: sellerTradeId,
  listingId: sellerListingId,
  assetId: sellerAssetId,
  amount: sellerPrice,
  fee: '25',
  sellerNet: sellerProceeds,
  status: 'completed',
} as const;
const sellerActions = [
  { action: 'inventory:read', operations: ['inventory.items'] },
  {
    action: 'market:read',
    operations: [
      'market.read_owned_item',
      'market.read_payment_assets',
      'market.read_listing',
      'market.read_listings',
      'market.read_trade',
      'market.read_trades',
    ],
  },
  { action: 'market:list', operations: ['market.list'] },
  { action: 'market:cancel', operations: ['market.cancel'] },
];
const buyerActions = [
  { action: 'market:read', operations: ['market.read_listings', 'market.read_trade', 'market.read_trades'] },
  { action: 'market:buy', operations: ['market.buy'] },
];

function purchaseFixture(now: number) {
  const current: Listing = {
    ...listingTerms,
    itemId: currentPurchaseItemId,
    revision: '1',
    status: 'open',
    expiresAt: String(now + hourMs),
  };
  const expired: Listing = {
    ...current,
    listingId: 'c'.repeat(64),
    itemId: expiredPurchaseItemId,
    expiresAt: String(now - hourMs),
  };
  return {
    listings: [expired, current],
    startedAt: String(now),
    attempts: [] as { listingId: string; key: string | null; body: unknown }[],
    accepted: false,
    receiptReads: 0,
  };
}

type MarketFixture = {
  state: SellerState | 'purchase';
  listing: Listing | null;
  trades: Trade[];
  listingKey: string | null;
  custodyReserved: boolean;
  purchase: ReturnType<typeof purchaseFixture> | null;
};
let active: MarketFixture | undefined;

function prepareItemMarketFixture(state: MarketFixture['state']) {
  return () => {
    const fixture: MarketFixture = {
      state,
      listing: null,
      listingKey: null,
      custodyReserved: false,
      purchase: state === 'purchase' ? purchaseFixture(Date.now()) : null,
      trades:
        state === 'resold'
          ? repeatedTrades.map((tradeId, index) => ({
              ...completedTrade,
              tradeId,
              listingId: String(index + 1).repeat(64),
              startedAt: String(Date.UTC(2026, 11, 1, 0, index === 2 ? 0 : 1, 45 - index * 15)),
            }))
          : state === 'sold'
            ? [{ ...completedTrade, startedAt: String(Date.UTC(2026, 11, 1)) }]
            : [],
    };
    active = fixture;
    return () => {
      if (active === fixture) active = undefined;
    };
  };
}

/** Synthetic test units and one exact custody item for the mounted private route. */
export function prepareItemSellerFixture(state: SellerState) {
  return prepareItemMarketFixture(state);
}

export const prepareItemBuyerFixture = prepareItemMarketFixture('purchase');

export function itemPurchaseAttempts() {
  if (!active?.purchase) throw new Error('Expected the mounted fixed-price purchase fixture');
  return [...active.purchase.attempts];
}

export function sellerFixtureHolding(itemId = sellerItemId) {
  const current = active?.listing?.itemId === itemId ? active.listing : null;
  return {
    itemId,
    definitionId: 'Northwind',
    release: { packageId: 'Northwind', releaseId: '2.3.1' },
    generation: itemId === sellerItemId ? generation : '2',
    marketable: true,
    reserved: !!current && !!active?.custodyReserved,
    listingId: current?.status === 'open' ? current.listingId : null,
  };
}

export function releaseSellerFixtureCustody() {
  if (active?.listing?.status !== 'cancelled' || !active.custodyReserved)
    throw new Error('Expected a canceled listing with custody still reserved');
  active.custodyReserved = false;
}

function authorized(request: Request) {
  return active && request.headers.has('authorization') ? active : undefined;
}

function admitted(request: Request) {
  const fixture = authorized(request);
  return fixture?.state !== 'denied' ? fixture : undefined;
}

function commandKey(request: Request) {
  const key = request.headers.get('idempotency-key');
  return /^"[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}"$/.test(key ?? '') ? key : null;
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      const fixture = authorized(request);
      if (!fixture) return;
      const { resources } = (await request.json()) as { resources: { type: string; id: string }[] };
      const resource = resources[0];
      if (resources.length !== 1 || resource?.type !== 'access.account' || resource.id !== storyViewerId) return;
      const viewerActions = fixture.purchase
        ? buyerActions
        : fixture.state === 'denied'
          ? []
          : fixture.state === 'market-only'
            ? sellerActions.filter((entry) => entry.action !== 'inventory:read')
            : sellerActions;
      return { status: 200, resources: [{ ...resource, viewerActions }] };
    },
  },
  {
    method: 'GET',
    path: '/v1/economy/inventory/items',
    story: ({ request }) => {
      const fixture = admitted(request);
      if (!fixture || fixture.purchase) return;
      return {
        status: 200,
        items: fixture.state === 'available' ? [sellerFixtureHolding(), sellerFixtureHolding(otherSellerItemId)] : [],
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/economy/market/payment-assets',
    story: ({ request }) => {
      const fixture = admitted(request);
      if (!fixture || fixture.purchase) return;
      const assets = [
        { assetId: sellerAssetId, scale: 2 },
        { assetId: 'points', scale: 0 },
      ];
      if (fixture.state === 'market-only') {
        const after = new URL(request.url).searchParams.get('after');
        return after === sellerAssetId
          ? { status: 200, assets: assets.slice(1), next: null }
          : { status: 200, assets: assets.slice(0, 1), next: sellerAssetId };
      }
      return { status: 200, assets, next: null };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/economy\/market\/items\/([^/]+)$/,
    story: ({ request, match }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      const itemId = match?.[1];
      if (
        (fixture.state !== 'available' && fixture.state !== 'market-only') ||
        (itemId !== sellerItemId && itemId !== otherSellerItemId)
      )
        return { status: 404, code: 'not_found' };
      const copy = sellerFixtureHolding(itemId);
      return {
        status: 200,
        itemId,
        itemName: sellerItemName,
        generation: copy.generation,
        marketable: true,
        reserved: copy.reserved,
        listing: copy.reserved ? fixture.listing : null,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/economy/market/listings',
    story: ({ request }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      if (fixture.purchase) {
        const { listings, accepted } = fixture.purchase;
        return {
          status: 200,
          listings: accepted ? listings.filter((listing) => listing.listingId !== sellerListingId) : listings,
          next: null,
        };
      }
      return { status: 200, listings: fixture.listing?.status === 'open' ? [fixture.listing] : [], next: null };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/economy\/market\/listings\/([^/]+)\/purchases$/,
    story: async ({ request, match }) => {
      const fixture = admitted(request);
      if (!fixture?.purchase || !match?.[1]) return;
      const purchase = fixture.purchase;
      const listingId = match[1];
      const key = commandKey(request);
      const body: unknown = await request.json().catch(() => null);
      purchase.attempts.push({ listingId, key, body });
      const listing = purchase.listings.find((entry) => entry.listingId === listingId);
      if (!listing || Number(listing.expiresAt) <= Date.now() || purchase.accepted)
        return { status: 409, code: 'conflict' };
      if (!key || typeof body !== 'object' || !body || !('revision' in body) || body.revision !== listing.revision)
        return { status: 400, code: 'invalid_request' };
      purchase.accepted = true;
      fixture.trades.push({
        ...completedTrade,
        status: 'committing',
        itemId: listing.itemId,
        startedAt: purchase.startedAt,
      });
      return { status: 200, tradeId: sellerTradeId };
    },
  },
  {
    method: 'GET',
    path: `/v1/economy/market/listings/${sellerListingId}`,
    story: ({ request }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      return fixture.listing ? { status: 200, __responseBody: fixture.listing } : { status: 404, code: 'not_found' };
    },
  },
  {
    method: 'POST',
    path: '/v1/economy/market/listings',
    story: async ({ request }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      const body: unknown = await request.json().catch(() => null);
      const key = commandKey(request);
      if (
        !key ||
        !body ||
        typeof body !== 'object' ||
        !('itemId' in body) ||
        (body.itemId !== sellerItemId && body.itemId !== otherSellerItemId) ||
        !('generation' in body) ||
        body.generation !== sellerFixtureHolding(body.itemId).generation ||
        !('assetId' in body) ||
        (body.assetId !== sellerAssetId && body.assetId !== 'points') ||
        !('amount' in body) ||
        !isPositiveUnits(body.amount)
      )
        return { status: 400, code: 'invalid_request' };
      if (
        fixture.listingKey === key &&
        fixture.listing?.itemId === body.itemId &&
        fixture.listing.assetId === body.assetId &&
        fixture.listing.amount === body.amount
      )
        return { status: 200, listingId: sellerListingId };
      if (fixture.listing) return { status: 409, code: 'conflict' };
      fixture.listingKey = key;
      fixture.listing = {
        ...listingTerms,
        itemId: body.itemId,
        generation: body.generation,
        assetId: body.assetId,
        scale: body.assetId === sellerAssetId ? 2 : 0,
        amount: body.amount,
        expiresAt: String(Date.now() + 30 * 60 * 1000),
        status: 'open',
        revision: '1',
      };
      fixture.custodyReserved = true;
      // Store the accepted listing before withholding its acknowledgement.
      return { status: 503, code: 'dependency_unavailable' };
    },
  },
  {
    method: 'POST',
    path: `/v1/economy/market/listings/${sellerListingId}/cancel`,
    story: async ({ request }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      const body: unknown = await request.json().catch(() => null);
      if (!commandKey(request) || !body || typeof body !== 'object' || !('revision' in body))
        return { status: 400, code: 'invalid_request' };
      if (fixture.listing?.status !== 'open' || body.revision !== fixture.listing.revision)
        return { status: 409, code: 'conflict' };
      fixture.listing = { ...fixture.listing, status: 'cancelled', revision: '2' };
      return { status: 200, listingId: sellerListingId };
    },
  },
  {
    method: 'GET',
    path: '/v1/economy/market/trades',
    story: ({ request }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      return { status: 200, trades: fixture.trades, next: null };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/economy\/market\/trades\/([a-f0-9]{64})$/,
    story: ({ request, match }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      if (fixture.purchase && fixture.purchase.receiptReads++ > 0)
        fixture.trades = fixture.trades.map((entry) => ({ ...entry, status: 'completed' }));
      const receipt = fixture.trades.find((entry) => entry.tradeId === match?.[1]);
      if (!receipt) return { status: 404, code: 'not_found' };
      const { startedAt: _time, ...details } = receipt;
      return { status: 200, __responseBody: details };
    },
  },
];
