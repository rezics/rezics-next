import { expect, test } from 'bun:test';
import {
  captureCollectionCopyCommand,
  captureCollectionCopySelection,
  collectionCopyPreviewMatches,
} from '../src/library/collections/editor/collection-private-copy';

const id = (value: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(value).padStart(12, '0')}`;
const source = { id: id(1), revision: 4, title: 'Original' };
const repeated = id(2);
const rows = [
  { id: id(3), target: { family: 'post' as const, id: repeated }, note: 'source note' },
  { id: id(4), target: { family: 'subject' as const, id: id(5) }, note: 'unselected' },
  { id: id(6), target: { family: 'post' as const, id: repeated }, note: 'second source note' },
];
const proof = 'a'.repeat(64);

test('copy capture preserves repeated occurrences in source order and refuses an incomplete window', () => {
  const selected = new Set([id(6), id(3)]);
  const capture = captureCollectionCopySelection(source.id, source.revision, rows, selected);
  const first = { id: id(3), target: { family: 'post' as const, id: repeated } };
  const second = { id: id(6), target: { family: 'post' as const, id: repeated } };
  expect(capture?.members).toEqual([first, second]);
  expect(captureCollectionCopySelection(source.id, source.revision, [rows[0]!], selected)).toBeNull();
  expect(collectionCopyPreviewMatches(capture!, { source, members: [first, second], previewSha256: proof })).toBe(true);
  expect(collectionCopyPreviewMatches(capture!, { source, members: [second, first], previewSha256: proof })).toBe(
    false,
  );
  expect(
    collectionCopyPreviewMatches(capture!, {
      source,
      members: [first, { ...second, target: { family: 'thread', id: repeated } }],
      previewSha256: proof,
    }),
  ).toBe(false);
  expect(
    collectionCopyPreviewMatches(capture!, {
      source: { ...source, revision: source.revision + 1 },
      members: [first, second],
      previewSha256: proof,
    }),
  ).toBe(false);
});

test('an uncertain request keeps its captured IDs, title, credential and key after source replacement', () => {
  const selected = new Set([id(3), id(6)]);
  const capture = captureCollectionCopySelection(source.id, source.revision, rows, selected)!;
  const original = captureCollectionCopyCommand(capture, proof, 'My private list', id(7), 'csrf', 'sealed', id(8));
  selected.clear();
  expect(original.data).toEqual({
    viewer: id(7),
    credential: 'sealed',
    idempotencyKey: id(8),
    title: 'My private list',
    sourceCollectionId: source.id,
    sourceRevision: source.revision,
    memberIds: [id(3), id(6)],
    previewSha256: proof,
  });
  expect(original.headers).toEqual({ 'X-CSRF-Token': 'csrf' });
  expect(Object.isFrozen(original.data.memberIds)).toBe(true);
  expect(Object.isFrozen(original.data)).toBe(true);
});
