import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { titlePage, titlePosition } from '../../src/library/direct-collection-title-page.ts';

const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const seed = { step: 0, key: null, terminal: null, original: null, occurrence: null, driver: null, member: null };
const support = (step: number, title: string, terminal: number, original: number) => ({
  step,
  key: Buffer.from(title),
  terminal: id(terminal),
  original: id(original),
  occurrence: id(original + 100),
  member: id(original),
  driver: 0,
});

test('a denied title group crosses the frontier, then emits once before a lower UUID with a later name', () => {
  const denied = support(1, 'sTied', 9, 1);
  const first = titlePage('cut', 0, null, 1, [seed, denied]).settle([false]);
  expect(first.witnesses).toEqual([]);
  expect(first.next).not.toContain('Tied');
  const resume = (after: string) => titlePosition({ after }, 'cut', 0);
  const allowed = support(1, 'sTied', 9, 2);
  const second = titlePage('cut', 0, resume(first.next!), 1, [{ ...denied, step: 0 }, allowed]).settle([true]);
  expect(second.witnesses.map((w) => w.occurrence)).toEqual([allowed.occurrence]);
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
