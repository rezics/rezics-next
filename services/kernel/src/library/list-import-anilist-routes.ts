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
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import type { Access } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { LibraryNotFoundError } from './collection-command-work.ts';
import { LibraryConflictError } from './entry-errors.ts';
import { AniListInputError } from './list-import-anilist-parser.ts';
import { ANILIST_LABEL_LIMITS } from './list-import-anilist-label-evidence.ts';
import { ENTRY_IMPORT_METADATA_LIMITS } from './list-import-entry-metadata.ts';
import { IMPORT_CONSUMPTION_LIMITS } from './import-consumption.ts';
import { createAniListImport } from './list-import-anilist.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const ordinal = t.Integer({ minimum: 0, maximum: 199 });
const params = t.Object({ importId: id }, closed);
function headers() {
  return memoizedValue(headers, () => t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }));
}
function failures() {
  return memoizedValue(failures, () => ({
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
  }));
}
function detail(operation: string) {
  return {
    operationId: `library_import_anilist.${operation}`,
    'x-action': 'library_entry:update',
    'x-required-actions': ENTRY_REVIEW_ACTIONS,
    'x-exposure': 'gate:library_portability',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': Object.keys(bundledRelease.types),
    security: [{ bearerAuth: [] }],
  };
}
async function command<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AniListInputError) throw new ProblemError('invalid_request');
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    if (error instanceof LibraryNotFoundError) throw new ProblemError('not_found');
    if (error instanceof LibraryConflictError) throw new ProblemError('conflict');
    throw error;
  }
}
/** Mounted native journey; the browser never supplies account authority or native command operands. */
export function aniListImportRoutes(
  app: ReturnType<typeof createApp>,
  deps: {
    pool: Pool;
    access: () => Access;
    clock: KernelClock;
    tokens: KeyRing;
    routeKey: Uint8Array;
  },
) {
  const imports = () => createAniListImport({ ...deps, access: deps.access() });
  const path = '/v1/libraryImports/anilist/:importId';
  return app
    .post(
      customMethod('/v1/libraryImports/anilist', 'preview'),
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        headers: headers(),
        body: t.Object(
          {
            upload: t.String({ maxLength: 1048576 }),
            scoreFormat: t.Optional(
              t.Union([
                t.Literal('POINT_100'),
                t.Literal('POINT_10'),
                t.Literal('POINT_10_DECIMAL'),
                t.Literal('POINT_5'),
                t.Literal('POINT_3'),
              ]),
            ),
          },
          closed,
        ),
        response: { 200: t.Object({ id, count: t.Integer() }, closed), ...failures() },
        detail: writeDetail('preview'),
      },
      ({ actor, body, headers }) =>
        command(() =>
          imports().preview(actor, body.upload, body.scoreFormat, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER])),
        ),
    )
    .get(
      path,
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        params,
        query: t.Object({ after: t.Optional(t.Integer({ minimum: -1, maximum: 199 })) }, closed),
        // Exact private result type is shared with the native composition, including retained arbitrary source JSON.
        response: {
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createAniListImport>['page']>>>(
            t.Object({}, { additionalProperties: true }),
          ),
          ...failures(),
        },
        detail: detail('page'),
      },
      ({ actor, params, query }) => command(() => imports().page(actor, params.importId, query.after ?? -1)),
    )
    .post(
      customMethod(path, 'review'),
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        params,
        headers: headers(),
        body: t.Object(
          {
            ordinal,
            subjectId: t.Optional(id),
            skip: t.Optional(t.Boolean()),
            fields: t.Array(t.String({ maxLength: 100 }), { maxItems: 30, uniqueItems: true }),
            replace: t.Optional(t.Boolean()),
            score: t.Optional(
              t.Union([
                t.Object(
                  {
                    action: t.Literal('vote'),
                    questionId: id,
                    questionRevision: t.Integer({ minimum: 1 }),
                    units: t.Integer({ minimum: 0, maximum: 20 }),
                  },
                  closed,
                ),
                t.Object(
                  { action: t.Literal('clear'), questionId: id, questionRevision: t.Integer({ minimum: 1 }) },
                  closed,
                ),
              ]),
            ),
            progress: t.Optional(
              t.Object(
                {
                  occurrence: t.Union([
                    t.Object({ kind: t.Literal('existing'), sessionId: id }, closed),
                    t.Object(
                      { kind: t.Literal('start'), primaryUnit: t.String({ minLength: 1, maxLength: 128 }) },
                      closed,
                    ),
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
            ),
          },
          closed,
        ),
        response: {
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createAniListImport>['review']>>>(
            t.Object({}, { additionalProperties: true }),
          ),
          ...failures(),
        },
        detail: writeDetail('review'),
      },
      ({ actor, params, body, headers }) => {
        const { ordinal, ...input } = body;
        return command(() =>
          imports().review(actor, params.importId, ordinal, input, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER])),
        );
      },
    )
    .post(
      customMethod(path, 'apply'),
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        params,
        body: t.Object(
          {
            confirmations: t.Array(
              t.Object({ ordinal, reviewId: id, confirmNativeVoteEffects: t.Optional(t.Literal(true)) }, closed),
              { minItems: 1, maxItems: 20 },
            ),
          },
          closed,
        ),
        response: {
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createAniListImport>['apply']>>>(
            t.Object({}, { additionalProperties: true }),
          ),
          ...failures(),
        },
        detail: writeDetail('apply'),
      },
      ({ actor, params, body, request }) =>
        command(() => imports().apply(actor, params.importId, body.confirmations, request.signal)),
    )
    .post(
      `${path}/dates/review`,
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        params,
        headers: headers(),
        body: t.Object(
          {
            ordinal,
            sourceReviewToken: t.String({ minLength: 1, maxLength: 128 }),
            occurrenceId: id,
            startAction: t.Optional(t.Union([t.Literal('adopt'), t.Literal('clear')])),
            finishAction: t.Optional(t.Union([t.Literal('adopt'), t.Literal('clear')])),
          },
          closed,
        ),
        response: {
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createAniListImport>['reviewConsumptionDates']>>>(
            t.Object({}, { additionalProperties: true }),
          ),
          ...failures(),
        },
        detail: { ...writeDetail('dates_review'), 'x-body-limit': IMPORT_CONSUMPTION_LIMITS.requestBytes },
      },
      ({ actor, params, body, headers }) =>
        command(() =>
          imports().reviewConsumptionDates(actor, params.importId, body, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER])),
        ),
    )
    .post(
      `${path}/dates/apply`,
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        params,
        body: t.Object(
          {
            confirm: t.Literal(true),
            rows: t.Array(
              t.Object(
                {
                  ordinal,
                  version: t.String({ minLength: 1, maxLength: 128 }),
                  fields: t.Array(t.Union([t.Literal('startDate'), t.Literal('finishDate')]), {
                    minItems: 1,
                    maxItems: IMPORT_CONSUMPTION_LIMITS.fields,
                    uniqueItems: true,
                  }),
                },
                closed,
              ),
              { minItems: 1, maxItems: IMPORT_CONSUMPTION_LIMITS.rows, uniqueItems: true },
            ),
          },
          closed,
        ),
        response: {
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createAniListImport>['applyConsumptionDates']>>>(
            t.Object({}, { additionalProperties: true }),
          ),
          ...failures(),
        },
        detail: { ...writeDetail('dates_apply'), 'x-body-limit': IMPORT_CONSUMPTION_LIMITS.requestBytes },
      },
      ({ actor, params, body, request }) =>
        command(() => imports().applyConsumptionDates(actor, params.importId, body, request.signal)),
    )
    .post(
      customMethod(path, 'reviewMetadata'),
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        params,
        headers: headers(),
        body: t.Object({ ordinal, sourceReviewToken: t.String({ minLength: 1, maxLength: 128 }) }, closed),
        response: {
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createAniListImport>['reviewMetadata']>>>(
            t.Object({}, { additionalProperties: true }),
          ),
          ...failures(),
        },
        detail: { ...writeDetail('metadata_review'), 'x-body-limit': ENTRY_IMPORT_METADATA_LIMITS().requestBytes },
      },
      ({ actor, params, body, headers }) =>
        command(() =>
          imports().reviewMetadata(
            actor,
            params.importId,
            body.ordinal,
            body.sourceReviewToken,
            idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
          ),
        ),
    )
    .get(
      `${path}/metadata/:ordinal`,
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        params: t.Object({ importId: id, ordinal }, closed),
        query: t.Object({ reviewToken: t.String({ minLength: 1, maxLength: 128 }) }, closed),
        response: {
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createAniListImport>['metadata']>>>(
            t.Object({}, { additionalProperties: true }),
          ),
          ...failures(),
        },
        detail: detail('metadata'),
      },
      ({ actor, params, query }) =>
        command(() => imports().metadata(actor, params.importId, params.ordinal, query.reviewToken)),
    )
    .post(
      customMethod(path, 'applyMetadata'),
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        params,
        body: t.Object(
          {
            ordinal,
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
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createAniListImport>['applyMetadata']>>>(
            t.Object({}, { additionalProperties: true }),
          ),
          ...failures(),
        },
        detail: { ...writeDetail('metadata_apply'), 'x-body-limit': ENTRY_IMPORT_METADATA_LIMITS().requestBytes },
      },
      ({ actor, params, body, request }) =>
        command(() =>
          imports().applyMetadata(actor, params.importId, body.ordinal, body.reviewToken, body.fields, request.signal),
        ),
    )
    .post(
      customMethod(path, 'reviewLabels'),
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        params,
        headers: headers(),
        body: t.Object(
          {
            ordinal,
            subjectId: t.Optional(id),
            selections: t.Array(
              t.Object(
                {
                  key: t.String({ minLength: 1, maxLength: 4096 }),
                  target: t.Union([
                    t.Object({ labelId: id }, closed),
                    t.Object({ name: t.String({ minLength: 1, maxLength: 4096 }) }, closed),
                  ]),
                },
                closed,
              ),
              { minItems: 1, maxItems: ANILIST_LABEL_LIMITS.selected },
            ),
          },
          closed,
        ),
        response: {
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createAniListImport>['reviewLabels']>>>(
            t.Object({}, { additionalProperties: true }),
          ),
          ...failures(),
        },
        detail: writeDetail('review_labels'),
      },
      ({ actor, params, body, headers }) => {
        const { ordinal, ...input } = body;
        return command(() =>
          imports().reviewLabels(actor, params.importId, ordinal, input, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER])),
        );
      },
    )
    .post(
      customMethod(path, 'applyLabels'),
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        params,
        body: t.Object(
          {
            confirmations: t.Array(t.Object({ ordinal, reviewId: id }, closed), {
              minItems: 1,
              maxItems: ANILIST_LABEL_LIMITS.rows,
            }),
          },
          closed,
        ),
        response: {
          200: t.Unsafe<Awaited<ReturnType<ReturnType<typeof createAniListImport>['applyLabels']>>>(
            t.Object({}, { additionalProperties: true }),
          ),
          ...failures(),
        },
        detail: writeDetail('apply_labels'),
      },
      ({ actor, params, body, request }) =>
        command(() => imports().applyLabels(actor, params.importId, body.confirmations, request.signal)),
    )
    .post(
      customMethod(path, 'cancel'),
      {
        beforeHandle: ({ set }) => {
          set.headers['Cache-Control'] = 'private, no-store';
        },
        params,
        headers: headers(),
        body: t.Object({ remove: t.Optional(t.Boolean()) }, closed),
        response: { 200: t.Object({ cancelled: t.Boolean() }, closed), ...failures() },
        detail: writeDetail('cancel'),
      },
      ({ actor, params, body, headers }) =>
        command(() =>
          imports().cancel(actor, params.importId, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]), body.remove),
        ),
    );
}

function writeDetail(operation: string) {
  return { ...detail(operation), 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) };
}
