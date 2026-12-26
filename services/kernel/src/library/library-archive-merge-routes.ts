import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bodyBytes } from '../http/body.ts';
import { defineRateLimit } from '../http/rate-limit.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import type { Access } from '../request/access.ts';
import type { createApp } from '../http/route-metadata.ts';
import {
  LIBRARY_ARCHIVE_MERGE_LIMITS,
  createLibraryArchiveMerge,
  type ArchiveMergeReviewInput,
  type LibraryArchiveMergeDependencies,
} from './library-archive-merge.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const text = t.String();
const object = t.Record(text, t.Any());
const coverage = t.Array(
  t.Object(
    {
      section: text,
      capture: t.Union([t.Literal('present'), t.Literal('empty')]),
      treatment: t.Union([t.Literal('requires-explicit-mapping'), t.Literal('retained-unsupported')]),
      rows: t.Integer({ minimum: 0 }),
    },
    closed,
  ),
);
const uploadState = t.Union([t.Literal('ready'), t.Literal('cancelled'), t.Literal('expired')]);
function statusSchema() {
  return memoizedValue(statusSchema, () =>
    t.Object(
      {
        uploadId: id,
        createdAt: text,
        expiresAt: text,
        state: uploadState,
        rows: t.Integer({ minimum: 0, maximum: LIBRARY_ARCHIVE_MERGE_LIMITS().records }),
        recordBytes: t.Integer({ minimum: 0, maximum: LIBRARY_ARCHIVE_MERGE_LIMITS().recordBytes }),
        coverage,
      },
      closed,
    ),
  );
}
function pageQuery() {
  return memoizedValue(pageQuery, () =>
    t.Object(
      {
        after: t.Optional(t.Integer({ minimum: -1, maximum: LIBRARY_ARCHIVE_MERGE_LIMITS().records - 1, default: -1 })),
        limit: t.Optional(t.Integer({ minimum: 1, maximum: LIBRARY_ARCHIVE_MERGE_LIMITS().page, default: 50 })),
      },
      closed,
    ),
  );
}
function ordinal() {
  return memoizedValue(ordinal, () => t.Integer({ minimum: 0, maximum: LIBRARY_ARCHIVE_MERGE_LIMITS().records - 1 }));
}
function preflightResponse() {
  const nullableText = t.Union([text, t.Null()]);
  const nullableId = t.Union([id, t.Null()]);
  const history = {
    sessionId: id,
    subjectId: id,
    startedAt: text,
    completedAt: nullableText,
    lastChangedAt: nullableText,
    mode: text,
    unit: text,
    total: nullableText,
    amount: nullableText,
    additionalMeasures: t.Union([
      t.Array(t.Object({ unit: text, total: nullableText, amount: nullableText }, closed), { maxItems: 7 }),
      t.Null(),
    ]),
  };
  return t.Object(
    {
      uploadId: id,
      records: t.Array(
        t.Object(
          {
            ordinal: ordinal(),
            section: text,
            classification: t.Union([
              t.Literal('unbound'),
              t.Literal('unsupported'),
              t.Literal('conflict'),
              t.Literal('exact_match'),
              t.Literal('new'),
            ]),
            reasons: t.Array(text),
            history: t.Optional(
              t.Object(
                {
                  source: t.Object({ ...history, editionId: nullableId }, closed),
                  current: t.Optional(t.Object({ ...history, editionId: t.Optional(nullableId) }, closed)),
                },
                closed,
              ),
            ),
          },
          closed,
        ),
        { maxItems: LIBRARY_ARCHIVE_MERGE_LIMITS().reviewItems },
      ),
    },
    closed,
  );
}
const reviewRevision = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const fieldChoice = t.Union([t.Literal('preserve'), t.Literal('set'), t.Literal('clear')]);
function reviewItem() {
  return memoizedValue(reviewItem, () =>
    t.Union([
      t.Object(
        {
          ordinal: ordinal(),
          kind: t.Literal('entry'),
          subjectId: id,
          action: t.Literal('preserve'),
        },
        closed,
      ),
      t.Object(
        {
          ordinal: ordinal(),
          kind: t.Literal('entry'),
          subjectId: id,
          stateId: t.String({ minLength: 1, maxLength: 64 }),
          action: t.Union([t.Literal('create'), t.Literal('update')]),
        },
        closed,
      ),
      t.Object(
        {
          ordinal: ordinal(),
          kind: t.Literal('label'),
          target: t.Union([
            t.Object({ mode: t.Literal('existing'), labelId: id }, closed),
            t.Object({ mode: t.Literal('create') }, closed),
          ]),
        },
        closed,
      ),
      t.Object(
        {
          ordinal: ordinal(),
          kind: t.Literal('assignment'),
          subjectId: id,
          action: t.Union([t.Literal('assign'), t.Literal('preserve')]),
        },
        closed,
      ),
      t.Object(
        {
          ordinal: ordinal(),
          kind: t.Literal('annotation'),
          subjectId: id,
          incarnationId: id,
          fields: t.Object({ note: t.Optional(fieldChoice), priority: t.Optional(fieldChoice) }, closed),
        },
        closed,
      ),
      t.Object(
        {
          ordinal: ordinal(),
          kind: t.Literal('journal'),
          subjectId: id,
          sessionId: id,
          fields: t.Object(
            {
              startDate: t.Optional(fieldChoice),
              finishDate: t.Optional(fieldChoice),
              reflection: t.Optional(fieldChoice),
              assessment: t.Optional(fieldChoice),
            },
            closed,
          ),
        },
        closed,
      ),
      t.Object(
        {
          ordinal: ordinal(),
          kind: t.Literal('observation'),
          subjectId: id,
          provider: t.String({ minLength: 1, maxLength: 64 }),
          recordId: t.String({ minLength: 1 }),
          action: t.Literal('admit'),
          fields: t.Object(
            {
              privacy: t.Union([t.Literal('set'), t.Literal('clear')]),
              sourceCreated: t.Union([t.Literal('set'), t.Literal('clear')]),
              sourceUpdated: t.Union([t.Literal('set'), t.Literal('clear')]),
            },
            closed,
          ),
        },
        closed,
      ),
      t.Object(
        {
          ordinal: ordinal(),
          kind: t.Literal('observation'),
          subjectId: id,
          provider: t.String({ minLength: 1, maxLength: 64 }),
          recordId: t.String({ minLength: 1 }),
          action: t.Literal('correct'),
          revision: t.Integer({ minimum: 1, maximum: 2_147_483_646 }),
          fields: t.Object(
            {
              privacy: t.Optional(fieldChoice),
              sourceCreated: t.Optional(fieldChoice),
              sourceUpdated: t.Optional(fieldChoice),
            },
            closed,
          ),
        },
        closed,
      ),
    ]),
  );
}
function failures() {
  return memoizedValue(failures, () => ({
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema(
      'dependency_unavailable',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
    ),
  }));
}

