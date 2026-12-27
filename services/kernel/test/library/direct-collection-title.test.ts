import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { titleHydration, titlePage, titlePosition } from '../../src/library/direct-collection-title-page.ts';

const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const seed = {
  step: 0,
  key: null,
  proof: null,
  terminal: null,
  original: null,
  occurrence: null,
  driver: null,
  member: null,
};
const support = (step: number, title: string, terminal: number, original: number) => ({
  step,
  key: Buffer.from(title),
  proof: Buffer.alloc(32, terminal),
  terminal: id(terminal),
  original: id(original),
  occurrence: id(original + 100),
  member: id(original),
  driver: 0,
});

test('a denied title group crosses the frontier, then emits once before a lower UUID with a later name', () => {
  const denied = support(1, 'sTied', 9, 1);
  const pending = titlePage('cut', 0, null, 1, [seed, denied]);
  expect(pending.pairs).toEqual([{ original: denied.original, terminal: denied.terminal }]);
  const first = pending.settle([false]);
  expect(first.witnesses).toEqual([]);
  expect(first.next).not.toContain('Tied');
  const resume = (after: string) => titlePosition({ after }, 'cut', 0);
  const allowed = support(1, 'sTied', 9, 2);
  const drifted = { ...allowed, proof: Buffer.alloc(32, 8) };
  expect(() => titlePage('cut', 0, resume(first.next!), 1, [{ ...denied, step: 0 }, drifted])).toThrow();
  const second = titlePage('cut', 0, resume(first.next!), 1, [{ ...denied, step: 0 }, allowed]).settle([true]);
  expect(second.witnesses.map((w) => w.occurrence)).toEqual([allowed.occurrence]);
  expect(second.witnesses[0]!.proof).toEqual(allowed.proof);
  const third = titlePage('cut', 0, resume(second.next!), 3, [
    { ...allowed, step: 0 },
    support(1, 'sTied', 9, 3),
    support(2, 'z', 4, 5),
  ]).settle([true, true]);
  expect(third.witnesses.map((w) => w.terminal)).toEqual([id(4)]);
  expect(third.next).toBeNull();
  expect(() => titlePosition({ after: first.next! }, 'another cut', 0)).toThrow();
});

test('inclusive title seek requires the exact readable anchor and increasing binary order', () => {
  const at = support(0, 'sTwins', 7, 1);
  const keyDigest = createHash('sha256').update(at.key).digest('hex');
  const start = titlePosition({ at, keyDigest }, 'cut', 0);
  const peer = support(1, 'sTwins', 8, 2);
  const page = titlePage('cut', 0, start, 2, [at, peer]);
  expect(page.settle([true, true]).witnesses.map((w) => w.terminal)).toEqual([id(7), id(8)]);
  expect(() => page.settle([false, true])).toThrow();
  expect(() => titlePage('cut', 0, start, 2, [{ ...at, key: Buffer.from('sRenamed') }])).toThrow();
  expect(() => titlePage('cut', 0, start, 2, [{ ...at, occurrence: id(105) }])).toThrow();
  expect(() => titlePage('cut', 0, start, 2, [at, { ...peer, terminal: id(6) }])).toThrow();
  expect(() => titlePage('cut', 0, start, 2, [at, { ...peer, member: null }])).toThrow();
});

test('withheld z can be skipped on denial but cannot stand for a disclosed missing title', () => {
  const withheld = { ...support(1, 'z', 7, 1), proof: Buffer.alloc(0) };
  const missing = support(2, 'z', 8, 2);
  const page = titlePage('cut', 0, null, 3, [seed, withheld, missing]);
  expect(page.settle([false, true]).witnesses.map((w) => w.proof)).toEqual([missing.proof]);
  expect(() => page.settle([true, true])).toThrow();
  expect(() => titlePage('cut', 0, null, 1, [seed, { ...withheld, key: Buffer.from('s') }])).toThrow();
  expect(() => titlePage('cut', 0, null, 1, [seed, { ...withheld, proof: Buffer.alloc(31) }])).toThrow();
});

test('ready replay requires both exact saved placements and fresh disclosure before releasing either key', () => {
  const first = support(1, 'sz', 7, 1);
  const extra = support(2, 'sz', 8, 2);
  const saved = [first, extra].map(({ terminal, occurrence, original }) => ({ terminal, occurrence, original }));
  const settle = titleHydration(0, saved, [first, extra]);
  expect(settle([true, true])).toEqual([
    { ...saved[0], key: first.key, proof: first.proof },
    { ...saved[1], key: extra.key, proof: extra.proof },
  ]);
  expect(() => settle([true, false])).toThrow();
  expect(() => settle([true])).toThrow();
  expect(() => titleHydration(0, saved, [first])).toThrow();
  expect(() => titleHydration(0, saved, [first, { ...extra, occurrence: id(103) }])).toThrow();
  expect(() => titleHydration(0, saved, [first, { ...extra, member: null }])).toThrow();
  expect(() => titleHydration(0, saved, [first, { ...extra, key: Buffer.from('sa') }])).toThrow();
});
