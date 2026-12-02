import { expect, test } from 'bun:test';
import { fromPlainText, normalizeDocument, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import {
  KNOWLEDGE_REFERENCE_DEFINITION,
  canonicalKnowledgeJson,
  knowledgeDigest,
  makeKnowledgeExport,
  validateKnowledgeReferences,
  type KnowledgeReference,
} from '../../src/content/knowledge-portable.ts';
import {
  KNOWLEDGE_BACKUP_DOCUMENT_LIMIT,
  makeKnowledgeNotebookBackup,
  parseKnowledgeNotebookBackup,
  parseKnowledgeRestoreDocument,
  remapKnowledgeRestore,
} from '../../src/content/knowledge-restore-portable.ts';
import { DocumentTooLargeError, InvalidDocumentError, MAX_DOCUMENT_BYTES } from '../../src/content/document.ts';
import { newId } from '../../src/route/route.ts';

function body(text: string): DocumentSnapshot {
  return normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'statement' },
          content: [
            { type: 'text', text, marks: [{ type: 'link', attrs: { href: '#statement' } }] },
            {
              type: 'extensionInline',
              attrs: {
                id: 'citation',
                definition: KNOWLEDGE_REFERENCE_DEFINITION,
                version: '1',
                payload: { referenceId: 'reference' },
                fallback: 'An exact citation',
              },
            },
          ],
        },
      ],
    },
  });
}

function authoring(snapshot: DocumentSnapshot, references: KnowledgeReference[] = []) {
  return makeKnowledgeExport({
    representation: 'authoring',
    selection: {
      representation: 'authoring',
      documentId: newId(16),
      revisionId: newId(16),
      sha256: knowledgeDigest(serializeDocument(snapshot)),
    },
    title: 'Theorem',
    language: 'en',
    licence: 'MIT',
    subjectIds: [newId(17)],
    snapshot,
    references,
    provenance: null,
  });
}

test('restore checks format, wrapper and representation digests before accepting authoring metadata', () => {
  const artifact = authoring(fromPlainText('An exact statement'));
  const { sha256: _digest, version: _version, ...payload } = artifact;
  expect(parseKnowledgeRestoreDocument(JSON.parse(canonicalKnowledgeJson(artifact)))).toEqual(artifact);
  expect(() => parseKnowledgeRestoreDocument({ ...artifact, title: 'Changed' })).toThrow('export digest mismatch');
  expect(() =>
    parseKnowledgeRestoreDocument(
      makeKnowledgeExport({
        ...payload,
        selection: { ...artifact.selection, sha256: 'b'.repeat(64) },
      }),
    ),
  ).toThrow('representation digest mismatch');
  expect(() =>
    parseKnowledgeRestoreDocument(
      makeKnowledgeExport({
        ...payload,
        snapshot: { ...artifact.snapshot, profile: 'not-supported' } as unknown as DocumentSnapshot,
      }),
    ),
  ).toThrow(InvalidDocumentError);
  for (const metadata of [
    { title: '   ' },
    { title: 'Nul\0' },
    { language: 'en\0' },
    { licence: 'unknown' },
    { subjectIds: [artifact.subjectIds[0]!, artifact.subjectIds[0]!] },
    { subjectIds: ['12345678-1234-1234-1234-123456789012'] },
  ]) {
    expect(() => parseKnowledgeRestoreDocument(makeKnowledgeExport({ ...payload, ...metadata }))).toThrow(
      'Invalid knowledge restore metadata',
    );
  }
  const published = makeKnowledgeExport({
    ...payload,
    representation: 'public',
    selection: {
      ...artifact.selection,
      representation: 'public',
      publicationId: newId(16),
      sourceSha256: 'c'.repeat(64),
    },
  });
  expect(() => parseKnowledgeRestoreDocument(published)).toThrow('requires an authoring export');
  expect(() => parseKnowledgeRestoreDocument(authoring(fromPlainText('a'.repeat(MAX_DOCUMENT_BYTES))))).toThrow(
    DocumentTooLargeError,
  );
});

test('portable restore rejects Unicode that native JSONB cannot store', () => {
  const valid = authoring(fromPlainText('Astral text \u{1F680} and the literal escape \\u0000'));
  expect(parseKnowledgeRestoreDocument(valid)).toEqual(valid);
  for (const text of ['Embedded null \0', 'Unpaired surrogate \uD800']) {
    expect(() => parseKnowledgeRestoreDocument(authoring(fromPlainText(text)))).toThrow('Invalid text');
  }
  const unsupportedPayload = normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'extensionBlock',
          attrs: {
            id: 'extension',
            definition: 'example.math-source',
            version: '1',
            payload: { ['bad\0key']: 'ordinary value' },
            fallback: 'An equation',
          },
        },
      ],
    },
  });
  expect(() => parseKnowledgeRestoreDocument(authoring(unsupportedPayload))).toThrow('Invalid text');
  const malformedReference = authoring(body('Citation'), [
    {
      id: 'reference',
      role: 'cites',
      target: {
        kind: 'revision',
        documentId: newId(22),
        revisionId: newId(22),
        sha256: 'a'.repeat(64),
        blockId: 'external\uDFFF',
      },
    },
  ]);
  expect(() => parseKnowledgeRestoreDocument(malformedReference)).toThrow('Invalid text');
});

