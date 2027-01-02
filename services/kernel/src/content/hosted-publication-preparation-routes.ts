import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { memoizedValue } from '../memoized.ts';
import { AuthenticationError } from '../access/contract/authentication.ts';
import { GrantDeniedError } from '../access/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { customMethod, type createApp } from '../http/route-metadata.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { contentRequestId } from './adapters/bind.ts';
import { strictContentSchema } from './schema-validation.ts';
import { HostedChapterTargetSchema, HostedIdSchema } from './hosted-chapters-schemas.ts';
import {
  authorDetail,
  createHostedHeaders,
  writeDetail,
  failures as readFailures,
  gamebookFailure,
  rethrowInvalidGamebook,
  operation as readOperation,
} from './hosted-chapter-http.ts';
import { readHostedPublicationComparison } from './hosted-publication-comparison.ts';
import {
  ContentNotFoundError as CommandNotFoundError,
  ContentForbiddenError,
  RevisionPreconditionError,
} from './command-errors.ts';
import {
  HostedPublicationStagingConflictError,
  HostedPublicationStagingExpiredError,
  HostedPublicationStagingNotFoundError,
} from './hosted-publication-staging-model.ts';
import {
  HostedVersionReleaseCandidateError,
  HostedVersionReleaseCandidateNotFoundError,
} from './hosted-version-release-candidate-model.ts';
import {
  activateHostedPublicationCandidate,
  advanceHostedPublicationActivationAuthority,
  HostedPublicationActivationConflictError,
  HostedPublicationActivationIneligibleError,
  HostedPublicationActivationNotFoundError,
  startHostedPublicationActivation,
} from './hosted-publication-activation.ts';
import {
  advanceHostedPublicationPreparation,
  appendHostedPublicationPreparationBatch,
  cancelHostedPublicationPreparation,
  freezeHostedPublicationPreparationSelection,
  readHostedPublicationPreparationProgress,
  sealHostedPublicationPreparation,
  startHostedPublicationPreparation,
  type HostedPublicationPreparationDependencies,
} from './hosted-publication-preparation.ts';
import {
  HostedPublicationActivationEmptySchema,
  HostedPublicationActivationProgressSchema,
  HostedPublicationPreparationAdvanceSchema,
  HostedPublicationPreparationBatchSchema,
  HostedPublicationPreparationFreezeSchema,
  HostedPublicationPreparationReadSchema,
  HostedPublicationPreparationEmptySchema,
  HostedPublicationPreparationProgressSchema,
  HostedPublicationPreparationStartSchema,
} from './hosted-publication-preparation-schemas.ts';

const closed = { additionalProperties: false } as const;

function preparationHeaders() {
  return memoizedValue(preparationHeaders, createHostedHeaders);
}

function params() {
  return memoizedValue(params, () => t.Object({ id: HostedIdSchema }, closed));
}

function stageParams() {
  return memoizedValue(stageParams, () => t.Object({ id: HostedIdSchema, stageId: HostedIdSchema }, closed));
}

function failures() {
  return {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    412: problemSchema('precondition_failed'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict', 'too_many_events'),
    500: problemSchema('internal_error'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'dependency_unavailable',
    ),
  };
}

async function operation<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (
      error instanceof CommandNotFoundError ||
      error instanceof HostedPublicationStagingNotFoundError ||
      error instanceof HostedVersionReleaseCandidateNotFoundError ||
      error instanceof HostedPublicationActivationNotFoundError
    )
      throw new ProblemError('not_found');
    if (error instanceof ContentForbiddenError || error instanceof GrantDeniedError)
      throw new ProblemError('forbidden');
    rethrowInvalidGamebook(error);
    if (error instanceof HostedPublicationActivationIneligibleError)
      throw new ProblemError('precondition_failed', { extensions: { reason: error.reason } });
    if (
      error instanceof RevisionPreconditionError ||
      error instanceof HostedPublicationStagingConflictError ||
      error instanceof HostedPublicationStagingExpiredError ||
      error instanceof HostedPublicationActivationConflictError
    )
      throw new ProblemError('precondition_failed');
    if (error instanceof HostedVersionReleaseCandidateError && error.code !== 'invalid-tree')
      throw new ProblemError('precondition_failed');
    throw error;
  }
}

function context(request: Request, deadline: number) {
  return {
    deadline,
    idempotencyKey: idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER)),
    requestId: contentRequestId(),
  };
}

function record<T>(result: T, session: { record: (value: T) => void }) {
  session.record(result);
}

function activationResponse() {
  const { responseHeaders } = preparationHeaders();
  return memoizedValue(activationResponse, () => ({
    200: withHeaders(strictContentSchema(HostedPublicationActivationProgressSchema()), responseHeaders),
    ...failures(),
    412: problemSchema('precondition_failed', {
      reason: t.Optional(t.Union([t.Literal('catalogue_not_public'), t.Literal('chapter_not_eligible')])),
    }),
  }));
}

/** Adds only the private preparation author API. It is registered by the
 * existing hosted chapter route owner and never changes publication pointers. */
