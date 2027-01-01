import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  prepareItemSellerFixture,
  sellerFixtureHolding,
  otherSellerItemId,
} from '../../../kernel/fake/economy-item-seller';
import { storyViewerId } from '../../../kernel/fake/identities';
import { PageStory } from '../../page';
import { preparePrivateRoute } from './private-route-fixture';

const meta = {
  title: 'Commerce/Economy/Inventory',
  id: 'pages-economy-inventory',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const materials = [
  { id: 'Copper-wire', available: '0', held: '1400', posted: '1400', scale: 2 },
  { id: 'Iron-ore', available: '380', held: '120', posted: '500', scale: 0 },
  { id: 'Quartz', available: '9007199254740993', held: '0', posted: '9007199254740993', scale: 3 },
].map(({ id, scale, ...amounts }) => ({
  asset: { id, scale, transferable: true },
  ...amounts,
  pending: '0',
  restricted: '0',
}));

const release = { packageId: 'Northwind', releaseId: '2.3.1' };
const assets = [
  'Northwind',
  'Northwind',
  'Night-train.soundtrack',
  'City-streets',
  'Station-lamps',
  'Rainfall',
  'Station-clock',
  'Signals',
  'Fog',
  'Track-kit',
  'Lantern',
  'Fog',
  'Fog',
  'Winter-lights',
];
const held = assets.map((definitionId, i) => ({
  definitionId,
  // The two Fog copies beyond the first page differ in status and only in the middle of the ID.
  itemId: i > 10 && definitionId === 'Fog' ? `item-1013-fog-copy-${i}-winter-collection` : 'item-' + (1002 + i),
  marketable: i === 0 || i % 2 === 1,
  reserved: i % 2 === 1,
  generation: '1',
  listingId: null,
  release: i < 2 ? release : null,
}));

function prepare(state: 'populated' | 'empty' | 'unavailable' | 'denied' | 'restricted') {
  return () => {
    const releaseSeller = prepareItemSellerFixture('available')();
    const readOnly = state === 'restricted';
    const releaseRoute = preparePrivateRoute(async (path, request) => {
      if (path === '/v1/viewerActions' && request.method === 'POST') {
        const resource = { type: 'access.account', id: storyViewerId };
        const input = await request.json();
        if (
          input.resources?.length !== 1 ||
          input.resources[0].id !== resource.id ||
          input.resources[0].type !== resource.type
        )
          return;
        const viewerActions =
          state === 'denied'
            ? []
            : [
                { action: 'inventory:read', operations: ['inventory.items', 'inventory.balances'] },
                ...(readOnly
                  ? []
                  : [
                      { action: 'wallet:read', operations: ['wallet.list'] },
                      {
                        action: 'market:read',
                        operations: [
                          'market.read_owned_item',
                          'market.read_payment_assets',
                          'market.read_listings',
                          'market.read_trades',
                        ],
                      },
                      { action: 'market:list', operations: ['market.list'] },
                      { action: 'market:cancel', operations: ['market.cancel'] },
                    ]),
              ];
        return Response.json({ resources: [{ ...resource, viewerActions }] });
      }
      if (request.method !== 'GET' || state === 'denied') return;
      const balances = state === 'empty' ? [] : materials;
      if (path === '/v1/economy/inventory/balances') return Response.json({ balances, next: null });
      if (path === '/v1/economy/inventory/items') {
        if (state === 'unavailable') return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
        const params = new URL(request.url).searchParams;
        const rows =
          state === 'empty' ? [] : [sellerFixtureHolding(), sellerFixtureHolding(otherSellerItemId), ...held.slice(1)];
        const item = params.get('itemId');
        if (item)
          return Response.json({
            items: rows
              .filter((row) => row.itemId === item)
              .map((row) => ({
                ...row,
                generation: '2',
                transfers: [{ generation: '2', received: true, decidedAt: String(Date.parse('2026-11-21T08:00:00Z')) }],
              })),
            next: null,
          });
        const cursor = params.get('cursor');
        const start = cursor ? rows.findIndex((row) => row.itemId === cursor) + 1 : 0;
        if (cursor && !start) return Response.json({ code: 'invalid_cursor' }, { status: 400 });
        const end = start + Number(params.get('limit') ?? 20);
        return Response.json({ items: rows.slice(start, end), next: end < rows.length ? rows[end - 1]!.itemId : null });
      }
      if (readOnly) return;
      if (path === '/v1/economy/wallets') return Response.json({ balances, next: null });
      for (const row of balances) {
        const asset = '/v1/economy/wallets/' + row.asset.id;
        if (path === asset) return Response.json(row);
        if (path === asset + '/statement')
          return Response.json({
            entries: [
              ...(row.held === '0'
                ? []
                : [
                    {
                      position: '2',
                      operationId: 'materials-held-' + row.asset.id,
                      recordedAt: '2026-11-21T09:00:00Z',
                      kind: 'reserve',
                      postedDelta: '0',
                      heldDelta: row.held,
                    },
                  ]),
              {
                position: '1',
                operationId: 'materials-issued-' + row.asset.id,
                recordedAt: '2026-11-21T08:00:00Z',
                kind: 'issue',
                postedDelta: row.posted,
                heldDelta: '0',
              },
            ],
            next: null,
          });
      }
    });
    return () => {
      releaseRoute();
      releaseSeller();
    };
  };
}

function visit(state: Parameters<typeof prepare>[0], path = '/economy/inventory'): Story {
  const fixture = prepare(state);
  return { render: () => <PageStory visitor="Signed In" path={path} prepareFixture={fixture} /> };
}

export const Populated = visit('populated');
export const InventoryOnly = visit('restricted');
export const SpecificCopy = visit('restricted', '/economy/inventory?item=item-1013-fog-copy-12-winter-collection');
export const Empty = visit('empty');
export const ItemsUnavailable = visit('unavailable');
export const AccessDenied = visit('denied');
