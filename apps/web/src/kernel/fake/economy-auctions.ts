import type { Auction } from '../../economy/auction-forms';
import type { FakeRoute } from '../fake-modules';
import { storyViewerId } from './identities';

export const auctionFixtureId = 'ad'.repeat(32);
export const auctionFixtureBid = 'bc'.repeat(32);
export const auctionFixtureAsset = 'TEST-AUCTION-CREDIT';
export const sellerAuctionId = 'ac'.repeat(32);
export const sellerAuctionName = 'Winter light · 1.1';
export const sellerAuctionItem = 'winter-light-print-1024-release-first-edition';
export const otherAuctionItem = 'winter-light-print-1025-release-first-edition';
export const repeatedAuctions = ['ac'.repeat(13) + 'ab' + 'ac'.repeat(18), 'ac'.repeat(13) + 'ef' + 'ac'.repeat(18)];
export const sellerAuctionAsset = 'points';
export const sellerAuctionOpening = '40';

const marketPath = '/v1/economy/market/auctions';
const sellerGeneration = '7';
const pilotFees = { feePolicyVersion: '1', feeBps: '0', feeAccountId: '0a300000-0000-4000-8000-000000000001' };
const sellerCurrency = { assetId: sellerAuctionAsset, scale: 0 };
const auctionReads = ['market.read_auctions', 'market.read_my_auctions', 'market.read_auction'];
const buyerActions = [
  { action: 'market:read', operations: auctionReads },
  { action: 'market:buy', operations: ['market.bid_auction'] },
];
const sellerActions = [
  { action: 'inventory:read', operations: ['inventory.items'] },
  { action: 'market:read', operations: [...auctionReads, 'market.read_auction_options', 'market.read_owned_item'] },
  { action: 'market:list', operations: ['market.list_auction'] },
  { action: 'market:cancel', operations: ['market.cancel_auction'] },
];

const open: Auction = {
  auctionId: auctionFixtureId,
  itemId: 'Harbor-Atlas-042',
  itemName: 'Harbor Atlas',
  generation: '4',
  closesAt: '1893456000000',
  openingAmount: '100',
  assetId: auctionFixtureAsset,
  scale: 2,
  feePolicyVersion: '3',
  feeBps: '250',
  feeAccountId: '0a300000-0000-4000-8000-000000000003',
  isSeller: false,
  canBid: true,
  canCancel: false,
  status: 'open',
  ownBid: null,
  settlement: null,
  custodyReleaseStatus: null,
};
const bid = { bidId: auctionFixtureBid, amount: '215', feeAmount: '5', sellerAmount: '210' };

const second: Auction = {
  ...open,
  auctionId: 'ae'.repeat(32),
  itemId: 'Winter-Print-108',
  itemName: 'Winter Print',
  generation: '2',
  openingAmount: '45',
  assetId: 'points',
  scale: 0,
  canBid: false,
  closesAt: '1893542400000',
};
const past: Auction = {
  ...open,
  auctionId: 'af'.repeat(32),
  itemId: open.itemId,
  generation: '3',
  status: 'sold',
  canBid: false,
  closesAt: '1704067200000',
  ownBid: { ...bid, bidId: 'bd'.repeat(32), status: 'refunded' },
};

type SellerFixture = {
  history?: Auction[];
  kind: 'seller';
  auction: Auction | null;
  bidBeforeCancel: boolean;
  listOperation: string | null;
  cancelOperation: string | null;
  readPendingRelease: boolean;
};
type AuctionFixture = { kind: 'buyer'; operation: string | null } | SellerFixture;
let active: AuctionFixture | undefined;

