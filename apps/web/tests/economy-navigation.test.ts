import { expect, test } from 'bun:test';
import { marketPages, marketSearch, spotOrdersHref, type MarketPage } from '../src/economy/address';

test('closing an order keeps the exact pair and list pages, discarding only order and fill context', () => {
  const search = marketSearch({ instrument: 'pair', order: 'mine', orders: 'next/&', fills: 'older', trades: '1' });
  expect(spotOrdersHref('fr', search, 'pair')).toBe(
    '/fr/economy/market?instrument=pair&orders=next%2F%26&trades=1#market-orders',
  );
  expect(spotOrdersHref('ja', {}, 'pair')).toBe('/ja/economy/market?instrument=pair#market-orders');
});

test('each market continuation changes only its own list and preserves the selected record', () => {
  const id = 'a'.repeat(64);
  const cases: [MarketPage, Record<string, string>][] = [
    ['fills', { instrument: 'pair', order: 'mine', orders: 'three', fills: 'two' }],
    ['orders', { instrument: 'pair', order: 'mine', orders: 'three', trades: 'two' }],
    ['receipts', { panel: 'items', item: 'known', receipt: id, listings: 'two', receipts: 'three' }],
    ['auctionOffers', { panel: 'auctions', auction: id, auctionOffers: 'two', auctionReceipts: 'three' }],
  ];
  for (const [name, input] of cases) {
    const search = marketSearch(input);
    const { [name]: current, ...rest } = input;
    expect(current).toBeDefined();
    expect(marketPages(search, name, 'next +/&')).toEqual({
      first: { kind: 'market', search: rest },
      next: { kind: 'market', search: { ...rest, [name]: 'next +/&' } },
    });
    expect(marketPages(marketSearch(rest), name, null)).toEqual({ first: undefined, next: undefined });
    expect(search).toEqual(input);
  }
});
