import type { ItemViewData } from '../../economy/native';
import type { FakeRoute } from '../fake-modules';
import { storyViewerId } from './identities';

type Listing = ItemViewData['listings']['listings'][number];
type Trade = ItemViewData['trades']['trades'][number];
type SellerState = 'available' | 'sold' | 'denied';

export const sellerItemId = 'fixture-private-release-with-a-long-identifier';
export const missingSellerItemId = 'fixture-unowned-item';
export const sellerListingId = 'a'.repeat(64);
export const sellerTradeId = 'b'.repeat(64);
export const sellerAssetId = 'TEST-CREDIT';
export const sellerPrice = '500';
export const sellerProceeds = '475';
export const currentPurchaseItemId = 'fixture-item';
export const expiredPurchaseItemId = 'fixture-expired-item';
const hourMs = 60 * 60 * 1000;
const generation = '7';

const listingTerms = {
  listingId: sellerListingId,
  itemId: sellerItemId,
  generation,
  assetId: sellerAssetId,
  amount: sellerPrice,
};
const completedTrade = {
  tradeId: sellerTradeId,
  listingId: sellerListingId,
  assetId: sellerAssetId,
  amount: sellerPrice,
  fee: '25',
  sellerNet: sellerProceeds,
  status: 'completed',
} as const;
const sellerActions = [
  {
    action: 'market:read',
    operations: [
      'market.read_owned_item',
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
      trades: state === 'sold' ? [{ ...completedTrade, startedAt: String(Date.UTC(2026, 11, 1)) }] : [],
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

export function sellerFixtureHolding() {
  return {
    itemId: sellerItemId,
    generation,
    marketable: true,
    reserved: !!active?.custodyReserved,
    listingId: active?.listing?.status === 'open' ? active.listing.listingId : null,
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
      const viewerActions = fixture.purchase ? buyerActions : fixture.state === 'denied' ? [] : sellerActions;
      return { status: 200, resources: [{ ...resource, viewerActions }] };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/economy\/market\/items\/([^/]+)$/,
    story: ({ request, match }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      if (fixture.state !== 'available' || match?.[1] !== sellerItemId) return { status: 404, code: 'not_found' };
      const reserved = fixture.custodyReserved;
      const listing = reserved ? fixture.listing : null;
      return { status: 200, itemId: sellerItemId, generation, marketable: true, reserved, listing };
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
      fixture.trades.push({ ...completedTrade, startedAt: purchase.startedAt });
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
        body.itemId !== sellerItemId ||
        !('generation' in body) ||
        body.generation !== generation ||
        !('assetId' in body) ||
        body.assetId !== sellerAssetId ||
        !('amount' in body) ||
        body.amount !== sellerPrice
      )
        return { status: 400, code: 'invalid_request' };
      if (fixture.listingKey === key) return { status: 200, listingId: sellerListingId };
      if (fixture.listing) return { status: 409, code: 'conflict' };
      fixture.listingKey = key;
      fixture.listing = { ...listingTerms, expiresAt: String(Date.now() + hourMs), status: 'open', revision: '1' };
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
    path: `/v1/economy/market/trades/${sellerTradeId}`,
    story: ({ request }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      return fixture.state === 'sold' || fixture.purchase?.accepted
        ? { status: 200, __responseBody: completedTrade }
        : { status: 404, code: 'not_found' };
    },
  },
];
