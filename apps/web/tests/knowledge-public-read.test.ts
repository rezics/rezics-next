import { createHash } from 'node:crypto';
import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import {
  knowledgeDocumentId,
  knowledgeExactRequest,
  knowledgeLiveRequest,
  knowledgeOtherRevisionId,
  knowledgePublicDto,
  knowledgePublicationId,
  knowledgePublicationText,
  knowledgeSourceSha256,
  knowledgeRevisionId,
  knowledgeSubjectId,
} from '../src/stories/content/knowledge/knowledge-document-fixtures';

mock.module('@tanstack/react-start', () => start);
const responseHeaders = new Headers();
const mounted = clientFor(() => new Response(null, { status: 404 }));
mock.module('@tanstack/react-start/server', () => ({
  ...start,
  getRequest: () => new Request('https://site.test/en/knowledge'),
  setResponseHeader: (key: string, value: string) => responseHeaders.set(key, value),
}));
mock.module('cloudflare:workers', () => ({ env: {} }));
const kernel = await import('../src/kernel/client');
mock.module('../src/kernel/client', () => ({ ...kernel, kernelClient: () => mounted.client }));

const {
  admitKnowledgePublicResponse,
  copyKnowledgeCitation,
  knowledgeCitationHref,
  knowledgeExactHref,
  knowledgeId,
  knowledgeLiveHref,
  knowledgeRevisionQuery,
  parseKnowledgeReadRequest,
  readKnowledgeDocument,
  readKnowledgePublicDocument,
} = await import('../src/knowledge/public-read');
const { knowledgeDocumentRequest, knowledgeDocumentSearch } = await import('../src/knowledge/route');

function clientFor(handle: (request: Request) => Response | Promise<Response>, calls: Request[] = []) {
  return {
    calls,
    client: createKernelClient('https://kernel.test', {
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        calls.push(request);
        return handle(request);
      }) as typeof fetch,
    }),
  };
}

test('route and query boundaries admit only native identifiers', () => {
  expect(knowledgeId(knowledgeDocumentId)).toBe(knowledgeDocumentId);
  expect(knowledgeId(knowledgeDocumentId.toUpperCase())).toBe(knowledgeDocumentId);
  expect(knowledgeId('not-a-uuid')).toBeNull();
  expect(knowledgeRevisionQuery(undefined)).toBeUndefined();
  expect(knowledgeRevisionQuery('')).toBeUndefined();
  expect(knowledgeRevisionQuery('latest')).toBeNull();
  expect(knowledgeDocumentSearch({})).toEqual({});
  expect(knowledgeDocumentSearch({ revisionId: knowledgeRevisionId })).toEqual({ revisionId: knowledgeRevisionId });
  expect(() => knowledgeDocumentSearch({ revisionId: 'latest' })).toThrow();
  expect(knowledgeDocumentRequest('bad', undefined, 'en')).toBeNull();
  expect(knowledgeDocumentRequest(knowledgeDocumentId, 'latest', 'en')).toBeNull();
  expect(parseKnowledgeReadRequest({ documentId: knowledgeDocumentId, revisionId: null, locale: 'en' })).toEqual(
    knowledgeLiveRequest,
  );
  expect(parseKnowledgeReadRequest({ documentId: knowledgeDocumentId, revisionId: 'latest', locale: 'en' })).toBeNull();
});

test('live and exact public reads admit the supplied canonical body once with anonymous no-store transport', async () => {
  const dto = knowledgePublicDto();
  dto.document.sha256 = createHash('sha256')
    .update(Buffer.from(String(dto.document.canonicalBytes), 'base64'))
    .digest('hex');
  const { calls, client } = clientFor((request) => {
    expect(request.method).toBe('GET');
    expect(request.cache).toBe('no-store');
    expect(request.redirect).toBe('manual');
    expect(request.headers.get('authorization')).toBeNull();
    return Response.json(dto);
  });
  const live = await readKnowledgePublicDocument(client, knowledgeLiveRequest);
  expect(live.state).toBe('ready');
  if (live.state !== 'ready') throw new Error('expected ready');
  const { parseDocument } = await import('@rezics/document');
  expect(live.document.body).toEqual(
    parseDocument(JSON.parse(Buffer.from(String(dto.document.canonicalBytes), 'base64').toString('utf8'))),
  );
  expect(JSON.stringify(live.document.body)).toContain(knowledgePublicationText);
  expect(calls).toHaveLength(1);
  expect(new URL(calls[0]!.url).pathname).toBe(`/v1/knowledge/documents/${knowledgeDocumentId}`);
  expect(new URL(calls[0]!.url).searchParams.get('revisionId')).toBeNull();

  const exact = await readKnowledgePublicDocument(client, knowledgeExactRequest);
  expect(exact).toMatchObject({
    state: 'ready',
    document: { subjectIds: dto.document.subjectIds, projectionSha256: dto.document.projectionSha256 },
  });
  expect(calls).toHaveLength(2);
  expect(new URL(calls[1]!.url).searchParams.get('revisionId')).toBe(knowledgeRevisionId);
  expect(knowledgeLiveHref('en', knowledgeDocumentId)).toBe(`/en/knowledge/documents/${knowledgeDocumentId}`);
  expect(knowledgeExactHref('en', knowledgeDocumentId, knowledgeRevisionId)).toBe(
    `/en/knowledge/documents/${knowledgeDocumentId}?revisionId=${knowledgeRevisionId}`,
  );
  expect(knowledgeCitationHref('zh-Hant', live.document, 'passage')).toBe(
    knowledgeExactHref('zh-Hant', knowledgeDocumentId, knowledgeRevisionId, {
      sha256: knowledgeSourceSha256,
      publicationId: knowledgePublicationId,
      blockId: 'passage',
    }),
  );
});

