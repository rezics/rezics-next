import { bundledRelease } from '@rezics/definitions/bundled';
import {
  FIC_PAGE_LIMIT,
  FicCursorSchema,
  FicDraftSchema,
  FicIdSchema,
  FicItemSchema,
  FicPageSchema,
  FicRevisionSchema,
  FicUpdateSchema,
} from '@rezics/operations/fic';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { GrantDeniedError } from '../access/contract/errors.ts';
import type { KernelClock } from '../clock.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import type { Access } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { strict } from './collection-schema-validation.ts';
import { createFicShelf } from './fic.ts';

function detail(operation: 'list' | 'get' | 'create' | 'update' | 'delete') {
  const write = operation !== 'list' && operation !== 'get';
  return {
    operationId: 'fic.' + operation,
    'x-exposure': 'gate:reading_progress',
    'x-action': write ? 'progress_session:update' : 'progress_session:list',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': Object.keys(bundledRelease.types),
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(write ? { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
  };
}

type Dependencies = { pool: Pool; tokens: KeyRing; access: () => Access; clock?: KernelClock };
async function writeResult(work: () => ReturnType<ReturnType<typeof createFicShelf>['change']>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    throw error;
  }
}

export function ficRoutes(app: ReturnType<typeof createApp>, deps: Dependencies) {
  const shelf = () => createFicShelf({ ...deps, access: deps.access() });
  const closed = { additionalProperties: false };
  const params = t.Object({ id: FicIdSchema }, closed);
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) });
  const receipt = t.Object({ id: FicIdSchema, revision: FicRevisionSchema }, closed);
  const problems = {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden'),
    503: problemSchema(
      'overloaded',
      'partition_unavailable',
      'deadline_exceeded',
      'dependency_unavailable',
      'transaction_retry_exhausted',
    ),
  };
  const failures = {
    ...problems,
    409: problemSchema('conflict'),
    410: problemSchema('command_result_erased'),
    422: problemSchema('idempotency_conflict'),
  };
  return app
    .get(
      '/v1/libraryFic',
      {
        query: t.Object(
          {
            cursor: t.Optional(FicCursorSchema),
            limit: t.Optional(t.Integer({ minimum: 1, maximum: FIC_PAGE_LIMIT })),
            postId: t.Optional(FicIdSchema),
          },
          closed,
        ),
        response: { 200: strict(FicPageSchema), 409: problemSchema('stale_cursor'), ...problems },
        detail: detail('list'),
      },
      async ({ actor, query, admission, job, request, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const input = new URL(request.url).searchParams;
        if (
          [...input.keys()].some(
            (key) => !['cursor', 'limit', 'postId'].includes(key) || input.getAll(key).length !== 1,
          )
        )
          throw new ProblemError('invalid_request');
        return admission.run('normal', job, () => shelf().list(actor, query, job.deadline, request.signal));
      },
    )
    .get(
      '/v1/libraryFic/:id',
      {
        params,
        response: {
          200: strict(t.Object({ item: FicItemSchema }, closed)),
          404: problemSchema('not_found'),
          ...problems,
        },
        detail: detail('get'),
      },
      async ({ actor, params, admission, job, request, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => shelf().read(actor, params.id, job.deadline, request.signal));
      },
    )
    .post(
      '/v1/libraryFic',
      {
        headers,
        body: strict(FicDraftSchema),
        response: { 201: receipt, ...failures },
        detail: detail('create'),
      },
      async ({ actor, body, headers, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          writeResult(() => shelf().change(actor, { kind: 'create', draft: body }, key, job.deadline)),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        set.status = 201;
        return result.value;
      },
    )
    .put(
      '/v1/libraryFic/:id',
      {
        headers,
        params,
        body: strict(FicUpdateSchema),
        response: { 200: receipt, ...failures },
        detail: detail('update'),
      },
      async ({ actor, params, body, headers, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const { revision, ...draft } = body;
        const result = await admission.run('normal', job, () =>
          writeResult(() =>
            shelf().change(actor, { kind: 'update', id: params.id, revision, draft }, key, job.deadline),
          ),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        return result.value;
      },
    )
    .delete(
      '/v1/libraryFic/:id',
      {
        headers,
        params,
        query: t.Object({ revision: FicRevisionSchema }, closed),
        response: { 204: t.Void(), ...failures },
        detail: detail('delete'),
      },
      async ({ actor, params, query, headers, admission, job, session, set, request }) => {
        set.headers['cache-control'] = 'private, no-store';
        if ([...new URL(request.url).searchParams.keys()].join(',') !== 'revision')
          throw new ProblemError('invalid_request');
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          writeResult(() =>
            shelf().change(actor, { kind: 'delete', id: params.id, revision: query.revision }, key, job.deadline),
          ),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        set.status = 204;
      },
    );
}
