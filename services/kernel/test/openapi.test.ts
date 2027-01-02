import { readOpenApi } from './support/committed-openapi.ts';
import { ACTION_CONTRACT, actionManifest } from '../scripts/action-manifest.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { toOpenAPISchema, withHeaders } from '@elysia/openapi';
import { Elysia, t } from 'elysia';
import { parseExposure } from '../src/access/gates/declaration.ts';
import { idempotencyKeyOf } from '../src/http/idempotency-key.ts';
import { MAX_BODY_LIMIT } from '../src/http/body.ts';
import { expectClaimReview } from './community/realm-claim-review-openapi.ts';
import type { OpenAPIV3_1 } from 'openapi-types';
import { CONTRACT, kernelContract } from '../scripts/openapi.ts';
import { createPool } from '../src/database/pool.ts';
import { createApp } from '../src/http/app.ts';
import { formatDocument, isProblemSchema, openApiDocument, problemVariants } from '../src/http/openapi.ts';
import { problemSchema } from '../src/http/problem.ts';
import { COPY_CONDITION_CHOICES } from '../src/library/contract/copy-values.ts';

const pool = createPool('postgres://kernel.invalid/openapi');
afterAll(() => pool.end());

const Thing = t.Object({ id: t.String({ format: 'uuid' }), name: t.String() }, { additionalProperties: false });
const create = {
  operationId: 'thing.create',
  summary: 'Create a thing',
  'x-action': 'thing:create',
  security: [{ bearerAuth: [] }],
  responses: { 201: { description: 'The created thing' } },
};
const read = { operationId: 'thing.get', 'x-action': 'thing:read', security: [{ bearerAuth: [] }, {}] };
const app = createApp({ pool })
  .post(
    '/v1/things',
    {
      headers: t.Object({ 'idempotency-key': t.String({ maxLength: 255 }) }),
      body: t.Object({ name: t.String({ minLength: 1 }) }, { additionalProperties: false }),
      response: {
        201: withHeaders(Thing, { 'rezics-session-token': t.String() }),
        400: problemSchema('invalid_request'),
        503: withHeaders(problemSchema('overloaded', 'partition_unavailable'), { 'retry-after': t.String() }),
      },
      detail: create,
    },
    ({ body, set }) => {
      set.status = 201;
      return { id: '00000000-0000-7000-8000-000000000000', name: body.name };
    },
  )
  .get(
    '/v1/things/:id',
    {
      params: t.Object({ id: t.String({ format: 'uuid' }) }),
      response: { 200: Thing, 404: problemSchema('not_found') },
      detail: read,
    },
    ({ params }) => ({ id: params.id, name: 'thing' }),
  );

type Operation = OpenAPIV3_1.OperationObject & Record<string, unknown>;
const document = openApiDocument(app);
const operation = (path: string, method: 'get' | 'post') => document.paths![path]![method] as Operation;
const response = (op: Operation, status: string) => op.responses![status] as OpenAPIV3_1.ResponseObject;

test('error responses are problem documents with their codes', () => {
  const created = operation('/v1/things', 'post');
  const unavailable = response(created, '503');
  expect(Object.keys(unavailable.content!)).toEqual(['application/problem+json']);
  const schema = unavailable.content!['application/problem+json']!.schema;
  expect(isProblemSchema(schema)).toBe(true);
  const variants = problemVariants(schema)!;
  expect(variants.map(({ code }) => code)).toEqual(['overloaded', 'partition_unavailable']);
  for (const { code, properties } of variants) {
    expect(properties.code).toMatchObject({ const: code });
    expect(properties.status).toMatchObject({ const: 503 });
    expect(properties.retryable).toEqual({ type: 'boolean', const: true });
  }
  expect(unavailable.description).toBe('Overloaded; Partition unavailable');
  expect(Object.keys(unavailable.headers ?? {})).toEqual(['retry-after']);
  expect(Object.keys(response(created, '400').content!)).toEqual(['application/problem+json']);
  expect(response(operation('/v1/things/{id}', 'get'), '404').description).toBe('Not found');
});

