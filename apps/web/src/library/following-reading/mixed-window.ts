import type { MixedPosition, MixedSource } from './mixed-reader';

// Slots match the current selection in order. Changing the selection discards every vector.
type Positions = readonly MixedPosition[];
export type MixedWindow = { positions: Positions; history: readonly Positions[] };

export function latestWindow(ids: readonly string[]): MixedWindow {
  return { positions: ids.map(() => 'latest' as const), history: [] };
}

export function previousWindow({ history }: MixedWindow): MixedWindow | null {
  const positions = history.at(-1);
  return positions ? { positions, history: history.slice(0, -1) } : null;
}

export function olderWindow(window: MixedWindow, ids: readonly string[], pages: ReadonlyMap<string, MixedSource>) {
  if (ids.length !== window.positions.length) return null;
  const requested: string[] = [];
  const positions: MixedPosition[] = [];
  let advancing = false;
  for (const [index, id] of ids.entries()) {
    const source = pages.get(id);
    const position = window.positions[index];
    if (!source || !position) return null;
    if (source.state === 'unavailable' || source.state === 'expired') {
      // Retry still owns the exact failed position, even if another Realm advances.
      positions.push(position);
      continue;
    }
    requested.push(id);
    if (source.state === 'ready' && source.next) {
      positions.push({ cursor: source.next });
      advancing = true;
    } else positions.push('end');
  }
  if (!advancing) return null;
  return { requested, window: { positions, history: [...window.history, window.positions].slice(-8) } };
}
