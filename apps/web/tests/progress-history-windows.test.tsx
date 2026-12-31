import { expect, test } from 'bun:test';
import {
  admitHistory,
  historyPaths,
  historySearch,
} from '../src/library/activity/progress/progress-history-windows/coordinates';

test('history movement carries admitted sibling positions after producer recovery', () => {
  expect(
    historySearch({ changes: 'old', units: 'stale', logs: 'log', history: 'open' }, { changes: 'next', logs: 'log' }),
  ).toEqual({ changes: 'next', logs: 'log', history: 'open' });
});

test('native coordinate paths retain eight predecessors, reread a retained coordinate and abandon the forward branch', () => {
  const paths = historyPaths(undefined, 'independent');
  for (let n = 1; n <= 10; n++)
    admitHistory(paths, { section: 'changes', movement: 'next', cursor: `c${n}` }, `c${n}`, 'independent');
  expect(paths.changes.trail.prior).toEqual(['c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']);
  admitHistory(paths, { section: 'changes', movement: 'previous', cursor: 'c4' }, 'c4', 'independent');
  expect(paths.changes.trail.page).toBe(5);
  admitHistory(paths, { section: 'changes', movement: 'next', cursor: 'new-branch' }, 'new-branch', 'independent');
  expect(paths.changes.trail.prior.at(-1)).toBe('c4');
  expect(paths.changes.trail.prior).not.toContain('c10');
  expect(paths.units).toEqual({ current: 'independent', trail: { page: null, prior: [] } });
  admitHistory(paths, { section: 'changes', movement: 'first', cursor: undefined }, undefined, 'independent');
  expect(paths.changes).toEqual({ current: undefined, trail: { page: 1, prior: [] } });
});

test('cursorless predecessors are admitted coordinates and producer restart clears only its section', () => {
  const paths = historyPaths();
  admitHistory(paths, { section: 'changes', movement: 'next', cursor: 'c' }, 'c', undefined);
  admitHistory(paths, { section: 'units', movement: 'next', cursor: 'u' }, 'c', 'u');
  expect(paths.changes.trail.prior).toEqual([undefined]);
  expect(paths.units.trail.prior).toEqual([undefined]);
  admitHistory(paths, { section: 'changes', movement: 'next', cursor: 'stale' }, undefined, 'u');
  expect(paths.changes).toEqual({ current: undefined, trail: { page: 1, prior: [] } });
  expect(paths.units).toEqual({ current: 'u', trail: { page: 2, prior: [undefined] } });
});
