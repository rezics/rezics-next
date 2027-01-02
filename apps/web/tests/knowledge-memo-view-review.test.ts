import { expect, test } from 'bun:test';
import { reviewMemoViews } from '../src/knowledge/memo-view-review';
import { memoViewSet, type MemoView } from '../src/knowledge/memo-views-data';

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
const calls = { id: id(1), name: 'Calls', filters: { tag: 'Dawn' } };
const log = { id: id(2), name: 'Log', filters: { tag: 'Estuary' } };
const chart = { id: id(3), name: 'Chart', filters: { tag: 'Inlet' } };
const base = memoViewSet(id(4), [calls, log]);
const latest = (...views: MemoView[]) => memoViewSet(id(5), views);

test('review a rename on the latest order and filters, without restoring removed views', () => {
  const rename = { ...calls, name: 'Patrol' };
  const moved = { ...calls, filters: { tag: 'Pier', alsoTag: 'North' } };
  expect(reviewMemoViews(base, [rename, log], latest(chart, moved))).toEqual({
    kind: 'review',
    items: [chart, { ...moved, name: 'Patrol' }],
  });
  expect(reviewMemoViews(base, [rename, log], latest({ ...calls, name: 'Round' }))).toEqual({ kind: 'conflict' });
  const collision = { ...chart, name: 'ＰＡＴＲＯＬ' };
  expect(reviewMemoViews(base, [rename, log], latest(calls, collision))).toEqual({ kind: 'conflict' });
});

test('matching text on a new identity never settles or redirects an edit or a removal', () => {
  const other = { ...calls, id: id(6) };
  const rename = { ...calls, name: 'Patrol' };
  expect(reviewMemoViews(base, [rename, log], latest({ ...other, name: 'Patrol' }))).toEqual({ kind: 'conflict' });
  expect(reviewMemoViews(base, [log], latest(other, log))).toEqual({ kind: 'present' });
  expect(reviewMemoViews(base, [log], latest(rename, log))).toEqual({ kind: 'conflict' });
});

test('a move follows the original adjacent pair, including when already applied', () => {
  const moved = [log, calls];
  expect(reviewMemoViews(base, moved, latest(chart, calls, log))).toEqual({ kind: 'review', items: [chart, ...moved] });
  expect(reviewMemoViews(base, moved, latest(calls, chart, log))).toEqual({ kind: 'conflict' });
  expect(reviewMemoViews(base, moved, latest(chart, ...moved))).toEqual({ kind: 'present' });
});