test('native outcome states and malformed HTTP stay unavailable at the exact address', async () => {
  const live = knowledgeLiveRequest;
  const exact = knowledgeExactRequest;
  expect(admitKnowledgePublicResponse(404, {}, exact)).toEqual({ state: 'not-found', status: 404 });
  expect(admitKnowledgePublicResponse(401, {}, live)).toEqual({ state: 'denied', status: 401 });
  expect(admitKnowledgePublicResponse(403, {}, live)).toEqual({ state: 'denied', status: 403 });
  expect(admitKnowledgePublicResponse(503, {}, live)).toEqual({ state: 'unavailable', status: 503 });
  expect(admitKnowledgePublicResponse(200, knowledgePublicDto({ documentId: knowledgeSubjectId }), live)).toEqual({
    state: 'unavailable',
    status: 502,
  });
  const mismatched = admitKnowledgePublicResponse(
    200,
    knowledgePublicDto({ revisionId: knowledgeOtherRevisionId }),
    exact,
  );
  expect(mismatched).toEqual({ state: 'unavailable', status: 502 });
  expect(JSON.stringify(mismatched)).not.toContain(knowledgePublicationText);
  // The same revision published again must not silently replace the selection a viewer followed.
  const republished = admitKnowledgePublicResponse(200, knowledgePublicDto({ publicationId: knowledgeOtherRevisionId }), {
    ...exact,
    citation: { publicationId: knowledgePublicationId, sha256: knowledgeSourceSha256 },
  });
  expect(republished).toEqual({ state: 'not-found', status: 404 });

  for (const body of [
    knowledgePublicDto({ canonicalBytes: '@@@' }),
    knowledgePublicDto({ canonicalBytes: Buffer.from('{', 'utf8').toString('base64') }),
    knowledgePublicDto({ sha256: 'gg' }),
    knowledgePublicDto({ sourceSha256: undefined }),
    knowledgePublicDto({ sourceSha256: 'gg' }),
    knowledgePublicDto({ projectionSha256: undefined }),
    knowledgePublicDto({ projectionSha256: 'invalid' }),
    knowledgePublicDto({ title: '' }),
    knowledgePublicDto({ language: 1 }),
    knowledgePublicDto({ authorId: 'Anonymous' }),
    knowledgePublicDto({ publishedAt: 'soon' }),
    knowledgePublicDto({ subjectIds: ['bad'] }),
    'not-json',
    null,
    { document: null },
  ])
    expect(admitKnowledgePublicResponse(200, body, live).state).toBe('unavailable');

  const { client } = clientFor(() => Response.json({ document: { extra: true } }, { status: 200 }));
  expect(await readKnowledgePublicDocument(client, live)).toEqual({ state: 'unavailable', status: 502 });
});

test('copy reports success, permission denial and missing clipboard', async () => {
  expect(await copyKnowledgeCitation('https://site.test/cite', null)).toBe('unavailable');
  expect(await copyKnowledgeCitation('https://site.test/cite', { writeText: async () => undefined })).toBe('success');
  expect(
    await copyKnowledgeCitation('https://site.test/cite', {
      writeText: async () => {
        throw Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
      },
    }),
  ).toBe('denied');
  expect(
    await copyKnowledgeCitation('https://site.test/cite', {
      writeText: async () => {
        throw new Error('offline');
      },
    }),
  ).toBe('unavailable');
});

test('a missing exact document stays anonymous and private across the server and route caches', async () => {
  const { Route } = await import('../src/routes/knowledge/documents/$id');
  expect(Route.options).toMatchObject({ staleTime: 0, gcTime: 0, shouldReload: true });
  expect(Route.options.staticData?.publicCache).not.toBe(true);
  expect(await readKnowledgeDocument({ data: knowledgeExactRequest })).toEqual({ state: 'not-found', status: 404 });
  expect(responseHeaders.get('cache-control')).toBe('private, no-store');
  expect(mounted.calls).toHaveLength(1);
  const request = mounted.calls[0]!;
  expect(request.headers.has('authorization')).toBe(false);
  expect(new URL(request.url).searchParams.get('revisionId')).toBe(knowledgeRevisionId);
});

test('public wire verifies disclosed bytes while retaining a different immutable source citation digest', async () => {
  const dto = knowledgePublicDto({ sourceSha256: 'b'.repeat(64) });
  dto.document.sha256 = createHash('sha256')
    .update(Buffer.from(String(dto.document.canonicalBytes), 'base64'))
    .digest('hex');
  const native = clientFor(() => Response.json(dto));
  const read = await readKnowledgePublicDocument(native.client, knowledgeExactRequest);
  expect(read.state).toBe('ready');
  if (read.state !== 'ready') throw new Error('Expected admitted disclosed bytes');
  expect(read.document.sourceSha256).toBe('b'.repeat(64));
  expect(read.document.sha256).toBe(dto.document.sha256);
  const corrupt = clientFor(() => Response.json({ ...dto, document: { ...dto.document, sha256: 'f'.repeat(64) } }));
  expect(await readKnowledgePublicDocument(corrupt.client, knowledgeExactRequest)).toEqual({
    state: 'unavailable',
    status: 502,
  });
});
