import type { InventoryRow } from './inventory/csv';
import { createContext } from 'react';
import type { PersonalLibraryAddress } from './personal-library-server';
import type { ShelfLabelKind } from './shelf-label-request';
import { shelfSelectionLimit, type ShelfLabelIntent, type ShelfLabelOutcome } from './shelf-selection';
import type { mutateSubjectLabelAction } from '../subject-slot-actions';

export type ShelfLabelPopulation = Omit<PersonalLibraryAddress, 'cursor' | 'page'>;
export type ShelfLabelTarget = {
  entry: ShelfLabelIntent['entry'];
  title: string;
  inventory?: InventoryRow | null;
  context?: ShelfLabelOutcome['context'];
  cursor: string | null;
  page?: number;
};

export function shelfLabelPopulation({
  cursor: _,
  page: _page,
  ...population
}: PersonalLibraryAddress): ShelfLabelPopulation {
  return population;
}

const empty: readonly ShelfLabelTarget[] = [];
export const emptyShelfLabelSelection = () => empty;
export const watchEmptyShelfLabelSelection = () => () => {};

/** Keep the original selection order and exact Entry snapshot when pages are replaced. */
export function createShelfLabelSelection(address: ShelfLabelPopulation, current: () => boolean) {
  let targets = empty;
  let revision = 0;
  const listeners = new Set<() => void>();
  const change = (next: readonly ShelfLabelTarget[]) => {
    if (!current() || next === targets) return;
    targets = next;
    revision++;
    listeners.forEach((listener) => listener());
  };
  return {
    address,
    current,
    snapshot: () => targets,
    revision: () => revision,
    watch: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    add: (candidates: readonly ShelfLabelTarget[]) => {
      const known = new Set(targets.map(({ entry }) => entry.subjectId));
      const additions = candidates.filter(({ entry }) => {
        if (known.has(entry.subjectId)) return false;
        known.add(entry.subjectId);
        return true;
      });
      const remaining = shelfSelectionLimit - targets.length;
      if (additions.length && remaining > 0) change([...targets, ...additions.slice(0, remaining)]);
      return additions.length > remaining;
    },
    remove: (subjectId: string) => {
      if (targets.some(({ entry }) => entry.subjectId === subjectId))
        change(targets.filter(({ entry }) => entry.subjectId !== subjectId));
    },
    clear: () => change(empty),
  };
}

export type ShelfLabelOperation = {
  id: string;
  reviewed?: ReadonlyMap<string, ShelfLabelIntent['entry']>;
  pending?: ShelfLabelIntent;
};
type ShelfLabelWorkView = {
  outcomes: ShelfLabelOutcome[];
  labelId?: string;
  name: string;
  kind: ShelfLabelKind;
  running: boolean;
};

/** Receipt recovery stays with the Shelf population even when its cursor-keyed page is replaced. */
export function createShelfLabelWork() {
  const initial: ShelfLabelWorkView = { outcomes: [], name: '', kind: 'assign', running: false };
  let view = initial;
  const listeners = new Set<() => void>();
  return {
    operation: { current: null as ShelfLabelOperation | null },
    commands: new WeakMap<ShelfLabelIntent, { headers: Headers; send: typeof mutateSubjectLabelAction }>(),
    snapshot: () => view,
    server: () => initial,
    watch: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update: (change: (value: ShelfLabelWorkView) => ShelfLabelWorkView) => {
      view = change(view);
      listeners.forEach((listener) => listener());
    },
  };
}

export const PersonalShelfLabelSelection = createContext<{
  address: ShelfLabelPopulation;
  selection: ReturnType<typeof createShelfLabelSelection> | null;
  work: ReturnType<typeof createShelfLabelWork>;
} | null>(null);
