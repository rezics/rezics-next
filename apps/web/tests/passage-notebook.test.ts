import { expect, test } from 'bun:test';
import {
  parsePassageNotebook,
  parsePassageNotebookPage,
  parsePassageNotebookResults,
  passageNotebookBytes,
  passageNotebookText,
  readPassageNotebook,
  validPassageNotebookOrdinals,
  type PassageNotebook,
} from '../src/library/passage-notebook/model';

const id = (suffix: number) => `018f0000-0000-7000-8000-${String(suffix).padStart(12, '0')}`;
const notebook: PassageNotebook = {
  format: 'https://rezics.com/formats/passage-notebook',
  version: 1,
  sourceAccountId: id(1),
  rows: [
    {
      sourceBookmarkId: id(2),
      name: 'Original passage',
      address: {
        catalogueId: id(3),
        publicationRevisionId: id(4),
        occurrenceId: id(5),
        targetPostId: id(6),
        targetRevisionId: id(7),
        targetSha256: 'a'.repeat(64),
        documentPosition: { blockId: 'opening', offset: 0 },
      },
    },
  ],
};

test('a local notebook preserves ordered exact passage identity and rejects malformed files', () => {
  const first = notebook.rows[0]!;
  const otherEdition = { ...first, address: { ...first.address, publicationRevisionId: id(9) } };
  const editions = { ...notebook, rows: [first, otherEdition] };
  expect(readPassageNotebook(new TextEncoder().encode(passageNotebookText(editions)))).toEqual(editions);
  expect(() => parsePassageNotebook({ ...notebook, rows: [first, first] })).toThrow();
  expect(() =>
    parsePassageNotebook({
      ...notebook,
      rows: [{ ...first, address: { ...first.address, documentPosition: { blockId: 'opening', offset: 1 } } }],
    }),
  ).toThrow();
  expect(() => readPassageNotebook(new Uint8Array([255]))).toThrow();
  expect(() => readPassageNotebook(new Uint8Array(passageNotebookBytes + 1))).toThrow();
});

test('a download must advance for the expected reader and leave its cursor out of the file', () => {
  const page = { notebook, nextCursor: 'next' };
  expect(() => parsePassageNotebookPage(page, id(2), null)).toThrow();
  expect(() => parsePassageNotebookPage(page, id(1), 'next')).toThrow();
  expect(() => parsePassageNotebookPage({ notebook }, id(1), null)).toThrow();
  expect(() => parsePassageNotebookPage({ ...page, nextCursor: 'x'.repeat(4097) }, id(1), null)).toThrow();
  const empty = { notebook: { ...notebook, rows: [] }, nextCursor: null };
  expect(parsePassageNotebookPage(empty, id(1), null)).toEqual(empty);
  expect(() => parsePassageNotebookPage(empty, id(1), 'next')).toThrow();
  expect(() => parsePassageNotebook(page)).toThrow();
});

test('a manuscript passage keeps its exact source and still requires a block boundary', () => {
  const first = notebook.rows[0]!;
  if (!('targetPostId' in first.address)) throw new Error('Expected Post fixture');
  const { targetPostId, ...fields } = first.address;
  const address = { ...fields, targetDocumentId: targetPostId };
  const file = (source: unknown) => ({ ...notebook, rows: [{ ...first, address: source }] });
  expect(parsePassageNotebook(file(address)).rows[0]?.address).toEqual(address);
  for (const invalid of [
    fields,
    { ...address, targetPostId },
    { ...address, targetDocumentId: fields.catalogueId },
    { ...address, documentPosition: null },
    { ...address, documentPosition: { blockId: 'opening', offset: 1 } },
  ])
    expect(() => parsePassageNotebook(file(invalid))).toThrow();
});

test('preview and restore results must describe exactly the selected notebook ordinals', () => {
  expect(validPassageNotebookOrdinals([2, 9], 10)).toBe(true);
  expect(validPassageNotebookOrdinals([2, 2], 10)).toBe(false);
  expect(validPassageNotebookOrdinals([10], 10)).toBe(false);
  const lastBatch = Array.from({ length: 20 }, (_, index) => 108 + index);
  expect(validPassageNotebookOrdinals(lastBatch, 128)).toBe(true);
  expect(
    validPassageNotebookOrdinals(
      Array.from({ length: 21 }, (_, index) => index),
      128,
    ),
  ).toBe(false);

  const preview = {
    rows: [
      { ordinal: 2, status: 'ready' },
      { ordinal: 9, status: 'unavailable' },
    ],
  };
  expect(parsePassageNotebookResults(preview, [2, 9], 'preview')).toEqual(preview.rows);
  expect(() => parsePassageNotebookResults(preview, [2, 8], 'preview')).toThrow();
  expect(() => parsePassageNotebookResults({ rows: [preview.rows[0]] }, [2, 9], 'preview')).toThrow();
  expect(() => parsePassageNotebookResults(preview, [2, 9], 'restore')).toThrow();
  expect(parsePassageNotebookResults({ rows: [{ ordinal: 2, status: 'restored' }] }, [2], 'restore')).toEqual([
    { ordinal: 2, status: 'restored' },
  ]);
});
