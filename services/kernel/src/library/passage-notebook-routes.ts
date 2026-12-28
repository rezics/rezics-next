import { strict } from './collection-schema-validation.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { t } from 'elysia';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import type { Actor } from '../request/access.ts';
import { requireHostedReadingPort } from './hosted-reading-bind.ts';
import type { HostedReadingRouteDependencies } from './hosted-reading-routes.ts';
import {
  PASSAGE_NOTEBOOK_MAX_BYTES,
  PASSAGE_NOTEBOOK_MAX_ROWS,
  passageNotebookSchema as notebookSchema,
} from './passage-notebook-format.ts';
import { PASSAGE_NOTEBOOK_MAX_SELECTION, createPassageNotebook } from './passage-notebook.ts';

const closed = { additionalProperties: false } as const;
function detail(operationId: string, action: 'progress_session:list' | 'progress_session:update', body = false) {
  return {
    operationId,
    'x-exposure': 'gate:reading_progress',
    'x-action': action,
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': Object.keys(bundledRelease.types),
    security: [{ bearerAuth: [] }],
    ...(body ? { 'x-body-limit': PASSAGE_NOTEBOOK_MAX_BYTES + 1024 } : {}),
    ...(action === 'progress_session:update' ? { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
  };
}

function requireAccount(actor: Actor) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  return actor;
}

async function authorized<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    throw error;
  }
}

export function passageNotebookRoutes(app: ReturnType<typeof createApp>, dependencies: HostedReadingRouteDependencies) {
  const cursor = t.String({ minLength: 1, maxLength: 4096 });
  const passageNotebookSchema = notebookSchema();
  const batchLimit = PASSAGE_NOTEBOOK_MAX_SELECTION;
  const ordinal = t.Integer({ minimum: 0, maximum: PASSAGE_NOTEBOOK_MAX_ROWS - 1 });
  const batch = t.Object(
    { notebook: passageNotebookSchema, ordinals: t.Array(ordinal, { minItems: 1, maxItems: batchLimit }) },
    closed,
  );
  const reviewStatus = t.Union([
    t.Literal('ready'),
    t.Literal('already_imported'),
    t.Literal('unavailable'),
    t.Literal('full'),
  ]);
  const preview = t.Object(
    { rows: t.Array(t.Object({ ordinal, status: reviewStatus }, closed), { maxItems: batchLimit }) },
    closed,
  );
  const restore = t.Object(
    {
      rows: t.Array(t.Object({ ordinal, status: t.Union([reviewStatus, t.Literal('restored')]) }, closed), {
        maxItems: batchLimit,
      }),
    },
    closed,
  );
  const failures = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required'),
    403: problemSchema('forbidden'),
    409: problemSchema('conflict'),
    413: problemSchema('content_too_large'),
    503: problemSchema(
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
      'dependency_unavailable',
    ),
  };
  const service = () =>
    createPassageNotebook({
      pool: dependencies.pool,
      tokens: dependencies.tokens,
      access: dependencies.access(),
      ...(dependencies.clock === undefined ? {} : { clock: dependencies.clock }),
      content: dependencies.content ?? requireHostedReadingPort(),
    });
  return app
    .get(
      '/v1/libraryPassageNotebook',
      {
        query: t.Object({ cursor: t.Optional(cursor) }, closed),
        transform: ({ request, set }) => {
          set.headers['cache-control'] = 'private, no-store';
          const query = new URL(request.url).searchParams;
          if ([...query.keys()].some((key) => key !== 'cursor') || query.getAll('cursor').length > 1)
            throw new ProblemError('invalid_request');
        },
        response: {
          ...failures,
          200: strict(t.Object({ notebook: passageNotebookSchema, nextCursor: t.Union([cursor, t.Null()]) }, closed)),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          409: problemSchema('stale_cursor'),
        },
        detail: detail('passage_notebook.export', 'progress_session:list'),
      },
      ({ actor, admission, job, query }) => {
        const owner = requireAccount(actor);
        return admission.run('normal', job, () =>
          authorized(() => service().exportNotebook(owner, query.cursor, job.deadline, job.signal)),
        );
      },
    )
    .post(
      '/v1/libraryPassageNotebook/preview',
      {
        body: strict(batch),
        response: { 200: preview, ...failures },
        detail: { ...detail('passage_notebook.preview', 'progress_session:list', true), 'x-read-only': true },
      },
      ({ actor, admission, body, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = requireAccount(actor);
        return admission.run('normal', job, () =>
          authorized(async () => ({
            rows: [...(await service().preview(owner, body, job.deadline, job.signal)).rows],
          })),
        );
      },
    )
    .post(
      '/v1/libraryPassageNotebook/restore',
      {
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: strict(batch),
        response: {
          200: restore,
          ...failures,
          410: problemSchema('command_result_erased'),
          422: problemSchema('idempotency_conflict'),
        },
        detail: detail('passage_notebook.restore', 'progress_session:update', true),
      },
      ({ actor, admission, body, headers, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const owner = requireAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        return admission.run('normal', job, async () => {
          const result = await authorized(() => service().restore(owner, body, key, job.deadline, job.signal));
          session.record({ partition: result.partition, epoch: result.epoch, position: result.position });
          return { rows: [...result.value.rows] };
        });
      },
    );
}
