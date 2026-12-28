import { bundledRelease } from '@rezics/definitions/bundled';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import {
  ReadingDayChangeSchema,
  ReadingDayPageSchema,
  ReadingDayQuerySchema,
  ReadingDayReceiptSchema,
} from '@rezics/operations/reading-day';
import { t } from 'elysia';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import type { Access } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { strict } from './collection-schema-validation.ts';
import { changeReadingDay } from './reading-day-commands.ts';
import { readReadingDaysPage } from './reading-day-read.ts';

type Dependencies = { pool: Pool; clock: KernelClock; access: () => Access; tokens: KeyRing };

export function readingDayRoutes(app: ReturnType<typeof createApp>, deps: Dependencies) {
  const detail = {
    'x-exposure': 'gate:reading_progress',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': Object.keys(bundledRelease.types),
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
  };
  const problems = {
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    503: problemSchema(
      'semantic_not_ready',
      'dependency_unavailable',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
    ),
  };
  return app
    .get(
      '/v1/libraryReadingDays',
      {
        query: ReadingDayQuerySchema,
        transform: ({ request, set }) => {
          set.headers['cache-control'] = 'private, no-store';
          const query = new URL(request.url).searchParams;
          if (
            [...query.keys()].some(
              (key) => !Object.hasOwn(ReadingDayQuerySchema.properties, key) || query.getAll(key).length !== 1,
            )
          )
            throw new ProblemError('invalid_request');
        },
        detail: { ...detail, operationId: 'library_reading_day.list', 'x-action': 'progress_session:list' },
        response: {
          ...problems,
          200: ReadingDayPageSchema,
          400: problemSchema('invalid_request', 'invalid_cursor'),
          409: problemSchema('stale_cursor', 'conflict'),
        },
      },
      async ({ actor, query, admission, job, request }) =>
        admission.run('normal', job, () =>
          readReadingDaysPage({ ...deps, access: deps.access() }, actor, query, job.deadline, request.signal),
        ),
    )
    .put(
      '/v1/libraryReadingDays',
      {
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: strict(ReadingDayChangeSchema),
        transform: ({ request, set }) => {
          set.headers['cache-control'] = 'private, no-store';
          if (new URL(request.url).search) throw new ProblemError('invalid_request');
        },
        detail: {
          ...detail,
          operationId: 'library_reading_day.update',
          'x-action': 'progress_session:update',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        },
        response: {
          ...problems,
          200: ReadingDayReceiptSchema,
          400: problemSchema('invalid_request'),
          409: problemSchema('conflict'),
          410: problemSchema('command_result_erased'),
          422: problemSchema('idempotency_conflict'),
        },
      },
      async ({ actor, headers, body, admission, job, session }) => {
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          changeReadingDay(
            { pool: deps.pool, clock: deps.clock, access: deps.access() },
            actor,
            body,
            key,
            job.deadline,
          ),
        );
        session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
        return result.value;
      },
    );
}
