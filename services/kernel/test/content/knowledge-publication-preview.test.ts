import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText, normalizeDocument } from '@rezics/document';
import { KNOWLEDGE_REFERENCE_DEFINITION, type KnowledgeReference } from '../../src/content/knowledge-portable.ts';
import { routeOf } from '../../src/route/route.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

setDefaultTimeout(180_000);
let fixture: Awaited<ReturnType<typeof postPublicationFixture>>;
beforeAll(async () => {
  fixture = await postPublicationFixture();
});
afterAll(async () => {
  await fixture?.close();
});

const privateFallback = 'Never public resolver fallback';
const changedFallback = 'Formerly public resolver fallback';
const privateMedia = 'https://private.example.test/image.png?token=draft-only';

function input(title: string) {
  return { title, body: fromPlainText(title), licence: 'MIT', language: 'en', subjectIds: [] };
}

function citationBody(references: readonly KnowledgeReference[]) {
  return normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'argument' },
          content: [
            { type: 'text', text: 'Draft analysis' },
            ...references.map((reference, index) => ({
              type: 'extensionInline' as const,
              attrs: {
                id: `citation-${reference.id}`,
                definition: KNOWLEDGE_REFERENCE_DEFINITION,
                version: '1',
                payload: { referenceId: reference.id },
                fallback: [changedFallback, privateFallback, 'Public Subject'][index]!,
              },
            })),
          ],
        },
        { type: 'image', attrs: { id: 'unmanaged-image', src: privateMedia } },
      ],
    },
  });
}

function publicationPath(documentId: string) {
  return `/v1/knowledge/documents/${documentId}/publication:select`;
}

function publicPath(documentId: string, revisionId?: string) {
  return `/v1/knowledge/documents/${documentId}${revisionId ? `?revisionId=${revisionId}` : ''}`;
}

function previewPath(sourceAddress: string, revisionId: string, expectedPublicationId?: string) {
  const query = new URLSearchParams({ expectedHeadRevisionId: revisionId, revisionId });
  if (expectedPublicationId) query.set('expectedPublicationId', expectedPublicationId);
  return `${sourceAddress}/publication-preview?${query}`;
}

async function publicationState(documentId: string, accountId: string) {
  const result = await fixture.pool.query(
    `SELECT document.current_publication_id, document.head_revision_id,
       (SELECT count(*)::int FROM content.knowledge_publication
        WHERE route=$1 AND document_id=$2) AS publications,
       (SELECT count(*)::int FROM content.knowledge_publication_selection
        WHERE route=$1 AND document_id=$2) AS selections,
       (SELECT count(*)::int FROM core.outbox
        WHERE subject=$2::text AND type='com.rezics.content.knowledge.publication.changed.v1') AS events,
       (SELECT count(*)::int FROM core.receipt
        WHERE principal_kind='account' AND principal_id=$3
          AND command_kind='content.knowledge.document.publication') AS receipts
     FROM content.knowledge_document AS document WHERE document.route=$1 AND document.document_id=$2`,
    [routeOf(documentId), documentId, accountId],
  );
  return result.rows[0];
}

