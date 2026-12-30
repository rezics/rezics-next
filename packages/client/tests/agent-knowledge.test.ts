import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';
import { AgentError, rezicsAgent } from '../src/agent/index.ts';
import { json } from './recording-client.ts';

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
  const options = { origin, accountId, token: 'test-only', topics: ['knowledge'] as const, fetch: fetcher };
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
    expect(request.headers.get('authorization')).toBe('Bearer test-only');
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
  const agent = rezicsAgent({ origin, accountId, token: 'test-only', fetch: fetcher, access: 'draft' });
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
  expect(metadata).toMatchObject(placement);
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
  const options = { origin, accountId, token: 'test-only', fetch: fetcher };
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
