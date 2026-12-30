import { expect, mock, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createKernelClient } from '@rezics/client';
import { fromPlainText, serializeDocument } from '@rezics/document';
import * as start from '../.storybook/react-start';
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { admitKnowledgePrivateHead, createKnowledgePrivateDocument, reviseKnowledgePrivateDocument } =
  await import('../src/knowledge/private-document');
const { admitKnowledgePublicResponse } = await import('../src/knowledge/public-read');
const { inspectKnowledgeReference } = await import('../src/knowledge/reference-read');
const { admitReferenceManifest, appendReferenceComponent, referenceIssues, repairReference, writeReference } =
  await import('../src/knowledge/reference-model');
const accountId = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
const documentId = '0192f3a0-6c1e-7b2a-9d4e-000000000011';
const revisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000012';
const otherRevision = '0192f3a0-6c1e-7b2a-9d4e-000000000013';
const authorization = 'Bearer exact-writer';
const address = { accountId, notebookId, documentId };
const request = { documentId, revisionId, locale: 'en' };
function problem() {
  const body = fromPlainText('Problem citing an exact theorem and definition.', 'blocks');
  const sourceBlockId = body.doc.content![0]!.attrs!.id as string;
  let draft = writeReference(
    { body, references: [] },
    {
      id: 'theorem',
      role: 'uses',
      sourceBlockId,
      target: { kind: 'revision', documentId, revisionId, sha256: 'a'.repeat(64), blockId: 'statement' },
    },
    'Theorem',
  );
  draft = writeReference(
    draft,
    {
      id: 'definition',
      role: 'cites',
      target: { kind: 'revision', documentId, revisionId: otherRevision, sha256: 'b'.repeat(64) },
    },
    'Definition',
  );
  return draft;
}
function dto(draft = problem()) {
  const source = serializeDocument(draft.body);
  return {
    document: {
      ...address,
      revisionId,
      publicationId: notebookId,
      title: 'Problem',
      language: 'en',
      licence: 'CC-BY-4.0',
      subjectIds: [notebookId],
      canonicalBytes: Buffer.from(source).toString('base64'),
      sha256: createHash('sha256').update(source).digest('hex'),
      sourceSha256: createHash('sha256').update(source).digest('hex'),
      projectionSha256: 'c'.repeat(64),
      references: draft.references,
      provenance: null,
      subjectId: notebookId,
      publishedAt: '2026-11-13T12:00:00.000Z',
      authorId: null,
    },
  };
}
function clientFor(handle: (request: Request) => Response | Promise<Response>) {
  const calls: Request[] = [];
  return {
    calls,
    client: createKernelClient('https://kernel.test', {
      fetch: (async (input, init) => {
        const req = new Request(input, init);
        calls.push(req);
        return handle(req);
      }) as typeof fetch,
    }),
  };
}
test('exact theorem and definition manifest survives native create, reopen, revise and public projection', async () => {
  const draft = problem();
  const native = dto(draft);
  const bodies: unknown[] = [];
  const { client } = clientFor(async (req) => {
    bodies.push(await req.json());
    return Response.json(
      { documentId, notebookId, revisionId, placementId: notebookId, structureRevisionId: revisionId },
      { status: req.url.includes('revisions') ? 200 : 201 },
    );
  });
  await createKnowledgePrivateDocument(client, {
    ...draft,
    notebookId,
    structureRevisionId: revisionId,
    parentPlacementId: null,
    subjectId: notebookId,
    title: 'Problem',
    language: 'en',
    licence: 'CC-BY-4.0',
    authorization,
    idempotencyKey: documentId,
  });
  const reopened = await admitKnowledgePrivateHead(200, native, address);
  expect(reopened.state).toBe('ready');
  if (reopened.state !== 'ready') return;
  expect(reopened.head.references).toEqual(draft.references);
  expect(reopened.head.source).toBe(serializeDocument(draft.body));
  await reviseKnowledgePrivateDocument(client, {
    ...reopened.head,
    expectedHeadRevisionId: revisionId,
    authorization,
    idempotencyKey: otherRevision,
  });
  expect(bodies.map((body) => (body as { references: unknown }).references)).toEqual([
    draft.references,
    draft.references,
  ]);
  const published = admitKnowledgePublicResponse(200, native, request);
  expect(published.state).toBe('ready');
  if (published.state === 'ready') expect(published.document.references).toEqual(draft.references);
  const hidden = dto({ ...draft, references: draft.references.map((item) => ({ ...item, target: null })) });
  const disclosed = admitKnowledgePublicResponse(200, hidden, request);
  expect(disclosed.state).toBe('ready');
  if (disclosed.state === 'ready')
    expect(disclosed.document.references!.every((item) => item.target === null)).toBe(true);
});
test('copied source blocks remain stable; orphan, duplicate and missing-source repairs are deliberate', () => {
  const original = problem();
  const first = original.references[0]!;
  const edited = writeReference(original, { ...first, role: 'explains' }, 'An authored label, not fetched metadata');
  expect(edited.body.doc.content![0]).toEqual(original.body.doc.content![0]);
  expect(edited.references[0]!.id).toBe(first.id);
  expect(edited.references[0]!.target).toEqual(first.target);
  const orphan = {
    ...edited,
    body: { ...edited.body, doc: { ...edited.body.doc, content: edited.body.doc.content!.slice(0, 1) } },
  };
  expect(referenceIssues(orphan).map((issue) => issue.kind)).toEqual(['orphan', 'orphan']);
  let repaired = orphan;
  for (const issue of referenceIssues(orphan)) repaired = repairReference(repaired, issue);
  expect(admitReferenceManifest(repaired.body, repaired.references)).toEqual(edited.references);
  const duplicate = { ...edited, body: appendReferenceComponent(edited.body, first.id, 'Repeated') };
  const duplicateIssue = referenceIssues(duplicate)[0]!;
  expect(duplicateIssue.kind).toBe('duplicate');
  expect(referenceIssues(repairReference(duplicate, duplicateIssue))).toEqual([]);
  const missing = { ...edited, references: [{ ...first, sourceBlockId: 'removed-source' }, edited.references[1]!] };
  expect(referenceIssues(missing)[0]!.kind).toBe('source');
  expect(repairReference(missing, referenceIssues(missing)[0]!).references[0]!.target).toEqual(first.target);
});
test('HTTP boundary refuses oversized, malformed or mismatched manifests without losing a compatible draft', async () => {
  const draft = problem();
  expect(
    admitReferenceManifest(
      draft.body,
      Array.from({ length: 65 }, (_, i) => ({ ...draft.references[0], id: String(i) })),
    ),
  ).toBeNull();
  for (const references of [
    [...draft.references, draft.references[0]],
    [{ ...draft.references[0], role: 'proves' }],
    [{ ...draft.references[0], target: { kind: 'revision', documentId, revisionId, sha256: 'wrong' } }],
    [],
  ]) {
    expect(
      (await admitKnowledgePrivateHead(200, { document: { ...dto(draft).document, references } }, address)).state,
    ).toBe('unavailable');
    expect(admitKnowledgePublicResponse(200, { document: { ...dto(draft).document, references } }, request).state).toBe(
      'unavailable',
    );
  }
  expect(admitReferenceManifest(draft.body, draft.references)).toEqual(draft.references);
});
test('selected exact inspection sends one native query and never falls back on digest, revision, block or availability failure', async () => {
  const native = dto({ body: fromPlainText('Original theorem assumptions.', 'blocks'), references: [] });
  const target = { kind: 'revision' as const, documentId, revisionId, sha256: native.document.sourceSha256 };
  let response = native;
  const { calls, client } = clientFor(() => Response.json(response));
  expect((await inspectKnowledgeReference(client, { target, locale: 'en', notebookId: null })).state).toBe('ready');
  expect(calls).toHaveLength(1);
  expect(new URL(calls[0]!.url).searchParams.get('revisionId')).toBe(revisionId);
  expect(calls[0]!.headers.get('authorization')).toBeNull();
  for (const exact of [
    { ...target, sha256: 'f'.repeat(64) },
    { ...target, blockId: 'missing-block' },
  ])
    expect((await inspectKnowledgeReference(client, { target: exact, locale: 'en', notebookId: null })).state).toBe(
      'unavailable',
    );
  response = { document: { ...native.document, revisionId: otherRevision } };
  expect((await inspectKnowledgeReference(client, { target, locale: 'en', notebookId: null })).state).toBe(
    'unavailable',
  );
  response = native;
  expect(
    (await inspectKnowledgeReference(client, { target, locale: 'en', notebookId }, { accountId, authorization })).state,
  ).toBe('ready');
  expect(calls).toHaveLength(5);
  expect(calls[4]!.headers.get('authorization')).toBe(authorization);
  expect(new URL(calls[4]!.url).pathname).toContain(`/accounts/${accountId}/knowledge/notebooks/${notebookId}/`);
  const unavailable = clientFor(() => new Response(null, { status: 404 }));
  expect((await inspectKnowledgeReference(unavailable.client, { target, locale: 'en', notebookId: null })).state).toBe(
    'not-found',
  );
  expect(unavailable.calls).toHaveLength(1);
});

