import { expect, test } from 'bun:test';
import {
  defaultView,
  emptyTable,
  keys,
  lengths,
  matchingRows,
  readTable,
  type ResearchTable,
} from '../src/knowledge/table/records';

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
      answers,
    })),
    views: Array.from({ length: 8 }, (_, i) => ({
      name: i + fill(lengths.name - 1),
      view: { ...defaultView, text: fill(lengths.title), where: answers },
    })),
  };
  expect(reopen(table).rows).toHaveLength(200);
});
