import { expect, test } from 'bun:test';
import { collectionChangePrefix } from '../../src/search/collection-change-prefix.ts';

const after = 9_007_199_254_740_992n;
const id = (key: number) => '018f0000-0000-7000-8000-' + String(key).padStart(12, '0');
const change = (offset: number, key = offset) => ({ stamp: String(after + BigInt(offset)), id: id(key) });
const batch = (...changes: ReturnType<typeof change>[]) => ({ changes, reset: false });

test('ordered preparation advances only through jointly verified changes, even above Number precision', () => {
  const semantic = batch(...Array.from({ length: 75 }, (_, i) => change(2 * i + 1)));
  const rating = batch(...Array.from({ length: 75 }, (_, i) => change(2 * i + 2)));
  // Neither stream overflows on its own. Advancing either stream separately loses intervening keys.
  const checked = collectionChangePrefix(semantic, rating, after, after + 200n, false);
  expect(checked.ids).toEqual(Array.from({ length: 100 }, (_, i) => id(i + 1)));
  expect(checked.through).toBe(after + 100n);
  const barrier = after + 60n;
  expect(collectionChangePrefix(semantic, rating, after, barrier, false).through).toBe(barrier);
});

test('a post-barrier overwrite still invalidates excluded supports and cannot cover an older in-flight stamp', () => {
  const result = collectionChangePrefix(batch(change(8, 1)), batch(change(2, 1), change(9)), after, after + 5n, false);
  expect(result).toEqual({ ids: [id(1), id(9)], through: null });
  expect(() => collectionChangePrefix(batch(change(1)), batch(change(1, 2)), after, after + 5n, false)).toThrow();
  expect(() => collectionChangePrefix(batch(), { reset: true, changes: [] }, after, after + 1n, false)).toThrow();
});
