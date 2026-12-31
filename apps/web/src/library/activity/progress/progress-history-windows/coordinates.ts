import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../../../../search/visited-pages';

/** Native coordinates only: no facts, snapshots or command authority live here. */
export type HistorySection = 'changes' | 'units' | 'logs';
export type HistoryPath = { current: string | undefined; trail: PageTrail };
export type HistoryTarget = { section: HistorySection; movement: PageMove; cursor: string | undefined };
export type HistoryPaths = Record<HistorySection, HistoryPath>;

export function historyPaths(changes?: string, units?: string, logs?: string): HistoryPaths {
  return {
    changes: { current: changes, trail: startTrail(changes) },
    units: { current: units, trail: startTrail(units) },
    logs: { current: logs, trail: startTrail(logs) },
  };
}

// Native recovery may have restarted a sibling while its old address remains in the URL.
export function historyCoordinates(paths: HistoryPaths) {
  const coordinates: { changes?: string; units?: string; logs?: string } = {};
  for (const key of ['changes', 'units', 'logs'] as const) {
    const cursor = paths[key].current;
    if (cursor !== undefined) coordinates[key] = cursor;
  }
  return coordinates;
}

/** Replace the three native coordinates and keep the route's return intent. */
export function historySearch<T extends { changes?: string; units?: string; logs?: string }>(
  previous: T,
  admitted: { changes?: string; units?: string; logs?: string },
) {
  const next = { ...previous };
  delete next.changes;
  delete next.units;
  delete next.logs;
  return { ...next, ...admitted };
}

/** Call only after the owning private reader admits this exact destination. */
export function admitHistory(
  paths: HistoryPaths,
  target: HistoryTarget | undefined,
  changes?: string,
  units?: string,
  logs?: string,
) {
  const accepted = { changes, units, logs };
  for (const section of ['changes', 'units', 'logs'] as const) {
    const actual = accepted[section];
    const path = paths[section];
    if (target?.section === section) {
      path.trail =
        actual === target.cursor ? advanceTrail(path.trail, path.current, actual, target.movement) : startTrail(actual);
      path.current = actual;
    } else if (actual !== path.current) {
      // The producer restarted just this section; the sibling keeps its path.
      paths[section] = { current: actual, trail: startTrail(actual) };
    }
  }
}
