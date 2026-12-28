import { expect, test } from 'bun:test';
import {
  defaultView,
  emptyTable,
  keys,
  lengths,
  matchingRows,
  readTable,
  writeTable,
  type ResearchTable,
} from '../src/knowledge/table/records';
import { summarizeResults, type Choice, type Measure } from '../src/knowledge/table/totals';

const pilot: ResearchTable = {
  ...emptyTable,
  nextId: 15,
  properties: [
    { key: 'p1', type: 'count', name: 'Witnesses' },
    { key: 'p2', type: 'choice', name: 'Evidence', options: ['Direct', 'Indirect'] },
  ],
  rows: Array.from({ length: 14 }, (_, i) => ({
    id: i + 1,
    title: 'Crossing',
    source: 'Log ' + (i + 1),
    year: 1954,
    status: 'queue',
    finding: '',
    answers: i === 13 ? {} : { p1: i === 12 ? 10 : i === 0 ? 2 : 0, p2: 'Direct' },
  })),
  views: [
    {
      name: 'Accounts',
      view: { ...defaultView, board: true, group: 'p2', sort: 'p1', descending: true, where: { p1: 1 } },
    },
  ],
};
const reopen = (table: unknown) => readTable(new TextEncoder().encode(JSON.stringify(table, null, 2)));

test('reopen ranks a later count numerically, preserves zero and leaves unknown counts last', () => {
  const table = reopen(pilot);
  const view = table.views![0]!.view;
  expect(matchingRows(table, view).map((row) => row.id)).toEqual([13, 1]);
  expect(matchingRows(table, { ...view, where: {}, descending: false }).map((row) => row.id)).toEqual([
    2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 13, 14,
  ]);
  expect(table.rows[0]!.id).toBe(1);
});

test('reject stale choices, stray values, unknown keys and invalid saved settings even outside the opening view', () => {
  for (const answers of [{ p1: '2' }, { p2: 'Lost' }, { p3: 0 }, { p5: 'extra' }, []]) {
    expect(() => reopen({ ...pilot, rows: [...pilot.rows.slice(0, 13), { ...pilot.rows[13], answers }] })).toThrow();
  }
  for (const change of [{ where: { p2: 'Lost' } }, { group: 'p1' }, { sort: 'p4' }, { script: '1' }, { where: [] }]) {
    expect(() =>
      reopen({ ...pilot, views: [...pilot.views!, { name: 'Second', view: { ...defaultView, ...change } }] }),
    ).toThrow();
  }
  expect(() =>
    reopen({ ...pilot, properties: [...pilot.properties!, { key: 'p1', name: 'Other', type: 'text' }] }),
  ).toThrow();
});

const documentId = '0192f3a0-6c1e-7b2a-9d4e-000000000711';
const reference = {
  notebookId: '0192f3a0-6c1e-7b2a-9d4e-000000000701',
  target: {
    kind: 'revision' as const,
    documentId,
    revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000731',
    sha256: 'b'.repeat(64),
    blockId: 'pier',
  },
};

test('only a deliberate full copy carries locators from filtered rows, never a resolved title or mixed target', () => {
  const table = { ...pilot, rows: pilot.rows.map((row) => (row.id === 14 ? { ...row, reference } : row)) };
  expect(writeTable(table, false)).not.toContain(documentId);
  expect(reopen(JSON.parse(writeTable(table, true))).rows[13]?.reference).toEqual(reference);
  for (const target of [
    { ...reference.target, title: 'private' },
    { ...reference.target, kind: 'document' },
    { ...reference.target, sha256: 'wrong' },
    { ...reference.target, blockId: '河'.repeat(100) },
  ]) {
    expect(() =>
      reopen({
        ...pilot,
        rows: [...pilot.rows.slice(0, 13), { ...pilot.rows[13], reference: { ...reference, target } }],
      }),
    ).toThrow();
  }
});

