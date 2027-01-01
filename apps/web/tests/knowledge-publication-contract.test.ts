import { expect, mock, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createKernelClient } from '@rezics/client';
import { fromPlainText, serializeDocument } from '@rezics/document';
import * as start from '../.storybook/react-start';
import type { KnowledgePublicationCommand } from '../src/knowledge/publication';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { readKnowledgePublicationPreview, selectKnowledgePublication } = await import('../src/knowledge/publication');

const documentId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const revisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const publicationId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const baseCommand = {
  documentId,
  expectedHeadRevisionId: revisionId,
  expectedPublicationId: null,
  idempotencyKey: '0192f3a0-6c1e-7b2a-9d4e-000000000004',
  authorization: 'Bearer captured-original-credential',
};
const command: KnowledgePublicationCommand = { ...baseCommand, revisionId, previewSha256: 'a'.repeat(64) };

function boundary(respond: (request: Request) => Response | Promise<Response>) {
  return createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => respond(new Request(input, init))) as typeof fetch,
  });
}

test('generated singular publication selection sends exact CAS operands, captured credential and immutable key', async () => {
  const requests: Request[] = [];
  const client = boundary(async (request) => {
    requests.push(request.clone());
    expect(new URL(request.url).pathname).toBe(`/v1/knowledge/documents/${documentId}/publication:select`);
    expect(request.method).toBe('POST');
    expect(request.cache).toBe('no-store');
    expect(request.redirect).toBe('manual');
    expect(request.headers.get('authorization')).toBe(command.authorization);
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(command.idempotencyKey));
    const body = await request.json();
    expect(Object.keys(body).sort()).toEqual(
      body.revisionId === null
        ? ['expectedHeadRevisionId', 'expectedPublicationId', 'revisionId']
        : ['expectedHeadRevisionId', 'expectedPublicationId', 'previewSha256', 'revisionId'],
    );
    return Response.json(
      body.revisionId === null ? { documentId, publicationId: null } : { documentId, publicationId, revisionId },
    );
  });
  expect(await selectKnowledgePublication(client, command)).toEqual({
    state: 'acknowledged',
    receipt: { documentId, publicationId, revisionId },
  });
  const withdrawal = { ...baseCommand, expectedPublicationId: publicationId, revisionId: null };
  expect(await selectKnowledgePublication(client, withdrawal)).toEqual({
    state: 'acknowledged',
    receipt: { documentId, publicationId: null, revisionId: null },
  });
  expect(await requests[0]!.json()).toEqual({
    expectedHeadRevisionId: revisionId,
    expectedPublicationId: null,
    previewSha256: command.previewSha256,
    revisionId,
  });
  expect(await requests[1]!.json()).toEqual({
    expectedHeadRevisionId: revisionId,
    expectedPublicationId: publicationId,
    revisionId: null,
  });
});

test('publication HTTP failures preserve conflict and unknown outcomes; malformed acknowledgements cannot create links', async () => {
  for (const [status, state] of [
    [401, 'denied'],
    [403, 'denied'],
    [404, 'not-found'],
    [412, 'conflict'],
    [422, 'unavailable'],
    [503, 'uncertain'],
  ] as const) {
    const result = await selectKnowledgePublication(
      boundary(() => Response.json({ status }, { status })),
      command,
    );
    expect(result.state).toBe(state);
    if (status === 503) expect(result).toEqual({ state: 'uncertain', deferObservation: true });
  }
  expect(
    await selectKnowledgePublication(
      boundary(() => Response.json({}, { status: 412, headers: { 'Retry-After': '12' } })),
      command,
    ),
  ).toEqual({ state: 'conflict', status: 412, deferObservation: true });
  for (const response of [
    {},
    { documentId, publicationId },
    { documentId, publicationId: null, revisionId },
    { documentId: revisionId, publicationId, revisionId },
    { documentId, publicationId: 'not-a-native-id', revisionId },
    { documentId, publicationId, revisionId: documentId },
  ]) {
    expect(
      await selectKnowledgePublication(
        boundary(() => Response.json(response)),
        command,
      ),
    ).toEqual({ state: 'uncertain' });
  }
  expect(
    await selectKnowledgePublication(
      boundary(() => Response.json({ documentId, publicationId })),
      { ...baseCommand, revisionId: null },
    ),
  ).toEqual({ state: 'uncertain' });
});

test('publication preview reads one exact private target and rejects mismatched projected bytes', async () => {
  const accountId = '0192f3a0-6c1e-7b2a-9d4e-000000000005';
  const notebookId = '0192f3a0-6c1e-7b2a-9d4e-000000000006';
  const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000007';
  const authorization = command.authorization;
  const expected = {
    accountId,
    notebookId,
    documentId,
    expectedHeadRevisionId: revisionId,
    expectedPublicationId: publicationId,
    revisionId,
    authorization,
  };
  const text = 'Only the projected public body is returned.';
  const canonical = serializeDocument(fromPlainText(text));
  const document = {
    documentId,
    revisionId,
    subjectId,
    subjectIds: [],
    title: 'Projected analysis',
    language: 'en',
    licence: 'MIT',
    canonicalBytes: Buffer.from(canonical).toString('base64'),
    sha256: createHash('sha256').update(canonical).digest('hex'),
    sourceSha256: 'b'.repeat(64),
    references: [],
    provenance: null,
  };
  const envelope = {
    document,
    expectedHeadRevisionId: revisionId,
    expectedPublicationId: publicationId,
    previewSha256: 'c'.repeat(64),
  };
  let requests = 0;
  const client = boundary((request) => {
    requests++;
    const url = new URL(request.url);
    expect(request.method).toBe('GET');
    expect(request.cache).toBe('no-store');
    expect(request.headers.get('authorization')).toBe(authorization);
    expect(request.url).not.toContain('captured-original-credential');
    expect(url.pathname).toBe(
      `/v1/accounts/${accountId}/knowledge/notebooks/${notebookId}/documents/${documentId}/publication-preview`,
    );
    expect([...url.searchParams.keys()].sort()).toEqual([
      'expectedHeadRevisionId',
      'expectedPublicationId',
      'revisionId',
    ]);
    expect(url.searchParams.get('expectedHeadRevisionId')).toBe(revisionId);
    expect(url.searchParams.get('expectedPublicationId')).toBe(publicationId);
    expect(url.searchParams.get('revisionId')).toBe(revisionId);
    return Response.json(envelope);
  });
  const admitted = await readKnowledgePublicationPreview(client, expected);
  expect(requests).toBe(1);
  expect(admitted).toMatchObject({
    state: 'ready',
    preview: { previewSha256: envelope.previewSha256, document: { subjectId, sourceSha256: document.sourceSha256 } },
  });
  expect(JSON.stringify(admitted)).toContain(text);

  const tampered = {
    ...document,
    canonicalBytes: Buffer.from(serializeDocument(fromPlainText('Different text'))).toString('base64'),
  };
  expect(
    await readKnowledgePublicationPreview(
      boundary(() => Response.json({ ...envelope, document: tampered })),
      expected,
    ),
  ).toEqual({ state: 'unavailable' });
  expect(
    await readKnowledgePublicationPreview(
      boundary(() => Response.json({ ...envelope, expectedPublicationId: null })),
      expected,
    ),
  ).toEqual({ state: 'unavailable' });
});
