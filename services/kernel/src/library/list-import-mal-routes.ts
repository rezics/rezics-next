import { ENTRY_REVIEW_ACTIONS } from './entry-review-admission.ts';
import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import type { Access } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { createSessionCommands } from './sessions.ts';
import { createMalImport, MAL_DATE_LIMITS } from './list-import-mal.ts';
import { malImportSchemas } from './list-import-mal-http.ts';
import { importMetadataSchemas } from './list-import-metadata-http.ts';
import { MAL_LIMITS } from './list-import-mal-parser.ts';
import { MAL_LABEL_LIMITS } from './list-import-mal-tags.ts';

import { ENTRY_IMPORT_METADATA_LIMITS } from './list-import-entry-metadata.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
function row() {
  return memoizedValue(row, () => t.Integer({ minimum: 0, maximum: MAL_LIMITS.rows - 1 }));
}
const progressSelection = t.Optional(
  t.Object(
    {
      occurrence: t.Union([
        t.Object({ kind: t.Literal('existing'), sessionId: id }, closed),
        t.Object({ kind: t.Literal('start'), primaryUnit: t.String({ minLength: 1, maxLength: 128 }) }, closed),
      ]),
      measures: t.Array(
        t.Object(
          {
            field: t.String({ minLength: 1, maxLength: 100 }),
            action: t.Union([t.Literal('adopt'), t.Literal('clear')]),
            replace: t.Optional(t.Boolean()),
          },
          closed,
        ),
        { minItems: 1, maxItems: 8 },
      ),
    },
    closed,
  ),
);
function scoreSelection() {
  return memoizedValue(scoreSelection, () =>
    t.Optional(
      t.Union([
        t.Object(
          {
            action: t.Literal('adopt'),
            questionId: t.Literal(STANDARD_QUESTION_ID),
            questionRevision: t.Literal(1),
            units: t.Integer({ minimum: 0, maximum: 20 }),
            replaceCurrent: t.Optional(t.Boolean()),
          },
          closed,
        ),
        t.Object(
          {
            action: t.Literal('clear'),
            questionId: t.Literal(STANDARD_QUESTION_ID),
            questionRevision: t.Literal(1),
          },
          closed,
        ),
      ]),
    ),
  );
}
function headers() {
  return memoizedValue(headers, () => t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }));
}
const params = t.Object({ id }, closed);
function failures() {
  return memoizedValue(failures, () => ({
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema('overloaded', 'deadline_exceeded', 'partition_unavailable', 'transaction_retry_exhausted'),
  }));
}
const detail = (name: string) => ({
  operationId: `library_mal.${name}`,
  'x-action': 'library_entry:update',
  'x-required-actions': ENTRY_REVIEW_ACTIONS,
  'x-exposure': 'gate:library_portability',
  'x-authority-anchor': 'own-account',
  'x-authority-resource-types': Object.keys(bundledRelease.types),
  security: [{ bearerAuth: [] }],
});
const result = t.Object({ id }, closed);
type Page = Awaited<ReturnType<ReturnType<typeof createMalImport>['page']>>;
type Applied = Awaited<ReturnType<ReturnType<typeof createMalImport>['apply']>>;
type DateApplied = Awaited<ReturnType<ReturnType<typeof createMalImport>['applyDates']>>;

