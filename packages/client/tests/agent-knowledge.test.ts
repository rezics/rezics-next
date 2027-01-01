import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { catalogueBytes } from '@rezics/definitions/catalogue';
import { fromPlainText, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';
import { AgentError, rezicsAgent } from '../src/agent/index.ts';
import { json } from './recording-client.ts';
import { agentToken } from './agent-token.ts';

const origin = 'https://kernel.test';
const accountId = Bun.randomUUIDv7();
const notebookId = Bun.randomUUIDv7();
const documentId = Bun.randomUUIDv7();
const revisionId = Bun.randomUUIDv7();
const publicationId = Bun.randomUUIDv7();
const content = {
  title: 'How far is the wall?',
  markdown: '## Distance\n\nUse half the **round trip**.',
  licence: 'CC-BY-4.0',
  subjectIds: [Bun.randomUUIDv7()],
  citations: [
    {
      id: 'echo',
      label: 'Second answer',
      role: 'cites',
      target: {
        kind: 'conversation',
        conversationId: crypto.randomUUID(),
        revisionId: crypto.randomUUID(),
        messageId: 'm2',
      },
    },
  ],
};
const select = { documentId, revisionId, expectedHeadRevisionId: revisionId, expectedPublicationId: null };

test('an anonymous reader follows preparation and opens only the discovered publication and source digest', async () => {
  const subjectId = content.subjectIds[0]!;
  const selection = { documentId, revisionId, publicationId, sha256: 'b'.repeat(64) };
  const summary = {
    ...selection,
    subjectId,
    title: content.title,
    language: null,
    licence: content.licence,
    publishedAt: '2026-01-01T00:00:00.000Z',
  };
  const wire = Buffer.from(serializeDocument(fromPlainText('Disclosed wording')));
  const selected = {
    ...summary,
    subjectIds: [subjectId],
    authorId: null,
    provenance: null,
    references: [],
    sourceSha256: selection.sha256,
    sha256: createHash('sha256').update(wire).digest('hex'),
    projectionSha256: 'd'.repeat(64),
    canonicalBytes: wire.toString('base64'),
  };
  const next = 'opaque_cursor-1';
  const requests: Request[] = [];
  let document = selected;
  const agent = rezicsAgent({
    origin,
    topics: ['knowledge'],
    fetch: (async (input, init) => {
      requests.push(new Request(input, init));
      if (requests.length === 1) return json(202, { state: 'preparing', next });
      if (requests.length === 2) return json(200, { state: 'ready', documents: [summary], next: null });
      return json(200, { document });
    }) as typeof fetch,
  });
  const first = (await agent.call('knowledge_discover', { subjectId })) as { next: string };
  expect(first).toEqual({ state: 'preparing', next });
  expect(await agent.call('knowledge_discover', { subjectId, cursor: first.next })).toEqual({
    state: 'ready',
    documents: [summary],
    next: null,
  });
  const continued = new URL(requests[1]!.url);
  expect(continued.pathname).toBe('/v1/subjects/' + subjectId + '/knowledgeDocuments');
  expect(Object.fromEntries(continued.searchParams)).toEqual({ limit: '20', cursor: next });
  await expect(agent.call('knowledge_get', { documentId, revisionId, publicationId })).rejects.toThrow('sha256');
  expect(requests).toHaveLength(2);
  expect(await agent.call('knowledge_get', selection)).toMatchObject({
    document: { publicationId, sourceSha256: selection.sha256, projectionSha256: selected.projectionSha256 },
  });
  expect(requests[2]!.url).toBe(origin + '/v1/knowledge/documents/' + documentId + '?revisionId=' + revisionId);
  document = { ...selected, sourceSha256: selected.sha256 };
  await expect(agent.call('knowledge_get', selection)).rejects.toThrow('digest');
  document = { ...selected, projectionSha256: 'invalid' };
  await expect(agent.call('knowledge_get', selection)).rejects.toThrow();
  document = { ...selected, publicationId: Bun.randomUUIDv7() };
  await expect(agent.call('knowledge_get', selection)).rejects.toThrow('publication');
  for (const address of [{ documentId, revisionId }, { documentId }])
    expect(await agent.call('knowledge_get', address)).toMatchObject({
      document: { revisionId, publicationId: document.publicationId },
    });
  expect(requests.at(-1)!.url).toBe(origin + '/v1/knowledge/documents/' + documentId);
  expect(requests.every((request) => !request.headers.has('authorization'))).toBe(true);
});

test('a confirmed draft copy keeps its exact source and destination on retry and stops on 412', async () => {
  const key = crypto.randomUUID();
  const selection = {
    documentId,
    revisionId,
    expectedPublicationId: publicationId,
    expectedProjectionSha256: 'd'.repeat(64),
  };
  const placement = { parentPlacementId: Bun.randomUUIDv7(), expectedStructureRevisionId: Bun.randomUUIDv7() };
  const input = { key, notebookId, ...selection, ...placement, copyConfirmed: true };
  const receipt = {
    notebookId,
    documentId: Bun.randomUUIDv7(),
    revisionId: Bun.randomUUIDv7(),
    placementId: Bun.randomUUIDv7(),
    structureRevisionId: Bun.randomUUIDv7(),
  };
  const requests: Request[] = [];
  const fetcher = (async (request, init) => {
    requests.push(new Request(request, init));
    if (requests.length === 1) throw new Error('Lost reply');
    if (requests.length === 2) return json(201, { ...receipt, notebookId: Bun.randomUUIDv7() });
    if (requests.length === 3) return json(201, receipt);
    return json(412, {
      ...PROBLEMS.precondition_failed,
      code: 'precondition_failed',
      type: PROBLEM_TYPE_BASE + 'precondition_failed',
      effect_status: 'not_applied',
      request_id: crypto.randomUUID(),
    });
  }) as typeof fetch;
  const options = { origin, accountId, token: agentToken(accountId), topics: ['knowledge'] as const, fetch: fetcher };
  const agent = rezicsAgent({ ...options, access: 'draft' });
  await expect(rezicsAgent(options).call('knowledge_copy', input)).rejects.toThrow('disabled');
  await expect(agent.call('knowledge_copy', { ...input, copyConfirmed: false })).rejects.toThrow();
  await expect(agent.call('knowledge_copy', { ...input, expectedPublicationId: null })).rejects.toThrow();
  await expect(agent.call('knowledge_copy', { ...input, expectedProjectionSha256: 'invalid' })).rejects.toThrow();
  expect(requests).toHaveLength(0);
  await expect(agent.call('knowledge_copy', input)).rejects.toThrow('original key');
  await expect(agent.call('knowledge_copy', input)).rejects.toThrow('receipt');
  expect(await agent.call('knowledge_copy', input)).toEqual(receipt);
  expect(requests).toHaveLength(3);
  for (const request of requests) {
    expect(request.method).toBe('POST');
    expect(request.url).toBe(origin + '/v1/knowledge/notebooks/' + notebookId + '/documents:copy');
    expect(request.headers.get('authorization')).toBe('Bearer ' + options.token);
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
    expect(await request.json()).toEqual({ source: { representation: 'public', ...selection }, ...placement });
  }
  const stale = await agent.call('knowledge_copy', { ...input, key: crypto.randomUUID() }).catch((error) => error);
  expect(stale).toBeInstanceOf(AgentError);
  expect(stale.toJSON()).toMatchObject({ status: 412, effect_status: 'not_applied', next: 'review_state' });
  expect(requests).toHaveLength(4);
});

test('a retried Markdown draft sends the same bytes and keeps each public turn locator outside the authored body', async () => {
  const requests: Request[] = [];
  const fetcher = (async (input, init) => {
    requests.push(new Request(input, init));
    return Response.json(
      {
        notebookId,
        documentId,
        revisionId,
        placementId: crypto.randomUUID(),
        structureRevisionId: crypto.randomUUID(),
      },
      { status: 201 },
    );
  }) as typeof fetch;
  const agent = rezicsAgent({ origin, accountId, token: agentToken(accountId), fetch: fetcher, access: 'draft' });
  const placement = { parentPlacementId: null, expectedStructureRevisionId: crypto.randomUUID() };
  const key = crypto.randomUUID();
  const input = { notebookId, key, ...placement, content };
  const prepared = await rezicsAgent().call('knowledge_prepare', { content });
  const [source] = content.citations;
  await expect(
    agent.call('knowledge_create', { ...input, content: { ...content, citations: [source, source] } }),
  ).rejects.toThrow();
  await expect(
    agent.call('knowledge_create', {
      ...input,
      content: {
        ...content,
        citations: [
          {
            ...source,
            target: {
              ...source!.target,
              conversationId: '019f3171-bdac-77c5-9dc7-44318bca5aa1',
            },
          },
        ],
      },
    }),
  ).rejects.toThrow();
  expect(requests).toHaveLength(0);
  await agent.call('knowledge_create', input);
  await agent.call('knowledge_create', input);
  expect(requests).toHaveLength(2);
  const [first, retry] = await Promise.all(requests.map((request) => request.text()));
  expect(retry).toBe(first);
  expect(requests[0]!.url).toBe(origin + '/v1/knowledge/notebooks/' + notebookId + '/documents');
  expect(requests[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(key));
  const { body, references, ...metadata } = JSON.parse(first!);
  expect(prepared).toEqual({
    document: {
      body,
      references,
      title: content.title,
      language: null,
      licence: content.licence,
      subjectIds: content.subjectIds,
    },
  });
  expect(metadata).toMatchObject({ ...placement, requireUnshared: true });
  expect(references).toEqual([{ id: 'echo', role: 'cites', target: source!.target }]);
  expect(body.doc.content.at(-1).attrs).toMatchObject({
    definition: 'rezics.knowledge.reference',
    payload: { referenceId: 'echo' },
    fallback: source!.label,
  });
  expect(JSON.stringify(body)).not.toContain(source!.target.conversationId);
});

test('a preview needs the correct head and disclosed digest, then publication sends just the approved selection', async () => {
  const wire = Buffer.from(serializeDocument(fromPlainText('Public wording')));
  const document = {
    documentId,
    revisionId,
    canonicalBytes: wire.toString('base64'),
    sha256: createHash('sha256').update(wire).digest('hex'),
    sourceSha256: 'c'.repeat(64),
    references: [],
  };
  const previewSha256 = 'a'.repeat(64);
  const response = { document, expectedHeadRevisionId: revisionId, expectedPublicationId: null, previewSha256 };
  const previews = [
    { ...response, expectedHeadRevisionId: crypto.randomUUID() },
    { ...response, document: { ...document, sha256: document.sourceSha256 } },
    response,
  ];
  const writes: Request[] = [];
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    if (request.method === 'GET') return Response.json(previews.shift());
    writes.push(request);
    return Response.json({ documentId, publicationId, revisionId });
  }) as typeof fetch;
  const options = { origin, accountId, token: agentToken(accountId), fetch: fetcher };
  const agent = rezicsAgent({ ...options, access: 'publish' });
  const review = { notebookId, ...select };
  await expect(agent.call('knowledge_preview', review)).rejects.toThrow('review');
  await expect(agent.call('knowledge_preview', review)).rejects.toThrow('digest');
  const accepted = await agent.call('knowledge_preview', review);
  expect(accepted).toMatchObject({
    previewSha256,
    document: { sourceSha256: document.sourceSha256, sha256: document.sha256, body: { profile: 'text' } },
  });
  const command = { ...select, key: crypto.randomUUID(), previewSha256, permissionConfirmed: true };
  await expect(rezicsAgent({ ...options, access: 'draft' }).call('knowledge_publish', command)).rejects.toThrow();
  await expect(agent.call('knowledge_publish', { ...command, permissionConfirmed: false })).rejects.toThrow();
  expect(writes).toHaveLength(0);
  expect(await agent.call('knowledge_publish', command)).toEqual({ documentId, revisionId, publicationId });
  expect(writes).toHaveLength(1);
  expect(writes[0]!.url).toBe(origin + '/v1/knowledge/documents/' + documentId + '/publication:select');
  expect(await writes[0]!.json()).toEqual({
    revisionId,
    expectedHeadRevisionId: revisionId,
    expectedPublicationId: null,
    previewSha256,
  });
});

