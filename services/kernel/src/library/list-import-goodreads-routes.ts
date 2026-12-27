import { ENTRY_REVIEW_ACTIONS } from './entry-review-admission.ts';
import { t } from 'elysia';
import { languageRanges } from '@rezics/definitions';
import { bundledRelease } from '@rezics/definitions/bundled';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { requireLiveJob } from '../http/admission.ts';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import type { Access } from '../request/access.ts';
import { MAX_TOKEN_LENGTH } from '../tokens/seal.ts';
import { GOODREADS_CSV_MAX_BYTES, GOODREADS_CSV_MAX_ROWS, GoodreadsCsvError } from './list-import-goodreads-parser.ts';
import { createGoodreadsImport, GOODREADS_CANDIDATE_LIMIT, GOODREADS_PAGE_SIZE } from './list-import-goodreads.ts';

const closed = { additionalProperties: false } as const;
const uuid = t.String({ format: 'uuid' });
const detail = (operation: string, write = false) => ({
  operationId: `library_import_goodreads.${operation}`,
  'x-action': write ? 'library_entry:update' : 'library_entry:read',
  'x-required-actions': ENTRY_REVIEW_ACTIONS,
  'x-exposure': 'gate:library_portability',
  'x-private-response': true,
  'x-authority-anchor': 'own-account',
  'x-authority-resource-types': Object.keys(bundledRelease.types),
  ...(write ? { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
  security: [{ bearerAuth: [] }],
});

async function run<T>(set: { headers: Record<string, unknown> }, body: () => Promise<T>): Promise<T> {
  set.headers['cache-control'] = 'private, no-store';
  try {
    return await body();
  } catch (error) {
    if (error instanceof GoodreadsCsvError)
      throw new ProblemError('invalid_request', {
        errors: [
          {
            pointer: error.ordinal === null ? '/csv' : `/csv/${error.ordinal}`,
            code: error.code === 'too_large' || error.code === 'too_many_rows' ? 'out_of_range' : 'invalid_format',
          },
        ],
      });
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    throw error;
  }
}

export function goodreadsImportRoutes(
  app: ReturnType<typeof createApp>,
  dependencies: Omit<Parameters<typeof createGoodreadsImport>[0], 'access' | 'match'> & {
    access: () => Access;
    match: (access: Access) => Parameters<typeof createGoodreadsImport>[0]['match'];
  },
) {
  const ordinal = t.Integer({ minimum: 0, maximum: GOODREADS_CSV_MAX_ROWS - 1 });
  const after = t.Integer({ minimum: -1, maximum: GOODREADS_CSV_MAX_ROWS - 1 });
  const state = t.String({ pattern: '^[a-z][a-z0-9_.-]{0,63}$' });
  const token = t.String({ minLength: 1, maxLength: MAX_TOKEN_LENGTH });
  const sourceField = t.Nullable(t.String({ maxLength: 1024 }));
  const failures = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    413: problemSchema('content_too_large'),
    503: problemSchema(
      'semantic_not_ready',
      'index_not_ready',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
    ),
  };

  const review = t.Object({ ordinal, targetId: uuid, state, reviewToken: token }, closed);
  const preview = t.Object(
    {
      after,
      next: t.Nullable(ordinal),
      total: t.Integer({ minimum: 0, maximum: GOODREADS_CSV_MAX_ROWS }),
      rows: t.Array(
        t.Object(
          {
            ordinal,
            title: t.String({ minLength: 1, maxLength: 1024 }),
            author: sourceField,
            isbn: sourceField,
            isbn13: sourceField,
            exclusiveShelf: sourceField,
            duplicateOf: t.Nullable(ordinal),
            basis: t.Union([t.Literal('isbn'), t.Literal('title'), t.Literal('duplicate')]),
            match: t.Union([
              t.Literal('exact'),
              t.Literal('multiple'),
              t.Literal('unmatched'),
              t.Literal('duplicate'),
              t.Literal('incomplete'),
            ]),
            candidates: t.Array(
              t.Object(
                {
                  id: uuid,
                  label: t.String(),
                  states: t.Array(t.Object({ id: state, label: t.String() }, closed)),
                  existingState: t.Nullable(state),
                },
                closed,
              ),
              { maxItems: GOODREADS_CANDIDATE_LIMIT },
            ),
            rowToken: t.Nullable(token),
          },
          closed,
        ),
        { maxItems: GOODREADS_PAGE_SIZE },
      ),
    },
    closed,
  );
  const appliedRows = t.Object(
    {
      rows: t.Array(
        t.Object(
          {
            ordinal,
            targetId: uuid,
            state,
            outcome: t.Union([t.Literal('applied'), t.Literal('stale')]),
          },
          closed,
        ),
        { minItems: 1, maxItems: GOODREADS_PAGE_SIZE },
      ),
    },
    closed,
  );
  const imports = () => {
    const access = dependencies.access();
    return createGoodreadsImport({ ...dependencies, access, match: dependencies.match(access) });
  };
  return app
    .post(
      customMethod('/v1/libraryImports/goodreads', 'preview'),
      {
        body: t.Object(
          { csv: t.String({ minLength: 1, maxLength: GOODREADS_CSV_MAX_BYTES }), after: t.Optional(after) },
          closed,
        ),
        response: { 200: preview, ...failures },
        detail: { ...detail('preview'), 'x-read-only': true, 'x-body-limit': GOODREADS_CSV_MAX_BYTES * 6 + 64 },
      },
      ({ actor, body, request, admission, job, set }) =>
        run(set, () =>
          admission.run('normal', job, () =>
            imports().preview(
              actor,
              body.csv,
              body.after ?? -1,
              languageRanges(request.headers.get('accept-language')),
              job.deadline,
            ),
          ),
        ),
    )
    .post(
      customMethod('/v1/libraryImports/goodreads', 'review'),
      {
        body: t.Object({ rowToken: token, targetId: uuid, state }, closed),
        response: { 200: review, ...failures },
        detail: { ...detail('review'), 'x-read-only': true },
      },
      ({ actor, body, admission, job, set }) =>
        run(set, () =>
          admission.run('normal', job, () =>
            imports().review(actor, body.rowToken, body.targetId, body.state, job.deadline),
          ),
        ),
    )
    .post(
      customMethod('/v1/libraryImports/goodreads', 'apply'),
      {
        body: t.Object(
          { rows: t.Array(t.Object({ reviewToken: token }, closed), { minItems: 1, maxItems: GOODREADS_PAGE_SIZE }) },
          closed,
        ),
        response: { 200: appliedRows, ...failures },
        detail: detail('apply', true),
      },
      ({ actor, body, admission, job, session, set }) =>
        run(set, () =>
          admission.run('normal', job, () =>
            imports().apply(
              actor,
              body.rows,
              (outcome) => session.record(outcome),
              () => requireLiveJob(job),
            ),
          ),
        ),
    );
}