export function malImportRoutes(
  app: ReturnType<typeof createApp>,
  deps: {
    pool: Pool;
    access: () => Access;
    routeKey: Uint8Array;
    tokens: KeyRing;
    journal: ReturnType<typeof createSessionCommands>;
    clock?: KernelClock;
  },
) {
  const { metadataView, metadataOutcome } = importMetadataSchemas();
  const { malPage, malApplication, malDateApplication } = malImportSchemas();
  const service = () => {
    const access = deps.access();
    return createMalImport({
      ...deps,
      access,
    });
  };
  async function safe<T>(body: () => Promise<T>): Promise<T> {
    try {
      return await body();
    } catch (e) {
      if (e instanceof GrantDeniedError) throw new ProblemError('forbidden');
      throw e;
    }
  }
  return app
    .post(
      customMethod('/v1/libraryImports/mal', 'preview'),
      {
        headers: headers(),
        body: t.Object({ xml: t.String({ maxLength: MAL_LIMITS.bytes }) }, closed),
        response: { 200: result, ...failures() },
        detail: { ...writeDetail('preview'), 'x-body-limit': MAL_LIMITS.wireBytes },
      },
      async ({ actor, body, headers, job, admission, session, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          const command = await admission.run('normal', job, () =>
            service().preview(actor, body.xml, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]), job.deadline),
          );
          session.record(command);
          set.headers['Cache-Control'] = 'private, no-store';
          return command.value;
        }),
    )
    .get(
      '/v1/libraryImports/mal/:id',
      {
        params,
        query: t.Object({ after: t.Optional(t.Integer({ minimum: 0, maximum: MAL_LIMITS.rows })) }, closed),
        response: { 200: t.Unsafe<Page>(malPage), ...failures() },
        detail: detail('page'),
      },
      async ({ actor, params, query, job, admission, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          return admission.run('normal', job, () => service().page(actor, params.id, query.after ?? 0, job.deadline));
        }),
    )
    .get(
      '/v1/libraryImports/mal/:id/source',
      {
        params,
        response: { 200: t.Object({ xml: t.String() }, closed), ...failures() },
        detail: detail('source'),
      },
      async ({ actor, params, job, admission, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          return admission.run('normal', job, () => service().source(actor, params.id, job.deadline));
        }),
    )
    .post(
      '/v1/libraryImports/mal/:id/review',
      {
        params,
        headers: headers(),
        body: t.Object(
          {
            row: row(),
            target: t.Union([id, t.Null()]),
            skip: t.Boolean(),
            replace: t.Boolean(),
            progress: progressSelection,
            score: scoreSelection(),
            labels: t.Optional(
              t.Array(
                t.Object(
                  {
                    value: t.Integer({ minimum: 0, maximum: MAL_LABEL_LIMITS.values - 1 }),
                    target: t.Union([
                      t.Object({ labelId: id, revision: t.Integer({ minimum: 1, maximum: 2147483647 }) }, closed),
                      t.Object({ name: t.String({ maxLength: 1024 }) }, closed),
                    ]),
                  },
                  closed,
                ),
                { maxItems: MAL_LABEL_LIMITS.values },
              ),
            ),
          },
          closed,
        ),
        response: { 200: result, ...failures() },
        detail: writeDetail('review'),
      },
      async ({ actor, params, body, headers, job, admission, session, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          const command = await admission.run('normal', job, () =>
            service().review(actor, params.id, body, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]), job.deadline),
          );
          session.record(command);
          set.headers['Cache-Control'] = 'private, no-store';
          return command.value;
        }),
    )
    .post(
      '/v1/libraryImports/mal/:id/apply',
      {
        params,
        body: t.Object(
          {
            confirm: t.Literal(true),
            rows: t.Array(
              t.Object(
                {
                  row: row(),
                  version: t.String({ minLength: 1, maxLength: 1024 }),
                  fields: t.Array(t.String({ maxLength: 128 }), { maxItems: 64, uniqueItems: true }),
                },
                closed,
              ),
              { minItems: 1, maxItems: MAL_LIMITS.page, uniqueItems: true },
            ),
          },
          closed,
        ),
        response: { 200: t.Unsafe<Applied>(malApplication), ...failures() },
        detail: writeDetail('apply'),
      },
      async ({ actor, params, body, request, job, admission, session, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          if (new Set(body.rows.map((r) => r.row)).size !== body.rows.length) throw new ProblemError('invalid_request');
          return admission.run('normal', job, () =>
            service().apply(actor, params.id, body, job.deadline, request.signal, (v) => session.record(v)),
          );
        }),
    )
    .post(
      '/v1/libraryImports/mal/:id/metadata/review',
      {
        params,
        headers: headers(),
        body: t.Object({ row: row(), sourceReviewToken: t.String({ minLength: 1, maxLength: 128 }) }, closed),
        response: {
          200: t.Object({ id, reviewToken: t.String({ minLength: 1, maxLength: 128 }) }, closed),
          ...failures(),
        },
        detail: { ...writeDetail('metadata_review'), 'x-body-limit': ENTRY_IMPORT_METADATA_LIMITS().requestBytes },
      },
      async ({ actor, params, body, headers, job, admission, session, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          const command = await admission.run('normal', job, () =>
            service().reviewMetadata(
              actor,
              params.id,
              body,
              idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              job.deadline,
            ),
          );
          session.record(command);
          return command.value;
        }),
    )
    .get(
      '/v1/libraryImports/mal/:id/metadata/:row',
      {
        params: t.Object({ id, row: row() }, closed),
        query: t.Object({ reviewToken: t.String({ minLength: 1, maxLength: 128 }) }, closed),
        response: {
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createMalImport>['metadata']>>>(metadataView),
          ...failures(),
        },
        detail: detail('metadata'),
      },
      async ({ actor, params, query, job, admission, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          return admission.run('normal', job, () =>
            service().metadata(actor, params.id, params.row, query.reviewToken, job.deadline),
          );
        }),
    )
    .post(
      '/v1/libraryImports/mal/:id/metadata/apply',
      {
        params,
        body: t.Object(
          {
            row: row(),
            reviewToken: t.String({ minLength: 1, maxLength: 128 }),
            fields: t.Array(
              t.Object(
                {
                  field: t.Union([
                    t.Literal('note'),
                    t.Literal('priority'),
                    t.Literal('privacy'),
                    t.Literal('sourceCreated'),
                    t.Literal('sourceUpdated'),
                  ]),
                  action: t.Union([t.Literal('adopt'), t.Literal('clear')]),
                  mapping: t.Optional(t.String({ maxLength: 64 })),
                },
                closed,
              ),
              { minItems: 1, maxItems: ENTRY_IMPORT_METADATA_LIMITS().fields },
            ),
          },
          closed,
        ),
        response: {
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createMalImport>['applyMetadata']>>>(metadataOutcome),
          ...failures(),
        },
        detail: { ...writeDetail('metadata_apply'), 'x-body-limit': ENTRY_IMPORT_METADATA_LIMITS().requestBytes },
      },
      async ({ actor, params, body, request, job, admission, session, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          return admission.run('normal', job, () =>
            service().applyMetadata(
              actor,
              params.id,
              body.row,
              body.reviewToken,
              body.fields,
              job.deadline,
              request.signal,
              (value) => session.record(value),
            ),
          );
        }),
    )
    .post(
      '/v1/libraryImports/mal/:id/dates/review',
      {
        params,
        headers: headers(),
        body: t.Object(
          {
            row: row(),
            occurrenceId: id,
            startAction: t.Optional(t.Union([t.Literal('adopt'), t.Literal('clear')])),
            finishAction: t.Optional(t.Union([t.Literal('adopt'), t.Literal('clear')])),
          },
          closed,
        ),
        response: { 200: result, ...failures() },
        detail: { ...writeDetail('dates_review'), 'x-body-limit': MAL_DATE_LIMITS().requestBytes },
      },
      async ({ actor, params, body, headers, job, admission, session, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          const command = await admission.run('normal', job, () =>
            service().reviewDates(actor, params.id, body, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]), job.deadline),
          );
          session.record(command);
          return command.value;
        }),
    )
    .post(
      '/v1/libraryImports/mal/:id/dates/apply',
      {
        params,
        body: t.Object(
          {
            confirm: t.Literal(true),
            rows: t.Array(
              t.Object(
                {
                  row: row(),
                  version: t.String({ minLength: 1, maxLength: 1024 }),
                  fields: t.Array(t.Union([t.Literal('startDate'), t.Literal('finishDate')]), {
                    minItems: 1,
                    maxItems: MAL_DATE_LIMITS().fields,
                    uniqueItems: true,
                  }),
                },
                closed,
              ),
              { minItems: 1, maxItems: MAL_DATE_LIMITS().rows, uniqueItems: true },
            ),
          },
          closed,
        ),
        response: { 200: t.Unsafe<DateApplied>(malDateApplication), ...failures() },
        detail: { ...writeDetail('dates_apply'), 'x-body-limit': MAL_DATE_LIMITS().requestBytes },
      },
      async ({ actor, params, body, request, job, admission, session, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          if (new Set(body.rows.map((r) => r.row)).size !== body.rows.length) throw new ProblemError('invalid_request');
          return admission.run('normal', job, () =>
            service().applyDates(actor, params.id, body, job.deadline, request.signal, (value) =>
              session.record(value),
            ),
          );
        }),
    )
    .post(
      '/v1/libraryImports/mal/:id/cancel',
      {
        params,
        headers: headers(),
        body: t.Object({}, closed),
        response: { 200: result, ...failures() },
        detail: writeDetail('cancel'),
      },
      async ({ actor, params, headers, job, admission, session, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          const command = await admission.run('normal', job, () =>
            service().cancel(actor, params.id, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER])),
          );
          session.record(command);
          return command.value;
        }),
    )
    .delete(
      '/v1/libraryImports/mal/:id',
      {
        params,
        headers: headers(),
        response: { 200: result, ...failures() },
        detail: writeDetail('delete'),
      },
      async ({ actor, params, headers, job, admission, session, set }) =>
        safe(async () => {
          set.headers['Cache-Control'] = 'private, no-store';
          const command = await admission.run('normal', job, () =>
            service().delete(actor, params.id, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER])),
          );
          session.record(command);
          return command.value;
        }),
    );
}

function writeDetail(operation: string) {
  return { ...detail(operation), 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) };
}