function activate(fixture: AuctionFixture) {
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

export function prepareAuctionFixture() {
  return activate({ kind: 'buyer', operation: null });
}

function openSellerAuction(openingAmount: string, closesAt: string): Auction {
  return {
    auctionId: sellerAuctionId,
    itemId: sellerAuctionItem,
    itemName: sellerAuctionName,
    generation: sellerGeneration,
    openingAmount,
    closesAt,
    ...sellerCurrency,
    ...pilotFees,
    isSeller: true,
    canBid: false,
    canCancel: true,
    status: 'open',
    ownBid: null,
    settlement: null,
    custodyReleaseStatus: null,
  };
}

export function prepareAuctionSellerFixture(scenario: 'unlisted' | 'first-bid' | 'relisted') {
  return () =>
    activate({
      kind: 'seller',
      auction:
        scenario === 'first-bid' ? openSellerAuction(sellerAuctionOpening, String(Date.now() + 86_400_000)) : null,
      ...(scenario === 'relisted'
        ? {
            history: repeatedAuctions.map((auctionId, index): Auction => ({
              ...openSellerAuction(sellerAuctionOpening, String(Date.UTC(2026, 11, 11 - index))),
              auctionId,
              generation: String(6 - index),
              status: 'cancelled',
              canCancel: false,
              custodyReleaseStatus: 'released',
            })),
          }
        : {}),
      bidBeforeCancel: scenario === 'first-bid',
      listOperation: null,
      cancelOperation: null,
      readPendingRelease: false,
    });
}

function admitted(request: Request) {
  return request.headers.has('authorization') ? active : undefined;
}

function auctionView(fixture: AuctionFixture): Auction | null {
  if (fixture.kind === 'seller') return fixture.auction;
  return fixture.operation ? { ...open, ownBid: { ...bid, status: 'accepted' } } : open;
}

async function readCommand(request: Request) {
  const body: unknown = await request.json();
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
}

function isOperation(value: unknown): value is string {
  return typeof value === 'string' && /^[\x20-\x7e]{1,255}$/.test(value);
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      const { resources } = (await request.json()) as { resources: { type: string; id: string }[] };
      const resource = resources[0];
      if (resources.length !== 1 || resource?.type !== 'access.account' || resource.id !== storyViewerId) return;
      return {
        status: 200,
        resources: [{ ...resource, viewerActions: fixture.kind === 'seller' ? sellerActions : buyerActions }],
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/economy/inventory/items',
    story: ({ request }) => {
      const fixture = admitted(request);
      if (fixture?.kind !== 'seller') return;
      return {
        status: 200,
        items: [sellerAuctionItem, otherAuctionItem].map((itemId) => ({
          itemId,
          definitionId: 'Winter light',
          release: { packageId: 'Winter light', releaseId: '1.1' },
          generation: sellerGeneration,
          marketable: true,
          reserved: fixture.auction?.itemId === itemId && fixture.auction.custodyReleaseStatus !== 'released',
          listingId: null,
        })),
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: new RegExp('^/v1/economy/market/items/(' + sellerAuctionItem + '|' + otherAuctionItem + ')$'),
    story: ({ request, match }) => {
      const fixture = admitted(request);
      const itemId = match?.[1];
      if (!itemId || fixture?.kind !== 'seller') return;
      const reserved = fixture.auction?.itemId === itemId && fixture.auction.custodyReleaseStatus !== 'released';
      return {
        status: 200,
        itemId,
        itemName: sellerAuctionName,
        generation: sellerGeneration,
        marketable: true,
        reserved,
        listing: null,
      };
    },
  },
  {
    method: 'GET',
    path: marketPath,
    story: ({ request }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      const auction = auctionView(fixture);
      if (fixture.kind === 'buyer') return { status: 200, auctions: [open, second], next: null };
      return { status: 200, auctions: auction?.status === 'open' ? [auction] : [], next: null };
    },
  },
  {
    method: 'GET',
    path: `${marketPath}/mine`,
    story: ({ request }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      const auction = auctionView(fixture);
      if (fixture.kind === 'buyer')
        return { status: 200, auctions: auction?.ownBid ? [auction, past] : [past], next: null };
      const current = auction && (auction.isSeller || auction.ownBid) ? [auction] : [];
      return { status: 200, auctions: [...current, ...(fixture.history ?? [])], next: null };
    },
  },
  {
    method: 'GET',
    path: `${marketPath}/options`,
    story: ({ request }) => {
      const fixture = admitted(request);
      if (fixture?.kind === 'seller') return { status: 200, assets: [sellerCurrency], ...pilotFees };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/economy\/market\/auctions\/([a-f0-9]{64})$/,
    story: ({ request, match }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      const auction = auctionView(fixture);
      if (fixture.kind === 'buyer') {
        const other = [second, past].find((entry) => entry.auctionId === match?.[1]);
        if (other) return { status: 200, __responseBody: other };
      }
      if (fixture.kind === 'seller') {
        const previous = fixture.history?.find((entry) => entry.auctionId === match?.[1]);
        if (previous) return { status: 200, __responseBody: previous };
      }
      if (!auction || auction.auctionId !== match?.[1]) return { status: 404, code: 'not_found' };
      if (fixture.kind === 'seller' && auction.custodyReleaseStatus === 'pending') {
        // The synthetic custody owner acknowledges after the first pending receipt is read.
        if (fixture.readPendingRelease) {
          fixture.auction = { ...auction, custodyReleaseStatus: 'released' };
          return { status: 200, __responseBody: fixture.auction };
        }
        fixture.readPendingRelease = true;
      }
      return { status: 200, __responseBody: auction };
    },
  },
  {
    method: 'POST',
    path: marketPath,
    story: async ({ request }) => {
      const fixture = admitted(request);
      if (fixture?.kind !== 'seller') return;
      const { operationId, itemId, generation, assetId, openingAmount, closesAt, feePolicyVersion } =
        await readCommand(request);
      if (
        !isOperation(operationId) ||
        (itemId !== sellerAuctionItem && itemId !== otherAuctionItem) ||
        generation !== sellerGeneration ||
        assetId !== sellerAuctionAsset ||
        typeof openingAmount !== 'string' ||
        !/^[1-9][0-9]{0,18}$/.test(openingAmount) ||
        typeof closesAt !== 'string' ||
        !/^[1-9][0-9]{0,14}$/.test(closesAt) ||
        feePolicyVersion !== pilotFees.feePolicyVersion
      )
        return { status: 400, code: 'invalid_request' };
      if (fixture.auction && fixture.listOperation === operationId) {
        return fixture.auction.itemId === itemId &&
          fixture.auction.openingAmount === openingAmount &&
          fixture.auction.closesAt === closesAt
          ? { status: 200, auctionId: sellerAuctionId }
          : { status: 422, code: 'idempotency_conflict' };
      }
      if (fixture.auction || Number(closesAt) <= Date.now()) return { status: 409, code: 'conflict' };
      fixture.auction = { ...openSellerAuction(openingAmount, closesAt), itemId };
      fixture.listOperation = operationId;
      return { status: 200, auctionId: sellerAuctionId };
    },
  },
  {
    method: 'POST',
    path: `${marketPath}/${sellerAuctionId}/cancel`,
    story: async ({ request }) => {
      const fixture = admitted(request);
      if (fixture?.kind !== 'seller') return;
      const { operationId } = await readCommand(request);
      if (!isOperation(operationId)) return { status: 400, code: 'invalid_request' };
      if (fixture.cancelOperation === operationId) return { status: 200, auctionId: sellerAuctionId };
      if (!fixture.auction) return { status: 404, code: 'not_found' };
      // A valid synthetic bid wins the race while the seller has an earlier view.
      if (fixture.bidBeforeCancel) fixture.auction = { ...fixture.auction, canCancel: false };
      if (!fixture.auction.canCancel) return { status: 409, code: 'conflict' };
      fixture.auction = { ...fixture.auction, status: 'cancelled', canCancel: false, custodyReleaseStatus: 'pending' };
      fixture.cancelOperation = operationId;
      return { status: 200, auctionId: sellerAuctionId };
    },
  },
  {
    method: 'POST',
    path: `${marketPath}/${auctionFixtureId}/bids`,
    story: async ({ request }) => {
      const fixture = admitted(request);
      if (fixture?.kind !== 'buyer') return;
      const { operationId, assetId, amount } = await readCommand(request);
      if (typeof operationId !== 'string' || assetId !== auctionFixtureAsset || amount !== bid.amount)
        return { status: 400, code: 'invalid_request' };
      if (fixture.operation === operationId) return { status: 200, auctionId: auctionFixtureId, ...bid };
      if (fixture.operation !== null) return { status: 409, code: 'idempotency_conflict' };
      fixture.operation = operationId;
      return { status: 503, code: 'unavailable' };
    },
  },
];