test('an owner previews the anonymous projection without publishing and must review changed disclosure before selecting it', async () => {
  const { subject } = await fixture.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Publication preview evidence' },
  });
  const notebook = await fixture.command('/v1/knowledge/notebooks', {
    subjectId: subject.id,
    title: 'Private notebook',
  });
  const createPath = `/v1/knowledge/notebooks/${notebook.notebookId}/documents`;
  const create = (title: string, expectedStructureRevisionId: string) =>
    fixture.command(createPath, { ...input(title), expectedStructureRevisionId, parentPlacementId: null });
  const visible = await create('Initially public target', notebook.structureRevisionId);
  const hidden = await create('Never published target', visible.structureRevisionId);
  const accountId = fixture.author.actor.accountId;
  const privateAddress = (documentId: string) =>
    `/v1/accounts/${accountId}/knowledge/notebooks/${notebook.notebookId}/documents/${documentId}`;
  const targetPreview = await fixture.call('GET', previewPath(privateAddress(visible.documentId), visible.revisionId));
  expect(targetPreview.status).toBe(200);
  const targetPublication = await fixture.command(
    publicationPath(visible.documentId),
    {
      expectedHeadRevisionId: visible.revisionId,
      expectedPublicationId: null,
      revisionId: visible.revisionId,
      previewSha256: targetPreview.value.previewSha256,
    },
    200,
  );
  const target = await fixture.call('GET', publicPath(visible.documentId, visible.revisionId), undefined, {
    anonymous: true,
  });
  expect(target.status).toBe(200);

  const references: KnowledgeReference[] = [
    {
      id: 'changed',
      role: 'cites',
      sourceBlockId: 'argument',
      target: {
        kind: 'revision',
        documentId: visible.documentId,
        revisionId: visible.revisionId,
        sha256: target.value.document.sourceSha256,
      },
    },
    {
      id: 'private',
      role: 'cites',
      sourceBlockId: 'argument',
      target: { kind: 'document', documentId: hidden.documentId },
    },
    { id: 'stable', role: 'about', sourceBlockId: 'argument', target: { kind: 'subject', subjectId: subject.id } },
  ];
  const source = await fixture.command(createPath, {
    ...input('Draft analysis'),
    body: citationBody(references),
    references,
    expectedStructureRevisionId: hidden.structureRevisionId,
    parentPlacementId: null,
  });
  const sourceAddress = privateAddress(source.documentId);
  const address = previewPath(sourceAddress, source.revisionId);
  const selectPath = publicationPath(source.documentId);
  const selectInput = {
    expectedHeadRevisionId: source.revisionId,
    expectedPublicationId: null,
    revisionId: source.revisionId,
  };
  const stored = await fixture.call('GET', sourceAddress);
  expect(stored.status).toBe(200);
  expect(JSON.stringify(stored.value.document.references)).toContain(hidden.documentId);
  const before = await publicationState(source.documentId, accountId);
  expect(before).toMatchObject({
    current_publication_id: null,
    head_revision_id: source.revisionId,
    publications: 0,
    selections: 0,
    events: 0,
  });

  // The owner sees the public projection. Other readers cannot use the preview address.
  const preview = await fixture.system.kernel.handle(
    new Request(`https://content.test${address}`, {
      headers: { authorization: `Bearer ${fixture.author.bearer}` },
    }),
  );
  expect(preview.status).toBe(200);
  expect(preview.headers.get('cache-control')).toBe('private, no-store');
  const first = await preview.json();
  expect(first).toMatchObject({
    expectedHeadRevisionId: source.revisionId,
    expectedPublicationId: null,
    previewSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    document: {
      documentId: source.documentId,
      revisionId: source.revisionId,
      subjectId: subject.id,
      sourceSha256: stored.value.document.sha256,
      references: [references[0], { ...references[1], target: null }, references[2]],
    },
  });
  expect(first.document).not.toHaveProperty('publicationId');
  expect(first.document).not.toHaveProperty('publishedAt');
  expect(first.document).not.toHaveProperty('authorId');
  expect(first.document).not.toHaveProperty('notebookId');
  const firstBody = Buffer.from(first.document.canonicalBytes, 'base64').toString('utf8');
  expect(firstBody).toContain(changedFallback);
  expect(firstBody).toContain('Unavailable reference');
  expect(firstBody).not.toContain(privateFallback);
  expect(firstBody).toContain('Unavailable media');
  expect(firstBody).not.toContain(privateMedia);
  expect(JSON.stringify(first)).not.toContain(hidden.documentId);

  const deniedActors: readonly { anonymous?: boolean; other?: boolean }[] = [{ anonymous: true }, { other: true }];
  for (const actor of deniedActors) {
    const denied = await fixture.call('GET', address, undefined, actor);
    expect([401, 403, 404]).toContain(denied.status);
    expect(denied.value).not.toHaveProperty('document');
  }
  expect((await fixture.call('GET', publicPath(source.documentId), undefined, { anonymous: true })).status).toBe(404);
  expect((await fixture.call('POST', selectPath, selectInput)).status).toBe(400);
  expect(await publicationState(source.documentId, accountId)).toEqual(before);

  // Withdrawing only the cited revision changes disclosure without modifying the source head.
  await fixture.command(
    publicationPath(visible.documentId),
    {
      expectedHeadRevisionId: visible.revisionId,
      expectedPublicationId: targetPublication.publicationId,
      revisionId: null,
    },
    200,
  );
  const beforeStale = await publicationState(source.documentId, accountId);
  const stale = await fixture.call('POST', selectPath, { ...selectInput, previewSha256: first.previewSha256 });
  expect(stale.status).toBe(412);
  expect(await publicationState(source.documentId, accountId)).toEqual(beforeStale);

  const refreshed = await fixture.call('GET', address);
  expect(refreshed.status).toBe(200);
  expect(refreshed.value.previewSha256).not.toBe(first.previewSha256);
  expect(refreshed.value.document.references).toEqual([
    { ...references[0], target: null },
    { ...references[1], target: null },
    references[2],
  ]);
  expect(JSON.stringify(refreshed.value)).not.toContain(visible.documentId);
  expect(Buffer.from(refreshed.value.document.canonicalBytes, 'base64').toString('utf8')).not.toContain(
    changedFallback,
  );

  const key = crypto.randomUUID();
  const reviewed = { ...selectInput, previewSha256: refreshed.value.previewSha256 };
  const published = await fixture.call('POST', selectPath, reviewed, { key });
  expect(published.status).toBe(200);
  const publicRead = await fixture.call('GET', publicPath(source.documentId), undefined, { anonymous: true });
  expect(publicRead.status).toBe(200);
  expect(publicRead.value.document).toEqual({
    ...refreshed.value.document,
    publicationId: published.value.publicationId,
    publishedAt: expect.any(String),
    authorId: null,
  });

  const successor = await fixture.command(
    `/v1/knowledge/documents/${source.documentId}/revisions:revise`,
    { ...input('Corrected analysis'), expectedHeadRevisionId: source.revisionId },
    200,
  );
  expect((await fixture.call('GET', address)).status).toBe(412);
  const successorPreview = await fixture.call(
    'GET',
    previewPath(sourceAddress, successor.revisionId, published.value.publicationId),
  );
  expect(successorPreview.status).toBe(200);
  const newer = await fixture.command(
    selectPath,
    {
      expectedHeadRevisionId: successor.revisionId,
      expectedPublicationId: published.value.publicationId,
      revisionId: successor.revisionId,
      previewSha256: successorPreview.value.previewSha256,
    },
    200,
  );
  const replayed = await fixture.call('POST', selectPath, reviewed, { key });
  expect(replayed).toEqual(published);
  const live = await fixture.call('GET', publicPath(source.documentId), undefined, { anonymous: true });
  expect(live.value.document.publicationId).toBe(newer.publicationId);
});

