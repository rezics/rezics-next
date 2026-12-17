import { createHash } from 'node:crypto';
import { expect, test } from 'bun:test';
import { reviewedLines, verifiedShopFile, type ShopPage, type ShopQuote } from '../src/index.ts';

test('review binds required items, licence revisions and free owned lines to the displayed total', () => {
  const item = {
    id: 'pack',
    title: 'Pack',
    kind: 'package',
    productId: crypto.randomUUID(),
    targetId: crypto.randomUUID(),
    version: '1.0',
    requires: ['font'],
    active: true,
    owned: false,
    sale: null,
    price: '25',
    stamp: 'a'.repeat(64),
    files: [{ name: 'package.zip', sha256: 'b'.repeat(64), size: 1 }],
    license: {
      name: 'Studio',
      terms: 'Studio use',
      commercial: true,
      modify: false,
      redistribute: false,
      attribution: true,
      training: false,
      seats: 2,
    },
  } as const;
  const page: ShopPage = {
    assetId: 'test',
    feeBps: 250,
    orders: [],
    next: null,
    offers: [
      { ...item, files: [...item.files], requires: ['font'] },
      { ...item, files: [...item.files], id: 'font', requires: [], owned: true, active: false, stamp: 'c'.repeat(64) },
    ],
  };
  const quote: ShopQuote = {
    assetId: 'test',
    quote: 'd'.repeat(64),
    total: '25',
    discount: '0',
    subtotal: '25',
    promotion: null,
    cycles: [],
    lines: [
      { id: 'pack', owned: false, stamp: item.stamp, units: '25', discount: '0' },
      { id: 'font', owned: true, stamp: 'c'.repeat(64), units: '0', discount: '0' },
    ],
  };
  expect(reviewedLines(page, quote, ['pack'])?.map((row) => [row.offer.id, row.units, row.required])).toEqual([
    ['pack', '25', false],
    ['font', '0', true],
  ]);
  expect(reviewedLines(page, { ...quote, total: '26' }, ['pack'])).toBeNull();
  const offer = {
    ...quote,
    total: '20',
    discount: '5',
    promotion: { id: 'launch', label: 'Launch' },
    lines: [{ ...quote.lines[0]!, units: '20', discount: '5' }, quote.lines[1]!],
  };
  expect(reviewedLines(page, offer, ['pack'])?.[0]?.units).toBe('20');
  expect(reviewedLines(page, { ...offer, promotion: null }, ['pack'])).toBeNull();
  expect(reviewedLines(page, { ...offer, discount: '6' }, ['pack'])).toBeNull();
  expect(reviewedLines(page, { ...quote, lines: quote.lines.slice(0, 1) }, ['pack'])).toBeNull();
  expect(reviewedLines(page, quote, ['font'])).toBeNull();
  page.offers[1]!.stamp = 'e'.repeat(64);
  expect(reviewedLines(page, quote, ['pack'])).toBeNull();
});

test('only a complete, contiguous download matching the receipt can produce a local file', async () => {
  const boundary = 256 * 1024;
  const body = Buffer.alloc(boundary + 3, 42);
  const file = { size: body.length, sha256: createHash('sha256').update(body).digest('hex') };
  const chunk = (offset: number) => ({
    ...file,
    offset,
    data: body.subarray(offset, offset + boundary).toString('base64'),
  });
  const offsets: number[] = [];
  const blob = await verifiedShopFile(file, async (offset) => {
    offsets.push(offset);
    return chunk(offset);
  });
  expect(offsets).toEqual([0, boundary]);
  expect(Buffer.from(await blob.arrayBuffer()).equals(body)).toBe(true);
  for (const change of [{ offset: 0 }, { size: 3 }, { sha256: 'a'.repeat(64) }, { data: 'YQ==' }, { data: 'YWJj' }]) {
    await expect(
      verifiedShopFile(file, async (offset) => (offset ? { ...chunk(offset), ...change } : chunk(0))),
    ).rejects.toThrow();
  }
  const read = async (offset: number) => {
    offsets.push(offset);
    return chunk(offset);
  };
  await expect(verifiedShopFile({ ...file, size: 32 * 1024 ** 2 + 1 }, read)).rejects.toThrow();
  expect(offsets).toEqual([0, boundary]);
});
