import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText, normalizeDocument } from '@rezics/document';
import { KNOWLEDGE_REFERENCE_DEFINITION, type KnowledgeReference } from '../../src/content/knowledge-portable.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

setDefaultTimeout(180_000);
let fixture: Awaited<ReturnType<typeof postPublicationFixture>>;

beforeAll(async () => {
  fixture = await postPublicationFixture();
});
afterAll(async () => {
  await fixture?.close();
});

function document(title: string) {
  return { title, body: fromPlainText(title), licence: 'MIT', language: 'en', subjectIds: [] };
}

function citingDocument(title: string, target: KnowledgeReference['target']) {
  const reference = {
    id: 'source-reference',
    role: 'uses',
    sourceBlockId: 'proof-step',
    target,
  } satisfies KnowledgeReference;
  return {
    ...document(title),
    body: normalizeDocument({
      version: 'rezics-document-v1',
      profile: 'blocks',
      doc: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { id: 'proof-step' },
            content: [
              {
                type: 'extensionInline',
                attrs: {
                  id: 'source-citation',
                  definition: KNOWLEDGE_REFERENCE_DEFINITION,
                  version: '1',
                  payload: { referenceId: reference.id },
                  fallback: title,
                },
              },
            ],
          },
        ],
      },
    }),
    references: [reference],
  };
}

