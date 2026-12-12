import type { BoardItem, SubjectBoard } from '@rezics/document';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { groupedItems } from './layout-model';

const label = (value?: string) => (value ?? '').trim().normalize('NFC');

/** A single Subject may have a nickname. Repeated Subjects use labels to identify distinct forms. */
function candidates(board: SubjectBoard) {
  const counts = new Map<string, number>();
  for (const { subjectId } of board.items) if (subjectId) counts.set(subjectId, (counts.get(subjectId) ?? 0) + 1);
  return (item: BoardItem) =>
    JSON.stringify(
      item.subjectId
        ? [item.subjectId, counts.get(item.subjectId)! > 1 ? label(item.label) : null]
        : [null, label(item.label)],
    );
}

/** Sorted multiset, independent of tier membership, names of posts and custom artwork. */
export function comparisonKey(board: SubjectBoard) {
  return JSON.stringify([board.kind, board.items.map(candidates(board)).sort()]);
}

type Position = { item: BoardItem; rank: number | null; candidate: string };

function positions(board: SubjectBoard): Position[] {
  const identify = candidates(board);
  const { cells, pool } = groupedItems(board);
  return cells
    .flat()
    .concat(pool)
    .map((item, index) => ({
      item,
      candidate: identify(item),
      rank: board.kind === 'ranking' && item.cell >= 0 ? index + 1 : null,
    }));
}

function positionKey(board: SubjectBoard, { item: { cell }, rank }: Position) {
  if (cell === -1) return 'pool';
  if (board.kind === 'ranking') return String(rank);
  if (board.kind === 'tier') return JSON.stringify([cell, label(board.rows[cell])]);
  if (board.kind === 'grid') return JSON.stringify([cell, label(board.slots[cell])]);
  const row = Math.floor(cell / board.columns.length);
  const column = cell % board.columns.length;
  return JSON.stringify([row, column, label(board.rows[row]), label(board.columns[column])]);
}

/** Reused occurrence keys take precedence within a form. Otherwise pair duplicates in displayed order. */
export function comparisonRows(source: SubjectBoard, other: SubjectBoard) {
  if (comparisonKey(source) !== comparisonKey(other)) return [];
  const ordered = positions(source);
  const pending = new Map<string, Map<string, Position>>();
  for (const position of positions(other)) {
    const byKey = pending.get(position.candidate) ?? new Map<string, Position>();
    byKey.set(position.item.key, position);
    pending.set(position.candidate, byKey);
  }
  const matches = ordered.map(({ candidate, item }) => {
    const byKey = pending.get(candidate)!;
    const match = byKey.get(item.key);
    byKey.delete(item.key);
    return match;
  });
  const remaining = new Map([...pending].map(([key, group]) => [key, group.values()] as const));
  const orderedTiers =
    source.kind === 'tier' &&
    source.rows.length === other.rows.length &&
    source.rows.every((name, i) => label(name) === label(other.rows[i]));
  return ordered.map((first, i) => {
    const second = matches[i] ?? remaining.get(first.candidate)!.next().value!;
    const changed = positionKey(source, first) !== positionKey(other, second);
    const movement =
      first.rank !== null && second.rank !== null
        ? first.rank - second.rank
        : orderedTiers && first.item.cell >= 0 && second.item.cell >= 0
          ? first.item.cell - second.item.cell
          : null;
    return { first, second, changed, movement };
  });
}

export type ComparisonEntry = {
  board: SubjectBoard;
  author?: string | undefined;
  key: string;
  group: string;
};

type Listener = () => void;
type Group = { sources: Map<string, Set<ComparisonEntry>>; listeners: Set<Listener>; revision: number };

/** Registrations exist only during disclosure. Multiple renderings of one occurrence get a single choice. */
export class ComparisonVisit {
  private groups = new Map<string, Group>();

  private group(key: string) {
    let group = this.groups.get(key);
    if (!group) {
      group = { sources: new Map(), listeners: new Set(), revision: 0 };
      this.groups.set(key, group);
    }
    return group;
  }

  private release(key: string, group: Group) {
    if (!group.sources.size && !group.listeners.size) this.groups.delete(key);
  }

  subscribe(key: string, listener: Listener) {
    const group = this.group(key);
    group.listeners.add(listener);
    return () => {
      group.listeners.delete(listener);
      this.release(key, group);
    };
  }

  register(entry: ComparisonEntry) {
    const group = this.group(entry.group);
    const mounted = group.sources.get(entry.key) ?? new Set<ComparisonEntry>();
    const notify = () => {
      group.revision++;
      for (const listener of group.listeners) listener();
    };
    mounted.add(entry);
    group.sources.set(entry.key, mounted);
    notify();
    return () => {
      mounted.delete(entry);
      if (!mounted.size) group.sources.delete(entry.key);
      notify();
      this.release(entry.group, group);
    };
  }

  revision(group: string) {
    return this.groups.get(group)?.revision ?? 0;
  }

  hasPeers(entry: ComparisonEntry) {
    const group = this.groups.get(entry.group);
    return !!group && group.sources.size > 1 && group.sources.get(entry.key)?.has(entry) === true;
  }

  choices(entry: ComparisonEntry) {
    const sources = this.groups.get(entry.group)?.sources;
    if (!sources?.get(entry.key)?.has(entry)) return [];
    return [...sources.values()].map((registrations) =>
      registrations.has(entry) ? entry : registrations.values().next().value!,
    );
  }
}

const Context = createContext<ComparisonVisit | null>(null);

export function ComparisonScope({ identity, children }: { identity: unknown; children: ReactNode }) {
  const visit = useMemo(() => new ComparisonVisit(), [identity]);
  return <Context.Provider value={visit}>{children}</Context.Provider>;
}

export function useComparisonVisit() {
  return useContext(Context);
}
