import { afterAll, expect, spyOn, test } from 'bun:test';
import { toOpenAPISchema } from '@elysia/openapi';
import { RELEASE_FORMAT, RELEASE_LIMITS, validateRelease } from '@rezics/definitions';
import canonicalize from 'canonicalize';
import { ADMISSION_LIMITS } from '../../src/http/admission.ts';
import { t } from 'elysia';
import { kernelContract } from '../../scripts/openapi.ts';
import { createPool } from '../../src/database/pool.ts';
import { createApp } from '../../src/http/app.ts';
import {
  bodyBytes,
  bodyLimitOf,
  bodyWireBytes,
  DEFAULT_BODY_LIMIT,
  MAX_BODY_LIMIT,
  MAX_HTTP_BODY_LIMIT,
  requestBody,
} from '../../src/http/body.ts';
import { LIBRARY_ARCHIVE_LIMITS } from '../../src/library/library-archive.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { customMethodPath } from '../../src/http/custom-method.ts';
import { openApiDocument } from '../../src/http/openapi.ts';

const pool = createPool('postgres://kernel.invalid/openapi');
afterAll(() => pool.end());
const schema = t.Object({ count: t.Integer(), enabled: t.Boolean() }, { additionalProperties: false });
const detail = {
  operationId: 'probe.bounded_openapi',
  'x-action': 'probe:read',
  'x-exposure': 'public',
  security: [{ bearerAuth: [] }, {}],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function operationsOf(document: unknown): Record<string, unknown>[] {
  if (!isRecord(document) || !isRecord(document.paths)) throw new TypeError('OpenAPI paths are unavailable');
  const operations: Record<string, unknown>[] = [];
  for (const path of Object.values(document.paths))
    if (isRecord(path))
      for (const operation of Object.values(path)) if (isRecord(operation)) operations.push(operation);
  return operations;
}

function probe() {
  return createApp({ pool }).post('/bounded-openapi', { body: schema, detail }, ({ body, request }) => {
    expect(bodyWireBytes(request)).toBeGreaterThan(0);
    expect(Object.isFrozen(requestBody(request))).toBe(true);
    expect(bodyBytes(request)).toBe(requestBody(request)!.bytes);
    return body;
  });
}

test('the actual kernel generation caller retains closed subject and typed JSON request schemas', async () => {
  const document = JSON.parse(await kernelContract());
  const subject = document.paths['/v1/subjects'].post.requestBody.content;
  expect(Object.keys(subject)).toEqual(['application/json']);
  expect(subject['application/json'].schema).toEqual({
    type: 'object',
    additionalProperties: false,
    required: ['type', 'labels'],
    properties: {
      type: { type: 'string' },
      labels: { type: 'object', patternProperties: { '^.*$': {} } },
      descriptions: { type: 'object', patternProperties: { '^.*$': {} } },
      aliases: { type: 'object', patternProperties: { '^.*$': {} } },
      statements: { type: 'object', patternProperties: { '^.*$': {} } },
    },
  });
  const search = document.paths['/v1/subjects:search'].post.requestBody.content['application/json'].schema;
  expect(search).toMatchObject({ additionalProperties: false, properties: { limit: { type: 'integer' } } });
  const kernel = createKernel({ pool, routeKey: new Uint8Array(32) });
  expect(openApiDocument(kernel)).toEqual(document);
  const operations = operationsOf(document);
  const record = operations.find((operation) => operation.operationId === 'progress_session.record');
  const continued = operations.find((operation) => operation.operationId === 'library_continue.list');
  const feed = operations.find((operation) => operation.operationId === 'feed_item.list');
  expect(record).toMatchObject({
    'x-action': 'progress_session:update',
    'x-exposure': 'gate:reading_progress',
    security: [{ bearerAuth: [] }],
    'x-rate-limit': { family: 'write', units: 1 },
  });
  expect(continued).toMatchObject({
    'x-action': 'library_entry:list',
    'x-exposure': 'gate:personal_library',
    security: [{ bearerAuth: [] }],
  });
  expect(feed).toMatchObject({
    'x-action': 'feed_item:list',
    'x-exposure': 'public',
    security: [{}, { bearerAuth: [] }],
  });
});

test('bounded global parsing preserves the real code-first schema without mutating parser hooks', async () => {
  const app = probe();
  const route = app.routes.find((route) => route.path === '/bounded-openapi')!;
  const parsers = route.hooks!.parse;
  // The installed generator sees only the global function parser and emits empty content.
  const native = toOpenAPISchema(app, { staticFile: false });
  expect((native.paths['/bounded-openapi']!.post!.requestBody as { content: Record<string, unknown> }).content).toEqual(
    {},
  );
  const document = openApiDocument(app);
  expect(document.paths['/bounded-openapi']!.post!.requestBody).toEqual({
    required: true,
    content: { 'application/json': { schema } },
  });
  expect(route.hooks!.parse).toBe(parsers);
  const response = await app.handle(
    new Request('http://kernel.test/bounded-openapi', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"count":2,"enabled":true}',
    }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ count: 2, enabled: true });
});

