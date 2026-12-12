import { expect, test } from 'bun:test';
import { isSubjectBoard, type SubjectBoard } from '@rezics/document';
import { changeDimension, groupedItems, placeItems, resetBoard, stepItems } from './layout-model';

const subjectId = '11111111-1111-4111-8111-111111111111';
const board: SubjectBoard = {
  kind: 'grid',
  title: 'Rematches',
  columns: ['a', 'b'],
  rows: ['1', '2'],
  slots: ['a1', 'b1', 'a2', 'b2'],
  colors: [],
  gap: 8,
  style: { size: 96 },
  items: [
    { key: 'x', subjectId, cell: 3, label: 'Older', note: 'Stronger', style: { role: 'avatar' } },
    { key: 'a', subjectId, cell: 0, label: 'Younger' },
    { key: 'b', label: 'One', cell: -1 },
    { key: 'c', label: 'Two', cell: 0 },
    { key: 'd', label: 'Three', cell: 0 },
  ],
};

test('a selection keeps visible order around the drop anchor and ranks duplicate Subjects independently', () => {
  const keys = new Set(['x', 'd']);
  const moved = placeItems(board, keys, { cell: 0, anchor: 'a', after: true });
  expect(groupedItems(moved).cells[0]?.map((item) => item.key)).toEqual(['a', 'd', 'x', 'c']);
  const up = stepItems(moved, keys, -1)!;
  expect(groupedItems(up).cells[0]?.map((item) => item.key)).toEqual(['d', 'x', 'a', 'c']);
  expect(stepItems(up, keys, -1)).toBeNull();
  expect(stepItems(up, keys, 1)).toEqual(moved);
  expect(placeItems(board, keys, { cell: 0, anchor: 'x' })).toBe(board);
  expect(placeItems(board, keys, { cell: 1, anchor: 'a' })).toBe(board);
  expect(isSubjectBoard(moved)).toBe(true);
});

test('adding, moving and removing columns keeps prompts with their items, including the empty pool sentinel', () => {
  const wider = changeDimension(board, 'columns', 2, 'append');
  expect(wider.slots).toEqual(['a1', 'b1', '', 'a2', 'b2', '']);
  expect(wider.items.map((item) => item.cell)).toEqual([4, 0, -1, 0, 0]);
  const shifted = changeDimension(wider, 'columns', 1, 'earlier');
  expect(shifted.slots).toEqual(['b1', 'a1', '', 'b2', 'a2', '']);
  expect(shifted.items[0]?.cell).toBe(3);
  const smaller = changeDimension(shifted, 'columns', 0, 'remove');
  expect(smaller.slots).toEqual(['a1', '', 'a2', '']);
  expect(smaller.items.map((item) => item.cell)).toEqual([-1, 0, -1, 0, 0]);
  expect(isSubjectBoard(smaller)).toBe(true);
});

test('tiers carry colours and candidates with their label, and reset clears notes without modifying the original', () => {
  const tier: SubjectBoard = {
    ...board,
    kind: 'tier',
    rows: ['S', 'A', 'B', 'C'],
    columns: [],
    slots: [],
    colors: ['#123456'],
  };
  const moved = changeDimension(tier, 'rows', 0, 'later');
  expect(moved.rows[1]).toBe('S');
  expect(moved.colors[1]).toBe('#123456');
  expect(groupedItems(moved).cells[1]?.map((item) => item.key)).toEqual(['a', 'c', 'd']);
  const fresh = resetBoard(moved);
  expect(fresh.items.map((item) => item.key)).toEqual(['a', 'c', 'd', 'x', 'b']);
  expect(fresh.items.every((item) => item.cell === -1 && !('note' in item))).toBe(true);
  expect(fresh.items[3]?.style).toEqual({ role: 'avatar' });
  expect(tier.items[0]?.note).toBe('Stronger');
  expect(isSubjectBoard(fresh)).toBe(true);
});
