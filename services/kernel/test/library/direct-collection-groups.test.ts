import { expect, test } from 'bun:test';
import {
  collectionPoints,
  resumeCollection,
  resumeOutput,
  settleCollection,
  settleOutput,
} from '../../src/library/direct-collection-groups.ts';

const id = (value: number, route = 0) =>
  `00000000-0000-7000-8000-${route.toString(16).padStart(4, '0')}${value.toString(16).padStart(8, '0')}`;
const row = (n: number, terminal: number, original: number) => ({
  driver: 0,
  terminal: id(terminal, 2),
  original: id(original, 3),
  occurrence: id(n),
  member: id(original, 3),
});

test('a denied prefix can resume into a later alias and settle only once across exact-full ranges', () => {
  const first = settleCollection('cut', 0, null, 2, [row(1, 4, 1), row(2, 4, 1)], [false, false]);
  expect(first.witnesses).toEqual([]);
  const after = resumeCollection(first.next, 'cut', 0);
  const second = settleCollection('cut', 0, after, 1, [row(3, 4, 2)], [true]);
  expect(second.witnesses).toEqual([{ terminal: id(4, 2), original: id(2, 3), occurrence: id(3) }]);
  const last = settleCollection(
    'cut',
    0,
    resumeCollection(second.next, 'cut', 0),
    2,
    [row(4, 4, 2), row(5, 7, 3)],
    [true, true],
  );
  expect(last.witnesses.map((w) => w.terminal)).toEqual([id(7, 2)]);
  expect(last.next).not.toBeNull();
  expect(settleCollection('cut', 0, resumeCollection(last.next, 'cut', 0), 1, [], [])).toEqual({
    witnesses: [],
    next: null,
  });
});

test('a stale frontier, missing live reference or repeated occurrence cannot certify progress', () => {
  const ref = row(1, 4, 1);
  const first = settleCollection('cut', 0, null, 1, [ref], [true]);
  expect(() => resumeCollection(first.next, 'other', 0)).toThrow();
  expect(() => resumeCollection('a'.repeat(2049), 'cut', 0)).toThrow();
  const after = resumeCollection(first.next, 'cut', 0);
  expect(() => settleCollection('cut', 0, after, 1, [ref], [true])).toThrow();
  expect(() => settleCollection('cut', 0, null, 1, [{ ...ref, member: null }], [false])).toThrow();
});

test('a sealed frontier follows retained keys across reversed whole-query originals and proves raw exhaustion', () => {
  const key = (n: number) => ({ terminal: id(1, 3), original: id(5 - n, 4), occurrence: id(n, 2) });
  const first = settleOutput('cut', 4, null, 2, [key(1), key(2)], true, [false, false]);
  expect(first.witnesses).toEqual([]);
  const after = resumeOutput(first.next, 'cut', 4);
  expect(after).toMatchObject({ consumed: 2, occurrence: key(2).occurrence, emitted: false });
  const next = settleOutput('cut', 4, after, 1, [key(3)], true, [true]);
  expect(collectionPoints(next.witnesses, null)).toEqual([key(3)]);
  expect(() => collectionPoints(next.witnesses, 0)).toThrow();
  expect(settleOutput('cut', 4, resumeOutput(next.next, 'cut', 4), 1, [key(4)], false, [true])).toEqual({
    witnesses: [],
    next: null,
  });
  expect(() => settleOutput('cut', 4, after, 1, [key(3)], false, [true])).toThrow();
  expect(() => settleOutput('cut', 4, after, 1, [key(2)], true, [true])).toThrow();
  expect(() => resumeOutput(first.next, 'other', 4)).toThrow();
});
