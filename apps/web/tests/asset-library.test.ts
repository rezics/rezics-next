import { expect, test } from 'bun:test';
import { libraryOffers, priceDrops, wishRows, wishlistPrices, type KernelClient, type ShopPage } from '@rezics/client';
import { checkOffer, settle, type PriceRule, type Rule } from '../src/library/wish-alerts/rules';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LibraryOfferList } from '../src/economy/library-offer-list';
import { assetShelfHref, visibleAssetSubjects } from '../src/library/asset-shelf';

const startsAt = '2026-01-01T00:00:00.000Z';
const endsAt = '2026-01-02T00:00:00.000Z';
const offer: ShopPage['offers'][number] = {
  id: 'model',
  title: 'Model',
  kind: 'asset',
  price: '103',
  productId: 'base',
  targetId: 'version',
  version: 'v2',
  active: true,
  owned: false,
  stamp: 'a'.repeat(64),
  requires: [],
  files: [{ name: 'model.glb', size: 125, sha256: 'b'.repeat(64) }],
  license: {
    name: 'Test',
    terms: 'Example',
    commercial: true,
    modify: true,
    redistribute: false,
    attribution: true,
    training: false,
    seats: 1,
  },
  sale: { startsAt, endsAt, bps: 1250 },
};

test('asset wishes exclude withheld and mismatched label subjects, and changing type discards unrelated selectors', () => {
  const ids = visibleAssetSubjects([
    { subjectId: 'base', subject: null },
    { subjectId: 'renamed', subject: { id: 'version', type: 'rezics:AssetVersion' } },
    { subjectId: 'book', subject: { id: 'book', type: 'schema:Book' } },
    { subjectId: 'release', subject: { id: 'release', type: 'rezics:PackageRelease' } },
  ]);
  expect(ids).toEqual(['release']);
  expect(libraryOffers([offer], ids, startsAt)).toEqual([]);
  expect(assetShelfHref('zh-Hant', 'rezics:AssetVersion')).toBe('/zh-Hant/library?assets=1&type=rezics%3AAssetVersion');
});

test('offer previews keep exact editions, half-open sale windows, and independent ownership', () => {
  const earlier = { ...offer, id: 'earlier', targetId: 'previous', owned: true, active: false };
  const offers = [offer, earlier];
  expect(libraryOffers(offers, ['version'], startsAt)).toMatchObject([
    { id: offer.id, subject: 'version', price: '103', reduced: '91' },
  ]);
  expect(libraryOffers(offers, ['base'], endsAt).map((row) => row.reduced)).toEqual([null, null]);
  expect(libraryOffers(offers, [], startsAt)).toEqual([]);
  expect(libraryOffers(offers, null, startsAt)).toMatchObject([
    { id: 'earlier', subject: 'previous', owned: true, reduced: null },
  ]);
  expect(libraryOffers([{ ...offer, active: false }], ['version'], startsAt)).toEqual([]);
});

test('a label offer shows list and sale prices in the selected Wallet units', () => {
  const rows = libraryOffers([offer], ['version'], startsAt);
  const page = { assetId: 'TEST-CREDIT', scale: 2, rows };
  const html = renderToStaticMarkup(createElement(LibraryOfferList, { locale: 'de', page }));
  expect(html).toContain('<s>1,03</s>');
  expect(html).toContain('<strong>0,91 TEST-CREDIT</strong>');
});

test('the same wish can drop in price while a replacement license starts a separate observation', () => {
  const snapshot = (item: typeof offer, time: string) =>
    wishRows({ offers: [item], assetId: 'points', feeBps: 0, orders: [], next: null }, ['version'], time);
  const before = snapshot(offer, '2025-12-31T23:59:59.999Z');
  expect(priceDrops(before, snapshot({ ...offer, stamp: 'c'.repeat(64) }, startsAt))).toMatchObject([
    { previous: '103', effective: '91' },
  ]);
  expect(priceDrops(before, snapshot({ ...offer, license: { ...offer.license, seats: 2 } }, startsAt))).toEqual([]);
  expect(priceDrops(before, snapshot({ ...offer, owned: true }, startsAt))).toEqual([]);
});

test('a threshold on wish 2001 uses exact terms and delivers once even on retry', async () => {
  let pages = 0;
  const portfolio = { offers: [{ ...offer, sale: null }], assetId: 'points', feeBps: 0, orders: [], next: null };
  const client = {
    libraryLabels: { get: async () => ({ data: { labels: [{ id: 'wishlist' }], next: null } }) },
    assetShop: { get: async () => ({ data: portfolio }) },
    libraryLabelAssignments: {
      get: async ({ query }: { query: { cursor?: string } }) => {
        expect(query.cursor).toBe(pages ? String(pages) : undefined);
        const last = ++pages === 21;
        const assignments = Array.from({ length: last ? 1 : 100 }, (_, index) => {
          const id = last ? 'version' : String(pages * 100 + index);
          return { subjectId: id, subject: { id }, labelId: 'wishlist' };
        });
        return { data: { assignments, next: last ? null : String(pages) } };
      },
    },
  } as unknown as KernelClient;
  const { prices } = await wishlistPrices(client);
  expect(pages).toBe(21);
  const price = prices[0]!;
  const condition: PriceRule = {
    kind: 'price',
    identity: price.identity,
    offerId: price.id,
    license: price.license,
    scale: 0,
    assetId: price.assetId,
    limit: '103',
  };
  const target = { id: 'version', type: 'rezics:AssetVersion' };
  const pending: Rule = {
    id: 'watch',
    target,
    owner: 'viewer',
    hours: 6,
    condition,
    version: 1,
    next: 0,
  };
  const event = checkOffer(target, condition, prices, 0);
  const recorded = settle(pending, event, 12);
  expect(recorded.delivered).toEqual({ at: 12, subjectId: 'version', amount: '103' });
  expect(settle(recorded, event, 20)).toBe(recorded);
  expect(checkOffer(target, { ...condition, region: 'JP' }, prices, 0).status).toBe('unavailable');
  const changed = { ...offer, license: { ...offer.license, seats: 2 } };
  const other = wishRows({ ...portfolio, offers: [changed] }, ['version'], startsAt);
  expect(checkOffer(target, condition, other, 0).status).toBe('unavailable');
});
