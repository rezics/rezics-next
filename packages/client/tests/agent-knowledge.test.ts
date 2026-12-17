import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { rezicsAgent } from '../src/agent/index.ts';

const origin = 'https://kernel.test';
const accountId = crypto.randomUUID();
const notebookId = crypto.randomUUID();
const documentId = crypto.randomUUID();
const revisionId = crypto.randomUUID();
const publicationId = crypto.randomUUID();
const content = {
  title: 'How far is the wall?',
  markdown: '## Distance\n\nUse half the **round trip**.',
  licence: 'CC-BY-4.0',
  subjectIds: [crypto.randomUUID()],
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