function host(replies: Response[], access: 'guest' | 'read' | 'draft' = 'read') {
  const requests: Request[] = [];
  const agent = rezicsAgent({
    origin,
    topics: ['knowledge'],
    ...(access !== 'guest' && { access, accountId, token: agentToken(accountId) }),
    fetch: (async (input, init) => {
      requests.push(new Request(input, init));
      const reply = replies.shift();
      if (!reply) throw new Error('Unexpected Knowledge request');
      return reply;
    }) as typeof fetch,
  });
  return { requests, ...agent };
}

function encoded(body: DocumentSnapshot) {
  const bytes = Buffer.from(serializeDocument(body));
  return { sha256: createHash('sha256').update(bytes).digest('hex'), canonicalBytes: bytes.toString('base64') };
}

const placementId = Bun.randomUUIDv7();
const structureRevisionId = Bun.randomUUIDv7();
const placement = { placementId, structureRevisionId, notebookTitle: 'Lab', notebookSubjectId: content.subjectIds[0] };
const ownerPath = '/v1/accounts/' + accountId + '/knowledge/notebooks/' + notebookId;
const target = { documentId, revisionId, sha256: 'e'.repeat(64) };

test('sparse private backlinks keep both notebooks and distinguish exact citations, copies and live references', async () => {
  const sourceNotebookId = Bun.randomUUIDv7();
  const query = { notebookId, sourceNotebookId, ...target };
  const next = 'page/+?=';
  const first = { sourceNotebookId, target, items: [], next };
  const item = {
    documentId: Bun.randomUUIDv7(),
    revisionId: Bun.randomUUIDv7(),
    sha256: 'd'.repeat(64),
    title: 'Two measurements',
    references: [
      { referenceId: 'first', role: 'cites', sourceBlockId: 'step-1' },
      { referenceId: 'second', role: 'uses', sourceBlockId: 'step-2' },
    ],
    copiedFromTarget: true,
  };
  const second = { ...first, items: [item], next: null };
  const live = { notebookId, sourceNotebookId, documentId, scope: 'live' };
  const mixed = { ...second, target: { ...target, scope: 'live' } };
  const actualLive = { ...mixed, items: [{ ...item, copiedFromTarget: false }] };
  const reader = host([
    json(200, first),
    json(200, second),
    json(200, { ...second, sourceNotebookId: notebookId }),
    json(200, { ...second, target: { ...target, sha256: item.sha256 } }),
    json(200, mixed),
    json(200, actualLive),
  ]);
  await expect(host([], 'guest').call('knowledge_backlinks', query)).rejects.toThrow('disabled');
  await expect(reader.call('knowledge_backlinks', { ...query, scope: 'live' })).rejects.toThrow();
  const page = (await reader.call('knowledge_backlinks', query)) as typeof first;
  expect(page).toEqual(first);
  expect(await reader.call('knowledge_backlinks', { ...query, cursor: page.next })).toEqual(second);
  const continued = new URL(reader.requests[1]!.url);
  expect(continued.pathname).toBe(ownerPath + '/documents/' + documentId + '/backlinks');
  expect(Object.fromEntries(continued.searchParams)).toEqual({
    sourceNotebookId,
    revisionId,
    limit: '20',
    cursor: next,
  });
  await expect(reader.call('knowledge_backlinks', query)).rejects.toThrow('selection');
  await expect(reader.call('knowledge_backlinks', query)).rejects.toThrow('selection');
  await expect(reader.call('knowledge_backlinks', live)).rejects.toThrow('selection');
  expect(await reader.call('knowledge_backlinks', live)).toEqual(actualLive);
  expect(Object.fromEntries(new URL(reader.requests.at(-1)!.url).searchParams)).toEqual({
    scope: 'live',
    sourceNotebookId,
    limit: '20',
  });
});