test('a Knowledge citation discloses only an exact released turn and loses its public fallback on withdrawal', async () => {
  const accountId = fixture.author.actor.accountId;
  const base = `/v1/accounts/${accountId}/conversations`;
  const draft = await fixture.command(
    base,
    {
      conversation: {
        version: 'rezics-conversation-v1',
        title: 'Private exchange',
        participants: [{ id: 'bot', kind: 'agent', displayName: 'Responder' }],
        messages: [
          { id: 'answer', participantId: 'bot', body: fromPlainText('Conversation text stays with its publication') },
        ],
      },
    },
    200,
  );
  const path = `${base}/${draft.id}`;
  const review = {
    expectedRevisionId: draft.revisionId,
    selection: { title: 'Shared exchange', anonymous: true, edited: false, messageIds: ['answer'] },
  };
  const preview = await fixture.command(path + '/preview', review, 200);
  const release = await fixture.command(
    path + '/publish',
    {
      ...review,
      previewSha256: preview.previewSha256,
      expectedPublicationId: null,
      permissionConfirmed: true,
    },
    200,
  );

  const { subject } = await fixture.command('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Conversation evidence' },
  });
  const notebook = await fixture.command('/v1/knowledge/notebooks', { subjectId: subject.id, title: 'Sources' });
  const target = {
    kind: 'conversation' as const,
    conversationId: release.publicId,
    revisionId: release.publicationId,
    messageId: 'm1',
  };
  const references: KnowledgeReference[] = [
    { id: 'turn', role: 'cites', target },
    { id: 'private', role: 'cites', target: { ...target, messageId: 'answer' } },
    { id: 'wrong', role: 'uses', target: { ...target, revisionId: crypto.randomUUID() } },
  ];
  const source = await fixture.command(`/v1/knowledge/notebooks/${notebook.notebookId}/documents`, {
    ...input('Analysis'),
    body: citationBody(references),
    references,
    expectedStructureRevisionId: notebook.structureRevisionId,
    parentPlacementId: null,
  });
  const own = `/v1/accounts/${accountId}/knowledge/notebooks/${notebook.notebookId}/documents/${source.documentId}`;
  const projection = await fixture.call('GET', previewPath(own, source.revisionId));
  expect(projection.status).toBe(200);
  const disclosed = [references[0], { ...references[1], target: null }, { ...references[2], target: null }];
  expect(projection.value.document.references).toEqual(disclosed);
  await fixture.command(
    publicationPath(source.documentId),
    {
      expectedHeadRevisionId: source.revisionId,
      expectedPublicationId: null,
      revisionId: source.revisionId,
      previewSha256: projection.value.previewSha256,
    },
    200,
  );

  const read = () =>
    fixture.call('GET', publicPath(source.documentId, source.revisionId), undefined, { anonymous: true });
  const live = await read();
  expect(live.status).toBe(200);
  expect(live.value.document.references).toEqual(disclosed);
  const body = Buffer.from(live.value.document.canonicalBytes, 'base64').toString('utf8');
  expect(body).toContain(changedFallback);
  expect(body).not.toContain(privateFallback);
  expect(body).not.toContain('Conversation text stays with its publication');

  await fixture.command(path + '/withdraw', { expectedPublicationId: release.publicationId }, 200);
  const withdrawn = await read();
  expect(withdrawn.status).toBe(200);
  expect(withdrawn.value.document.references).toEqual(references.map((item) => ({ ...item, target: null })));
  expect(JSON.stringify(withdrawn.value)).not.toContain(release.publicId);
  expect(Buffer.from(withdrawn.value.document.canonicalBytes, 'base64').toString('utf8')).not.toContain(
    changedFallback,
  );
  expect((await fixture.call('GET', own)).value.document.references).toEqual(references);
});
