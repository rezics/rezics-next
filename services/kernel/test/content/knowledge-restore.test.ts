import { afterAll, beforeAll, expect, setDefaultTimeout, spyOn, test } from 'bun:test';
import { fromPlainText, normalizeDocument, serializeDocument } from '@rezics/document';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { MAX_DOCUMENT_BYTES } from '../../src/content/document.ts';
import {
  canonicalKnowledgeJson,
  knowledgeDigest,
  KNOWLEDGE_REFERENCE_DEFINITION,
  makeKnowledgeExport,
} from '../../src/content/knowledge-portable.ts';
import {
  makeKnowledgeNotebookBackup,
  parseKnowledgeNotebookBackup,
} from '../../src/content/knowledge-restore-portable.ts';
import * as knowledgeStore from '../../src/content/knowledge-store.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

setDefaultTimeout(180_000);
let fixture: Awaited<ReturnType<typeof postPublicationFixture>>;
beforeAll(async () => {
  fixture = await postPublicationFixture();
});
afterAll(async () => {
  await fixture?.close();
});

function ownNotebook(accountId: string, notebookId: string) {
  return `/v1/accounts/${accountId}/knowledge/notebooks/${notebookId}`;
}

async function gate(accountId: string, action: string) {
  await fixture.pool.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_id,subject_role,action,valid,transaction_id,subject_kind)
     VALUES (0,$1,$2,'',$3,'(,)'::tstzrange,$2,'identity')`,
    [GLOBAL_CONTEXT.id, accountId, action],
  );
}

async function expectHttp(
  method: string,
  path: string,
  status: number,
  body?: unknown,
  options?: Parameters<typeof fixture.call>[3],
) {
  const result = await fixture.call(method, path, body, options);
  expect(result.status, JSON.stringify(result.value)).toBe(status);
  return result.value;
}

const sourceBlockId = 'source-statement';
function body(text: string, referenceIds: readonly string[] = []) {
  return normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: sourceBlockId },
          content: [
            { type: 'text', text },
            ...referenceIds.map((referenceId) => ({
              type: 'extensionInline',
              attrs: {
                id: 'node-' + referenceId,
                definition: KNOWLEDGE_REFERENCE_DEFINITION,
                version: '1',
                payload: { referenceId },
                fallback: referenceId,
              },
            })),
          ],
        },
      ],
    },
  });
}

test('portable review and exact retry restore fresh private identities with native reference admission', async () => {
  const owner = fixture.author.actor.accountId;
  const newcomer = fixture.system.actors.other.actor.accountId;
  const collaborator = fixture.system.actors.moderator;
  const other = { other: true };
  const readCollaboratorNotebook = (notebookId: string) =>
    fixture.system.kernel.handle(
      new Request(`https://content.test/v1/knowledge/notebooks/${notebookId}/collaboration`, {
        headers: { authorization: `Bearer ${collaborator.bearer}` },
      }),
    );
  const { subject } = await fixture.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Portability subject' },
  });
  const original = await fixture.command('/v1/knowledge/notebooks', {
    title: 'Source notebook',
    subjectId: subject.id,
  });
  const externalNotebook = await fixture.command('/v1/knowledge/notebooks', {
    title: 'Separate notebook',
    subjectId: subject.id,
  });
  const documents = (id: string) => `/v1/knowledge/notebooks/${id}/documents`;
  const input = { title: 'Selected document', licence: 'MIT', subjectIds: [], parentPlacementId: null };
  const external = await fixture.command(documents(externalNotebook.notebookId), {
    ...input,
    body: fromPlainText('Private external target'),
    expectedStructureRevisionId: externalNotebook.structureRevisionId,
  });
  const root = await fixture.command(documents(original.notebookId), {
    ...input,
    body: body('The original statement'),
    expectedStructureRevisionId: original.structureRevisionId,
  });
  await fixture.selectKnowledgePublication(original.notebookId, root.documentId, {
    expectedHeadRevisionId: root.revisionId,
    expectedPublicationId: null,
    revisionId: root.revisionId,
  });
  const src = ownNotebook(owner, original.notebookId);
  const file = await expectHttp('GET', `${src}/documents/${root.documentId}/export?revisionId=${root.revisionId}`, 200);
  const conversationTarget = {
    kind: 'conversation' as const,
    conversationId: crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
    messageId: 'm1',
  };
  const child = await fixture.command(documents(original.notebookId), {
    ...input,
    title: 'Dependent statement',
    body: body('Dependent statement', ['inside', 'outside', 'turn']),
    references: [
      {
        id: 'inside',
        role: 'cites',
        sourceBlockId,
        target: {
          kind: 'revision',
          documentId: root.documentId,
          revisionId: root.revisionId,
          sha256: file.selection.sha256,
          blockId: sourceBlockId,
        },
      },
      {
        id: 'outside',
        role: 'uses',
        target: { kind: 'document', documentId: external.documentId },
      },
      { id: 'turn', role: 'cites', target: conversationTarget },
    ],
    expectedStructureRevisionId: root.structureRevisionId,
    parentPlacementId: root.placementId,
  });
  const backupPath = src + '/backup';
  await gate(owner, 'gate:any');
  expect((await expectHttp('GET', backupPath, 403)).code).toBe('platform_closed');
  await gate(owner, 'gate:knowledge_portability');
  await gate(owner, 'gate:knowledge_collaboration');
  await gate(collaborator.actor.accountId, 'gate:knowledge_collaboration');
  expect(
    await expectHttp('PUT', `${src}/collaborators/${collaborator.actor.accountId}`, 200, { role: 'reader' }),
  ).toEqual({ accountId: collaborator.actor.accountId, role: 'reader' });
  const sourceAccess = await readCollaboratorNotebook(original.notebookId);
  expect(sourceAccess.status).toBe(200);
  expect(await sourceAccess.json()).toMatchObject({ role: 'reader' });
  const raw = await fixture.system.kernel.handle(
    new Request('https://content.test' + backupPath, { headers: { authorization: 'Bearer ' + fixture.author.bearer } }),
  );
  expect(raw.status).toBe(200);
  expect(raw.headers.get('cache-control')).toBe('private, no-store');
  const bytes = await raw.text();
  const backup = parseKnowledgeNotebookBackup(JSON.parse(bytes));
  expect(canonicalKnowledgeJson(backup)).toBe(bytes);
  expect(await expectHttp('GET', backupPath, 200)).toEqual(backup);
  expect(backup.documents.map((entry) => entry.parentPlacementId)).toEqual([null, root.placementId]);
  const privateRow = knowledgeStore.knowledgePrivateRow;
  const withholdParent = spyOn(knowledgeStore, 'knowledgePrivateRow').mockImplementation((...args) =>
    args[3] === root.documentId ? Promise.resolve(null) : privateRow(...args),
  );
  try {
    expect((await expectHttp('GET', backupPath, 503)).code).toBe('dependency_unavailable');
  } finally {
    withholdParent.mockRestore();
  }

  const previewPath = documents(original.notebookId) + ':restorePreview';
  const restorePath = documents(original.notebookId) + ':restoreFromExport';
  const preview = await expectHttp('POST', previewPath, 200, { document: file });
  expect(preview.structureRevisionId).toBe(child.structureRevisionId);
  expect(preview.sha256).toBe(file.sha256);
  await expectHttp('POST', previewPath, 400, { document: { ...file, title: 'Tampered' } });
  const makeLimitFile = (snapshot: ReturnType<typeof body>) =>
    makeKnowledgeExport({
      representation: 'authoring',
      selection: {
        representation: 'authoring',
        documentId: root.documentId,
        revisionId: root.revisionId,
        sha256: knowledgeDigest(serializeDocument(snapshot)),
      },
      title: 'Near the body limit',
      language: null,
      licence: 'MIT',
      subjectIds: [],
      snapshot,
      references: [],
      provenance: null,
    });
  const textLength = MAX_DOCUMENT_BYTES - serializeDocument(body('x')).length;
  const tightSnapshot = body('x'.repeat(textLength));
  expect(Buffer.byteLength(serializeDocument(tightSnapshot))).toBe(MAX_DOCUMENT_BYTES - 1);
  await expectHttp('POST', previewPath, 413, { document: makeLimitFile(tightSnapshot) });
  const withMedia = (text: string) => {
    const source = body(text);
    return normalizeDocument({
      ...source,
      doc: {
        ...source.doc,
        content: [
          ...source.doc.content!,
          { type: 'media', attrs: { id: 'm'.repeat(256), src: 'a', kind: 'file', caption: '' } },
        ],
      },
    });
  };
  const mediaTextLength = MAX_DOCUMENT_BYTES - serializeDocument(withMedia('x')).length;
  const mediaSnapshot = withMedia('x'.repeat(mediaTextLength));
  expect(Buffer.byteLength(serializeDocument(mediaSnapshot))).toBe(MAX_DOCUMENT_BYTES - 1);
  const mediaPreview = await expectHttp('POST', previewPath, 200, { document: makeLimitFile(mediaSnapshot) });
  expect(Buffer.byteLength(serializeDocument(mediaPreview.snapshot))).toBeLessThanOrEqual(MAX_DOCUMENT_BYTES);
  expect(mediaPreview.snapshot.doc.content.at(-1)).toMatchObject({
    type: 'paragraph',
    content: [{ type: 'text', text: 'Unavailable media' }],
  });
  const publicFile = await expectHttp('GET', `/v1/knowledge/documents/${root.documentId}/export`, 200);
  await expectHttp('POST', previewPath, 400, { document: publicFile });
  const docInput = {
    document: file,
    sha256: preview.sha256,
    expectedStructureRevisionId: preview.structureRevisionId,
    parentPlacementId: null,
  };
  const docKey = { key: crypto.randomUUID() };
  const restored = await expectHttp('POST', restorePath, 201, docInput, docKey);
  expect(restored.documentId).not.toBe(root.documentId);
  expect(await expectHttp('POST', restorePath, 201, docInput, docKey)).toEqual(restored);
  await expectHttp(
    'POST',
    restorePath,
    422,
    { ...docInput, expectedStructureRevisionId: restored.structureRevisionId },
    docKey,
  );
  await expectHttp('POST', restorePath, 412, docInput);
  const restoredDoc = (await expectHttp('GET', src + '/documents/' + restored.documentId, 200)).document;
  expect(restoredDoc.publicationId).toBeNull();
  expect(restoredDoc.provenance).toBeNull();

  const directory = `/v1/accounts/${newcomer}/knowledge/notebooks`;
  const previewBackup = '/v1/knowledge/notebooks:restorePreview';
  const restoreBackup = '/v1/knowledge/notebooks:restoreFromBackup';
  expect((await expectHttp('GET', directory, 200, undefined, other)).notebooks).toEqual([]);
  await expectHttp('POST', previewBackup, 403, { backup }, other);
  await gate(newcomer, 'gate:knowledge_portability');
  await expectHttp('GET', backupPath, 404, undefined, other);
  const review = await expectHttp('POST', previewBackup, 200, { backup }, other);
  expect(review).toEqual({ sha256: backup.sha256, title: backup.title, subjectId: subject.id, documentCount: 2 });
  await expectHttp('POST', restoreBackup, 400, { backup, sha256: '0'.repeat(64) }, other);
  expect((await expectHttp('GET', directory, 200, undefined, other)).notebooks).toEqual([]);
  const backupKey = { ...other, key: crypto.randomUUID() };
  const backupInput = { backup, sha256: review.sha256 };
  const receipt = await expectHttp('POST', restoreBackup, 201, backupInput, backupKey);
  expect(receipt).toMatchObject({ documentCount: 2 });
  expect(receipt.notebookId).not.toBe(original.notebookId);
  const replacement = makeKnowledgeNotebookBackup({
    title: 'A different valid backup',
    subjectId: backup.subjectId,
    documents: backup.documents,
  });
  const replacementReview = await expectHttp('POST', previewBackup, 200, { backup: replacement }, other);
  expect(replacementReview.sha256).not.toBe(review.sha256);
  expect(
    await expectHttp('POST', restoreBackup, 422, { backup: replacement, sha256: replacementReview.sha256 }, backupKey),
  ).toMatchObject({ code: 'idempotency_conflict' });
  expect(await expectHttp('POST', restoreBackup, 201, backupInput, backupKey)).toEqual(receipt);
  expect((await expectHttp('GET', directory, 200, undefined, other)).notebooks).toHaveLength(1);

  const dest = ownNotebook(newcomer, receipt.notebookId);
  await gate(newcomer, 'gate:knowledge_collaboration');
  expect(await expectHttp('GET', dest + '/collaborators', 200, undefined, other)).toEqual({
    collaborators: [],
    realms: [],
    next: null,
  });
  const restoredAccess = await readCollaboratorNotebook(receipt.notebookId);
  expect(restoredAccess.status).toBe(404);
  expect(await restoredAccess.json()).toMatchObject({ code: 'not_found' });
  const restoredBackup = await expectHttp('GET', dest + '/backup', 200, undefined, other);
  const [newRoot, newChild] = parseKnowledgeNotebookBackup(restoredBackup).documents;
  expect(newRoot!.placementId).not.toBe(root.placementId);
  expect(newRoot!.parentPlacementId).toBeNull();
  expect(newChild!.placementId).not.toBe(child.placementId);
  expect(newChild!.parentPlacementId).toBe(newRoot!.placementId);
  const rootDocument = newRoot!.document;
  const childDocument = newChild!.document;
  expect(rootDocument.selection.documentId).not.toBe(root.documentId);
  expect(rootDocument.selection.revisionId).not.toBe(root.revisionId);
  const rootBlock = rootDocument.snapshot.doc.content![0]!.attrs!.id;
  if (typeof rootBlock !== 'string') throw new Error('The restored root must have a block ID');
  expect(rootBlock).not.toBe(sourceBlockId);
  expect(childDocument.references[0]!.id).not.toBe('inside');
  expect(childDocument.references[0]!.sourceBlockId).not.toBe(sourceBlockId);
  expect(childDocument.references[0]!.target).toEqual({
    kind: 'revision',
    documentId: rootDocument.selection.documentId,
    revisionId: rootDocument.selection.revisionId,
    sha256: rootDocument.selection.sha256,
    blockId: rootBlock,
  });
  expect(childDocument.references[2]!.target).toEqual(conversationTarget);
  expect(childDocument.references[1]!.target).toEqual({ kind: 'document', documentId: external.documentId });
  const exactPath = `${dest}/documents/${rootDocument.selection.documentId}?revisionId=${rootDocument.selection.revisionId}`;
  expect((await expectHttp('GET', exactPath, 200, undefined, other)).document).toMatchObject({
    sha256: rootDocument.selection.sha256,
    publicationId: null,
  });
  const externalTarget = `${ownNotebook(owner, externalNotebook.notebookId)}/documents/${external.documentId}`;
  expect((await expectHttp('GET', externalTarget, 200)).document).toMatchObject({ documentId: external.documentId });
  await expectHttp('GET', externalTarget, 404, undefined, other);
  await expectHttp(
    'GET',
    `${ownNotebook(newcomer, externalNotebook.notebookId)}/documents/${external.documentId}`,
    404,
    undefined,
    other,
  );
  await expectHttp('GET', dest + '/documents/' + rootDocument.selection.documentId, 404);
  await expectHttp('GET', '/v1/knowledge/documents/' + rootDocument.selection.documentId, 404, undefined, {
    anonymous: true,
  });
});
