import { expect, test } from 'bun:test';
import {
  PASSAGE_NOTEBOOK_MAX_ROWS,
  parsePassageNotebook,
  type PassageNotebook,
} from '../../src/library/passage-notebook-format.ts';

function id(number: number): string {
  return `00000000-0000-7000-8000-${number.toString(16).padStart(12, '0')}`;
}

function row(number = 1): PassageNotebook['rows'][number] {
  return {
    sourceBookmarkId: id(number),
    name: 'Opening chapter',
    address: {
      catalogueId: id(200),
      publicationRevisionId: id(201),
      occurrenceId: id(202),
      bodyLanguage: 'zh-Hant',
      targetPostId: id(203),
      targetRevisionId: id(204),
      targetSha256: 'ab'.repeat(32),
      documentPosition: { blockId: 'opening', offset: 0 },
    },
  };
}

function notebook(rows: PassageNotebook['rows']): PassageNotebook {
  return { format: 'https://rezics.com/formats/passage-notebook', version: 1, sourceAccountId: id(205), rows };
}

test('accepts the owned empty notebook and preserves all exact fields and row order', () => {
  const first = row(2);
  const second = row(1);
  delete second.address.bodyLanguage;
  const document = notebook([first, second]);
  expect(parsePassageNotebook(notebook([]))).toEqual(notebook([]));
  expect(parsePassageNotebook(JSON.parse(JSON.stringify(document)))).toEqual(document);
});

test('bounds rows and rejects reused IDs within the same exact catalogue and publication revision', () => {
  const atLimit = Array.from({ length: PASSAGE_NOTEBOOK_MAX_ROWS }, (_, index) => row(index));
  expect(parsePassageNotebook(notebook(atLimit))).toEqual(notebook(atLimit));
  expect(parsePassageNotebook(notebook([...atLimit, row(PASSAGE_NOTEBOOK_MAX_ROWS)]))).toBeNull();

  const sameSourceId = row();
  expect(parsePassageNotebook(notebook([row(), sameSourceId]))).toBeNull();
  sameSourceId.address.publicationRevisionId = id(206);
  expect(parsePassageNotebook(notebook([row(), sameSourceId]))).toEqual(notebook([row(), sameSourceId]));
});

test('requires closed versioned rows with a valid name and exact zero-offset address', () => {
  const bookmark = row();
  const { address } = bookmark;
  const document = notebook([bookmark]);
  expect(parsePassageNotebook({ ...document, version: 2 })).toBeNull();
  expect(parsePassageNotebook({ ...document, title: 'Private' })).toBeNull();
  expect(parsePassageNotebook({ ...document, rows: [{ ...bookmark, hidden: true }] })).toBeNull();
  for (const name of ['', '  spaced ', 'line\nbreak', 'x'.repeat(97), '\ud800'])
    expect(parsePassageNotebook(notebook([{ ...bookmark, name }]))).toBeNull();
  for (const invalidAddress of [
    { ...address, extra: true },
    { ...address, bodyLanguage: 'zh-hant' },
    { ...address, targetRevisionId: 'latest' },
    { ...address, targetSha256: `${address.targetSha256}\n` },
    { ...address, documentPosition: null },
    { ...address, documentPosition: { ...address.documentPosition, offset: 1 } },
    { ...address, documentPosition: { blockId: 'opening\u0000', offset: 0 } },
    { ...address, documentPosition: { ...address.documentPosition, byteOffset: 0 } },
  ])
    expect(parsePassageNotebook({ ...document, rows: [{ ...bookmark, address: invalidAddress }] })).toBeNull();
});

test('a manuscript passage retains its document and cannot also identify a Post or the opening', () => {
  const bookmark = row();
  if (!('targetPostId' in bookmark.address)) throw new Error('Expected the Post fixture');
  const { targetPostId, ...base } = bookmark.address;
  const address = { ...base, targetDocumentId: targetPostId };
  const valid = notebook([{ ...bookmark, address }]);
  expect(parsePassageNotebook(valid)).toEqual(valid);
  for (const invalid of [
    base,
    { ...address, targetPostId },
    { ...address, targetDocumentId: base.catalogueId },
    { ...address, targetDocumentId: id(2 ** 32) },
  ])
    expect(parsePassageNotebook({ ...valid, rows: [{ ...bookmark, address: invalid }] })).toBeNull();
});