test('comparison checks both exact IDs even when the saved bodies and their digests are identical', async () => {
  const shared = encoded(fromPlainText('Identical words'));
  const left = { documentId, revisionId, title: 'First', references: [], ...shared };
  const right = { ...left, revisionId: Bun.randomUUIDv7(), title: 'Correction' };
  const address = { notebookId, documentId };
  const pair = {
    ...address,
    leftRevisionId: left.revisionId,
    leftSha256: shared.sha256,
    rightRevisionId: right.revisionId,
    rightSha256: shared.sha256,
  };
  const reader = host([
    json(200, { documentId, left: right, right: left }),
    json(200, {
      documentId,
      left,
      right: { ...right, canonicalBytes: encoded(fromPlainText('Different')).canonicalBytes },
    }),
    json(200, { documentId, left, right }),
  ]);
  await expect(reader.call('knowledge_compare', pair)).rejects.toThrow('revision');
  await expect(reader.call('knowledge_compare', pair)).rejects.toThrow('digest');
  const result = await reader.call('knowledge_compare', pair);
  expect(result).toMatchObject({ ...address, left: { title: left.title }, right: { title: right.title } });
  expect(JSON.stringify(result)).not.toContain('canonicalBytes');
  const request = new URL(reader.requests[2]!.url);
  expect(request.pathname).toBe(ownerPath + '/documents/' + documentId + '/compare');
  expect(Object.fromEntries(request.searchParams)).toEqual({
    leftRevisionId: left.revisionId,
    rightRevisionId: right.revisionId,
  });
});