test('authored response members, operation ids and extensions survive generation', () => {
  const created = operation('/v1/things', 'post');
  const success = response(created, '201');
  expect(success.description).toBe('The created thing');
  expect(Object.keys(success.content!)).toEqual(['application/json']);
  expect(success.content!['application/json']!.schema).toMatchObject({ required: ['id', 'name'] });
  expect(Object.keys(success.headers ?? {})).toEqual(['rezics-session-token']);
  expect(created).toMatchObject({
    operationId: 'thing.create',
    summary: 'Create a thing',
    'x-action': 'thing:create',
    security: [{ bearerAuth: [] }],
  });
  expect(operation('/v1/things/{id}', 'get')).toMatchObject({
    operationId: 'thing.get',
    'x-action': 'thing:read',
    security: [{ bearerAuth: [] }, {}],
  });
});

test('request bodies are JSON only and hidden routes are left out', () => {
  const created = operation('/v1/things', 'post');
  const body = created.requestBody as OpenAPIV3_1.RequestBodyObject;
  expect(Object.keys(body.content)).toEqual(['application/json']);
  expect(created.parameters).toEqual([
    {
      name: 'idempotency-key',
      in: 'header',
      required: true,
      schema: { type: 'string', maxLength: 255 },
      description: expect.stringContaining('double-quoted Structured Field string'),
      example: expect.any(String),
    },
  ]);
  const { example } = created.parameters![0] as OpenAPIV3_1.ParameterObject;
  expect(idempotencyKeyOf(example)).toBe(JSON.parse(example));
  expect(Object.keys(document.paths!)).toEqual(['/v1/things', '/v1/things/{id}']);
});

test('global body parser restores JSON schemas and preserves raw request content types', () => {
  const build = (withGlobalParser: boolean) => {
    const app = (withGlobalParser ? createApp({ pool }).onParse('global', async () => ({})) : createApp({ pool }))
      .post(
        '/v1/global-body',
        { body: t.Object({ name: t.String() }), detail: { operationId: 'global.body' } },
        () => ({ ok: true }),
      )
      .post(
        '/v1/raw-body',
        {
          detail: {
            operationId: 'raw.body',
            'x-body-mode': 'raw',
            requestBody: {
              required: true,
              content: {
                'text/plain': { schema: { type: 'string' } },
                'application/octet-stream': { schema: { type: 'string', format: 'binary' } },
              },
            },
          } as never,
        },
        () => ({ ok: true }),
      );
    return app;
  };

  const withoutHook = build(false);
  const withHook = build(true);
  const rawGenerated = toOpenAPISchema(withHook, { staticFile: false }).paths['/v1/global-body']?.post?.requestBody;
  console.log('Global parser generated request body:', JSON.stringify(rawGenerated));
  expect((rawGenerated as { content?: unknown } | undefined)?.content).toEqual({});

  const withoutHookDocument = openApiDocument(withoutHook);
  const withHookDocument = openApiDocument(withHook);
  expect(withHookDocument).toEqual(withoutHookDocument);

  const globalBody = withHookDocument.paths['/v1/global-body']!.post!.requestBody!;
  expect(Object.keys(globalBody.content!)).toEqual(['application/json']);
  expect(globalBody.content!['application/json']!.schema).toMatchObject({
    type: 'object',
    properties: { name: { type: 'string' } },
    required: ['name'],
  });

  const rawBody = withHookDocument.paths['/v1/raw-body']!.post!.requestBody!;
  expect(Object.keys(rawBody.content!)).toEqual(['application/octet-stream', 'text/plain']);
});

test('generation refuses an error response that is not a problem and an unknown security scheme', () => {
  const bare = new Elysia().get('/v1/bare', { response: { 404: t.Object({ message: t.String() }) } }, () => {
    throw new Error('unreachable');
  });
  expect(() => openApiDocument(bare)).toThrow('GET /v1/bare 404: error responses are problem documents');
  const cookie = { security: [{ cookieSession: [] }] };
  const unknown = new Elysia().get('/v1/cookie', { detail: cookie }, () => 'ok');
  expect(() => openApiDocument(unknown)).toThrow('GET /v1/cookie: unknown security scheme cookieSession');
});

test('authored closed command bodies survive an unknown transport body and global parser', () => {
  const command = t.Object(
    { metadata: t.Object({ name: t.String({ minLength: 1 }) }, { additionalProperties: false }) },
    { additionalProperties: false },
  );
  const app = createApp({ pool }).post(
    '/v1/commands',
    {
      body: t.Any(),
      detail: {
        operationId: 'command.write',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: command } },
        },
      },
    },
    () => ({ ok: true }),
  );
  const body = openApiDocument(app).paths['/v1/commands']!.post!.requestBody!;
  expect(Object.keys(body.content!)).toEqual(['application/json']);
  expect(body).toMatchObject({
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['metadata'],
          properties: {
            metadata: {
              type: 'object',
              additionalProperties: false,
              required: ['name'],
              properties: { name: { type: 'string', minLength: 1 } },
            },
          },
        },
      },
    },
  });
});

