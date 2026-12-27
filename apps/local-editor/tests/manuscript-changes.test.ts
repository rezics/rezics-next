import { expect, test } from 'bun:test';
import { manuscriptChanges } from '../src/manuscript-changes.ts';

test('paired ranges stay aligned across repeated headings, gaps and distant scenes', () => {
  const opening = '\uFEFF## 渡し場\r\n朝\r\n';
  const middle = '## 渡し場\r\n波\r\n'.repeat(20_000);
  const edits = opening + middle + '緑\r\n## 渡し場\r\n夜';
  const external = opening + '風\r\n' + middle + '黄\r\n## 渡し場\r\n';

  const changes = manuscriptChanges(edits, external);
  expect(
    changes?.map(({ edits: a, external: b }) => [
      a.line,
      a.count,
      edits.slice(a.from, a.to),
      b.line,
      b.count,
      external.slice(b.from, b.to),
    ]),
  ).toEqual([
    [3, 0, '', 3, 1, '風\r\n'],
    [40_003, 1, '緑\r\n', 40_004, 1, '黄\r\n'],
    [40_005, 1, '夜', 40_006, 0, ''],
  ]);
});

test('source comparison preserves the BOM, mixed terminators and final newline', () => {
  const edits = '\uFEFFA\r\nB\rC\n';
  const external = 'A\nB\rC';
  const changes = manuscriptChanges(edits, external);
  expect(
    changes?.map(({ edits: a, external: b }) => [edits.slice(a.from, a.to), external.slice(b.from, b.to)]),
  ).toEqual([
    ['\uFEFFA\r\n', 'A\n'],
    ['C\n', 'C'],
  ]);
});

test('an oversized later change requests full text instead of returning only the first change', () => {
  expect(manuscriptChanges('One\nCommon\nTwo', 'First\nCommon\n' + 'x'.repeat(33_000))).toBeNull();
  expect(manuscriptChanges('old\n'.repeat(300), 'new\n'.repeat(300))).toBeNull();
});