test('owned backlinks separate live and exact targets, page within one notebook, and respect current access and trash', async () => {
  const { subject } = await fixture.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Review a correction against its source documents' },
  });
  const accountId = fixture.author.actor.accountId;
  const targets = await fixture.command('/v1/knowledge/notebooks', { subjectId: subject.id, title: 'Saved results' });
  const sources = await fixture.command('/v1/knowledge/notebooks', { subjectId: subject.id, title: 'Saved proofs' });
  const target = await fixture.command(`/v1/knowledge/notebooks/${targets.notebookId}/documents`, {
    ...document('Original result'),
    expectedStructureRevisionId: targets.structureRevisionId,
    parentPlacementId: null,
  });
  const address = `/v1/accounts/${accountId}/knowledge/notebooks/${targets.notebookId}/documents/${target.documentId}`;
  const selected = (await fixture.call('GET', address)).value.document;
  const revision = await fixture.command(
    `/v1/knowledge/documents/${target.documentId}/revisions:revise`,
    { ...document('Corrected result'), expectedHeadRevisionId: target.revisionId },
    200,
  );
  const current = (await fixture.call('GET', address)).value.document;
  const citation = {
    kind: 'revision' as const,
    documentId: target.documentId,
    revisionId: target.revisionId,
    sha256: selected.sha256,
  };
  const sourcesAddress = `/v1/knowledge/notebooks/${sources.notebookId}/documents`;
  const citing = await fixture.command(sourcesAddress, {
    ...citingDocument('A proof using the original result', citation),
    expectedStructureRevisionId: sources.structureRevisionId,
    parentPlacementId: null,
  });
  const elsewhere = await fixture.command(sourcesAddress, {
    ...citingDocument('A proof using the corrected result', {
      ...citation,
      revisionId: revision.revisionId,
      sha256: current.sha256,
    }),
    expectedStructureRevisionId: citing.structureRevisionId,
    parentPlacementId: null,
  });
  const copy = await fixture.command(`${sourcesAddress}:copy`, {
    source: {
      representation: 'authoring',
      accountId,
      notebookId: targets.notebookId,
      documentId: target.documentId,
      revisionId: target.revisionId,
    },
    expectedStructureRevisionId: elsewhere.structureRevisionId,
    parentPlacementId: null,
  });

  const liveReference = { kind: 'document' as const, documentId: target.documentId };
  const survey = await fixture.command(sourcesAddress, {
    ...citingDocument('River survey', liveReference),
    expectedStructureRevisionId: copy.structureRevisionId,
    parentPlacementId: null,
  });
  const secondSurvey = await fixture.command(sourcesAddress, {
    ...citingDocument('River survey', liveReference),
    expectedStructureRevisionId: survey.structureRevisionId,
    parentPlacementId: null,
  });

  const query = (sourceNotebookId: string, revisionId: string, cursor?: string) =>
    `${address}/backlinks?${new URLSearchParams({ revisionId, sourceNotebookId, limit: '1', ...(cursor ? { cursor } : {}) })}`;
  const href = query(sources.notebookId, target.revisionId);
  const first = await fixture.call('GET', href);
  expect(first.status, JSON.stringify(first.value)).toBe(200);
  expect(first.value).toMatchObject({
    target: { documentId: target.documentId, revisionId: target.revisionId, sha256: selected.sha256 },
    sourceNotebookId: sources.notebookId,
    next: expect.any(String),
  });
  expect(first.value.items).toHaveLength(1);
  const after = first.value.next;
  const second = await fixture.call('GET', query(sources.notebookId, target.revisionId, after));
  expect(second.status, JSON.stringify(second.value)).toBe(200);
  expect(second.value.next).toBeNull();
  expect(second.value.items).toHaveLength(1);
  const found = [...first.value.items, ...second.value.items];
  expect(found.find(({ documentId }) => documentId === citing.documentId)).toMatchObject({
    documentId: citing.documentId,
    revisionId: citing.revisionId,
    title: 'A proof using the original result',
    references: [{ referenceId: 'source-reference', role: 'uses', sourceBlockId: 'proof-step' }],
    copiedFromTarget: false,
  });
  expect(found.find(({ documentId }) => documentId === copy.documentId)).toMatchObject({
    documentId: copy.documentId,
    revisionId: copy.revisionId,
    references: [],
    copiedFromTarget: true,
  });
  expect(JSON.stringify(found)).not.toContain(elsewhere.documentId);
  expect(JSON.stringify(found)).not.toContain('canonicalBytes');
  expect((await fixture.call('GET', query(targets.notebookId, target.revisionId))).value.items).toEqual([]);
  expect((await fixture.call('GET', query(sources.notebookId, revision.revisionId))).value.items).toMatchObject([
    { documentId: elsewhere.documentId },
  ]);
  expect((await fixture.call('GET', query(targets.notebookId, target.revisionId, after))).status).toBe(400);
  expect((await fixture.call('GET', query(sources.notebookId, revision.revisionId, after))).status).toBe(400);
  for (const persona of [{ other: true }, { anonymous: true }]) {
    const denied = await fixture.call('GET', href, undefined, persona);
    expect([401, 404]).toContain(denied.status);
    expect(JSON.stringify(denied.value)).not.toContain('A proof using the original result');
  }

  const live = `${address}/backlinks?scope=live&sourceNotebookId=${sources.notebookId}&limit=1`;
  const concealed = await fixture.call('GET', live, undefined, { other: true });
  expect(concealed.status).toBe(404);
  expect(JSON.stringify(concealed.value)).not.toContain('River survey');
  const livePage = await fixture.call('GET', live);
  expect(livePage.value).toMatchObject({
    target: { scope: 'live', documentId: target.documentId, revisionId: revision.revisionId, sha256: current.sha256 },
    next: expect.any(String),
  });
  const nextLive = `${live}&cursor=${encodeURIComponent(livePage.value.next)}`;
  const more = await fixture.call('GET', nextLive);
  expect(more.value.next).toBeNull();
  const uses = [...livePage.value.items, ...more.value.items];
  expect(uses.map((row) => row.documentId).sort()).toEqual([survey.documentId, secondSurvey.documentId].sort());
  for (const use of uses)
    expect(use).toMatchObject({
      title: 'River survey',
      copiedFromTarget: false,
      references: [{ referenceId: 'source-reference', role: 'uses', sourceBlockId: 'proof-step' }],
    });
  expect((await fixture.call('GET', `${address}/backlinks`)).status).toBe(400);
  expect((await fixture.call('GET', `${live}&revisionId=${revision.revisionId}`)).status).toBe(400);
  expect((await fixture.call('GET', `${live}&cursor=${encodeURIComponent(after)}`)).status).toBe(400);
  expect((await fixture.call('GET', query(sources.notebookId, revision.revisionId, livePage.value.next))).status).toBe(
    400,
  );

  const updated = await fixture.command(
    `/v1/knowledge/documents/${target.documentId}/revisions:revise`,
    { ...document('New sailing'), expectedHeadRevisionId: revision.revisionId },
    200,
  );
  expect((await fixture.call('GET', nextLive)).status).toBe(409);
  await fixture.command(
    `/v1/knowledge/documents/${survey.documentId}/revisions:revise`,
    { ...document('River survey'), references: [], expectedHeadRevisionId: survey.revisionId },
    200,
  );
  const refreshed = await fixture.call('GET', live);
  expect(refreshed.value).toMatchObject({
    target: { scope: 'live', revisionId: updated.revisionId },
    items: [{ documentId: secondSurvey.documentId }],
    next: null,
  });

  const sourceDocument = `/v1/accounts/${accountId}/knowledge/notebooks/${sources.notebookId}/documents/${citing.documentId}`;
  const lifecycle = await fixture.call('GET', `${sourceDocument}/lifecycle`);
  await fixture.command(
    `/v1/knowledge/documents/${citing.documentId}:trash`,
    {
      expectedGeneration: lifecycle.value.generation,
      expectedStructureRevisionId: lifecycle.value.structureRevisionId,
    },
    200,
  );
  const remaining = await fixture.call('GET', href);
  expect(remaining.status).toBe(200);
  expect(remaining.value.items).toMatchObject([{ documentId: copy.documentId, copiedFromTarget: true }]);
  expect(JSON.stringify(remaining.value)).not.toContain('A proof using the original result');
});
