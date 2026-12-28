import type { BoardItem, SubjectBoard } from '@rezics/document';
import { m } from '../../paraglide/messages.js';
import { createBoard } from './editor-input';
import { groupedItems, placeItems, sameTierScale } from './layout-model';

export function challengeFormat(board: SubjectBoard) {
  return board.kind === 'ranking' || board.kind === 'tier';
}

// An ordinary template clears cells but retains reading order, keys, captions and custom styling.
// Construct the reviewed file from an allowlist. Even a key can be an old rank or private text.
export function challengeFile(source: SubjectBoard, blank: boolean): SubjectBoard {
  const board = createBoard(source.kind);
  board.title = blank ? m.rank_challenge_action() : m.rank_challenge_answer();
  if (source.kind === 'tier') {
    board.rows = [...source.rows];
    board.colors = [];
  }
  board.items = source.items.map(({ subjectId, label, cell }) => ({
    key: crypto.randomUUID(),
    cell: blank ? -1 : cell,
    ...(subjectId && { subjectId }),
    ...(label?.trim() && { label: label.trim() }),
  }));
  if (blank) {
    for (let i = board.items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [board.items[i], board.items[j]] = [board.items[j]!, board.items[i]!];
    }
  }
  return board;
}

export type Round = {
  board: SubjectBoard;
  passed: ReadonlySet<string>;
  deferred: ReadonlySet<string>;
  low: number;
  high: number;
};
export function begin(
  board: SubjectBoard,
  passed: ReadonlySet<string> = new Set(),
  deferred: ReadonlySet<string> = new Set(),
): Round {
  return { board, passed, deferred, low: 0, high: groupedItems(board).cells[0]!.length };
}

export function question(round: Round) {
  const { board, low, high, passed } = round;
  const { pool, cells } = groupedItems(board);
  const item = pool.find((entry) => !passed.has(entry.key) && !round.deferred.has(entry.key));
  const middle = Math.floor((low + high) / 2);
  const ranked = cells[0]!;
  const peer = board.kind === 'ranking' && low < high ? ranked[middle] : undefined;
  function place(cell: number, rank?: number) {
    const before = rank === undefined ? undefined : ranked[rank];
    return begin(
      placeItems(board, new Set([item!.key]), before ? { cell, anchor: before.key } : { cell }),
      passed,
      round.deferred,
    );
  }
  function prefer(first: boolean) {
    const next = first ? { ...round, high: middle } : { ...round, low: middle + 1 };
    return next.low === next.high ? place(0, next.low) : next;
  }
  return { item, peer, place, prefer, pool, cells };
}

export function identity(item: BoardItem) {
  return JSON.stringify([item.subjectId ?? null, item.label?.trim().normalize('NFC') ?? '']);
}

// Only editable versions retain occurrence keys. Never infer lineage from a key in an independent answer.
export function occurrence(item: BoardItem) {
  return JSON.stringify([item.key, identity(item)]);
}

export function sharesOccurrence(board: SubjectBoard, other: SubjectBoard) {
  const keys = new Set(board.items.map(occurrence));
  return other.items.some((item) => keys.has(occurrence(item)));
}

export function repeated(board: SubjectBoard) {
  return new Set(board.items.map(identity)).size !== board.items.length;
}

// Number local copies once per visit. Reordering must not relabel the two choices mid-decision.
export function copyNumbers(board: SubjectBoard) {
  const groups = new Map<string, BoardItem[]>();
  for (const { item } of standings(board)) {
    const key = identity(item);
    const entries = groups.get(key) ?? [];
    entries.push(item);
    groups.set(key, entries);
  }
  const numbers = new Map<string, string>();
  for (const entries of groups.values()) {
    if (entries.length > 1) entries.forEach((item, i) => numbers.set(item.key, i + 1 + '/' + entries.length));
  }
  return numbers;
}

export type Standing = { item: BoardItem; level: number | null };
export function standings(board: SubjectBoard): Standing[] {
  const { pool, cells } = groupedItems(board);
  return cells
    .flat()
    .concat(pool)
    .map((item, index) => ({
      item,
      level: item.cell < 0 ? null : board.kind === 'ranking' ? index : item.cell,
    }));
}

export type Match = {
  yours?: Standing;
  theirs?: Standing;
  ambiguous: boolean;
  reversed: number;
  split: number;
};

export function relation(a: Match, b: Match) {
  if (
    a.ambiguous ||
    b.ambiguous ||
    a.yours?.level == null ||
    a.theirs?.level == null ||
    b.yours?.level == null ||
    b.theirs?.level == null
  )
    return null;
  const yours = Math.sign(a.yours.level - b.yours.level);
  const theirs = Math.sign(a.theirs.level - b.theirs.level);
  if (yours === theirs) return yours === 0 ? 'tied' : 'agree';
  return yours && theirs ? 'reversed' : 'split';
}

// A missing entry can shift every absolute rank while leaving all shared preferences intact.
// Retain only per-entry counts. Recover the affected peers on demand in one linear pass.
export function compareAnswers(board: SubjectBoard, other: SubjectBoard, earlier: boolean) {
  const groups = new Map<string, { yours: Standing[]; theirs: Standing[] }>();
  function collect(side: 'yours' | 'theirs', source: SubjectBoard) {
    for (const standing of standings(source)) {
      const key = earlier ? occurrence(standing.item) : identity(standing.item);
      const group = groups.get(key) ?? { yours: [], theirs: [] };
      group[side].push(standing);
      groups.set(key, group);
    }
  }
  collect('yours', board);
  collect('theirs', other);
  const rows: Match[] = [];
  for (const { yours, theirs } of groups.values()) {
    if (yours.length > 1 || theirs.length > 1) {
      for (const row of yours) rows.push({ yours: row, ambiguous: true, reversed: 0, split: 0 });
      for (const row of theirs) rows.push({ theirs: row, ambiguous: true, reversed: 0, split: 0 });
    } else
      rows.push({
        ...(yours[0] && { yours: yours[0] }),
        ...(theirs[0] && { theirs: theirs[0] }),
        ambiguous: false,
        reversed: 0,
        split: 0,
      });
  }
  const shared = rows.filter((row) => row.yours?.level != null && row.theirs?.level != null);
  const counts = { agree: 0, tied: 0, reversed: 0, split: 0 };
  for (const [i, a] of shared.entries()) {
    for (let j = 0; j < i; j++) {
      const b = shared[j]!;
      const result = relation(a, b)!;
      counts[result]++;
      if (result === 'reversed' || result === 'split') {
        a[result]++;
        b[result]++;
      }
    }
  }
  const scale = (board.kind === 'ranking' && other.kind === 'ranking') || sameTierScale(board, other);
  const changes = rows.map((row) => {
    const before = row.theirs?.level;
    const now = row.yours?.level;
    const movement = scale && before != null && now != null ? before - now : null;
    const missing = !row.ambiguous && (!row.yours || !row.theirs);
    const unplaced = before === null || now === null;
    const disputed = row.reversed + row.split;
    return { ...row, movement, missing, unplaced, disputed };
  });
  return { rows: changes, counts, shared: shared.length, scale };
}
