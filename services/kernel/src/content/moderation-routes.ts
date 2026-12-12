import { reserveIngressBody } from '../http/body.ts';
import { readPublicationPolicy } from './publication-policy.ts';
import { contentRequestId } from './adapters/bind.ts';
import { memoizedValue } from '../memoized.ts';
import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import { GrantDeniedError } from '../access/contract/index.ts';
import { customMethod } from '../http/custom-method.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit } from '../http/rate-limit.ts';
import { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { AuthenticationError } from '../access/contract/authentication.ts';
import { DecisionPageSchema, readDecisionPage } from './decision-page.ts';
import { RevisionPreconditionError } from './commands.ts';
import type { ContentReadDependencies } from './reads.ts';
import {
  listModerationHistory,
  ModerationHistoryPageSchema,
  ModerationHistoryQuerySchema,
} from './moderation-history.ts';
import { routeOf } from '../route/route.ts';
import { eraseManuscript } from './manuscript-protection-erase-command.ts';
import { restrictManuscript } from './manuscript-protection.ts';
import { erasePost, restrictPostRevision, takedown } from './moderation.ts';
import type { ModerationDependencies } from './moderation.ts';
import { beginAuthorErasure, postEraseReceiptAccess, readOperation } from './operations.ts';
import type { AuthorErasureDependencies, Operation } from './operation-contract.ts';
import type { reportRoutes } from './report-routes.ts';
import { listPublicationFrequencySignals } from './publication-frequency-list.ts';
import { markPublicationFrequencySignalReviewed } from './publication-frequency-review.ts';
import {
  PUBLICATION_ASSESSMENT_CATEGORIES,
  PUBLICATION_ASSESSMENT_DISPOSITIONS,
  PUBLICATION_ASSESSMENT_POLICY,
  type PublicationAssessment,
} from './publication-assessment.ts';
import type { ContentRuntime } from './runtime.ts';
import {
  AuthorErasureInputSchema,
  ContentIdSchema,
  ModerationReasonSchema,
  ModerationResponseSchema,
  OperationSchema,
  strictContentSchema,
} from './schemas.ts';

const MAX_BODY_BYTES = 8192;

const publicationKind = t.Union([t.Literal('discussion'), t.Literal('review')]);
const placeParams = t.Object({ placeId: ContentIdSchema }, { additionalProperties: false });

async function resolvePolicy(
  deps: { pool: Parameters<typeof readPublicationPolicy>[0] },
  placeId: string,
  kind: 'discussion' | 'review',
  deadline: number,
) {
  const id = await readPublicationPolicy(deps.pool, { placeId, kind }, deadline);
  if (!id) throw new ProblemError('not_found');
  return id;
}

const params = t.Object({ id: t.String() }, { additionalProperties: false });
const publicationSignalState = t.Union([t.Literal('pending'), t.Literal('reviewed')]);
function headers() {
  return memoizedValue(headers, () => t.Object({ [IDEMPOTENCY_HEADER]: t.String() }, { additionalProperties: true }));
}
function sessionHeader() {
  return memoizedValue(sessionHeader, () => ({ [SESSION_HEADER]: t.String() }));
}
function reason() {
  return memoizedValue(reason, () => strictContentSchema(ModerationReasonSchema));
}
function reviewedTakedownReason() {
  return memoizedValue(reviewedTakedownReason, () =>
    strictContentSchema(
      t.Object(
        { ...ModerationReasonSchema.properties, expectedRevisionId: t.Optional(ContentIdSchema) },
        { additionalProperties: false },
      ),
    ),
  );
}
function revisionRestriction() {
  return memoizedValue(revisionRestriction, () =>
    strictContentSchema(
      t.Object(
        {
          revisionId: ContentIdSchema,
          mode: t.Union([t.Literal('public'), t.Literal('hard')]),
          reason: t.String({ minLength: 1, maxLength: 1024 }),
        },
        { additionalProperties: false },
      ),
    ),
  );
}
function response() {
  return memoizedValue(response, () => strictContentSchema(ModerationResponseSchema));
}
function operation() {
  return memoizedValue(operation, () => strictContentSchema(OperationSchema));
}
function readFailures() {
  return memoizedValue(readFailures, () => ({
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    404: problemSchema('not_found'),
    500: problemSchema('internal_error'),
    503: problemSchema('overloaded', 'deadline_exceeded', 'partition_unavailable', 'dependency_unavailable'),
  }));
}
function historyReadFailures() {
  return memoizedValue(historyReadFailures, () => ({
    ...readFailures(),
    400: problemSchema('invalid_request', 'invalid_cursor'),
  }));
}
function writeFailures() {
  return memoizedValue(writeFailures, () => ({
    ...readFailures(),
    403: problemSchema('forbidden'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict', 'too_many_events'),
    429: problemSchema('rate_limited'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'dependency_unavailable',
      'rate_limit_unavailable',
    ),
  }));
}
function writeRate() {
  return memoizedValue(writeRate, () => defineRateLimit({ family: 'write', units: 1 }));
}
function detail(
  operationId: string,
  action: 'moderation:takedown' | 'post:erase',
  type: 'board' | 'thread' | 'post' | 'manuscript',
) {
  return {
    operationId,
    'x-resource-types': [`content.${type}`],
    ...(type === 'manuscript' ? { 'x-authority-resource-types': ['semantic.context'] } : {}),
    'x-exposure': 'public' as const,
    'x-action': action,
    'x-rate-limit': writeRate(),
    ...(action === 'post:erase' ? { 'x-replay-authorization': 'self-account-read' as const } : {}),
    security: [{ bearerAuth: [] }],
  };
}
function context(request: Request, deadline: number) {
  return {
    idempotencyKey: idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER)),
    deadline,
    requestId: contentRequestId(),
  };
}
async function command<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    if (error instanceof RangeError) throw new ProblemError('invalid_request');
    if (error instanceof RevisionPreconditionError) throw new ProblemError('precondition_failed');
    throw error;
  }
}