test('a full private copy fits the byte ceiling even with six-byte escapes and all view slots used', () => {
  const fill = (n: number) => '\u0001'.repeat(n);
  const answers = Object.fromEntries(keys.map((key) => [key, fill(lengths.answer)]));
  const table: ResearchTable = {
    ...emptyTable,
    nextId: Number.MAX_SAFE_INTEGER,
    properties: keys.map((key) => ({ key, name: key + fill(lengths.name - 2), type: 'text' })),
    rows: Array.from({ length: 200 }, (_, i) => ({
      id: Number.MAX_SAFE_INTEGER - i - 1,
      title: fill(lengths.title),
      source: fill(lengths.source),
      finding: fill(lengths.finding),
      status: 'reading',
      year: 9999,
      reference: { ...reference, target: { ...reference.target, blockId: 'p'.repeat(256) } },
      answers,
    })),
    views: Array.from({ length: 8 }, (_, i) => ({
      name: i + fill(lengths.name - 1),
      view: { ...defaultView, text: fill(lengths.title), where: answers },
    })),
  };
  expect(readTable(new TextEncoder().encode(writeTable(table, true))).rows).toHaveLength(200);
});

test('totals keep every tied record at the file limit, including the last one in view order', () => {
  const count: Measure = { key: 'p1', name: 'Passengers', type: 'count' };
  const rows = Array.from({ length: 200 }, (_, i) => ({
    ...pilot.rows[0]!,
    id: 200 - i,
    answers: { p1: 999999999 },
  }));
  const figures = summarizeResults(rows, count, undefined)[0]!.cells;
  expect(figures.find((c) => c.kind === 'sum')?.value).toBe(199999999800);
  expect(figures.find((c) => c.kind === 'high')?.rows).toEqual(rows);
});

test('text repeats include the first record and are recomputed within each group', () => {
  const rows: ResearchTable['rows'] = ['007', '7', ' ', '', '007 ', '007'].map((source, i) => ({
    ...pilot.rows[i]!,
    source,
    status: i === 5 ? 'reading' : 'queue',
  }));
  const [all, queued] = summarizeResults(rows, { type: 'text', key: 'source', name: 'Code' }, undefined);
  expect(all!.cells.find((cell) => cell.kind === 'repeated')?.rows).toEqual([rows[0], rows[5]]);
  expect(all!.cells.find((cell) => cell.kind === 'missing')?.rows).toEqual([rows[2], rows[3]]);
  expect(queued!.cells.find((cell) => cell.kind === 'repeated')?.value).toBe(0);
});

test('repeat totals preserve both key boundaries and count incomplete pairs separately', () => {
  const rows: ResearchTable['rows'] = ['A|B', 'A', 'A|B', 'A', 'A|B', 'A'].map((title, i) => ({
    ...pilot.rows[i]!,
    title,
    source: ['C', 'B|C', '', 'B|C', 'C', ' '][i]!,
  }));
  const [all] = summarizeResults(
    rows,
    { type: 'text', key: 'title', name: 'Station' },
    undefined,
    { type: 'text', key: 'source', name: 'Day' },
  );
  expect(all!.cells.find((c) => c.kind === 'repeated')?.rows).toEqual([rows[0], rows[4], rows[1], rows[3]]);
  expect(all!.cells.find((c) => c.kind === 'missing')?.rows).toEqual([rows[2], rows[5]]);
});

test('a literal empty label, a missing choice and a known zero lead to different records', () => {
  const count: Measure = { key: 'p1', name: 'Passengers', type: 'count' };
  const route: Choice = { key: 'p2', name: 'Route', type: 'choice', options: ['East', 'No value'] };
  const blank = { ...pilot.rows[12]!, answers: { p2: 'No value' } };
  const zero = { ...pilot.rows[13]!, answers: { p1: 0 } };
  const rows = [blank, zero];
  const groups = summarizeResults(rows, count, route);
  const sum = (value: string) => groups.find((g) => g.value === value)?.cells.find((c) => c.kind === 'sum');
  expect(sum('No value')?.value).toBeNull();
  expect(sum('')).toMatchObject({ value: 0, rows: [zero] });
  const byStatus = summarizeResults(rows, route, undefined).find((g) => g.value === 'queue')!.cells;
  expect(byStatus.find((c) => c.option === 'No value')?.rows).toEqual([blank]);
  expect(byStatus.find((c) => c.kind === 'missing')?.rows).toEqual([zero]);
});
