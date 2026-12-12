import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { KnowledgePrivateHead } from '../src/knowledge/private-knowledge';
import {
  replaceReferenceTarget,
  sameExactReferenceTarget,
  selectedSourceReference,
  type ReferenceRepairSelection,
} from '../src/knowledge/reference-repair-selection';

const viewer = '0192f3a0-0000-7000-8000-000000000001';
const address = {
  notebookId: '0192f3a0-0000-7000-8000-000000000002',
  documentId: '0192f3a0-0000-7000-8000-000000000003',
};
const selection = {
  address,
  sourceRevisionId: '0192f3a0-0000-7000-8000-000000000004',
  sourceSha256: 'a'.repeat(64),
  referenceId: 'second-citation',
  role: 'cites',
  sourceBlockId: 'second-paragraph',
  target: {
    kind: 'revision',
    documentId: '0192f3a0-0000-7000-8000-000000000005',
    revisionId: '0192f3a0-0000-7000-8000-000000000006',
    sha256: 'b'.repeat(64),
  },
} as const satisfies ReferenceRepairSelection;
const first = { id: 'first-citation', role: 'cites', target: selection.target } as const;
const second = {
  id: selection.referenceId,
  role: selection.role,
  sourceBlockId: selection.sourceBlockId,
  target: selection.target,
};
const head = {
  ...address,
  accountId: viewer,
  revisionId: selection.sourceRevisionId,
  sha256: selection.sourceSha256,
  publicationId: null,
  title: 'Source document',
  language: null,
  licence: 'LicenseRef-rezics-terms',
  subjectIds: [],
  body: fromPlainText('Source'),
  references: [first, second],
} satisfies KnowledgePrivateHead;

test('replaces only the selected reference when two references cite the same exact target', () => {
  const selected = selectedSourceReference(selection, viewer, head);
  expect(selected).toBe(second);
  const replacement = { ...selection.target, revisionId: '0192f3a0-0000-7000-8000-000000000007' };
  const result = replaceReferenceTarget(head.references, selected!.id, replacement);
  expect(result).toEqual([first, { ...second, target: replacement }]);
  expect(result[0]).toBe(first);
  expect(head.references[1]).toEqual(second);
});

test('the source owns the cited block even when two occurrences have the same role and source block', () => {
  const previous = { ...selection.target, blockId: 'statement' };
  const selected = { ...second, target: previous };
  const sibling = { ...selected, id: first.id };
  const references = [sibling, selected];
  const occurrence = selectedSourceReference(selection, viewer, { ...head, references });
  expect(occurrence).toBe(selected);
  expect(sameExactReferenceTarget(occurrence!.target, previous)).toBe(true);
  expect(sameExactReferenceTarget(occurrence!.target, selection.target)).toBe(false);
  const replacement = { ...previous, blockId: 'proof' };
  expect(sameExactReferenceTarget(occurrence!.target, replacement)).toBe(false);
  const repaired = replaceReferenceTarget(references, occurrence!.id, replacement);
  expect(repaired).toEqual([sibling, { ...selected, target: replacement }]);
  expect(repaired[0]).toBe(sibling);
  expect(selected.target.blockId).toBe('statement');
});

test('rejects a stale source head and an edge with changed provenance', () => {
  expect(selectedSourceReference(selection, viewer, { ...head, accountId: address.documentId })).toBeNull();
  expect(selectedSourceReference(selection, viewer, { ...head, revisionId: selection.target.revisionId })).toBeNull();
  expect(selectedSourceReference(selection, viewer, { ...head, sha256: selection.target.sha256 })).toBeNull();
  expect(
    selectedSourceReference(selection, viewer, { ...head, references: [first, { ...second, sourceBlockId: 'moved' }] }),
  ).toBeNull();
  expect(selectedSourceReference(selection, viewer, { ...head, references: [first] })).toBeNull();
});