test('numeric and nullable literal unions accept their declared values without rewriting examples', () => {
  const example = { type: ['string', 'null'], const: 'unchanged' };
  const nullable = t.Object({
    source: t.Union([t.Union([t.Literal('mixed'), t.Literal('archived')]), t.Null()]),
    fixed: t.Union([t.Literal('known'), t.Null()]),
    kind: t.Literal('fixed'),
    level: t.Union([t.Literal(0), t.Literal(2)]),
    optionalLevel: t.Union([t.Union([t.Literal(0), t.Literal(2)]), t.Null()]),
    evidence: t.Unknown({ examples: [example] }),
  });
  const route = createApp({ pool }).get(
    '/v1/nullable',
    {
      response: { 200: nullable },
      detail: { ...read, operationId: 'thing.nullable' },
    },
    () => ({
      source: null,
      fixed: null,
      kind: 'fixed' as const,
      level: 0 as const,
      optionalLevel: null,
      evidence: null,
    }),
  );
  const json = openApiDocument(route).paths['/v1/nullable']!.get!.responses!['200']!.content!['application/json']!;
  expect(json.schema).toMatchObject({
    properties: {
      source: { enum: ['mixed', 'archived', null] },
      fixed: { enum: ['known', null] },
      kind: { const: 'fixed' },
      level: { type: 'integer', enum: [0, 2] },
      optionalLevel: { type: ['integer', 'null'], enum: [0, 2, null] },
      evidence: { examples: [example] },
    },
  });
  expect((json.schema as { properties: { fixed: unknown } }).properties.fixed).not.toHaveProperty('const');
});

test('the document is OpenAPI 3.1 with the bearer scheme and stable text', () => {
  expect(document.openapi).toBe('3.1.2');
  expect(document.info).toEqual({ title: 'REZICS Kernel API', version: '0.1.0' });
  expect(document.components?.securitySchemes).toEqual({ bearerAuth: { type: 'http', scheme: 'bearer' } });
  const text = formatDocument(document);
  expect(text).toBe(formatDocument(openApiDocument(app)));
  expect(text.endsWith('}\n')).toBe(true);
  expect(Object.keys(JSON.parse(text))).toEqual(['components', 'info', 'openapi', 'paths']);
});

test('response references preserve headers and only publish reachable schemas for each projection', () => {
  const response = {
    description: 'Unavailable',
    headers: { 'Retry-After': { schema: { type: 'integer', minimum: 1 } } },
    content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Failure' } } },
  };
  const operation = { responses: { '503': response } };
  const components = {
    ...document.components,
    schemas: { Failure: { $ref: '#/components/schemas/Code' }, Code: { type: 'string' }, Unrelated: {} },
  };
  const paths = { '/a': { post: operation }, '/b': { post: operation } };
  const full = formatDocument({ ...document, components, paths });
  expect(Object.keys(JSON.parse(full).components.responses)).toHaveLength(1);
  expect(readOpenApi(full).paths).toEqual(paths);
  const exact = JSON.parse(formatDocument({ ...document, components, paths: { '/a': paths['/a'] } }));
  expect(exact.components.responses).toBeUndefined();
  expect(exact.paths['/a'].post.responses['503']).toEqual(response);
  expect(Object.keys(exact.components.schemas)).toEqual(['Code', 'Failure']);
  const index = JSON.parse(
    formatDocument({ ...document, components, paths: { '/a': { post: { operationId: 'a.post' } } } }),
  );
  expect(index.components.schemas).toEqual({});
  expect(index.components.responses).toBeUndefined();
});