export function hostedPublicationPreparationRoutes(
  app: ReturnType<typeof createApp>,
  deps: HostedPublicationPreparationDependencies,
) {
  const { headers, responseHeaders } = preparationHeaders();
  const reviewBody = t.Union([
    t.Null(),
    t.Object({ title: t.String(), target: HostedChapterTargetSchema, isDefault: t.Boolean() }, closed),
  ]);
  const outlinePosition = t.Union([
    t.Null(),
    t.Object(
      {
        kind: t.Union([t.Literal('part'), t.Literal('chapter')]),
        ordinal: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 1 }),
        title: t.String(),
        parentId: t.Union([HostedIdSchema, t.Null()]),
        parentTitle: t.Union([t.String(), t.Null()]),
      },
      closed,
    ),
  ]);
  const comparisonResponse = t.Object(
    {
      catalogueId: HostedIdSchema,
      stageId: HostedIdSchema,
      candidateGenerationId: HostedIdSchema,
      sourceRevisionId: HostedIdSchema,
      expectedPublicationId: t.Union([HostedIdSchema, t.Null()]),
      outline: t.Array(
        t.Object(
          {
            occurrenceId: HostedIdSchema,
            unavailable: t.Boolean(),
            before: outlinePosition,
            after: outlinePosition,
          },
          closed,
        ),
        { maxItems: 20 },
      ),
      items: t.Array(
        t.Object(
          {
            occurrenceId: HostedIdSchema,
            language: t.Union([t.String(), t.Null()]),
            change: t.Union([
              t.Literal('added'),
              t.Literal('replaced'),
              t.Literal('removed'),
              t.Literal('unavailable'),
            ]),
            before: reviewBody,
            after: reviewBody,
          },
          closed,
        ),
        { maxItems: 20 },
      ),
      nextCursor: t.Union([t.String(), t.Null()]),
    },
    closed,
  );
  return app
    .get(
      '/v1/hostedCatalogues/:id/publicationPreparations/:stageId/comparison',
      {
        params: stageParams(),
        query: strictContentSchema(
          t.Object(
            {
              candidateGenerationId: HostedIdSchema,
              expectedPublicationId: t.Optional(HostedIdSchema),
              cursor: t.Optional(t.String({ maxLength: 2048 })),
            },
            closed,
          ),
        ),
        response: { 200: withHeaders(strictContentSchema(comparisonResponse), responseHeaders), ...readFailures() },
        detail: {
          ...authorDetail,
          operationId: 'hosted_catalogue.prepare_release_comparison',
        },
      },
      async ({ actor, params: { id, stageId }, query, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await readOperation(async () => {
          try {
            return await admission.run('normal', job, () =>
              readHostedPublicationComparison(deps, id, stageId, query, { actor, deadline: job.deadline }),
            );
          } catch (error) {
            if (
              error instanceof HostedPublicationStagingConflictError ||
              error instanceof HostedVersionReleaseCandidateError
            )
              throw new ProblemError('precondition_failed');
            if (error instanceof HostedVersionReleaseCandidateNotFoundError) throw new ProblemError('not_found');
            throw error;
          }
        });
        for (const anchor of result.anchors)
          session.record({ partition: anchor.partition.partitionNo, epoch: anchor.epoch, position: anchor.position });
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/hostedCatalogues/:id', 'prepareRelease'),
      {
        params: params(),
        headers,
        body: strictContentSchema(HostedPublicationPreparationStartSchema()),
        response: {
          202: withHeaders(strictContentSchema(HostedPublicationPreparationProgressSchema()), responseHeaders),
          ...failures(),
          400: gamebookFailure(),
        },
        detail: { ...writeDetail(), operationId: 'hosted_catalogue.prepare_release' },
      },
      async ({ actor, params: { id }, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            startHostedPublicationPreparation(deps, actor, id, body, context(request, job.deadline)),
          ),
        );
        record(result, session);
        set.headers['cache-control'] = 'private, no-store';
        set.status = 202;
        return result.value;
      },
    )
    .post(
      customMethod('/v1/hostedCatalogues/:id/publicationPreparations/:stageId', 'appendSelectionBatch'),
      {
        params: stageParams(),
        headers,
        body: strictContentSchema(HostedPublicationPreparationBatchSchema()),
        response: {
          200: withHeaders(strictContentSchema(HostedPublicationPreparationProgressSchema()), responseHeaders),
          ...failures(),
        },
        detail: { ...writeDetail(), operationId: 'hosted_catalogue.prepare_release_append_batch' },
      },
      async ({ actor, params: { id, stageId }, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            appendHostedPublicationPreparationBatch(deps, actor, id, stageId, body, context(request, job.deadline)),
          ),
        );
        record(result, session);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/hostedCatalogues/:id/publicationPreparations/:stageId', 'freezeSelection'),
      {
        params: stageParams(),
        headers,
        body: strictContentSchema(HostedPublicationPreparationFreezeSchema()),
        response: {
          200: withHeaders(strictContentSchema(HostedPublicationPreparationProgressSchema()), responseHeaders),
          ...failures(),
        },
        detail: { ...writeDetail(), operationId: 'hosted_catalogue.prepare_release_freeze_selection' },
      },
      async ({ actor, params: { id, stageId }, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            freezeHostedPublicationPreparationSelection(
              deps,
              actor,
              id,
              stageId,
              body.expectedInputCount,
              context(request, job.deadline),
            ),
          ),
        );
        record(result, session);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/hostedCatalogues/:id/publicationPreparations/:stageId', 'advance'),
      {
        params: stageParams(),
        headers,
        body: strictContentSchema(HostedPublicationPreparationAdvanceSchema()),
        response: {
          200: withHeaders(strictContentSchema(HostedPublicationPreparationProgressSchema()), responseHeaders),
          ...failures(),
          400: gamebookFailure(),
        },
        detail: { ...writeDetail(), operationId: 'hosted_catalogue.prepare_release_advance' },
      },
      async ({ actor, params: { id, stageId }, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            advanceHostedPublicationPreparation(deps, actor, id, stageId, body.stepId, context(request, job.deadline)),
          ),
        );
        record(result, session);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/hostedCatalogues/:id/publicationPreparations/:stageId', 'progress'),
      {
        params: stageParams(),
        headers,
        body: strictContentSchema(HostedPublicationPreparationReadSchema()),
        response: {
          200: withHeaders(strictContentSchema(HostedPublicationPreparationProgressSchema()), responseHeaders),
          ...failures(),
        },
        detail: { ...writeDetail(), operationId: 'hosted_catalogue.prepare_release_progress' },
      },
      async ({ actor, params: { id, stageId }, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            readHostedPublicationPreparationProgress(
              deps,
              actor,
              id,
              stageId,
              body.checkOccurrenceIds,
              context(request, job.deadline),
            ),
          ),
        );
        record(result, session);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/hostedCatalogues/:id/publicationPreparations/:stageId', 'cancel'),
      {
        params: stageParams(),
        headers,
        body: strictContentSchema(HostedPublicationPreparationEmptySchema()),
        response: {
          200: withHeaders(strictContentSchema(HostedPublicationPreparationProgressSchema()), responseHeaders),
          ...failures(),
        },
        detail: { ...writeDetail(), operationId: 'hosted_catalogue.prepare_release_cancel' },
      },
      async ({ actor, params: { id, stageId }, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            cancelHostedPublicationPreparation(deps, actor, id, stageId, context(request, job.deadline)),
          ),
        );
        record(result, session);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/hostedCatalogues/:id/publicationPreparations/:stageId', 'seal'),
      {
        params: stageParams(),
        headers,
        body: strictContentSchema(HostedPublicationPreparationEmptySchema()),
        response: {
          200: withHeaders(strictContentSchema(HostedPublicationPreparationProgressSchema()), responseHeaders),
          ...failures(),
        },
        detail: { ...writeDetail(), operationId: 'hosted_catalogue.prepare_release_seal' },
      },
      async ({ actor, params: { id, stageId }, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            sealHostedPublicationPreparation(deps, actor, id, stageId, context(request, job.deadline)),
          ),
        );
        record(result, session);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    );
}

