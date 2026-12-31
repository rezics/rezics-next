import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';
import type { Result, Scope } from './contract';

export function insightCursor(scope: Scope) {
  if (scope.kind === 'inventory') return scope.page?.cursor;
  if (scope.kind === 'version') return scope.cursor ?? undefined;
  return undefined;
}

// Inventory requests bind a cursor to the coverage and viewer that issued it.
// Retain the exact request for each prior position, never the private result.
export type InsightWindow = { scope: Scope; trail: PageTrail; prior: readonly Scope[] };

export function startInsightWindow(scope: Scope): InsightWindow {
  return { scope, trail: startTrail(insightCursor(scope)), prior: [] };
}

export function selectInsightWindow(
  request: InsightWindow,
  result: Result,
  target: string | undefined,
  move: PageMove,
): InsightWindow | undefined {
  const { scope, trail, prior } = request;
  if (result.kind === 'denied' || (scope.kind !== 'inventory' && scope.kind !== 'version')) return;
  if (move === 'first') {
    if (target !== undefined) return;
    return startInsightWindow(scope.kind === 'inventory' ? { ...scope, page: null } : { ...scope, cursor: null });
  }
  if (result.kind !== 'inventory' && result.kind !== 'version') return;
  if (scope.kind !== result.kind) return;
  const cursor = insightCursor(scope);
  if (move === 'previous') {
    const index = trail.prior.lastIndexOf(target);
    const previous = prior[index];
    if (!previous) return;
    return { scope: previous, trail: advanceTrail(trail, cursor, target, move), prior: prior.slice(0, index) };
  }
  if (!target || result.next !== target || target === cursor || trail.prior.includes(target)) return;
  const next = advanceTrail(trail, cursor, target, move);
  const retained = [...prior, scope].slice(-next.prior.length);
  if (scope.kind === 'inventory' && result.kind === 'inventory')
    return {
      scope: { kind: 'inventory', page: { cursor: target, expected: result.binding } },
      trail: next,
      prior: retained,
    };
  if (
    scope.kind === 'version' &&
    result.kind === 'version' &&
    scope.id === result.id &&
    scope.revisionId === result.revisionId
  )
    return { scope: { ...scope, cursor: target }, trail: next, prior: retained };
}