function detail(operationId: string, action: 'library_entry:read' | 'library_entry:update', write = false) {
  return {
    operationId,
    'x-action': action,
    'x-exposure': 'gate:personal_library',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': Object.keys(bundledRelease.types),
    security: [{ bearerAuth: [] }],
    ...(write ? { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
  };
}

export function libraryArchiveMergeRoutes(
  app: ReturnType<typeof createApp>,
  deps: Omit<LibraryArchiveMergeDependencies, 'access'> & { access: () => Access },
) {
  const service = () => createLibraryArchiveMerge({ ...deps, access: deps.access() });
  return app
    .post(
      '/v1/libraryArchiveMerges',
      {
        headers: t.Object({ [IDEMPOTENCY_HEADER]: text }),
        // Ingress supplies bytes, not the parsed envelope. The decoder validates those
        // bytes after owner admission. Clients can send the original JSON text or an envelope.
        body: t.Unsafe<string | Blob | { manifest: Record<string, unknown>; records: Record<string, unknown>[] }>(
          t.Any(),
        ),
        response: { 200: statusSchema(), ...failures() },
        detail: {
          ...detail('library_archive_merge.upload', 'library_entry:update', true),
          'x-body-mode': 'raw',
          'x-body-limit': LIBRARY_ARCHIVE_MERGE_LIMITS().uploadBytes,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['manifest', 'records'],
                  additionalProperties: false,
                  properties: { manifest: { type: 'object' }, records: { type: 'array', items: { type: 'object' } } },
                },
              },
            },
          },
        },
      },
      async ({ request, actor, headers, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const bytes = bodyBytes(request);
        if (!bytes) throw new ProblemError('invalid_request');
        const result = await admission.run('normal', job, () =>
          service().upload(actor, bytes, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]), job.signal),
        );
        session.record(result);
        return result.value;
      },
    )
    .get(
      '/v1/libraryArchiveMerges/:id',
      {
        params: t.Object({ id }, closed),
        response: { 200: statusSchema(), ...failures() },
        detail: detail('library_archive_merge.get', 'library_entry:read'),
      },
      async ({ actor, params, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => service().get(actor, params.id, job.signal));
      },
    )
    .get(
      '/v1/libraryArchiveMerges/:id/preview',
      {
        params: t.Object({ id }, closed),
        query: pageQuery(),
        response: {
          200: t.Object(
            {
              uploadId: id,
              state: uploadState,
              coverage,
              records: t.Array(
                t.Object({
                  ordinal: ordinal(),
                  section: text,
                  evidence: object,
                  status: text,
                  review: t.Union([object, t.Null()]),
                  reviewRevision: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
                }),
                { maxItems: LIBRARY_ARCHIVE_MERGE_LIMITS().page },
              ),
              next: t.Union([t.Integer({ minimum: 0 }), t.Null()]),
            },
            closed,
          ),
          ...failures(),
        },
        detail: detail('library_archive_merge.preview', 'library_entry:read'),
      },
      async ({ actor, params, query, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          service().page(actor, params.id, query.after ?? -1, query.limit ?? 50, job.signal),
        );
      },
    )
    .post(
      '/v1/libraryArchiveMerges/:id/preflight',
      {
        params: t.Object({ id }, closed),
        body: t.Object(
          {
            items: t.Array(
              t.Union([
                t.Object({ ordinal: ordinal() }, closed),
                reviewItem(),
                t.Object({ ordinal: ordinal(), kind: t.Literal('session'), subjectId: id, sessionId: id }, closed),
              ]),
              { minItems: 1, maxItems: LIBRARY_ARCHIVE_MERGE_LIMITS().reviewItems },
            ),
          },
          closed,
        ),
        response: {
          200: preflightResponse(),
          ...failures(),
        },
        detail: {
          ...detail('library_archive_merge.preflight', 'library_entry:read'),
          'x-read-only': true,
          description: 'Compare selected archive rows and explicit targets. Does not save a review or restore rows.',
        },
      },
      async ({ actor, params, body, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => service().preflight(actor, params.id, body.items, job.signal));
      },
    )
    .patch(
      '/v1/libraryArchiveMerges/:id/review',
      {
        params: t.Object({ id }, closed),
        body: t.Object(
          { items: t.Array(reviewItem(), { minItems: 1, maxItems: LIBRARY_ARCHIVE_MERGE_LIMITS().reviewItems }) },
          closed,
        ),
        response: {
          200: t.Object(
            { uploadId: id, reviewed: t.Array(t.Object({ ordinal: ordinal(), status: text, reviewRevision }, closed)) },
            closed,
          ),
          ...failures(),
        },
        detail: detail('library_archive_merge.review', 'library_entry:update', true),
      },
      async ({ actor, params, body, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          service().review(actor, params.id, body.items as ArchiveMergeReviewInput[], job.signal),
        );
      },
    )
    .post(
      '/v1/libraryArchiveMerges/:id/apply',
      {
        params: t.Object({ id }, closed),
        body: t.Object(
          {
            items: t.Array(t.Object({ ordinal: ordinal(), reviewRevision }, closed), {
              minItems: 1,
              maxItems: LIBRARY_ARCHIVE_MERGE_LIMITS().applyItems,
            }),
          },
          closed,
        ),
        response: {
          200: t.Object(
            {
              uploadId: id,
              applied: t.Array(
                t.Object({ ordinal: ordinal(), status: text, result: t.Union([object, t.Null()]) }, closed),
              ),
            },
            closed,
          ),
          ...failures(),
        },
        detail: detail('library_archive_merge.apply', 'library_entry:update', true),
      },
      async ({ actor, params, body, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => service().apply(actor, params.id, body.items, job.signal));
      },
    )
    .get(
      '/v1/libraryArchiveMerges/:id/results',
      {
        params: t.Object({ id }, closed),
        query: pageQuery(),
        response: {
          200: t.Object(
            {
              uploadId: id,
              state: uploadState,
              results: t.Array(
                t.Object(
                  { ordinal: ordinal(), section: text, status: text, result: t.Union([object, t.Null()]) },
                  closed,
                ),
                { maxItems: LIBRARY_ARCHIVE_MERGE_LIMITS().page },
              ),
              next: t.Union([t.Integer({ minimum: 0 }), t.Null()]),
            },
            closed,
          ),
          ...failures(),
        },
        detail: detail('library_archive_merge.results', 'library_entry:read'),
      },
      async ({ actor, params, query, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          service().results(actor, params.id, query.after ?? -1, query.limit ?? 50, job.signal),
        );
      },
    )
    .delete(
      '/v1/libraryArchiveMerges/:id',
      {
        params: t.Object({ id }, closed),
        response: { 200: statusSchema(), ...failures() },
        detail: detail('library_archive_merge.cancel', 'library_entry:update', true),
      },
      async ({ actor, params, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => service().cancel(actor, params.id, job.signal));
      },
    )
    .post(
      '/v1/libraryArchiveMerges/:id/prune',
      {
        params: t.Object({ id }, closed),
        response: {
          200: t.Object({ uploadId: id, removed: t.Integer({ minimum: 0 }), complete: t.Boolean() }, closed),
          ...failures(),
        },
        detail: detail('library_archive_merge.prune', 'library_entry:update', true),
      },
      async ({ actor, params, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => service().prune(actor, params.id, job.signal));
      },
    );
}