/** Mount the three Book activation commands on the preparation resource. */
export function hostedPublicationActivationRoutes(
  app: ReturnType<typeof hostedPublicationPreparationRoutes>,
  deps: HostedPublicationPreparationDependencies,
) {
  const { headers } = preparationHeaders();
  return app
    .post(
      customMethod('/v1/hostedCatalogues/:id/publicationPreparations/:stageId', 'startActivation'),
      {
        params: stageParams(),
        headers,
        body: strictContentSchema(HostedPublicationActivationEmptySchema()),
        response: activationResponse(),
        detail: { ...writeDetail(), operationId: 'hosted_catalogue.prepare_release_start_activation' },
      },
      async ({ actor, params: { id, stageId }, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            startHostedPublicationActivation(deps, actor, id, stageId, context(request, job.deadline)),
          ),
        );
        record(result, session);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/hostedCatalogues/:id/publicationPreparations/:stageId', 'advanceActivation'),
      {
        params: stageParams(),
        headers,
        body: strictContentSchema(HostedPublicationActivationEmptySchema()),
        response: activationResponse(),
        detail: { ...writeDetail(), operationId: 'hosted_catalogue.prepare_release_advance_activation' },
      },
      async ({ actor, params: { id, stageId }, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            advanceHostedPublicationActivationAuthority(deps, actor, id, stageId, context(request, job.deadline)),
          ),
        );
        record(result, session);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    )
    .post(
      customMethod('/v1/hostedCatalogues/:id/publicationPreparations/:stageId', 'activate'),
      {
        params: stageParams(),
        headers,
        body: strictContentSchema(HostedPublicationActivationEmptySchema()),
        response: activationResponse(),
        detail: { ...writeDetail(), operationId: 'hosted_catalogue.prepare_release_activate' },
      },
      async ({ actor, params: { id, stageId }, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const result = await operation(() =>
          admission.run('normal', job, () =>
            activateHostedPublicationCandidate(deps, actor, id, stageId, context(request, job.deadline)),
          ),
        );
        record(result, session);
        set.headers['cache-control'] = 'private, no-store';
        return result.value;
      },
    );
}