async function citingHead() {
  const reference = {
    id: 'note',
    role: 'cites',
    sourceBlockId: 'block-1',
    target: { ...target, kind: 'revision', blockId: 'old' },
  };
  const { document } = (await rezicsAgent().call('knowledge_prepare', {
    content: {
      ...content,
      markdown: 'First reading\n\nCheck against the second reading.',
      citations: [
        { ...reference, label: 'Reading' },
        { ...reference, id: 'other', sourceBlockId: 'block-2', label: 'Again' },
      ],
    },
  })) as { document: { body: DocumentSnapshot; references: unknown[] } };
  const { body, ...fields } = document;
  const head = {
    ...fields,
    documentId: Bun.randomUUIDv7(),
    revisionId: Bun.randomUUIDv7(),
    notebookId,
    placement,
    publicationId: null,
    ...encoded(body),
  };
  return {
    head,
    body,
    reference,
    source: { notebookId, documentId: head.documentId, revisionId: head.revisionId, sha256: head.sha256 },
  };
}

test('a changed source stops before the target and a missing passage never falls through to a newer publication', async () => {
  const { head, source, reference } = await citingHead();
  const pin = {
    documentId,
    revisionId,
    publicationId,
    sourceSha256: target.sha256,
    projectionSha256: '3'.repeat(64),
    references: [],
    ...encoded(fromPlainText('Old figure', 'blocks', () => 'old')),
  };
  const live = { ...pin, revisionId: Bun.randomUUIDv7(), publicationId: Bun.randomUUIDv7() };
  const reader = host([
    json(200, { document: { ...head, revisionId: Bun.randomUUIDv7() } }),
    json(200, { document: head }),
    json(200, { document: head }),
    json(200, { document: { ...pin, ...encoded(fromPlainText('Old figure', 'blocks', () => 'other')) } }),
    json(200, { document: head }),
    json(200, { document: pin }),
    json(200, { document: live }),
  ]);
  const input = { source, reference };
  await expect(reader.call('knowledge_reference', input)).rejects.toThrow('referring document');
  await expect(
    reader.call('knowledge_reference', { source, reference: { ...reference, sourceBlockId: 'block-2' } }),
  ).rejects.toThrow('attachment');
  expect(reader.requests).toHaveLength(2);
  await expect(reader.call('knowledge_reference', input)).rejects.toThrow('passage');
  expect(reader.requests).toHaveLength(4);
  expect(await reader.call('knowledge_reference', input)).toMatchObject({
    state: 'different',
    source: { revisionId: head.revisionId, block: { attrs: { id: reference.sourceBlockId } } },
    cited: { ...target, publicationId, bodySha256: pin.sha256, block: { attrs: { id: 'old' } } },
    current: { revisionId: live.revisionId, publicationId: live.publicationId },
  });
  const publicPath = origin + '/v1/knowledge/documents/' + documentId;
  expect(reader.requests.slice(-3).map((request) => request.url)).toEqual([
    origin + ownerPath + '/documents/' + head.documentId,
    publicPath + '?revisionId=' + revisionId,
    publicPath,
  ]);
});

