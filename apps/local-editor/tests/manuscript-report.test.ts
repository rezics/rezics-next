import { expect, test } from 'bun:test';
import { estimateRanges, inspectLiterals, inspectProof } from '../src/manuscript-report.ts';

test('a repeated title cannot borrow a required date from its parent or a key from another performance', () => {
  const source = '# Friday\r\n## Song\nFriday in D\n## Private\nFee 9\n# Saturday\n## Song\nin C\nFee 8';
  const selection = inspectProof(source, [7, 2], new Map([[7, ['Saturday', 'in D', 'in C']]]), ['fee']);
  expect(selection.chapters.map((item) => [item.parent, item.missing])).toEqual([
    ['Friday', []],
    ['Saturday', ['Saturday', 'in D']],
  ]);
  expect(selection.warnings.results.map((item) => item.context)).toEqual(['Fee 8']);
  expect(() => inspectProof(source, [1, 2], new Map(), [])).toThrow();
});

test('an alias after match 200 and an orphaned URL path remain visible on the next page', () => {
  const source = 'Mira '.repeat(200) + '\r\n🛶 Minga /site/office';
  const report = inspectLiterals(source, ['Mira', 'Minga'], 2, true);
  expect(report.results.map(({ line, column, query }) => [line, column, query])).toEqual([
    [2, 4, 'Minga'],
    [2, 10, null],
  ]);
  expect(report.nextPage).toBeNull();
});

test('two quoted ranges skip the heading, exclude line breaks and count a full-width space once', () => {
  const source = 'H\r\n雨　音！\r\nB\n🛶';
  const result = estimateRanges(source, ['4-4', '2-2']);
  expect(result.document).toMatchObject({ withSpaces: 7, withoutSpaces: 6 });
  expect(result.selected).toMatchObject({ withSpaces: 5, withoutSpaces: 4 });
  expect(() => estimateRanges(source, ['2-3', '3-4'])).toThrow();
});
