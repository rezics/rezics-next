import { expect, test } from 'bun:test';
import { alignByKey } from '../src/analysis.ts';

test('an edition can repeat a chapter without joining anonymous placements or multiplying occurrences', () => {
  const preface = { chapter: 0, at: 1 };
  const repeat = { chapter: 0, at: 3 };
  const unknown = { chapter: undefined, at: 2 };
  const second = { chapter: 0, at: 2 };
  const other = { chapter: 5, at: 4 };
  const aligned = alignByKey([preface, unknown, repeat], [unknown, second, other], (row) => row.chapter);
  expect(aligned).toEqual([
    { key: 0, left: [preface, repeat], right: [second] },
    { key: undefined, left: [unknown], right: [] },
    { key: undefined, left: [], right: [unknown] },
    { key: 5, left: [], right: [other] },
  ]);
});