test('a repair preserves the other occurrence and native body, then submits only a confirmed, guarded revision', async () => {
  const { head, source, body, reference } = await citingHead();
  const metadataRevisionId = Bun.randomUUIDv7();
  const book = {
    notebookId,
    metadataRevisionId,
    unshared: true,
    title: placement.notebookTitle,
    subjectId: placement.notebookSubjectId,
  };
  const destination = { notebookId, metadataRevisionId, placementId, structureRevisionId };
  const pin = {
    documentId,
    revisionId: Bun.randomUUIDv7(),
    publicationId,
    sourceSha256: 'f'.repeat(64),
    projectionSha256: '2'.repeat(64),
    references: [],
    ...encoded(fromPlainText('Corrected figure', 'blocks', () => 'new')),
  };
  const replacement = {
    documentId,
    revisionId: pin.revisionId,
    publicationId,
    sha256: pin.sourceSha256,
    projectionSha256: pin.projectionSha256,
  };
  const proposal = { source, reference, replacement, blockId: 'new' };
  const receipt = { documentId: head.documentId, revisionId: Bun.randomUUIDv7() };
  const agent = host(
    [
      json(200, { document: head }),
      json(200, { ...book, unshared: false }),
      json(200, { document: head }),
      json(200, book),
      json(200, { document: pin }),
      json(200, receipt),
    ],
    'draft',
  );
  await expect(agent.call('knowledge_prepare_repair', proposal)).rejects.toThrow('unshared');
  const { revision } = (await agent.call('knowledge_prepare_repair', proposal)) as {
    revision: Record<string, unknown>;
  };
  const references = [
    {
      ...reference,
      target: { ...reference.target, revisionId: pin.revisionId, sha256: pin.sourceSha256, blockId: 'new' },
    },
    head.references[1],
  ];
  const command = { ...revision, key: crypto.randomUUID(), replaceConfirmed: true };
  await expect(agent.call('knowledge_revise', { ...command, replaceConfirmed: false })).rejects.toThrow();
  await expect(agent.call('knowledge_revise', { ...command, unsharedDestination: null })).rejects.toThrow();
  expect(agent.requests.every((request) => request.method === 'GET')).toBeTrue();
  expect(await agent.call('knowledge_revise', command)).toEqual(receipt);
  const write = agent.requests.at(-1)!;
  expect(write.url).toBe(origin + '/v1/knowledge/documents/' + head.documentId + '/revisions:revise');
  expect(write.headers.get('idempotency-key')).toBe(JSON.stringify(command.key));
  expect(await write.json()).toEqual({
    title: content.title,
    language: null,
    licence: content.licence,
    subjectIds: content.subjectIds,
    body,
    references,
    expectedHeadRevisionId: head.revisionId,
    unsharedDestination: destination,
  });
});

