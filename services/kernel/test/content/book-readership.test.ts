import { expect, test } from 'bun:test';
import { calculateBookReadership, type BookReadershipFixture } from '../../src/content/book-readership.ts';

const day = 86_400_000;
const cutMs = Date.UTC(2026, 0, 15);
const start = cutMs - 14 * day;
const middle = cutMs - 7 * day;
const work = (workId: string, tagKeys: string[] = [], completedSerial = false) => ({
  workId,
  tagKeys,
  completedSerial,
});

function open(workId: string, reader: number, openedAtMs = middle) {
  const supportId = [workId, reader, openedAtMs].join('/');
  return { workId, accountId: 'reader-' + reader, openedAtMs, supportId };
}

function audience(workId: string, current: number, previous = 0) {
  return [
    ...Array.from({ length: previous }, (_, i) => open(workId, i, start)),
    ...Array.from({ length: current }, (_, i) => open(workId, i)),
  ];
}

function calculate(overrides: Partial<BookReadershipFixture> = {}) {
  return calculateBookReadership({
    cutMs,
    nowMs: cutMs,
    nextCutDueMs: cutMs + day,
    currentComplete: true,
    previousComplete: true,
    works: [work('A')],
    supports: [],
    withdrawnSupportIds: [],
    excludedAccountIds: [],
    limit: 16,
    ...overrides,
  });
}

test('UTC weeks use opening time, deduplicate independently and expire old contributions on the next cut', () => {
  const supports = [
    open('A', 0, start - 1),
    open('A', 7, start),
    open('A', 1, middle - 1),
    open('A', 1, start + 1),
    open('A', 1, middle),
    open('A', 2, cutMs - 1),
    open('A', 3, cutMs),
    open('outside', 4),
  ];
  const result = calculate({ supports, nowMs: cutMs + day - 1 });
  expect(result?.cutMs).toBe(cutMs);
  expect(result?.popular).toEqual([{ workId: 'A', current: 2, previous: 2 }]);
  expect(
    calculate({ supports, cutMs: cutMs + day, nowMs: cutMs + day, nextCutDueMs: cutMs + 2 * day })?.popular,
  ).toEqual([{ workId: 'A', current: 2, previous: 1 }]);
  expect(calculate({ supports: [...supports, open('A', 5, middle - 2)] })?.popular).toEqual([
    { workId: 'A', current: 2, previous: 3 },
  ]);
});

test('complete empty weeks differ from missing, unfinished, misaligned, future or expired cuts', () => {
  expect(calculate()?.popular).toEqual([{ workId: 'A', current: 0, previous: 0 }]);
  expect(calculate({ currentComplete: false })).toBeNull();
  expect(calculate({ previousComplete: false })).toBeNull();
  expect(calculate({ cutMs: cutMs - 1 })).toBeNull();
  expect(calculate({ nowMs: cutMs - 1 })).toBeNull();
  expect(calculate({ nowMs: cutMs + day })).toBeNull();
});

test('tag unions lose a reader only when the last surviving support disappears', () => {
  const a = open('A', 2);
  const b = open('B', 2);
  const later = open('B', 2, middle + day);
  const input = {
    works: [work('A', ['family', 'family']), work('B', ['family']), work('C', ['other'])],
    supports: [open('A', 1), a, a, b, later, open('B', 3), ...audience('C', 4)],
  };
  const initial = calculate(input);
  expect(initial?.popularTags).toEqual([
    { tagKey: 'other', current: 4 },
    { tagKey: 'family', current: 3 },
  ]);
  expect(initial?.popular.map((row) => row.current)).toEqual([4, 2, 2]);
  const withdraw = (...withdrawnSupportIds: string[]) => calculate({ ...input, withdrawnSupportIds });
  expect(withdraw(a.supportId)?.popularTags).toEqual(initial?.popularTags);
  expect(withdraw(a.supportId)?.popular[2]).toEqual({ workId: 'A', current: 1, previous: 0 });
  expect(withdraw(a.supportId, b.supportId)?.popularTags).toEqual(initial?.popularTags);
  const corrected = withdraw(a.supportId, b.supportId, later.supportId);
  expect(corrected?.popularTags[1]).toEqual({ tagKey: 'family', current: 2 });
  expect(withdraw(b.supportId, later.supportId, a.supportId, b.supportId)).toEqual(corrected);
  expect(JSON.stringify(initial)).not.toContain('reader-');
});