test('generation preserves actual self-parsing declarations and never invents a raw body schema', async () => {
  const kernel = createKernel({ pool, routeKey: new Uint8Array(32) });
  const native = toOpenAPISchema(kernel, { staticFile: false });
  const document = openApiDocument(kernel);
  const board = document.paths['/v1/audiences']!.post!.requestBody!;
  const nativeBody = native.paths['/v1/audiences']!.post!.requestBody as { content: Record<string, unknown> };
  expect(nativeBody.content['application/json']).toEqual(board.content!['application/json']);
  const rawDetail = { ...detail, 'x-body-mode': 'raw' };
  const app = createApp({ pool }).post('/raw-openapi', { detail: rawDetail }, ({ body }) => [...(body as Uint8Array)]);
  expect(openApiDocument(app).paths['/raw-openapi']!.post!.requestBody).toBeUndefined();
  const request = () =>
    new Request('http://kernel.test/raw-openapi', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Uint8Array([255, 0, 123]),
    });
  // Compile before counting request-path parsing work.
  expect((await app.handle(request())).status).toBe(200);
  const parse = spyOn(JSON, 'parse');
  const decode = spyOn(TextDecoder.prototype, 'decode');
  let response: Response;
  try {
    response = await app.handle(request());
    expect(parse).not.toHaveBeenCalled();
    expect(decode).not.toHaveBeenCalled();
  } finally {
    parse.mockRestore();
    decode.mockRestore();
  }
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([255, 0, 123]);
});

test('native typed400, strict JSON and wire caps survive generation', async () => {
  const app = probe();
  openApiDocument(app);
  for (const body of ['{"count":"2","enabled":true}', '{broken', '{"count":2,"enabled":true,"extra":1}']) {
    const response = await app.handle(
      new Request('http://kernel.test/bounded-openapi', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      }),
    );
    expect(response.status).toBe(400);
    expect(response.headers.get('content-type')).toBe('application/problem+json');
    expect(await response.json()).toMatchObject({ code: 'invalid_request', status: 400 });
  }
  expect(DEFAULT_BODY_LIMIT).toBe(1_048_576);
  expect(MAX_BODY_LIMIT()).toBe(4_259_840);
  const oversized = await app.handle(
    new Request('http://kernel.test/bounded-openapi', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: ' '.repeat(DEFAULT_BODY_LIMIT + 1),
    }),
  );
  expect(oversized.status).toBe(413);
});

test('the mounted Definitions route enforces its larger wire cap before decoding or effects', async () => {
  const kernel = createKernel({ pool, routeKey: new Uint8Array(32) });
  const document = openApiDocument(kernel);
  expect(document.paths['/v1/definitions/releases']!.post!['x-body-limit']).toBe(MAX_BODY_LIMIT());
  for (const [bytes, status] of [
    [DEFAULT_BODY_LIMIT + 1, 400],
    [MAX_BODY_LIMIT(), 400],
    [MAX_BODY_LIMIT() + 1, 413],
  ]) {
    // Malformed JSON cannot reach authentication, publication, or the invalid database pool.
    const response = await kernel.handle(
      new Request('http://kernel.test/v1/definitions/releases', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: ' '.repeat(bytes! - 1) + '{',
      }),
    );
    expect(response.status).toBe(status!);
    expect(await response.json()).toMatchObject({ code: status === 413 ? 'content_too_large' : 'invalid_request' });
  }
});

test('a maximum canonical release in its compact envelope reaches native release validation', async () => {
  const release = {
    format: RELEASE_FORMAT,
    catalogue: { id: 'https://kernel.test/catalogue', version: '1' },
    generator: { name: '', version: '1' },
    prefixes: {},
    types: {},
    properties: {},
  };
  release.generator.name = 'x'.repeat(RELEASE_LIMITS.bytes - Buffer.byteLength(canonicalize(release)!));
  expect(Buffer.byteLength(canonicalize(release)!)).toBe(RELEASE_LIMITS.bytes);
  expect(validateRelease(release)).toEqual([]);
  // An equal-width invalid format produces a release-validation pointer, before any database effect.
  release.format = RELEASE_FORMAT.replace(/1$/, '0');
  const releasePool = createPool(process.env.DATABASE_URL!);
  try {
    // This mounted route reads its exposure gate before domain release validation.
    await releasePool.query(
      `INSERT INTO access.exposure_opening (route, "group", valid, transaction_id)
       VALUES (0, 'definition_publication', '[2020-01-01,)', $1)`,
      [Bun.randomUUIDv7()],
    );
    const kernel = createKernel({
      pool: releasePool,
      routeKey: new Uint8Array(32),
      access: {
        async authenticate() {
          return {
            kind: 'account',
            accountId: '019a1b2c-3d4e-7000-8000-000000000001',
            clientId: 'body-limit',
            requestedBy: null,
            authnEpoch: 0,
            scopes: ['definitions:publish'],
          };
        },
        async authorize() {
          throw new Error('release validation must precede command authorization');
        },
      },
      writeRate: {
        async spend() {
          return { allowed: true };
        },
      },
    });
    const response = await kernel.handle(
      new Request('http://kernel.test/v1/definitions/releases', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer probe',
          'idempotency-key': '"maximum-release"',
        },
        body: JSON.stringify({ release }),
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: 'invalid_request',
      errors: [{ pointer: '/release/format', code: 'invalid_format' }],
    });
  } finally {
    await releasePool.end();
  }
});