test('notebook backup preserves parent and sibling order and bounds selected envelopes and the package', () => {
  const root = {
    placementId: newId(16),
    parentPlacementId: null,
    document: authoring(fromPlainText('Root')),
  };
  const child = {
    placementId: newId(16),
    parentPlacementId: root.placementId,
    document: authoring(fromPlainText('Child')),
  };
  const sibling = {
    placementId: newId(16),
    parentPlacementId: root.placementId,
    document: authoring(fromPlainText('Sibling')),
  };
  const input = { title: 'Math', subjectId: newId(17), documents: [root, sibling, child] };
  const backup = makeKnowledgeNotebookBackup(input);
  expect(parseKnowledgeNotebookBackup(JSON.parse(canonicalKnowledgeJson(backup)))).toEqual(backup);
  expect(makeKnowledgeNotebookBackup(input)).toEqual(backup);
  expect(parseKnowledgeNotebookBackup(makeKnowledgeNotebookBackup({ ...input, documents: [] })).documents).toEqual([]);
  expect(() => parseKnowledgeNotebookBackup({ ...backup, title: 'Altered backup' })).toThrow('backup digest mismatch');
  expect(() =>
    parseKnowledgeNotebookBackup({
      ...backup,
      documents: [{ ...root, document: { ...root.document, title: 'Altered document' } }, child],
    }),
  ).toThrow('export digest mismatch');
  expect(() => makeKnowledgeNotebookBackup({ ...input, documents: [child, root] })).toThrow('placement ancestry');
  expect(() =>
    makeKnowledgeNotebookBackup({ ...input, documents: [root, { ...child, document: root.document }] }),
  ).toThrow('Duplicate knowledge backup identity');
  expect(() =>
    makeKnowledgeNotebookBackup({
      ...input,
      documents: Array.from({ length: KNOWLEDGE_BACKUP_DOCUMENT_LIMIT + 1 }, () => root),
    }),
  ).toThrow(InvalidDocumentError);
  const largeSnapshot = fromPlainText('a'.repeat(MAX_DOCUMENT_BYTES - 2048));
  expect(() =>
    makeKnowledgeNotebookBackup({
      ...input,
      documents: Array.from({ length: 5 }, () => ({
        ...root,
        placementId: newId(16),
        document: authoring(largeSnapshot),
      })),
    }),
  ).toThrow(DocumentTooLargeError);
});

test('restore remaps internal exact cycles, live targets, local fragments and manifest anchors', () => {
  const originalFirst = authoring(body('A'));
  const originalSecond = authoring(body('B'));
  const internalReference = (target: typeof originalFirst.selection): KnowledgeReference => ({
    id: 'reference',
    sourceBlockId: 'statement',
    role: 'cites',
    target: {
      kind: 'revision',
      documentId: target.documentId,
      revisionId: target.revisionId,
      sha256: target.sha256,
      blockId: 'statement',
    },
  });
  const withTarget = (source: typeof originalFirst, reference: KnowledgeReference) => {
    const { sha256: _digest, version: _version, ...payload } = source;
    return parseKnowledgeRestoreDocument(makeKnowledgeExport({ ...payload, references: [reference] }));
  };
  const first = withTarget(originalFirst, internalReference(originalSecond.selection));
  const second = withTarget(originalSecond, internalReference(originalFirst.selection));
  const external = authoring(body('Other revision'));
  const oldExact = internalReference({ ...originalFirst.selection, revisionId: newId(16) });
  const invalidBlock = internalReference(originalSecond.selection);
  if (invalidBlock.target?.kind !== 'revision') throw new Error('Expected a revision citation');
  const remaining = [
    withTarget(external, oldExact),
    withTarget(authoring(body('Live')), {
      ...oldExact,
      target: { kind: 'document', documentId: first.selection.documentId },
    }),
    withTarget(authoring(body('Missing block')), {
      ...invalidBlock,
      target: { ...invalidBlock.target, blockId: 'absent' },
    }),
    withTarget(authoring(body('Bad digest')), {
      ...invalidBlock,
      target: { ...invalidBlock.target, sha256: 'f'.repeat(64) },
    }),
  ];
  const entries = [first, second, ...remaining].map((document) => ({
    document,
    documentId: newId(20),
    revisionId: newId(20),
  }));
  const result = remapKnowledgeRestore([{ ...entries[0]!, snapshot: body('Projected A') }, ...entries.slice(1)]);
  expect(result).toHaveLength(entries.length);
  for (const [index, destinationIndex] of [
    [0, 1],
    [1, 0],
  ] as const) {
    const source = result[index]!;
    const destination = result[destinationIndex]!;
    const target = entries[destinationIndex]!;
    expect(source.references[0]!.id).not.toBe('reference');
    expect(source.references[0]!.target).toEqual({
      kind: 'revision',
      documentId: target.documentId,
      revisionId: target.revisionId,
      sha256: knowledgeDigest(serializeDocument(destination.snapshot)),
      blockId: destination.snapshot.doc.content![0]!.attrs!.id as string,
    });
    const paragraph = source.snapshot.doc.content![0]!;
    expect(paragraph.attrs!.id).not.toBe('statement');
    expect(paragraph.content![0]!.marks![0]!.attrs!.href).toBe('#' + paragraph.attrs!.id);
    expect(paragraph.content![1]!.attrs!.id).not.toBe('citation');
    expect(source.references[0]!.sourceBlockId).toBe(paragraph.attrs!.id as string);
    expect(validateKnowledgeReferences(source.snapshot, source.references)).toEqual(source.references);
  }
  expect(result[0]!.snapshot.doc.content![0]!.content![0]!.text).toBe('Projected A');
  expect(result[2]!.references[0]!.target).toEqual(oldExact.target);
  expect(result[3]!.references[0]!.target).toEqual({ kind: 'document', documentId: entries[0]!.documentId });
  expect(result[4]!.references[0]!.target).toBeNull();
  expect(result[5]!.references[0]!.target).toBeNull();
  expect(first.snapshot.doc.content![0]!.attrs!.id).toBe('statement');
});