test('public exact citation compares immutable source digest while showing only independently verified projected text', async () => {
  const body = structuredClone(fromPlainText('Disclosed theorem assumptions.\nSeparate commentary.', 'blocks'));
  const passage = body.doc.content![0]!;
  passage.content!.push({ type: 'text', text: 'Unrevealed answer', marks: [{ type: 'spoiler' }] });
  const projected = dto({ body, references: [] });
  const sourceSha256 = createHash('sha256')
    .update(serializeDocument(fromPlainText('Original private theorem notes.', 'blocks')))
    .digest('hex');
  projected.document.sourceSha256 = sourceSha256;
  const native = clientFor(() => Response.json(projected));
  const target = { kind: 'revision' as const, documentId, revisionId, sha256: sourceSha256 };
  const read = await inspectKnowledgeReference(native.client, { target, locale: 'en', notebookId: null });
  expect(read.state).toBe('ready');
  if (read.state !== 'ready') throw new Error('Expected an exact published projection');
  const { citationSource, inspectPastedReference, replacementLink } = await import('../src/knowledge/reference-paste');
  const { knowledgeExactHref, knowledgeLiveHref } = await import('../src/knowledge/public-read');
  const publicationId = projected.document.publicationId;
  const link = knowledgeExactHref('en', documentId, revisionId, { sha256: sourceSha256, publicationId });
  expect(citationSource(link)).toBe(link);
  const origin = 'https://site.test';
  const main = 'https://main.test';
  const live = knowledgeLiveHref('en', documentId);
  const privateLink = '/en/knowledge/notebooks/' + notebookId + '/documents/' + documentId;
  expect(replacementLink(link, origin)).toEqual({ target, notebookId: null, publicationId });
  expect(replacementLink(main + link, origin, main)).toEqual({ target, notebookId: null, publicationId });
  expect(replacementLink(main + privateLink, origin, main)).toBeNull();
  expect(replacementLink(origin + privateLink, origin, main)).toMatchObject({
    target: { kind: 'document', documentId },
    notebookId,
  });
  expect(replacementLink(live, origin)).toMatchObject({ target: { kind: 'document', documentId }, notebookId: null });
  expect(replacementLink('https://elsewhere.test' + privateLink, origin)).toBeNull();
  expect(replacementLink(live + '?revisionId=' + revisionId, origin)).toBeNull();
  for (const invalid of [link, privateLink, 'https://elsewhere.test' + live]) {
    expect(
      await inspectPastedReference(
        invalid,
        origin,
        'en',
        async () => {
          throw new Error('A live link cannot silently replace a pinned or private citation');
        },
        'document',
      ),
    ).toEqual({ state: 'invalid' });
  }
  expect(citationSource(link + '&notebookId=' + notebookId)).toBeUndefined();
  expect(citationSource(knowledgeExactHref('en', documentId, revisionId))).toBeUndefined();
  const check = (href: string) =>
    inspectPastedReference(href, 'https://site.test', 'en', (input) => inspectKnowledgeReference(native.client, input));
  expect(await check(link)).toEqual({ state: 'ready', target, title: projected.document.title });
  const blockId = passage.attrs!.id as string;
  const cited = knowledgeExactHref('en', documentId, revisionId, { sha256: sourceSha256, publicationId, blockId });
  expect(await check(cited)).toEqual({
    state: 'ready',
    target: { ...target, blockId },
    title: projected.document.title,
    excerpt: 'Disclosed theorem assumptions.',
  });
  expect(await check(cited.replace(publicationId, otherRevision))).toEqual({ state: 'unavailable' });
  expect(read.sha256).toBe(sourceSha256);
  expect(JSON.stringify(read.body)).toContain('Disclosed theorem assumptions.');
  expect(JSON.stringify(read.body)).not.toContain('Original private theorem notes.');
  expect(
    (
      await inspectKnowledgeReference(native.client, {
        target: { ...target, sha256: projected.document.sha256 },
        locale: 'en',
        notebookId: null,
      })
    ).state,
  ).toBe('unavailable');
});

