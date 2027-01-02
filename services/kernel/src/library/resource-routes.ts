import { isLibraryId, isLibraryQuery, isLibraryWrite, resourceKinds, targetKinds } from '@rezics/library-contract';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { t } from 'elysia';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { strict } from './collection-schema-validation.ts';
import {
  changeResource,
  resourceRead,
  resourceWrite,
  visitResources,
  type ResourceDependencies,
} from './resource-authority.ts';
import { getResource, listResources } from './resource-store.ts';

function detail(verb: 'list' | 'get' | 'put') {
  return {
    operationId: 'library_resource.' + verb,
    'x-action': verb === 'put' ? resourceWrite : resourceRead,
    'x-authority-anchor': 'own-account',
    // A public account card cannot identify a private resource or its organization scope.
    'x-authority-resource-types': ['library.resource'],
    'x-exposure': 'gate:personal_library',
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(verb === 'put' && { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) }),
  };
}

export function libraryResourceRoutes(app: ReturnType<typeof createApp>, deps: ResourceDependencies) {
  const path = '/v1/accounts/:accountId/library-resources';
  const item = `${path}/:id`;
  const closed = { additionalProperties: false } as const;
  const accountId = t.String({ format: 'uuid' });
  const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' });
  const scope = t.String({
    pattern: '^(personal|organization:[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$',
  });
  const params = t.Object({ accountId, id }, closed);
  const name = t.String({ minLength: 1, maxLength: 160 });
  const kind = t.Enum(resourceKinds);
  const revision = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
  const cursor = t.String({ minLength: 1, maxLength: 4096 });
  const target = t.Object(
    {
      id,
      name,
      kind: t.Enum(targetKinds),
      repositoryId: t.Optional(id),
      relativePath: t.Optional(t.String({ minLength: 1, maxLength: 512 })),
      url: t.Optional(t.String({ pattern: '^https://', maxLength: 2048 })),
    },
    closed,
  );
  const fields = {
    kind,
    name,
    description: t.Optional(t.String({ maxLength: 2048 })),
    subjectId: t.Optional(
      t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' }),
    ),
    tags: t.Optional(t.Array(t.String({ minLength: 1, maxLength: 64 }), { maxItems: 32, uniqueItems: true })),
    targets: t.Array(target, { maxItems: 64 }),
  };
  const resource = t.Object({ ...fields, id, revision }, closed);
  const failures = {
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('platform_closed', 'forbidden', 'account_suspended'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'dependency_unavailable',
      'partition_unavailable',
      'transaction_retry_exhausted',
    ),
  };

  return app
    .get(
      path,
      {
        params: t.Object({ accountId }, closed),
        query: t.Object(
          {
            scope,
            query: t.Optional(t.String({ maxLength: 120 })),
            kind: t.Optional(kind),
            repositoryId: t.Optional(id),
            cursor: t.Optional(cursor),
            limit: t.Optional(t.Integer({ minimum: 1, maximum: 50 })),
          },
          closed,
        ),
        response: {
          200: t.Object({ items: t.Array(resource, { maxItems: 50 }), next: t.Union([cursor, t.Null()]) }, closed),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          409: problemSchema('stale_cursor'),
          ...failures,
        },
        detail: detail('list'),
      },
      ({ actor, params, query, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (!isLibraryQuery(query)) throw new ProblemError('invalid_request');
        const context = { ...deps, actor, accountId: params.accountId, deadline: job.deadline };
        return admission.run('normal', job, () =>
          visitResources(context, query.scope, (db, visit) => listResources(db, deps.tokens, visit, query)),
        );
      },
    )
    .get(
      item,
      {
        params,
        query: t.Object({ scope }, closed),
        response: {
          200: t.Object({ resource: t.Union([resource, t.Null()]) }, closed),
          400: problemSchema('invalid_request'),
          ...failures,
        },
        detail: detail('get'),
      },
      ({ actor, params, query, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if (!isLibraryId(params.id)) throw new ProblemError('invalid_request');
        const context = { ...deps, actor, accountId: params.accountId, deadline: job.deadline };
        return admission.run('normal', job, () =>
          visitResources(context, query.scope, async (db, { owner }) => ({
            resource: await getResource(db, owner, params.id),
          })),
        );
      },
    )
    .put(
      item,
      {
        params,
        headers: t.Object({
          [IDEMPOTENCY_HEADER]: t.String({
            minLength: 3,
            maxLength: 1024,
            description: 'Use a lowercase UUIDv4 or UUIDv7.',
          }),
        }),
        body: strict(
          t.Object(
            {
              scope,
              expectedRevision: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
              draft: t.Union([t.Object(fields, closed), t.Null()]),
            },
            closed,
          ),
        ),
        response: {
          200: t.Object({ id, revision }, closed),
          400: problemSchema('invalid_request'),
          409: problemSchema('conflict'),
          410: problemSchema('command_result_erased'),
          413: problemSchema('content_too_large'),
          422: problemSchema('idempotency_conflict'),
          ...failures,
        },
        detail: detail('put'),
      },
      async ({ actor, params, headers, body, admission, job, set, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        const change = { ...body, id: params.id, commandId: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]) };
        if (!isLibraryWrite(change)) throw new ProblemError('invalid_request');
        const context = { ...deps, actor, accountId: params.accountId, deadline: job.deadline };
        const result = await admission.run('normal', job, () => changeResource(context, change));
        session.record(result);
        return result.value;
      },
    );
}