test('account exclusions suppress both weeks, replays and new late evidence on other works', () => {
  const input = {
    works: [work('A', ['family']), work('B', ['family'])],
    supports: [open('A', 1), open('A', 2), open('A', 2, start), open('B', 2, start)],
    excludedAccountIds: ['reader-2'],
  };
  const corrected = calculate(input);
  expect(corrected?.popular).toEqual([
    { workId: 'A', current: 1, previous: 0 },
    { workId: 'B', current: 0, previous: 0 },
  ]);
  expect(corrected?.popularTags).toEqual([{ tagKey: 'family', current: 1 }]);
  expect(calculate({ ...input, supports: [open('B', 2, cutMs - 1), ...input.supports, open('A', 2)] })).toEqual(
    corrected,
  );
});

test('positive growth with a nonzero baseline differs from popularity', () => {
  const result = calculate({
    works: ['A', 'B', 'C', 'D', 'E'].map((id) => work(id)),
    supports: [
      ...audience('A', 120, 60),
      ...audience('B', 300, 250),
      ...audience('C', 10),
      ...audience('D', 1, 2),
      ...audience('E', 2, 2),
    ],
  });
  expect(result?.trending.map((row) => row.workId)).toEqual(['A', 'B']);
  expect(result?.popular[0]?.workId).toBe('B');
});

test('exact ratios precede rounding and equal fractions use ascending canonical keys', () => {
  const works = [work('C'), work('B'), work('A')];
  const supports = [...audience('A', 302, 300), ...audience('C', 150, 149), ...audience('B', 300, 298)];
  expect(calculate({ works, supports })?.trending.map((row) => row.workId)).toEqual(['B', 'C', 'A']);
  expect(calculate({ works, supports: supports.reverse(), limit: 1 })?.trending[0]?.workId).toBe('B');
});

test('completion is applied before the limit and ties ignore input order', () => {
  const works = [work('D', ['z'], true), work('C', ['a'], true), work('B'), work('A')];
  const supports = [...audience('D', 1), ...audience('C', 1), ...audience('B', 2), ...audience('A', 2)];
  const result = calculate({ works, supports, limit: 2 });
  expect(result?.popular.map((row) => row.workId)).toEqual(['A', 'B']);
  expect(result?.popularCompleted.map((row) => row.workId)).toEqual(['C', 'D']);
  expect(result?.popularTags.map((row) => row.tagKey)).toEqual(['a', 'z']);
  expect(calculate({ works: works.reverse(), supports: supports.reverse(), limit: 2 })).toEqual(result);
});

test('ambiguous identities and excessive fixture costs refuse the whole calculation', () => {
  const support = open('A', 1);
  expect(calculate({ supports: [support, { ...support, accountId: 'other' }] })).toBeNull();
  expect(calculate({ works: [work('A'), work('A')] })).toBeNull();
  expect(calculate({ supports: [open('A', 1, NaN)] })).toBeNull();
  expect(calculate({ supports: Array(4097).fill(support) })).toBeNull();
  expect(calculate({ excludedAccountIds: Array(4097).fill('x') })).toBeNull();
  expect(calculate({ withdrawnSupportIds: Array(4097).fill('x') })).toBeNull();
  expect(calculate({ works: [work('A', Array(17).fill('tag'))] })).toBeNull();
  expect(calculate({ works: [work('A'.repeat(129))] })).toBeNull();
  expect(calculate({ works: Array.from({ length: 257 }, (_, i) => work(String(i))) })).toBeNull();
  expect(calculate({ limit: 0 })).toBeNull();
  expect(calculate({ limit: 17 })).toBeNull();
});
