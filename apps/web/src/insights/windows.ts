import { readSparseWindows } from '../search/read-sparse-windows';
import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';
import type { Result, Scope } from './contract';

export function insightCursor(scope: Scope) {
  if (scope.kind === 'inventory') return scope.page?.cursor ?? undefined;
  if (scope.kind === 'version') return scope.cursor ?? undefined;
  return undefined;
}

// Inventory requests bind a cursor to the coverage and viewer that issued it.
// Retain the exact request for each prior position, never the private result.
export type InsightWindow = { scope: Scope; trail: PageTrail; prior: readonly Scope[]; restarted?: true };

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
    return startInsightWindow(
      scope.kind === 'inventory'
        ? { ...scope, page: scope.page ? { ...scope.page, cursor: null } : null }
        : { ...scope, cursor: null },
    );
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

// Empty positions are not destinations for Back. Keep the effective address and
// the viewer and revision proof for that address even when the last read failed.
export async function readInsightWindow(
  request: InsightWindow,
  signal: AbortSignal,
  read: (scope: Scope) => Promise<Result>,
  active: () => boolean,
) {
  let current = request;
  let partial = false;
  const window = await readSparseWindows({
    cursor: insightCursor(request.scope) ?? null,
    prior: request.trail.prior,
    current: active,
    signal,
    read: async (cursor) => {
      const address = current;
      const unavailable = { request: address, result: { kind: 'unavailable' } as const, next: null };
      if (cursor !== (insightCursor(address.scope) ?? null)) return unavailable;
      const result = await read(address.scope).catch(() => ({ kind: 'unavailable' }) as const);
      if (result.kind === 'inventory' && result.binding.scope.crossHome === 'partial') partial = true;
      const shown = result.kind === 'inventory' && partial ? { ...result, partial: true as const } : result;
      if (result.kind !== 'inventory' && result.kind !== 'version')
        return { request: address, result: shown, next: null };
      if (!result.next || (result.kind === 'inventory' ? result.books : result.items).length)
        return { request: address, result: shown, next: null };
      const following = selectInsightWindow(address, result, result.next, 'next');
      if (!following) return unavailable;
      current = { ...address, scope: following.scope };
      return { request: address, result: shown, next: result.next };
    },
    next: (page) => page.next,
  });
  const { request: resolved, result } = window.value;
  return { request: resolved, result: window.reason === 'cycle' ? ({ kind: 'unavailable' } as const) : result };
}