/** Transport only: exact point commands own authorization before receipt replay;
 * author-scope initiation commits an operation for the native outbox relay.
 */
export function moderationRoutes(
  app: ReturnType<typeof reportRoutes>,
  deps: ModerationDependencies & ContentRuntime & Pick<ContentReadDependencies, 'tokens'>,
) {
  const operations: AuthorErasureDependencies = {
    pool: deps.pool,
    get access() {
      return deps.access;
    },
    clock: deps.clock,
    get workflows() {
      // An unstarted operation needs only its native identity row. A status
      // lookup requiring a workflow adapter fails closed if not composed.
      if (!deps.workflows) throw new ProblemError('dependency_unavailable');
      return deps.workflows;
    },
  };
  const oversized = new WeakSet<Request>();
  const parse = [
    async ({ request, contentType }: { request: Request; contentType: string }) => {
      if (contentType !== 'application/json' || !request.body) throw new ProblemError('invalid_request');
      reserveIngressBody(request, MAX_BODY_BYTES);
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let length = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          length += value.byteLength;
          if (length > MAX_BODY_BYTES) {
            await reader.cancel();
            oversized.add(request);
            return {};
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    },
    'json' as const,
  ];
  const pointOptions = {
    params,
    headers: headers(),
    body: reason(),
    parse,
    transform: ({ request }: { request: Request }) => {
      if (oversized.delete(request)) throw new ProblemError('content_too_large');
    },
    response: { 200: withHeaders(response(), sessionHeader()), ...writeFailures() },
  };
  const revisionRestrictionOptions = { ...pointOptions, body: revisionRestriction() };
  const reviewedTakedownOptions = {
    ...pointOptions,
    body: reviewedTakedownReason(),
    response: { ...pointOptions.response, 412: problemSchema('precondition_failed') },
  };
  return app
    .get(
      '/v1/moderation-decisions/:id',
      {
        params,
        response: {
          200: withHeaders(DecisionPageSchema(), { ...sessionHeader(), 'cache-control': t.String() }),
          ...readFailures(),
        },
        detail: {
          operationId: 'moderation_decision.get',
          'x-exposure': 'public',
          'x-action': 'moderation:takedown',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { id }, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, async () => {
          const result = await readDecisionPage(deps, id, request, { actor, deadline: job.deadline });
          if (!result || !result.value) throw new ProblemError('not_found');
          session.record(result.anchor);
          return result.value;
        });
      },
    )
    .get(
      '/v1/publication-places/:placeId/moderation-history',
      {
        params: placeParams,
        query: t.Object(
          { ...ModerationHistoryQuerySchema.properties, kind: publicationKind },
          { additionalProperties: false },
        ),
        response: {
          200: withHeaders(strictContentSchema(ModerationHistoryPageSchema()), {
            ...sessionHeader(),
            'cache-control': t.String(),
          }),
          ...historyReadFailures(),
        },
        detail: {
          operationId: 'moderation_decision.list',
          'x-resource-types': ['community.realm', 'semantic.context'],
          'x-exposure': 'public',
          'x-action': 'moderation:takedown',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { placeId }, query, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, async () => {
          const { kind, ...page } = query;
          const policyId = await resolvePolicy(deps, placeId, kind, job.deadline);
          const result = await listModerationHistory(
            deps,
            policyId,
            placeId,
            { actor, request, deadline: job.deadline },
            page,
          );
          session.record(result.anchor);
          return result.value;
        });
      },
    )
    .get(
      '/v1/publication-places/:placeId/moderation/publicationSignals',
      {
        params: placeParams,
        query: t.Object(
          { cursor: t.Optional(t.String()), state: t.Optional(publicationSignalState), kind: publicationKind },
          { additionalProperties: false },
        ),
        response: {
          200: withHeaders(
            strictContentSchema(
              t.Object(
                {
                  state: publicationSignalState,
                  items: t.Array(
                    t.Object(
                      {
                        id: ContentIdSchema,
                        placeId: ContentIdSchema,
                        postId: ContentIdSchema,
                        threadId: ContentIdSchema,
                        revisionId: ContentIdSchema,
                        detectedAt: t.String(),
                        reviewedAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
                        kind: t.Literal('rapid_publication'),
                        windowSeconds: t.Integer({ minimum: 1 }),
                        threshold: t.Integer({ minimum: 2 }),
                        assessment: t.Optional(
                          t.Unsafe<PublicationAssessment>(
                            t.Object(
                              {
                                category: t.Union(PUBLICATION_ASSESSMENT_CATEGORIES.map((value) => t.Literal(value))),
                                confidence: t.Number({ minimum: 0, maximum: 1 }),
                                disposition: t.Union(
                                  PUBLICATION_ASSESSMENT_DISPOSITIONS.map((value) => t.Literal(value)),
                                ),
                                model: t.String({ maxLength: 128 }),
                                policy: t.Literal(PUBLICATION_ASSESSMENT_POLICY),
                                assessedAt: t.String({ format: 'date-time' }),
                              },
                              { additionalProperties: false },
                            ),
                          ),
                        ),
                      },
                      { additionalProperties: false },
                    ),
                  ),
                  nextCursor: t.Union([t.String(), t.Null()]),
                  viewer: t.Object(
                    { markReviewed: t.Union([t.Literal('permitted'), t.Literal('denied')]) },
                    { additionalProperties: false },
                  ),
                },
                { additionalProperties: false },
              ),
            ),
            { ...sessionHeader(), 'cache-control': t.String() },
          ),
          ...historyReadFailures(),
        },
        detail: {
          operationId: 'publication_frequency_signal.list',
          'x-resource-types': ['community.realm', 'semantic.context'],
          'x-exposure': 'public',
          'x-action': 'moderation:read_reports',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { placeId }, query, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const search = new URL(request.url).searchParams;
        if (search.getAll('cursor').length > 1 || search.getAll('state').length > 1)
          throw new ProblemError('invalid_request');
        return admission.run('normal', job, async () => {
          const policyId = await resolvePolicy(deps, placeId, query.kind, job.deadline);
          const result = await listPublicationFrequencySignals(
            deps,
            policyId,
            placeId,
            { actor, request, deadline: job.deadline },
            query.cursor,
            query.state,
          );
          session.record(result.anchor);
          return result.value;
        });
      },
    )
    .post(
      customMethod('/v1/publication-places/:placeId/moderation/publicationSignals/:signalId', 'markReviewed'),
      {
        ...pointOptions,
        params: t.Object({ placeId: ContentIdSchema, signalId: ContentIdSchema }, { additionalProperties: false }),
        query: t.Object({ kind: publicationKind }, { additionalProperties: false }),
        body: strictContentSchema(t.Object({}, { additionalProperties: false })),
        response: {
          ...writeFailures(),
          200: withHeaders(
            strictContentSchema(
              t.Object(
                { placeId: ContentIdSchema, signalId: ContentIdSchema, reviewedAt: t.String({ format: 'date-time' }) },
                { additionalProperties: false },
              ),
            ),
            { ...sessionHeader(), 'cache-control': t.String() },
          ),
          409: problemSchema('conflict'),
        },
        detail: {
          ...detail('publication_frequency_signal.mark_reviewed', 'moderation:takedown', 'thread'),
          'x-authority-resource-types': ['community.realm', 'semantic.context'],
        },
      },
      async ({ params: { placeId, signalId }, query, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return command(() =>
          admission.run('normal', job, async () => {
            const policyId = await resolvePolicy(deps, placeId, query.kind, job.deadline);
            const result = await markPublicationFrequencySignalReviewed(deps, actor, policyId, placeId, signalId, {
              ...context(request, job.deadline),
              request,
            });
            session.record(result);
            return result.value;
          }),
        );
      },
    )
    .post(
      customMethod('/v1/manuscripts/:catalogueId/documents/:documentId', 'erase'),
      {
        ...pointOptions,
        params: t.Object(
          { catalogueId: ContentIdSchema, documentId: ContentIdSchema },
          { additionalProperties: false },
        ),
        headers: t.Object({ ...headers().properties, 'if-match': t.String() }, { additionalProperties: true }),
        body: strictContentSchema(t.Object({}, { additionalProperties: false })),
        response: reviewedTakedownOptions.response,
        detail: {
          operationId: 'manuscript.erase',
          'x-resource-types': ['content.manuscript'],
          'x-action': 'manuscript:erase',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-rate-limit': writeRate(),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { catalogueId, documentId }, actor, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        const etag = request.headers.get('if-match');
        if (!etag || etag[0] !== '"' || etag.at(-1) !== '"' || routeOf(etag.slice(1, -1)) === null)
          throw new ProblemError('invalid_request');
        set.headers['cache-control'] = 'private, no-store';
        return command(() =>
          admission.run('normal', job, async () => {
            const result = await eraseManuscript(
              deps,
              actor,
              { catalogueId, documentId, expectedRevisionId: etag.slice(1, -1) },
              context(request, job.deadline),
            );
            session.record(result);
            return result.value;
          }),
        );
      },
    )
    .post(
      customMethod('/v1/manuscript-documents/:id', 'takeDown'),
      {
        ...reviewedTakedownOptions,
        response: { ...reviewedTakedownOptions.response, 409: problemSchema('conflict') },
        detail: detail('manuscript.takedown', 'moderation:takedown', 'manuscript'),
      },
      async ({ params: { id }, actor, body, request, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        return command(() =>
          admission.run('normal', job, async () => {
            const result = await restrictManuscript(
              deps,
              actor,
              { documentId: id, ...body },
              context(request, job.deadline),
            );
            session.record(result);
            return { securityRevision: result.value.securityRevision };
          }),
        );
      },
    )
    .post(
      customMethod('/v1/manuscript-documents/:id', 'restrictRevision'),
      {
        ...revisionRestrictionOptions,
        response: { ...revisionRestrictionOptions.response, 409: problemSchema('conflict') },
        detail: detail('manuscript.restrict_revision', 'moderation:takedown', 'manuscript'),
      },
      async ({ params: { id }, actor, body, request, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        return command(() =>
          admission.run('normal', job, async () => {
            const result = await restrictManuscript(
              deps,
              actor,
              { documentId: id, ...body },
              context(request, job.deadline),
            );
            session.record(result);
            return { securityRevision: result.value.securityRevision };
          }),
        );
      },
    )
    .post(
      customMethod('/v1/threads/:id', 'takeDown'),
      { ...reviewedTakedownOptions, detail: detail('thread.takedown', 'moderation:takedown', 'thread') },
      async ({ params: { id }, actor, body, request, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        return command(() =>
          admission.run('normal', job, async () => {
            const result = await takedown(
              deps,
              actor,
              { target: { kind: 'thread', id }, ...body },
              context(request, job.deadline),
            );
            session.record(result);
            return { securityRevision: result.value.securityRevision };
          }),
        );
      },
    )
    .post(
      customMethod('/v1/posts/:id', 'takeDown'),
      { ...reviewedTakedownOptions, detail: detail('post.takedown', 'moderation:takedown', 'post') },
      async ({ params: { id }, actor, body, request, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        return command(() =>
          admission.run('normal', job, async () => {
            const result = await takedown(
              deps,
              actor,
              { target: { kind: 'post', id }, ...body },
              context(request, job.deadline),
            );
            session.record(result);
            return { securityRevision: result.value.securityRevision };
          }),
        );
      },
    )
    .post(
      customMethod('/v1/posts/:id', 'restrictRevision'),
      {
        ...revisionRestrictionOptions,
        detail: detail('post.restrict_revision', 'moderation:takedown', 'post'),
      },
      async ({ params: { id }, actor, body, request, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        return command(() =>
          admission.run('normal', job, async () => {
            const result = await restrictPostRevision(
              deps,
              actor,
              { postId: id, revisionId: body.revisionId, mode: body.mode, reason: body.reason },
              context(request, job.deadline),
            );
            session.record(result);
            return { securityRevision: result.value.securityRevision };
          }),
        );
      },
    )
    .post(
      customMethod('/v1/posts/:id', 'erase'),
      { ...pointOptions, detail: detail('post.erase_point', 'post:erase', 'post') },
      async ({ params: { id }, actor, body, request, admission, job, session }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        return command(() =>
          admission.run('normal', job, async () => {
            const result = await erasePost(
              { ...deps, access: postEraseReceiptAccess(deps.access) },
              actor,
              { postId: id, reason: body.reason },
              context(request, job.deadline),
            );
            session.record(result);
            return { securityRevision: result.value.securityRevision };
          }),
        );
      },
    )
    .post(
      customMethod('/v1/threads/:id', 'erase'),
      {
        ...pointOptions,
        body: strictContentSchema(AuthorErasureInputSchema),
        response: { 202: withHeaders(operation(), sessionHeader()), ...writeFailures() },
        detail: detail('thread.erase', 'post:erase', 'thread'),
      },
      async ({ params: { id }, actor, body, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        return command(() =>
          admission.run('normal', job, async () => {
            const result = await beginAuthorErasure(
              operations,
              actor,
              { threadId: id, authorId: body.authorId },
              context(request, job.deadline),
            );
            session.record(result);
            set.status = 202;
            // The command committed this bounded initial identity, not a worker
            // run. Progress is read separately through the own-account gate.
            return {
              name: `operations/${result.value.operationId}`,
              done: false,
              metadata: {
                type: 'content.author_erasure',
                threadId: id,
                authorId: body.authorId,
                processedPosts: 0,
                erasedRevisions: 0,
                steps: 0,
              },
            } satisfies Operation;
          }),
        );
      },
    )
    .get(
      '/v1/operations/:id',
      {
        params,
        response: { 200: operation(), ...readFailures() },
        detail: {
          operationId: 'operation.get',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { id }, actor, admission, job }) =>
        admission.run('normal', job, async () => {
          const current = await readOperation(operations, actor, id, { deadline: job.deadline });
          if (!current) throw new ProblemError('not_found');
          return current;
        }),
    );
}
