import type { KernelClock } from '../clock.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { ReadingReportPageSchema, ReadingReportQuerySchema } from '@rezics/operations/reading-report';
import { t } from 'elysia';
import type { Pool } from 'pg';
import type { createApp } from '../http/route-metadata.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import type { Access } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { readReadingReportPage } from './reading-report.ts';

export function readingReportRoutes(
  app: ReturnType<typeof createApp>,
  deps: { pool: Pool; clock: KernelClock; tokens: KeyRing; routeKey: Uint8Array; access: () => Access },
) {
  return app.get(
    '/v1/libraryReadingReport',
    {
      query: t.Object(
        { ...ReadingReportQuerySchema.properties, year: t.Numeric({ minimum: 1, maximum: 9999, multipleOf: 1 }) },
        { additionalProperties: false },
      ),
      transform: ({ request, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const query = new URL(request.url).searchParams;
        if (
          [...query.keys()].some(
            (key) => !Object.hasOwn(ReadingReportQuerySchema.properties, key) || query.getAll(key).length !== 1,
          ) ||
          !/^[1-9][0-9]{0,3}$/.test(query.get('year') ?? '')
        )
          throw new ProblemError('invalid_request');
      },
      response: {
        200: ReadingReportPageSchema,
        400: problemSchema('invalid_request', 'invalid_cursor'),
        401: problemSchema('authentication_required', 'invalid_credentials'),
        403: problemSchema('forbidden', 'platform_closed'),
        409: problemSchema('stale_cursor', 'conflict'),
        503: problemSchema(
          'semantic_not_ready',
          'dependency_unavailable',
          'overloaded',
          'partition_unavailable',
          'transaction_retry_exhausted',
          'deadline_exceeded',
        ),
      },
      detail: {
        operationId: 'library_reading_insights.report',
        'x-exposure': 'gate:reading_progress',
        'x-action': 'progress_session:list',
        security: [{ bearerAuth: [] }],
        'x-authority-anchor': 'own-account',
        'x-authority-resource-types': Object.keys(bundledRelease.types),
      },
    },
    async ({ actor, query, admission, job, request }) =>
      admission.run('normal', job, () =>
        readReadingReportPage({ ...deps, access: deps.access() }, actor, query, job.deadline, request.signal),
      ),
  );
}