test('historical branch order cannot stand in for the current outline during a move', async () => {
  const prior = Bun.randomUUIDv7();
  const parentPlacementId = Bun.randomUUIDv7();
  const query = { notebookId, parentPlacementId, revisionId: prior };
  const old = {
    notebookId,
    structureRevisionId: prior,
    revisionNumber: '8',
    parentPlacementId,
    placements: [],
    next: 'more',
  };
  const current = { notebookId, structureRevisionId, parentPlacementId, placements: [], next: null };
  const receipt = { notebookId, placementId, structureRevisionId: Bun.randomUUIDv7() };
  const agent = host([json(200, old), json(200, current), json(200, current), json(200, receipt)], 'draft');
  await expect(agent.call('knowledge_outline', { ...query, titlePrefix: 'measure' })).rejects.toThrow();
  expect(await agent.call('knowledge_outline', query)).toEqual(old);
  await expect(agent.call('knowledge_outline', { ...query, cursor: old.next })).rejects.toThrow('outline');
  expect(new URL(agent.requests[1]!.url).searchParams.get('revisionId')).toBe(prior);
  const branch = (await agent.call('knowledge_outline', { notebookId, parentPlacementId })) as typeof current;
  const move = {
    destinationParentPlacementId: parentPlacementId,
    beforePlacementId: null,
    expectedStructureRevisionId: branch.structureRevisionId,
  };
  const input = { ...move, notebookId, placementId, key: crypto.randomUUID(), moveConfirmed: true };
  expect(await agent.call('knowledge_move', input)).toEqual(receipt);
  expect(agent.requests[3]!.url).toBe(
    origin + '/v1/knowledge/notebooks/' + notebookId + '/placements/' + placementId + ':move',
  );
  expect(await agent.requests[3]!.json()).toEqual(move);
});

test('a pending subtree restore stays hidden until lifecycle reports completion, preserving large generations', async () => {
  const address = { notebookId, documentId };
  const base = {
    ...address,
    structureRevisionId,
    generation: '9007199254740993',
    state: 'trashed',
    restoreUntil: '2030-01-01T00:00:00.000Z',
    restoreProgress: null,
  };
  const pending = {
    ...base,
    generation: '9007199254740994',
    restoreProgress: { processedDocuments: '64', pendingPlacements: '1' },
    complete: false,
    reason: 'restoring',
  };
  const active = { ...base, generation: pending.generation, state: 'active', restoreUntil: null };
  const agent = host([json(200, base), json(200, pending), json(200, active)], 'draft');
  const seen = (await agent.call('knowledge_lifecycle', address)) as typeof base;
  const basis = { expectedStructureRevisionId: seen.structureRevisionId, expectedGeneration: seen.generation };
  const input = { ...address, ...basis, key: crypto.randomUUID() };
  await expect(agent.call('knowledge_trash', { ...input, trashConfirmed: true })).rejects.toThrow('disabled');
  await expect(agent.call('knowledge_restore', input)).rejects.toThrow();
  expect(await agent.call('knowledge_restore', { ...input, restoreConfirmed: true })).toEqual(pending);
  expect(await agent.call('knowledge_lifecycle', address)).toEqual(active);
  expect(agent.requests[1]!.url).toBe(origin + '/v1/knowledge/documents/' + documentId + ':restore');
  expect(await agent.requests[1]!.json()).toEqual(basis);
  expect(agent.requests[2]!.url).toBe(origin + ownerPath + '/documents/' + documentId + '/lifecycle');
});

