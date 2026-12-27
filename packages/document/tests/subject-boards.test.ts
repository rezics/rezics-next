// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import {
  attachedDocumentPhotoAlts,
  boardDefinition,
  checkDocument,
  documentPhotoAlts,
  documentVersion,
  isSubjectBoard,
  isSubjectPreview,
  parseStoredDocument,
  previewUploads,
  replacePreviewUploads,
  serializeDocument,
  subjectDefinition,
  type DocumentNode,
  type DocumentSnapshot,
  type SubjectBoard,
} from '../src/index.ts';

const subjectId = '11111111-1111-4111-8111-111111111111';
const artworkStatement = '22222222-2222-4222-8222-222222222222';
const upload = '33333333-3333-4333-8333-333333333333';
const board: SubjectBoard = {
  kind: 'tier',
  title: 'Forms',
  rows: ['A', 'B'],
  columns: [],
  slots: [],
  colors: [],
  gap: 6,
  style: { ratio: '1:1' },
  items: [
    { key: 'young', subjectId, cell: 0, style: { artworkStatement, role: 'avatar' } },
    { key: 'old', subjectId, cell: -1, style: { upload } },
  ],
};
const node: DocumentNode = {
  type: 'extensionBlock',
  attrs: { id: 'board', definition: boardDefinition, version: '1', payload: board, fallback: board.title },
};
const snapshot: DocumentSnapshot = {
  version: documentVersion,
  profile: 'blocks',
  doc: { type: 'doc', content: [node] },
};

test('distinct forms of one Subject round-trip and only local uploads enter attachment selection', () => {
  const stored = parseStoredDocument(serializeDocument(snapshot))!;
  const block = stored.doc.content![0]!;
  expect(block.attrs?.payload).toEqual(board);
  expect(previewUploads(block)).toEqual([upload]);
  expect([...documentPhotoAlts(stored.doc, false).keys()]).toEqual([upload]);
  // A custom board thumbnail remains available inside the board without becoming a post photo.
  expect(attachedDocumentPhotoAlts(stored.doc, [upload], false).size).toBe(0);
  const projected = replacePreviewUploads(block, () => null);
  expect(previewUploads(projected)).toEqual([]);
  expect(projected.attrs?.payload).toMatchObject({ items: [{ style: { artworkStatement } }, { style: {} }] });
  expect(block.attrs?.payload).toEqual(board);
});

test('reject ambiguous cells, unbounded boards, arbitrary sources and duplicate occurrence keys', () => {
  const item = board.items[0]!;
  for (const items of [
    [item, item],
    [{ ...item, cell: 2 }],
    [{ ...item, style: { upload, artworkStatement } }],
    Array.from({ length: 201 }, (_, i) => ({ ...item, key: String(i) })),
  ]) {
    expect(isSubjectBoard({ ...board, items })).toBe(false);
  }
  expect(isSubjectPreview({ subjectId, style: { zoom: 301 } })).toBe(false);
  expect(isSubjectPreview({ subjectId, style: { upload: 'https://example.com' } })).toBe(false);
  const invalid = { ...node, attrs: { ...node.attrs, definition: subjectDefinition } };
  expect(checkDocument({ ...snapshot, doc: { type: 'doc', content: [invalid] } })).toBe(false);
  expect(
    checkDocument({
      ...snapshot,
      doc: { type: 'doc', content: [{ ...invalid, attrs: { ...invalid.attrs, version: '2' } }] },
    }),
  ).toBe(true);
});

test('preview attachment in a spoiler follows disclosure', () => {
  const hidden: DocumentNode = {
    type: 'extensionInline',
    marks: [{ type: 'spoiler' }],
    attrs: {
      definition: subjectDefinition,
      version: '1',
      id: 'spoiler',
      payload: { subjectId, style: { upload } },
      fallback: 'Character',
    },
  };
  expect(documentPhotoAlts(hidden, false).size).toBe(0);
  expect(documentPhotoAlts(hidden, true).get(upload)).toBe('');
});
