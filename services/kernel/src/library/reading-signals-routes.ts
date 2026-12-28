import { bundledRelease } from '@rezics/definitions/bundled';
import { FicIdSchema } from '@rezics/operations/fic';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import {
  ReadingSignalsSchema,
  ReadingFeedbackChangeSchema,
  OwnReadingFeedbackSchema,
} from '@rezics/operations/reading-signals';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { GrantDeniedError } from '../access/contract/errors.ts';
import type { KernelClock } from '../clock.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import type { Access } from '../request/access.ts';
import { strict } from './collection-schema-validation.ts';
import { createReadingFeedback } from './reading-feedback.ts';
import { readReadingSignals } from './reading-signals.ts';

function detail(operation: 'get' | 'put' | 'delete') {
  const write = operation !== 'get';
  return {
    operationId: 'reading_feedback.' + operation,
    'x-exposure': 'gate:reading_progress',
    'x-action': write ? 'progress_session:update' : 'progress_session:list',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': Object.keys(bundledRelease.types),
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(write ? { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
  };
}

async function change(work: () => ReturnType<ReturnType<typeof createReadingFeedback>['change']>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    throw error;
  }
}

export function readingSignalsRoutes(
  app: ReturnType<typeof createApp>,
  deps: { pool: Pool; access: () => Access; routeKey: Uint8Array; clock?: KernelClock },
) {
  const dependencies = () => ({ ...deps, access: deps.access() });
  const closed = { additionalProperties: false };
  const params = t.Object({ id: FicIdSchema }, closed);
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) });
  const problems = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    503: problemSchema(
      'semantic_not_ready',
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
      '/v1/subjects/:id/readingSignals',
      {
        params,
        response: { 200: strict(ReadingSignalsSchema), ...problems },
        detail: {
          operationId: 'reading_signals.summary',
          'x-action': 'subject:read',
          'x-exposure': 'public',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ actor, params, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => readReadingSignals(dependencies(), actor, params.id, job.deadline));
      },
    )
    .get(
      '/v1/libraryReadingFeedback/:id',
      {
        params,
        response: {
          200: strict(t.Object({ item: t.Union([OwnReadingFeedbackSchema, t.Null()]) }, closed)),
          ...problems,
        },
        detail: detail('get'),
      },
      async ({ actor, params, request, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          createReadingFeedback(dependencies()).read(actor, params.id, job.deadline, request.signal),
        );
      },
    )
    .put(
      '/v1/libraryReadingFeedback/:id',
      {
        params,
        headers,
        body: strict(ReadingFeedbackChangeSchema),
        response: { 200: t.Object({ subjectId: FicIdSchema, revision: FicIdSchema }, closed), ...failures },
        detail: detail('put'),
      },
      async ({ actor, params, body, headers, session, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          change(() => createReadingFeedback(dependencies()).change(actor, params.id, body, key, job.deadline)),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        return result.value;
      },
    )
    .delete(
      '/v1/libraryReadingFeedback/:id',
      {
        params,
        headers,
        query: t.Object({ revision: FicIdSchema }, closed),
        response: { 204: t.Void(), ...failures },
        detail: detail('delete'),
      },
      async ({ actor, params, request, query, headers, session, job, admission, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        if ([...new URL(request.url).searchParams.keys()].join(',') !== 'revision')
          throw new ProblemError('invalid_request');
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          change(() =>
            createReadingFeedback(dependencies()).change(
              actor,
              params.id,
              { revision: query.revision },
              key,
              job.deadline,
            ),
          ),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        set.status = 204;
      },
    );
}