test('a conversation link admits one exact released message without a private or newer revision fallback', async () => {
  const { inspectPastedReference } = await import('../src/knowledge/reference-paste');
  const target = {
    kind: 'conversation' as const,
    conversationId: crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
    messageId: 'm2',
  };
  const response = {
    id: target.conversationId,
    revisionId: target.revisionId,
    anonymous: true,
    edited: false,
    excerpt: true,
    conversation: {
      version: 'rezics-conversation-v1',
      title: 'Discussion',
      participants: [{ id: 'p1', kind: 'agent', displayName: 'Agent 1' }],
      messages: [
        { id: 'm1', participantId: 'p1', body: fromPlainText('Other turn') },
        { id: 'm2', participantId: 'p1', body: fromPlainText('Cited turn') },
      ],
    },
  };
  const { client, calls } = clientFor(() => Response.json(response));
  const inspect = (q: Parameters<typeof inspectKnowledgeReference>[1]) =>
    inspectKnowledgeReference(client, q, { accountId, authorization });
  const origin = 'https://reader.test';
  const link = `/en/conversations/${target.conversationId}?revisionId=${target.revisionId}#message-m2`;
  const check = (address: string) => inspectPastedReference(address, origin, 'en', inspect, 'conversation');
  for (const invalid of [
    'https://elsewhere.test' + link,
    link.replace(target.conversationId, documentId),
    link + '?block=b1',
    link.replace('/en/', '/en/../en/'),
    link.split('#')[0]!,
  ]) {
    expect((await check(invalid)).state).toBe('invalid');
  }
  expect((await inspect({ target, locale: 'en', notebookId })).state).toBe('unavailable');
  expect(calls).toHaveLength(0);

  const result = await check(origin + link);
  expect(result).toMatchObject({
    state: 'ready',
    target,
    turn: { state: 'turn', speaker: 'Agent 1', title: 'Discussion' },
  });
  expect(JSON.stringify(result)).toContain('Cited turn');
  expect(JSON.stringify(result)).not.toContain('Other turn');
  expect(calls).toHaveLength(1);
  const requested = new URL(calls[0]!.url);
  expect(requested.pathname).toBe('/v1/conversations/' + target.conversationId);
  expect(requested.searchParams.get('revisionId')).toBe(target.revisionId);
  expect(calls[0]!.headers.has('authorization')).toBe(false);
  expect((await check(link.replace('message-m2', 'message-m3'))).state).toBe('unavailable');
  response.revisionId = crypto.randomUUID();
  expect((await check(link)).state).toBe('unavailable');
  expect(calls).toHaveLength(3);
});

