import { expect, test } from 'bun:test';
import { resumeCollection, settleCollection } from '../../src/library/direct-collection-groups.ts';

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