test('native ingress reservations refuse excess requests before reading and release after responses', async () => {
  const budget = (ADMISSION_LIMITS.permits + ADMISSION_LIMITS.queue) * DEFAULT_BODY_LIMIT + 2 * MAX_BODY_LIMIT();
  const capacity = Math.floor(budget / DEFAULT_BODY_LIMIT);
  const app = probe();
  const controllers: ReadableStreamDefaultController<Uint8Array>[] = [];
  const pending: Promise<Response>[] = [];
  const request = (body: ReadableStream<Uint8Array>) =>
    new Request('http://kernel.test/bounded-openapi', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      duplex: 'half',
    } as RequestInit);
  try {
    for (let index = 0; index < capacity; index++) {
      const reading = Promise.withResolvers<void>();
      const body = new ReadableStream<Uint8Array>(
        {
          start(controller) {
            controllers.push(controller);
          },
          pull() {
            reading.resolve();
            return new Promise<void>(() => {});
          },
        },
        { highWaterMark: 0 },
      );
      pending.push(app.handle(request(body)));
      await reading.promise;
    }
    let reads = 0;
    const excess = () =>
      request(
        new ReadableStream<Uint8Array>(
          {
            pull(controller) {
              reads++;
              controller.enqueue(new TextEncoder().encode('{}'));
              controller.close();
            },
          },
          { highWaterMark: 0 },
        ),
      );
    const refused = await app.handle(excess());
    expect(refused.status, JSON.stringify(await refused.clone().json())).toBe(503);
    expect(refused.headers.get('retry-after')).toBe('1');
    expect(await refused.json()).toMatchObject({ code: 'overloaded' });
    expect(reads).toBe(0);
  } finally {
    const responses: Response[] = [];
    // Drain one reader at a time so command admission does not become the limiting budget.
    for (const [index, controller] of controllers.entries()) {
      controller.enqueue(new TextEncoder().encode('{"count":2,"enabled":true}'));
      controller.close();
      responses.push(await pending[index]!);
    }
    const failures = await Promise.all(
      responses
        .filter((response) => response.status !== 200)
        .map(async (response) => ({ status: response.status, body: await response.json() })),
    );
    expect(failures).toEqual([]);
    expect(responses.every((response) => response.status === 200)).toBe(true);
  }
  const next = await app.handle(
    new Request('http://kernel.test/bounded-openapi', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"count":2,"enabled":true}',
    }),
  );
  expect(next.status).toBe(200);
});

test.each([1, 8, 64])('body ingress only consults the selected route with %i unrelated routes', async (unrelated) => {
  const app = probe();
  for (let i = 0; i < unrelated; i++) app.get(`/unrelated/${i}`, { detail }, () => 'unrelated');
  const post = () =>
    app.handle(
      new Request('http://kernel.test/bounded-openapi', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"count":1,"enabled":true}',
      }),
    );
  expect((await post()).status).toBe(200);
  const limits = spyOn(await import('../../src/http/body.ts'), 'bodyLimitOf');
  try {
    expect((await post()).status).toBe(200);
    expect(limits.mock.calls.length).toBeLessThanOrEqual(1);
  } finally {
    limits.mockRestore();
  }
});