test('a translator citation checks the original Global assertion and never follows a lookalike', async () => {
  const { factCitation, parseFactCitation } = await import('../src/knowledge/fact-citation');
  const { citationSource } = await import('../src/knowledge/reference-paste');
  const { PAGE_GLOBAL_CONTEXT: context } = await import('@rezics/composition');
  const property = 'schema:translator';
  const release = 'sha256:' + 'a'.repeat(64);
  const revision = 3;
  const target = { kind: 'fact', subjectId: documentId, property, statementId: revisionId, revision, release } as const;
  const handoff = factCitation(target);
  expect(parseFactCitation(citationSource(handoff, documentId))).toEqual(target);
  expect(citationSource(handoff, notebookId)).toBeUndefined();
  expect(citationSource(handoff + '/Mara', documentId)).toBeUndefined();

  const credit = {
    id: revisionId,
    rank: 'normal',
    rezics: { revision, release },
    property: { id: property, data_type: 'wikibase-item' },
    value: { type: 'value', content: accountId },
    qualifiers: [],
    references: [
      {
        parts: [
          {
            property: { id: 'schema:url', data_type: 'url' },
            value: { type: 'value', content: 'https://publisher.example/credits' },
          },
        ],
      },
    ],
  };
  const edition = {
    id: documentId,
    context,
    labels: { en: 'English hardback' },
    type: 'bf:Instance',
    revision: 87,
    release,
    statements: { [property]: [credit] },
    sourceRecords: [],
  };
  const related = {
    [accountId]: { labels: { en: 'Mara Chen' } },
    [property]: { labels: { en: 'Translator' } },
    [notebookId]: { labels: { en: 'An unrelated contributor' } },
  };
  const proposal = {
    kind: 'candidate',
    candidate: credit.id,
    property,
    context,
    reading: { decision: null, selected: false, rank: null },
  };
  let detail: unknown = proposal;
  const { client, calls } = clientFor((request) => {
    const path = new URL(request.url).pathname;
    if (path === '/v1/subjects/' + documentId) return Response.json({ subject: edition, related, account: null });
    if (path === '/v1/subjects/' + documentId + '/revisions/3' && detail)
      return Response.json({ subject: documentId, revision: { revision, release, kind: 'propose' }, change: detail });
    return new Response(null, { status: 404 });
  });
  const inspect = () =>
    inspectKnowledgeReference(client, { target, locale: 'en', notebookId: null }, { accountId, authorization });
  const current = await inspect();
  expect(current).toMatchObject({
    state: 'fact',
    target,
    field: 'Translator',
    title: 'English hardback',
    fact: { statement: credit.id, snak: { value: credit.value } },
    related: { [accountId]: related[accountId] },
  });
  expect(JSON.stringify(current)).toContain('https://publisher.example/credits');
  expect(JSON.stringify(current)).not.toContain('An unrelated contributor');

  // Reusing a statement ID with different provenance is ambiguous. Do not look up another proposal.
  edition.statements[property] = [{ ...credit, rezics: { revision, release: 'sha256:' + 'b'.repeat(64) } }];
  expect(await inspect()).toEqual({ state: 'unavailable' });
  expect(calls).toHaveLength(2);
  edition.statements[property] = [{ ...credit, id: otherRevision }];
  expect(await inspect()).toEqual({ state: 'changed', target });
  // A still-selected statement can be outside the bounded Subject preview.
  detail = { ...proposal, reading: { decision: null, selected: true, rank: 'normal' } };
  expect(await inspect()).toEqual({ state: 'unavailable' });
  detail = { kind: 'record' };
  expect(await inspect()).toEqual({ state: 'unavailable' });
  detail = null;
  expect(await inspect()).toEqual({ state: 'unavailable' });
  edition.statements[property] = [credit];
  expect(await inspect()).toEqual(current);
  for (const call of calls) {
    expect(call.headers.has('authorization')).toBe(false);
    expect(call.cache).toBe('no-store');
    expect(call.redirect).toBe('manual');
  }
});
