import type { BoardItem, SubjectBoard } from '@rezics/document';

export const tierPalette = ['#ffa4a1', '#ffc48c', '#ffe692', '#addeb4', '#99d6f9', '#c5b3fa'];
export const axisLimit = { rows: 20, columns: 10 };
export type Axis = keyof typeof axisLimit;
export type DimensionEdit = 'append' | 'remove' | 'earlier' | 'later';

export function emptyBoard(kind: SubjectBoard['kind']): SubjectBoard {
  return {
    kind,
    title: '',
    rows: [],
    columns: [],
    slots: [],
    colors: [],
    items: [],
    style: {},
    gap: 8,
  };
}

export function sameTierScale(first: SubjectBoard, second: SubjectBoard) {
  return (
    first.kind === 'tier' &&
    second.kind === 'tier' &&
    first.rows.length === second.rows.length &&
    first.rows.every((name, i) => name.trim().normalize('NFC') === second.rows[i]!.trim().normalize('NFC'))
  );
}

export function boardCells(board: SubjectBoard) {
  if (board.kind === 'ranking') return 1;
  if (board.kind === 'tier') return board.rows.length;
  return board.rows.length * board.columns.length;
}

/** Keep separate occurrences of the same Subject, in the order in which the reader sees them. */
export function groupedItems(board: SubjectBoard) {
  const cells = Array.from({ length: boardCells(board) }, (): BoardItem[] => []);
  const pool: BoardItem[] = [];
  for (const item of board.items) (cells[item.cell] ?? pool).push(item);
  return { cells, pool };
}

export function resetBoard(board: SubjectBoard): SubjectBoard {
  const { cells, pool } = groupedItems(board);
  return {
    ...board,
    items: cells
      .flat()
      .concat(pool)
      .map(({ note, ...item }) => ({ ...item, cell: -1 })),
  };
}

export type Destination = { cell: number; anchor?: string; after?: boolean };

export function placeItems(board: SubjectBoard, keys: ReadonlySet<string>, target: Destination): SubjectBoard {
  const { cells, pool } = groupedItems(board);
  const destination = target.cell === -1 ? pool : cells[target.cell];
  const anchor = target.anchor;
  if (!destination || (anchor !== undefined && keys.has(anchor))) return board;
  const ordered = cells.flat().concat(pool);
  const moving = ordered.filter((item) => keys.has(item.key)).map((item) => ({ ...item, cell: target.cell }));
  if (!moving.length) return board;
  const remaining = destination.filter((item) => !keys.has(item.key));
  let index = remaining.length;
  if (anchor !== undefined) {
    index = remaining.findIndex((item) => item.key === anchor);
    if (index < 0) return board;
    if (target.after) index++;
  }
  remaining.splice(index, 0, ...moving);
  const items = [...cells, pool].flatMap((cell) =>
    cell === destination ? remaining : cell.filter((item) => !keys.has(item.key)),
  );
  return { ...board, items };
}

/** Step a selection past the preceding/following neighbour without reversing it or crossing a cell boundary. */
export function stepItems(board: SubjectBoard, keys: ReadonlySet<string>, direction: -1 | 1): SubjectBoard | null {
  const items = board.items.slice();
  if (direction === 1) items.reverse();
  const previous = new Map<number, number>();
  let changed = false;
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const before = previous.get(item.cell);
    if (keys.has(item.key) && before !== undefined && !keys.has(items[before]!.key)) {
      items[i] = items[before]!;
      items[before] = item;
      changed = true;
    }
    previous.set(item.cell, i);
  }
  return changed ? { ...board, items: direction === 1 ? items.reverse() : items } : null;
}

/** Remap row-major addresses via old coordinates, returning displaced candidates to the pool. */
export function changeDimension(board: SubjectBoard, axis: Axis, index: number, edit: DimensionEdit): SubjectBoard {
  if (board.kind === 'ranking' || (board.kind === 'tier' && axis === 'columns')) return board;
  const order = board[axis].map((_, i) => i);
  if (edit === 'append') {
    if (order.length >= axisLimit[axis]) return board;
    order.push(-1);
  } else {
    if (order[index] === undefined) return board;
    if (edit === 'remove') {
      if (order.length <= 1) return board;
      order.splice(index, 1);
    } else {
      const next = index + (edit === 'earlier' ? -1 : 1);
      if (order[next] === undefined) return board;
      order[index] = next;
      order[next] = index;
    }
  }
  const next: SubjectBoard = { ...board, [axis]: order.map((i) => board[axis][i] ?? '') };
  if (board.kind === 'tier') {
    next.colors = order.map((i, n) => board.colors[i] ?? tierPalette[n % tierPalette.length]!);
  }
  const width = board.kind === 'tier' ? 1 : next.columns.length;
  const oldCells = Array.from({ length: boardCells(next) }, (_, cell) => {
    const row = Math.floor(cell / width);
    const column = cell % width;
    const oldRow = axis === 'rows' ? order[row]! : row;
    const oldColumn = axis === 'columns' ? order[column]! : column;
    return oldRow === -1 || oldColumn === -1
      ? -1
      : oldRow * (board.kind === 'tier' ? 1 : board.columns.length) + oldColumn;
  });
  if (board.kind === 'grid') next.slots = oldCells.map((cell) => board.slots[cell] ?? '');
  const destination = new Map(oldCells.map((cell, i) => [cell, i]));
  next.items = board.items.map((item) =>
    item.cell === -1 ? item : { ...item, cell: destination.get(item.cell) ?? -1 },
  );
  return next;
}