test('all mounted body routes use the shared cap or an explicitly listed bounded parser', async () => {
  const ownParsers = new Set([
    'POST /v1/audiences',
    'POST /v1/realms/:realmId/audiences',
    'POST /v1/threads',
    'POST /v1/threads/:id/posts',
    'POST /v1/posts/:id/revisions',
    'POST /v1/reports',
    'POST /v1/sourceFences/$takedown',
    'POST /v1/media/:id/$takeDown',
    'POST /v1/webhooks/stripe',
  ]);
  const kernel = createKernel({ pool, routeKey: new Uint8Array(32) });
  const seenOwnParsers = new Set<string>();
  let shared = 0;
  let largest = DEFAULT_BODY_LIMIT;
  for (const route of kernel.routes) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(route.method)) continue;
    const key = `${route.method} ${route.path}`;
    if (ownParsers.has(key)) {
      expect(route.hooks?.parse).toBeDefined();
      seenOwnParsers.add(key);
      continue;
    }
    const metadata = route.hooks?.detail as Record<string, unknown> | undefined;
    const limit = typeof metadata?.['x-body-limit'] === 'number' ? metadata['x-body-limit'] : DEFAULT_BODY_LIMIT;
    largest = Math.max(largest, limit);
    let reads = 0;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          reads++;
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    const path = customMethodPath(route.path.replace(/:[^/]+/g, '019a1b2c-3d4e-7000-8000-000000000001'));
    const response = await kernel.handle(
      new Request(`http://kernel.test${path}`, {
        method: route.method,
        headers: { 'content-type': 'application/json', 'content-length': String(limit + 1) },
        body,
        duplex: 'half',
      } as RequestInit),
    );
    expect(response.status, key).toBe(413);
    expect(await response.json(), key).toMatchObject({ code: 'content_too_large' });
    expect(reads, key).toBe(0);
    shared++;
  }
  expect([...seenOwnParsers].sort()).toEqual([...ownParsers].sort());
  expect(shared).toBeGreaterThan(0);
  const catalogueMaximum = Math.max(
    DEFAULT_BODY_LIMIT,
    MAX_BODY_LIMIT(),
    ...kernel.routes.map((route) => bodyLimitOf(route.hooks?.detail as Record<string, unknown> | undefined)),
  );
  expect(largest).toBe(catalogueMaximum);
  const archive = kernel.routes.find((route) => route.method === 'POST' && route.path === '/v1/libraryArchiveMerges')!;
  const collection = kernel.routes.find(
    (route) => route.method === 'POST' && route.path === '/v1/libraryArchiveCollectionRecoveries',
  )!;
  expect(bodyLimitOf(archive.hooks?.detail as Record<string, unknown>)).toBe(LIBRARY_ARCHIVE_LIMITS().uploadBytes);
  const archiveWireBytes = Math.ceil(LIBRARY_ARCHIVE_LIMITS().uploadBytes / 3) * 4 + 128;
  expect(bodyLimitOf(collection.hooks?.detail as Record<string, unknown>)).toBe(archiveWireBytes);
  expect(catalogueMaximum).toBeGreaterThanOrEqual(archiveWireBytes);
  expect(MAX_HTTP_BODY_LIMIT()).toBeGreaterThanOrEqual(catalogueMaximum);
  const server = await Bun.file(new URL('../../src/server.ts', import.meta.url)).text();
  expect(server).toContain('maxRequestBodySize: MAX_HTTP_BODY_LIMIT');
});

test('public custom-method rewriting preserves raw ownership, abort and transport attribution', async () => {
  const abort = new AbortController();
  const chunk = new Uint8Array([255, 0, 123]);
  let reads = 0;
  let peerRequest: Request | undefined;
  let handledRequest: Request | undefined;
  let ownedBytes: Uint8Array | undefined;
  const rawDetail = { ...detail, 'x-body-mode': 'raw' };
  const app = createApp({
    pool,
    ratePeer(request) {
      peerRequest = request;
      return '192.0.2.1';
    },
  }).post('/raw-rewrite/$inspect', { detail: rawDetail }, ({ body, request }) => {
    handledRequest = request;
    ownedBytes = bodyBytes(request);
    expect(body).toBe(ownedBytes);
    expect(bodyWireBytes(request)).toBe(chunk.byteLength);
    return [...(body as Uint8Array)];
  });
  const request = new Request('http://kernel.test/raw-rewrite:inspect?probe=1', {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    signal: abort.signal,
    body: new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          reads++;
          controller.enqueue(chunk);
          controller.close();
        },
      },
      { highWaterMark: 0 },
    ),
    duplex: 'half',
  } as RequestInit);
  const response = await app.handle(request);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([255, 0, 123]);
  expect(reads).toBe(1);
  expect(peerRequest).toBe(request);
  expect(request.url).toBe('http://kernel.test/raw-rewrite:inspect?probe=1');
  expect(handledRequest!.url).toBe('http://kernel.test/raw-rewrite/$inspect?probe=1');
  chunk.fill(0);
  expect([...ownedBytes!]).toEqual([255, 0, 123]);
  expect(bodyBytes(handledRequest!)).toBeUndefined();
  expect(bodyWireBytes(handledRequest!)).toBeUndefined();
  abort.abort();
  expect(handledRequest!.signal.aborted).toBe(true);
});