describe('mounted Kernel OpenAPI', () => {
  let generated: string;
  let paths: Record<string, any>;
  let schemas: Record<string, unknown>;
  let operations: Record<string, unknown>[];
  beforeAll(async () => {
    generated = await kernelContract();
    const document = readOpenApi(generated);
    paths = document.paths;
    schemas = document.components.schemas;
    operations = Object.values(paths).flatMap((path) => Object.values<Record<string, unknown>>(path));
  });

  test('the committed contract is the document generated from the kernel app', async () => {
    if ((await Bun.file(ACTION_CONTRACT).text()) !== actionManifest(generated))
      throw new Error('contracts/actions.json is stale; regenerate the Kernel contracts');
    if ((await Bun.file(CONTRACT).text()) !== generated)
      throw new Error('contracts/openapi.json is stale; run `bun run --cwd services/kernel openapi`');
  });

  test('mounted semantics determine budget problems even for mutations borrowing read and list scopes', () => {
    for (const id of ['market.list', 'notifications.mark_seen']) {
      const operation = operations.find((candidate) => candidate.operationId === id);
      expect(operation).toMatchObject({
        'x-rate-limit': { family: 'write', units: 1 },
        responses: {
          429: { headers: { 'Retry-After': { schema: { minimum: 1 } } } },
          503: { headers: { 'Retry-After': { schema: { minimum: 1 } } } },
        },
      });
    }
    for (const id of ['collection.copy_preview', 'conversation.preview', 'publication_place.inspect_pin_advice']) {
      expect(operations.find((candidate) => candidate.operationId === id)).toMatchObject({
        'x-read-only': true,
        'x-rate-limit': { family: 'preview', units: 1 },
      });
    }
    const search = paths['/v1/subjects:search'].post;
    expect(search['x-read-only']).toBe(true);
    expect(search['x-rate-limit']).toBeUndefined();
    expect(search.responses[429]).toBeUndefined();
    const reaction = paths['/v1/threads/{id}/reaction'].put.responses[429];
    expect(problemVariants(reaction.content['application/problem+json'].schema, schemas)?.map((v) => v.code)).toEqual([
      'rate_limited',
    ]);
    const throttled = paths['/v1/threads/{id}/posts'].post.responses[429];
    expect(throttled.headers['Retry-After'].schema.anyOf).toEqual([
      { type: 'integer', minimum: 1 },
      { type: 'string', description: 'HTTP-date' },
    ]);
    const variants = problemVariants(throttled.content['application/problem+json'].schema, schemas)!;
    expect(variants.map(({ code }) => code).sort()).toEqual(['board_slow_mode', 'rate_limited']);
    expect(variants.find(({ code }) => code === 'board_slow_mode')?.required).toEqual(
      expect.arrayContaining(['retryAt', 'intervalSeconds']),
    );
    expect(variants.find(({ code }) => code === 'rate_limited')?.properties).not.toHaveProperty('retryAt');
  });

  test('read-only routes retain business refusals without claiming command receipt or event errors', () => {
    const codes = (
      operation: { responses: Record<string, { content?: Record<string, { schema?: unknown }> }> },
      status: number,
    ) =>
      problemVariants(operation.responses[status]?.content?.['application/problem+json']?.schema, schemas)
        ?.map(({ code }) => code)
        .sort();
    const game = paths['/v1/accounts/{accountId}/application-data/game-saves/{gameKey}'];
    expect(game.get.responses[410]).toBeUndefined();
    expect(game.get.responses[422]).toBeUndefined();
    expect(codes(game.put, 410)).toEqual(['command_result_erased']);
    expect(codes(paths['/v1/progressSessions/{sessionId}/journal'].patch, 422)).toEqual(['idempotency_conflict']);
    expect(codes(paths['/v1/zones/{id}:readPage'].post, 422)).toEqual(['geo_cohort_limit', 'unsupported_query']);
    expect(paths['/v1/libraryArchiveMerges/{id}/preflight'].post.responses[422]).toBeUndefined();
  });

  test('recursive message and document formats have reachable component definitions', () => {
    const schemas = JSON.parse(generated).components.schemas;
    for (const name of ['text_Document', 'blocks_Document', 'CoreDocument']) {
      expect(schemas[name]?.properties.version.const).toBe('rezics-document-v1');
      expect(schemas[name].$id).toBeUndefined();
    }
    expect(schemas.CoreNode.properties.content.items.$ref).toBe('#/components/schemas/CoreNode');
  });

  test('each declared exposure, account anchor and write budget publishes its native refusals', () => {
    const exposures = new Set<string>();
    for (const operation of operations) {
      const exposure = parseExposure(operation);
      const responses = operation.responses as Record<
        string,
        { content?: Record<string, { schema?: unknown }>; headers?: Record<string, unknown> }
      >;
      const codes = (status: number) =>
        problemVariants(responses[status]?.content?.['application/problem+json']?.schema, schemas)?.map(
          ({ code }) => code,
        ) ?? [];
      const id = String(operation.operationId);
      expect(codes(400), id).toContain('invalid_request');
      expect(codes(401), id).toEqual(expect.arrayContaining(['authentication_required', 'invalid_credentials']));
      expect(
        Object.keys(responses[401]?.headers ?? {}).map((key) => key.toLowerCase()),
        id,
      ).toContain('www-authenticate');
      if (exposure.kind === 'gate') expect(codes(403), id).toContain('platform_closed');
      if (operation['x-authority-anchor'] === 'own-account') expect(codes(403), id).toContain('forbidden');
      if (operation['x-rate-limit']) {
        expect(codes(429), id).toContain('rate_limited');
        expect(codes(503), id).toContain('rate_limit_unavailable');
      }
      expect(codes(500), id).toContain('internal_error');
      expect(codes(503), id).toEqual(expect.arrayContaining(['overloaded', 'deadline_exceeded']));
      exposures.add(exposure.kind === 'public' ? 'public' : exposure.group);
    }
    for (const group of ['public', 'personal_library', 'reading_progress', 'collections', 'agent_verification'])
      expect(exposures).toContain(group);
  });

  test('Kernel publishes bounded and authority-aware Realm claim review contracts', () => expectClaimReview(paths));

  test('both copy writes publish all allowed conditions', () => {
    for (const operation of [paths['/v1/copies'].post, paths['/v1/copies/{copyId}'].patch]) {
      const fields = operation.requestBody.content['application/json'].schema.properties;
      const values = [...COPY_CONDITION_CHOICES.map(({ id }) => id), null];
      expect(fields.mediaCondition.enum).toEqual(values);
      expect(fields.packagingCondition.enum).toEqual(values);
    }
  });

  test('definitions.import publishes the mounted catalogue import contract', () => {
    const imported = paths['/v1/definitions/imports']?.post;
    expect(imported).toMatchObject({
      operationId: 'definitions.import',
      'x-action': 'definitions:publish',
      'x-exposure': 'gate:definition_publication',
      'x-rate-limit': { family: 'write', units: 1 },
      'x-resource-types': ['semantic.context'],
      security: [{ bearerAuth: [] }],
    });
    expect(typeof imported['x-body-limit']).toBe('number');
    expect(imported.requestBody).toMatchObject({
      required: true,
      content: {
        'application/json': {
          schema: { type: 'object', additionalProperties: false, required: ['document'] },
        },
      },
    });
    expect(Object.keys(imported.requestBody.content['application/json'].schema.properties).sort()).toEqual([
      'context',
      'document',
      'expected_head',
    ]);
    expect(Object.keys(imported.responses).sort()).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
      '413',
      '429',
      '500',
      '503',
    ]);
    const operations = imported.responses['200'].content['application/json'].schema.properties.operations;
    expect(operations).toMatchObject({ additionalProperties: false, type: 'object' });
    expect(operations.properties.grant.const).toBe('definition_publication');
    expect([...operations.required].sort()).toEqual(['activate', 'admitted', 'build', 'grant', 'publish']);
  });

  test('the actual kernel generation caller retains closed subject and typed JSON request schemas', () => {
    const subject = paths['/v1/subjects'].post.requestBody.content;
    expect(Object.keys(subject)).toEqual(['application/json']);
    expect(subject['application/json'].schema).toEqual({
      type: 'object',
      additionalProperties: false,
      required: ['type', 'labels'],
      properties: {
        type: { type: 'string' },
        labels: { type: 'object', patternProperties: { '^[\\s\\S]*$': {} } },
        descriptions: { type: 'object', patternProperties: { '^[\\s\\S]*$': {} } },
        aliases: { type: 'object', patternProperties: { '^[\\s\\S]*$': {} } },
        statements: { type: 'object', patternProperties: { '^[\\s\\S]*$': {} } },
      },
    });
    const search = paths['/v1/subjects:search'].post.requestBody.content['application/json'].schema;
    expect(search.anyOf).toHaveLength(5);
    for (const variant of search.anyOf) expect(variant.additionalProperties).toBe(false);
    expect(search.anyOf[0].properties.limit).toMatchObject({ type: 'integer' });
    expect(paths['/v1/definitions/releases'].post['x-body-limit']).toBe(MAX_BODY_LIMIT());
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

  test('the mounted Kernel publishes closed review and immediate-parent context without losing reaction fields', () => {
    expect(paths['/v1/libraryShelfScorePreparation'].post.operationId).toBe('library_shelf_score.prepare');
    const page = paths['/v1/feedItems'].get.responses['200'].content['application/json'].schema;
    const variant = (schema: any, state: string) => {
      const match = schema.anyOf.find((entry: any) => entry.properties?.state?.const === state);
      if (!match) throw new Error(`Missing feed variant for state ${state}`);
      return match;
    };
    const state = (schema: any, name: string) => variant(schema, name).properties;
    const personal = page.properties.viewerPersonalActions;
    const current = variant(personal, 'current');
    const rows = current.properties.rows;
    expect(current.additionalProperties).toBe(false);
    expect(rows.maxItems).toBe(100);
    expect(state(rows.items.properties.actions, 'current').allowed.type).toBe('array');
    expect(state(personal, 'unavailable').reason.enum).toContain('response_limit');
    const variants = page.properties.feedItems.items.anyOf.map((schema: any) => schema.properties);
    const collection = variants.find(
      (variant: any) => variant.source.const === 'discovery' && variant.key.properties.kind.const === 'collection',
    ).summary;
    expect(collection.required).toContain('card');
    const cards = collection.properties.card.anyOf;
    expect(cards.map((card: any) => card.properties.membershipKind.const).sort()).toEqual(['curated', 'dynamic']);
    for (const card of cards) {
      expect(card.required).toContain('curator');
      expect(card.required).toContain('preview');
      expect(state(card.properties.curator, 'available')).toHaveProperty('destination');
      expect(state(card.properties.preview, 'available')).toHaveProperty('partial');
    }
    const continued = variants.find((variant: any) => variant.source.const === 'continue').continue;
    const libraryContinue = paths['/v1/libraryContinue'].get.responses['200'].content['application/json'].schema;
    expect(continued).toEqual(libraryContinue.properties.subjects.items);
    const subject = variants.filter((variant: any) => variant.summary.properties.subjectReactions);
    expect(subject).toHaveLength(3);
    for (const { summary } of subject) {
      const projection = summary.properties.subjectReactions;
      const counts = state(projection.properties.counts, 'available');
      expect(projection.additionalProperties).toBe(false);
      expect(projection.properties.target.properties.targetKind.const).toBe('subject');
      expect(projection.properties.target.properties.targetId.format).toBe('uuid');
      expect(Object.keys(counts.values.properties).sort()).toEqual(['insightful', 'laugh', 'like', 'love', 'sad']);
      expect(projection.properties).toHaveProperty('viewer');
    }
    const content = variants.filter((variant: any) => variant.summary.properties.reviewContext);
    const byKind = new Map<string, any>(content.map((variant: any) => [variant.key.properties.kind.const, variant]));
    expect(content).toHaveLength(3);
    expect(byKind.get('review').source.const).toBe('discovery');
    for (const kind of ['thread', 'post']) expect(byKind.get(kind).source.const).toBe('following');
    for (const { summary } of content) {
      expect(summary.additionalProperties).toBe(false);
      expect(summary.properties.reviewContext.additionalProperties).toBe(false);
      expect(Object.keys(summary.properties)).toContain('viewerReaction');
      expect(Object.keys(summary.properties)).toContain('reactions');
    }
    const review = byKind.get('review').summary.properties.reviewContext.properties;
    const citation = review.citation.anyOf.find((entry: any) => entry.properties?.question).properties;
    expect(citation.question.properties.revision.minimum).toBe(1);
    expect(citation.units.type).toBe('integer');
    expect(citation.voteRevision.minimum).toBe(1);
    const contexts = byKind.get('post').summary.properties.parentContext.anyOf;
    const parent = contexts.find((entry: any) => entry.properties.kind.const === 'reply').properties.parent;
    const available = state(parent, 'available');
    expect(available.excerpt.maxLength).toBe(160);
    expect(available.revisionId.format).toBe('uuid');
    for (const field of ['author', 'language', 'spoiler']) expect(available).toHaveProperty(field);
    expect(Object.keys(state(parent, 'removed')).sort()).toEqual(['id', 'state']);
    expect(Object.keys(state(parent, 'withheld'))).toEqual(['state']);
  });
});
