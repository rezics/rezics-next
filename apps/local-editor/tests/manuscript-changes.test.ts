import { expect, test } from 'bun:test';
import { changesSinceSave, manuscriptChanges } from '../src/manuscript-changes.ts';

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

test('a later disk edit does not misalign adjacent corrections to a repeated sentence', () => {
  const base = 'Bell.\r\nBell.\r\n\nHarbour';
  const changes = changesSinceSave(base, 'Bell.\r\nBell. 🔔\r\n\nHarbour', 'Dawn.\r\nBell.\r\n\nDock');
  expect(
    changes?.map((change) => [change.saved?.line, change.edits.count, change.external.count, change.changed]),
  ).toEqual([
    [1, 1, 1, 'disk'],
    [2, 1, 1, 'mine'],
    [4, 1, 1, 'disk'],
  ]);
});

test('a shared insertion shifts both readings and competing additions at the same gap require a choice', () => {
  const changes = changesSinceSave('A\nB\nC\n', 'Start\nA\nB\nC\nOne', 'Start\nA\nC\nTwo');
  expect(
    changes?.map((change) => [change.saved?.line, change.edits.line, change.external.line, change.changed]),
  ).toEqual([
    [2, 3, 3, 'disk'],
    [4, 5, 4, 'both'],
  ]);
});
