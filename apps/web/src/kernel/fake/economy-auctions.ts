import type { Auction } from '../../economy/auction-forms';
import type { FakeRoute } from '../fake-modules';
import { storyViewerId } from './identities';

export const auctionFixtureId = 'ad'.repeat(32);
export const auctionFixtureBid = 'bc'.repeat(32);
export const auctionFixtureAsset = 'TEST-AUCTION-CREDIT';
const marketPath = '/v1/economy/market/auctions';
const open: Auction = {
  auctionId: auctionFixtureId,
  itemId: 'fixture-item-auction-release',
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
let active: { operation: string | null } | undefined;

export function prepareAuctionFixture() {
  const fixture = { operation: null };
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}

function admitted(request: Request) {
  return request.headers.has('authorization') ? active : undefined;
}

function view(operation: string | null): Auction {
  return operation ? { ...open, ownBid: { ...bid, status: 'accepted' } } : open;
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (!admitted(request)) return;
      const { resources } = (await request.json()) as { resources: { type: string; id: string }[] };
      const resource = resources[0];
      if (resources.length !== 1 || resource?.type !== 'access.account' || resource.id !== storyViewerId) return;
      return {
        status: 200,
        resources: [
          {
            ...resource,
            viewerActions: [
              {
                action: 'market:read',
                operations: ['market.read_auctions', 'market.read_my_auctions', 'market.read_auction'],
              },
              { action: 'market:buy', operations: ['market.bid_auction'] },
            ],
          },
        ],
      };
    },
  },
  {
    method: 'GET',
    path: marketPath,
    story: ({ request }) => {
      const fixture = admitted(request);
      if (fixture) return { status: 200, auctions: [view(fixture.operation)], next: null };
    },
  },
  {
    method: 'GET',
    path: `${marketPath}/mine`,
    story: ({ request }) => {
      const fixture = admitted(request);
      if (fixture) return { status: 200, auctions: fixture.operation ? [view(fixture.operation)] : [], next: null };
    },
  },
  {
    method: 'GET',
    path: `${marketPath}/${auctionFixtureId}`,
    story: ({ request }) => {
      const fixture = admitted(request);
      if (fixture) return { status: 200, __responseBody: view(fixture.operation) };
    },
  },
  {
    method: 'POST',
    path: `${marketPath}/${auctionFixtureId}/bids`,
    story: async ({ request }) => {
      const fixture = admitted(request);
      if (!fixture) return;
      const body: unknown = await request.json();
      if (typeof body !== 'object' || body === null) return { status: 400, code: 'invalid_request' };
      const { operationId, assetId, amount } = body as Record<string, unknown>;
      if (typeof operationId !== 'string' || assetId !== auctionFixtureAsset || amount !== bid.amount)
        return { status: 400, code: 'invalid_request' };
      if (fixture.operation === operationId) return { status: 200, auctionId: auctionFixtureId, ...bid };
      if (fixture.operation !== null) return { status: 409, code: 'idempotency_conflict' };
      fixture.operation = operationId;
      return { status: 503, code: 'unavailable' };
    },
  },
];