test('public Research checks the source disclosure again and never follows a withheld link into an owner notebook', async () => {
  const { head, reference } = await citingHead();
  const publicHead = {
    documentId: head.documentId,
    revisionId: head.revisionId,
    sha256: head.sha256,
    canonicalBytes: head.canonicalBytes,
    references: head.references,
    sourceSha256: '9'.repeat(64),
    projectionSha256: '4'.repeat(64),
    publicationId,
  };
  const source = {
    documentId: head.documentId,
    revisionId: head.revisionId,
    publicationId,
    sha256: publicHead.sourceSha256,
    projectionSha256: publicHead.projectionSha256,
  };
  const withheld = { ...reference, target: null };
  const guest = host(
    [
      json(200, { document: { ...publicHead, projectionSha256: '6'.repeat(64) } }),
      json(200, { document: { ...publicHead, references: [withheld, head.references[1]] } }),
    ],
    'guest',
  );
  await expect(
    guest.call('knowledge_public_reference', { source, reference, targetNotebookId: notebookId }),
  ).rejects.toThrow();
  await expect(guest.call('knowledge_public_reference', { source, reference })).rejects.toThrow('disclosure');
  await expect(guest.call('knowledge_public_reference', { source, reference })).rejects.toThrow('reference');
  expect(guest.requests.map((request) => request.url)).toEqual(
    Array(2).fill(origin + '/v1/knowledge/documents/' + head.documentId + '?revisionId=' + head.revisionId),
  );
  expect(guest.requests.every((request) => !request.headers.has('authorization'))).toBeTrue();

  // The live target is republished without changing its revision or source bytes.
  const live = { ...reference, target: { kind: 'document', documentId } };
  const observedHead = {
    revisionId,
    sha256: target.sha256,
    publicationId: Bun.randomUUIDv7(),
    projectionSha256: '1'.repeat(64),
  };
  const current = {
    documentId,
    revisionId,
    sourceSha256: observedHead.sha256,
    projectionSha256: observedHead.projectionSha256,
    publicationId: Bun.randomUUIDv7(),
    ...encoded(fromPlainText('Same writing')),
    references: [],
  };
  const reader = host(
    [
      json(200, { document: { ...publicHead, references: [live, head.references[1]] } }),
      json(200, { document: current }),
    ],
    'guest',
  );
  expect(await reader.call('knowledge_public_reference', { source, reference: live, observedHead })).toMatchObject({
    state: 'different',
    current: { revisionId, publicationId: current.publicationId, sha256: target.sha256 },
  });
  expect(reader.requests[1]!.url).toBe(origin + '/v1/knowledge/documents/' + documentId);
});

test('public export binds the reviewed provenance and stops on changed disclosure', async () => {
  const guest = host([json(412, {})], 'guest');
  const projectionSha256 = '3'.repeat(64);
  const input = { documentId, revisionId, publicationId, sha256: target.sha256, sourceSha256: target.sha256 };
  await expect(guest.call('knowledge_public_export', input)).rejects.toThrow();
  await expect(guest.call('knowledge_public_export', { ...input, projectionSha256 })).rejects.toThrow('disclosure');
  expect(guest.requests).toHaveLength(1);
  const query = new URL(guest.requests[0]!.url).searchParams;
  expect(Object.fromEntries(query)).toEqual({
    revisionId,
    expectedPublicationId: publicationId,
    expectedProjectionSha256: projectionSha256,
  });
});

