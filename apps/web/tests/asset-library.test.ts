import { expect, test } from 'bun:test';
import {
  libraryOffers,
  priceDrops,
  sellerSummary,
  wishRows,
  wishlistPrices,
  type KernelClient,
  type ShopPage,
} from '@rezics/client';
import { checkOffer, applyObservation, type PriceRule, type Rule } from '../src/library/wish-alerts/rules';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Terms } from '../src/economy/asset-shop-offers';
import { m } from '../src/paraglide/messages.js';
import { walletSearch } from '../src/economy/address';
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

test('product-level wishes retain the exact licence and version in both Wallet links', () => {
  const targetId = '0196621e-b989-7791-890b-bc815c421abc';
  const studio = {
    ...offer,
    id: 'studio',
    targetId,
    license: { ...offer.license, name: 'Studio' },
    stamp: 'b'.repeat(64),
  };
  const rows = libraryOffers([{ ...offer, targetId }, studio], ['base'], startsAt);
  const page = { assetId: 'TEST-CREDIT', scale: 2, rows };
  const html = renderToStaticMarkup(createElement(LibraryOfferList, { locale: 'de', page }));
  const selections = [...html.matchAll(/href="([^"]+)"/g)].map(([, url]) =>
    walletSearch(Object.fromEntries(new URL(url!.replaceAll('&amp;', '&'), 'https://example.test').searchParams)),
  );
  expect(selections).toEqual([
    { shopSubject: targetId, shopOffer: offer.id, shopStamp: offer.stamp },
    { shopSubject: targetId, shopOffer: studio.id, shopStamp: studio.stamp },
  ]);
});

test('a label offer shows list and sale prices in the selected Wallet units', () => {
  const rows = libraryOffers([offer], ['version'], startsAt);
  const page = { assetId: 'TEST-CREDIT', scale: 2, rows };
  const html = renderToStaticMarkup(createElement(LibraryOfferList, { locale: 'de', page }));
  expect(html).toContain('<s>1,03</s>');
  expect(html).toContain('<strong>0,91 TEST-CREDIT</strong>');
});

test('pack handoff and browser download have distinct byte limits in purchase review', () => {
  const file = 'locale.zip';
  const terms = (size: number) =>
    renderToStaticMarkup(
      createElement(Terms, {
        offer: { ...offer, files: [{ name: file, size: size * 1024 ** 2, sha256: '1'.repeat(64) }] },
        locale: 'en',
      }),
    );
  expect(terms(33)).toContain(m.economy_shop_large_file({ file }));
  expect(terms(33)).toContain(m.economy_shop_pack_review());
  expect(terms(129)).toContain(m.economy_shop_pack_limit());
  expect(terms(129)).not.toContain(m.economy_shop_pack_review());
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

test('a refunded component and held sale do not count toward settled seller payouts', () => {
  const row: ShopPage['orders'][number] = {
    orderId: 'locale',
    revision: 2,
    createdAt: startsAt,
    offer: { ...offer, price: '120' },
    paid: '108',
    discount: '12',
    promotion: 'QUAY10',
    refunded: '108',
    fee: '0',
    proceeds: '0',
    ownShare: '0',
    status: 'refunded',
    downloadable: false,
    transactions: [],
  };
  const held = {
    ...row,
    orderId: 'kit',
    status: 'held' as const,
    refunded: '8',
    fee: '10',
    proceeds: '90',
    ownShare: '63',
  };
  const settled = { ...held, orderId: 'sound', status: 'settled' as const, transactions: ['payout'] };
  expect(
    sellerSummary({ assetId: 'test', orders: [row, held, settled], offers: [], feeBps: 1000, next: 'more' }),
  ).toMatchObject({
    orders: 3,
    paid: '324',
    discount: '36',
    refunded: '124',
    net: '200',
    fee: '20',
    proceeds: '180',
    projectedShare: '63',
    settledShare: '63',
  });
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
    productId: price.productId,
    targetId: price.targetId,
    version: price.version,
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
  const recorded = applyObservation(pending, pending, event, 12)!;
  expect(recorded.delivered).toEqual({ at: 12, subjectId: 'version', amount: '103' });
  // A second visible tab, cancellation, account replacement or a frequency change during lookup.
  expect(applyObservation(recorded, pending, event, 20)).toBeUndefined();
  expect(applyObservation(undefined, pending, event, 20)).toBeUndefined();
  expect(applyObservation({ ...pending, owner: 'other' }, pending, event, 20)).toBeUndefined();
  expect(applyObservation(applyObservation(pending, pending, 6, 15), pending, event, 20)).toBeUndefined();
  for (const change of [{ productId: 'other' }, { targetId: 'different' }, { offerId: 'new' }, { license: 'another' }])
    expect(checkOffer(target, { ...condition, ...change }, prices, 0).status).toBe('unavailable');
  expect(checkOffer(target, { ...condition, region: 'JP' }, prices, 0).status).toBe('unavailable');
  const switched = wishRows({ ...portfolio, offers: [{ ...offer, kind: 'package' }] }, ['version'], startsAt);
  expect(checkOffer(target, condition, switched, 0).status).toBe('unavailable');
  const repriced = wishRows(
    { ...portfolio, offers: [{ ...offer, stamp: 'c'.repeat(64), price: '84', sale: null }] },
    ['base'],
    startsAt,
  );
  expect(checkOffer({ id: 'base', type: 'rezics:Asset' }, condition, repriced, 0)).toEqual({
    status: 'matched',
    subjectId: 'version',
    amount: '84',
  });
  const changed = { ...offer, license: { ...offer.license, seats: 2 } };
  const other = wishRows({ ...portfolio, offers: [changed] }, ['version'], startsAt);
  expect(checkOffer(target, condition, other, 0).status).toBe('unavailable');
});
