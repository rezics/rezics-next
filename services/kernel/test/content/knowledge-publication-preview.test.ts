import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText, normalizeDocument } from '@rezics/document';
import { KNOWLEDGE_REFERENCE_DEFINITION, type KnowledgeReference } from '../../src/content/knowledge-portable.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT, GLOBAL_CONTEXT_RESOURCE } from '../../src/semantic/contract/global-context.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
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

function citationBody(references: readonly KnowledgeReference[], claim = 'Draft analysis') {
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
            { type: 'text', text: claim },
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
    projectionSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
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

test('an edition citation keeps its exact assertion across an equal replacement and conceals it on withdrawal', async () => {
  const { system, command, call } = fixture;
  const account = fixture.author.actor.accountId;
  await grantAccountActions(system.kernel, nativeOperator(system), GLOBAL_CONTEXT_RESOURCE, account, [
    'statement:propose',
    'context:accept',
    'context:adopt',
    'moderation:hide',
  ]);
  const { subject: translator } = await command('/v1/subjects', { type: 'schema:Person', labels: { en: 'Mara Chen' } });
  const { subject: edition } = await command('/v1/subjects', {
    type: 'bf:Instance',
    labels: { en: 'The Atlas of Borrowed Days — English hardback' },
  });
  const property = 'schema:translator';
  const editionPath = `/v1/subjects/${edition.id}`;
  const snak = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
  const evidence = 'https://publisher.example/atlas/credits';
  const statement = { ...snak(property, translator.id), references: [{ parts: [snak('schema:url', evidence)] }] };
  const links = linkProjection(fixture.pool);
  async function readEdition() {
    const partition = partitionOf(routeOf(edition.id)!);
    for (let step = 0; step < 20; step++) {
      const batch = await links.run(partition);
      if (batch.status !== 'read' || batch.envelopes) continue;
      const result = await call('GET', editionPath, undefined, { anonymous: true });
      expect(result.status).toBe(200);
      return result.value.subject.statements[property][0];
    }
    throw new Error('The edition link projection did not catch up');
  }
  async function selectCredit(expected_head: number | null) {
    const { candidate } = await command(editionPath + '/candidates', { statement });
    await command(
      `${editionPath}/candidates/${candidate}:accept`,
      { context: GLOBAL_CONTEXT, expected_head: null },
      200,
    );
    await command(
      editionPath + ':adopt',
      {
        context: GLOBAL_CONTEXT,
        property,
        target: translator.id,
        mode: 'replace',
        selection: [{ candidate, rank: 'normal' }],
        expected_head,
      },
      200,
    );
    const selected = await readEdition();
    expect(selected).toMatchObject({ id: candidate, value: { content: translator.id } });
    return selected;
  }

  const credit = await selectCredit(null);
  const target = {
    kind: 'fact' as const,
    subjectId: edition.id,
    property,
    statementId: credit.id,
    revision: credit.rezics.revision,
    release: credit.rezics.release,
  };
  const references: KnowledgeReference[] = [
    { id: 'credit', role: 'cites', sourceBlockId: 'argument', target },
    { id: 'wrong-revision', role: 'cites', target: { ...target, revision: target.revision + 1 } },
  ];
  const notebook = await command('/v1/knowledge/notebooks', { subjectId: edition.id, title: 'Private research' });
  const create = `/v1/knowledge/notebooks/${notebook.notebookId}/documents`;
  const parent = await command(create, {
    ...input('Private correspondence'),
    expectedStructureRevisionId: notebook.structureRevisionId,
    parentPlacementId: null,
  });
  const claim = 'The translation predates the paperback.';
  const analysis = await command(create, {
    ...input('Comparing two editions'),
    body: citationBody(references, claim),
    references,
    expectedStructureRevisionId: parent.structureRevisionId,
    parentPlacementId: parent.placementId,
  });
  const own = `/v1/accounts/${account}/knowledge/notebooks/${notebook.notebookId}/documents/${analysis.documentId}`;
  const published = publicPath(analysis.documentId, analysis.revisionId);
  const read = () => call('GET', published, undefined, { other: true });
  expect((await read()).status).toBe(404);
  expect((await call('GET', own, undefined, { other: true })).status).toBe(404);
  const preview = await call('GET', previewPath(own, analysis.revisionId));
  expect(preview.status).toBe(200);
  const { publicationId } = await command(
    publicationPath(analysis.documentId),
    {
      expectedHeadRevisionId: analysis.revisionId,
      expectedPublicationId: null,
      revisionId: analysis.revisionId,
      previewSha256: preview.value.previewSha256,
    },
    200,
  );
  const live = await read();
  const cited = live.value.document.references[0].target;
  expect(cited).toEqual(target);
  const publicEdition = await call('GET', '/v1/subjects/' + cited.subjectId, undefined, { other: true });
  expect(publicEdition.value.subject.statements[cited.property]).toContainEqual(credit);
  expect(publicEdition.value.related[translator.id].labels.en).toBe('Mara Chen');
  expect((await call('GET', publicPath(parent.documentId), undefined, { anonymous: true })).status).toBe(404);

  // The public credit and citation parts look identical. Only the proposal identity has changed.
  const replacement = await selectCredit(1);
  expect(replacement.id).not.toBe(credit.id);
  expect(replacement.references).toEqual(credit.references);
  const changed = await read();
  await command(`${editionPath}/candidates/${credit.id}:hide`, { reason: 'Withdraw the earlier credit' }, 200);
  expect((await readEdition()).id).toBe(replacement.id);
  const refreshed = await call('GET', previewPath(own, analysis.revisionId, publicationId));
  const withdrawn = await call('GET', published, undefined, { anonymous: true });
  expect(withdrawn.value.document.sourceSha256).toBe(live.value.document.sourceSha256);
  expect((await call('GET', own)).value.document.references).toEqual(references);

  const exported = await call(
    'GET',
    `${publicPath(analysis.documentId)}/export?revisionId=${analysis.revisionId}`,
    undefined,
    {
      anonymous: true,
    },
  );
  const destination = await command('/v1/knowledge/notebooks', { subjectId: edition.id, title: 'Copies' });
  const copy = await command(`/v1/knowledge/notebooks/${destination.notebookId}/documents:copy`, {
    source: { representation: 'public', documentId: analysis.documentId, revisionId: analysis.revisionId },
    expectedStructureRevisionId: destination.structureRevisionId,
    parentPlacementId: null,
  });
  const copied = await call(
    'GET',
    `/v1/accounts/${account}/knowledge/notebooks/${destination.notebookId}/documents/${copy.documentId}`,
  );
  for (const [result, hidden] of [
    [preview, false],
    [live, false],
    [changed, false],
    [refreshed, true],
    [withdrawn, true],
    [exported, true],
    [copied, true],
  ] as const) {
    expect(result.status).toBe(200);
    const document = result.value.document ?? result.value;
    expect(document.references.map((reference: KnowledgeReference) => reference.target)).toEqual([
      hidden ? null : target,
      null,
    ]);
    const snapshot = document.snapshot ?? JSON.parse(Buffer.from(document.canonicalBytes, 'base64').toString('utf8'));
    expect(snapshot.doc.content[0].content).toMatchObject([
      { text: claim },
      { attrs: { fallback: hidden ? 'Unavailable reference' : 'Catalogue fact' } },
      { attrs: { fallback: 'Unavailable reference' } },
    ]);
    const bytes = JSON.stringify([result.value, snapshot]);
    for (const secret of [
      changedFallback,
      privateFallback,
      'Private correspondence',
      'Mara Chen',
      translator.id,
      evidence,
      parent.documentId,
      parent.placementId,
      notebook.notebookId,
      replacement.id,
    ])
      expect(bytes).not.toContain(secret);
    if (hidden) expect(bytes).not.toContain(credit.id);
  }
});