test('an authoring export restore binds the native review digest, exact envelope and destination on retry', async () => {
  const snapshot = fromPlainText('Private version');
  const selection = { documentId, revisionId, sha256: encoded(snapshot).sha256, representation: 'authoring' };
  const fields = { title: 'A retained finding', licence: content.licence, language: null };
  const payload = {
    version: 'knowledge-document-export-v1',
    selection,
    representation: 'authoring',
    ...fields,
    snapshot,
    subjectIds: content.subjectIds,
    references: [],
    provenance: null,
  };
  const document = { ...payload, sha256: createHash('sha256').update(catalogueBytes(payload)).digest('hex') };
  const preview = { ...fields, snapshot, structureRevisionId, referenceCount: 0, sha256: document.sha256 };
  const receipt = {
    notebookId,
    documentId: Bun.randomUUIDv7(),
    revisionId: Bun.randomUUIDv7(),
    placementId: Bun.randomUUIDv7(),
    structureRevisionId: Bun.randomUUIDv7(),
  };
  const agent = host(
    [
      json(200, document),
      json(200, { ...preview, sha256: selection.sha256 }),
      json(200, preview),
      json(201, { ...receipt, documentId }),
      json(201, receipt),
    ],
    'draft',
  );
  const request = { notebookId, documentId, revisionId, sha256: selection.sha256, exportConfirmed: true };
  expect(await agent.call('knowledge_export', request)).toEqual({ document });
  const input = { notebookId, document };
  await expect(agent.call('knowledge_restore_preview', input)).rejects.toThrow('preview');
  expect(await agent.call('knowledge_restore_preview', input)).toEqual({ notebookId, ...preview });
  const command = {
    ...input,
    key: crypto.randomUUID(),
    sha256: preview.sha256,
    parentPlacementId: placementId,
    expectedStructureRevisionId: preview.structureRevisionId,
    restoreConfirmed: true,
  };
  await expect(
    agent.call('knowledge_restore_from_export', { ...command, document: { ...document, title: 'Changed' } }),
  ).rejects.toThrow('digest');
  await expect(agent.call('knowledge_restore_from_export', command)).rejects.toThrow('receipt');
  expect(await agent.call('knowledge_restore_from_export', command)).toEqual(receipt);
  expect(agent.requests).toHaveLength(5);
  expect(agent.requests[1]!.headers.has('idempotency-key')).toBeFalse();
  for (const write of agent.requests.slice(3)) {
    expect(write.url).toBe(origin + '/v1/knowledge/notebooks/' + notebookId + '/documents:restoreFromExport');
    expect(write.headers.get('idempotency-key')).toBe(JSON.stringify(command.key));
    expect(await write.json()).toEqual({
      document,
      sha256: document.sha256,
      expectedStructureRevisionId: structureRevisionId,
      parentPlacementId: placementId,
    });
  }
});

test('a Markdown revision keeps the cited paragraph through insertion, reordering and retry', async () => {
  const receipt = { documentId, revisionId: crypto.randomUUID() };
  const agent = host([json(503, {}), json(200, receipt)], 'draft');
  const input = {
    key: crypto.randomUUID(),
    documentId,
    expectedHeadRevisionId: revisionId,
    unsharedDestination: { notebookId, placementId, structureRevisionId, metadataRevisionId: crypto.randomUUID() },
    replaceConfirmed: true,
  };
  const edit = {
    ...content,
    markdown: 'Introduction\n\nUse half the **round trip**.\n\n## Distance',
    citations: [{ ...content.citations[0]!, sourceBlockId: 'block-2' }],
  };
  for (const blockIds of [undefined, ['intro', 'block-1'], ['intro', 'other', 'block-1']]) {
    await expect(agent.call('knowledge_revise', { ...input, content: { ...edit, blockIds } })).rejects.toThrow();
  }
  expect(agent.requests).toHaveLength(0);
  const blockIds = ['intro', 'block-2', 'block-1'];
  const command = { ...input, content: { ...edit, blockIds } };
  await expect(agent.call('knowledge_revise', command)).rejects.toThrow();
  expect(await agent.call('knowledge_revise', command)).toEqual(receipt);
  const bytes = await agent.requests[0]!.text();
  expect(await agent.requests[1]!.text()).toBe(bytes);
  const { body, references } = JSON.parse(bytes);
  expect(body.doc.content.map((node: { attrs: { id: string } }) => node.attrs.id)).toEqual([
    ...blockIds,
    'citation-echo',
  ]);
  expect(body.doc.content[1].attrs.id).toBe(references[0].sourceBlockId);
  expect(body.doc.content[1].content[0].text).toStartWith('Use half');
});

test('a private Subject lookup continues a sparse document window across notebook boundaries', async () => {
  const subjectId = content.subjectIds[0]!;
  const next = 'opaque/+?=';
  const page = { notebookId, notebookTitle: 'Other topic', title: content.title, placementId, documentId, revisionId };
  const agent = host([
    json(200, { notebooks: [], documents: [], next }),
    json(200, { notebooks: [], documents: [page], next: null }),
  ]);
  const input = { subjectId, view: 'documents' };
  await expect(agent.call('knowledge_notebooks', { view: 'documents' })).rejects.toThrow('Subject');
  expect(await agent.call('knowledge_notebooks', input)).toMatchObject({ documents: [], next });
  expect(await agent.call('knowledge_notebooks', { ...input, cursor: next })).toMatchObject({
    documents: [page],
    next: null,
  });
  const request = new URL(agent.requests[1]!.url);
  expect(Object.fromEntries(request.searchParams)).toEqual({ ...input, cursor: next, limit: '20' });
});
