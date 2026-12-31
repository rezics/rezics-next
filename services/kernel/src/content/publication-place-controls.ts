import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';
import { AuthenticationError } from '../access/contract/authentication.ts';
import { GrantDeniedError } from '../access/contract/index.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit, previewRead, type createApp } from '../http/route-metadata.ts';
import { memoizedValue } from '../memoized.ts';
import type { Actor } from '../request/access.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { readAnswerSettings, setAnswerPolicy } from './answer-policy.ts';
import { contentRequestId } from './adapters/bind.ts';
import { BoardPinLimitError, setBoardThreadPin } from './board-pin.ts';
import { readSelectedBoardPinAdvice } from './board-pin-advice.ts';
import {
  BoardSlowAdmissionUnavailableError,
  BoardSlowModeInputError,
  readBoardSlowMode,
  setBoardSlowMode,
} from './board-slow.ts';
import { setBoardWatch } from './board-watch.ts';
import { readBoardWatchPage } from './board-watch-page.ts';
import { ContentNotFoundError as CommandNotFoundError } from './command-errors.ts';
import type { ContentCommandDependencies } from './commands.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import { readPublicationPolicy, type PublicationPolicySelection } from './publication-policy.ts';
import { ContentNotFoundError, readBoard, type ContentReadDependencies } from './reads.ts';
import {
  BoardPinAdviceInputSchema,
  BoardPinAdviceResponseSchema,
  BoardThreadPinInputSchema,
  BoardThreadPinResponseSchema,
  ContentIdSchema,
  watchSchemas,
  strictContentSchema,
} from './schemas.ts';
import { readReviewSummary, setReviewSummary } from './review-summary.ts';
import { watchOwner } from './watch-authority.ts';

type Dependencies = ContentCommandDependencies & ContentReadDependencies;

function failures() {
  return memoizedValue(failures, () => ({
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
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
  }));
}

function sessionHeader() {
  return memoizedValue(sessionHeader, () => ({ [SESSION_HEADER]: t.String() }));
}

function commandHeaders() {
  return memoizedValue(commandHeaders, () =>
    t.Object({ [IDEMPOTENCY_HEADER]: t.String() }, { additionalProperties: true }),
  );
}

function writeRate() {
  return memoizedValue(writeRate, () => defineRateLimit({ family: 'write', units: 1 }));
}

function selection(
  request: Request,
  placeId: string,
  query: Omit<PublicationPolicySelection, 'placeId'>,
): PublicationPolicySelection {
  const parameters = new URL(request.url).searchParams;
  if (parameters.size !== 1 || !parameters.has('kind')) throw new ProblemError('invalid_request');
  return { placeId, ...query };
}

function account(actor: Actor): Extract<Actor, { kind: 'account' }> {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  return actor;
}

function requestContext(request: Request, deadline: number) {
  return {
    idempotencyKey: idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER)),
    deadline,
    requestId: contentRequestId(),
  };
}

function position(anchor: AnchoredPosition) {
  return { partition: anchor.partition.partitionNo, epoch: anchor.epoch, position: anchor.position };
}

async function controlOperation<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof ContentNotFoundError || error instanceof CommandNotFoundError)
      throw new ProblemError('not_found');
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    if (error instanceof BoardPinLimitError) throw new ProblemError('conflict');
    if (error instanceof BoardSlowModeInputError) throw new ProblemError('invalid_request');
    if (error instanceof BoardSlowAdmissionUnavailableError)
      throw new ProblemError('dependency_unavailable', {
        effectStatus: 'not_applied',
        headers: { 'retry-after': String(error.retryAfterSeconds) },
      });
    throw error;
  }
}

async function controlPolicy(dependencies: Dependencies, selection: PublicationPolicySelection, context: ReadContext) {
  const resolve = () => readPublicationPolicy(dependencies.pool, selection, context.deadline);
  const id = await resolve();
  if (!id) throw new ContentNotFoundError();
  return {
    id,
    async current() {
      if ((await resolve()) !== id) throw new ContentNotFoundError();
    },
    async disclose() {
      const result = await readBoard(dependencies, id, context);
      if (
        !result.value ||
        (result.value.realmId ?? GLOBAL_CONTEXT) !== selection.placeId ||
        result.value.purpose !== (selection.kind === 'review' ? 'reviews' : 'discussion') ||
        result.value.visibility === 'taken_down' ||
        result.value.availability !== 'available'
      )
        throw new ContentNotFoundError();
      return { value: result.value, anchor: result.anchor };
    },
  };
}

/** A place and discussion purpose select the control policy. Policy identities stay internal. */
export function publicationPlaceControlRoutes(app: ReturnType<typeof createApp>, dependencies: Dependencies) {
  const { WatchScopeSchema, WatchSelectionSchema } = watchSchemas();
  const closed = { additionalProperties: false };
  const params = t.Object({ placeId: ContentIdSchema }, closed);
  const summaryParams = t.Object({ placeId: ContentIdSchema, subjectId: ContentIdSchema }, closed);
  const article = t.Union([t.Object({ postId: ContentIdSchema, revisionId: ContentIdSchema }, closed), t.Null()]);
  const selectionId = t.Union([ContentIdSchema, t.Null()]);
  const summaryResponse = t.Object(
    {
      ...summaryParams.properties,
      article,
      management: t.Optional(t.Object({ selectionId, canClear: t.Boolean() }, closed)),
    },
    closed,
  );
  const pinParams = t.Object({ placeId: ContentIdSchema, threadId: ContentIdSchema }, closed);
  const query = t.Object({ kind: t.Union([t.Literal('discussion'), t.Literal('review')]) }, closed);
  const answerMode = t.Union([t.Literal('off'), t.Literal('questions'), t.Literal('discussions')]);
  const policyRevision = t.Integer({ minimum: 0, maximum: 2147483647 });
  const interval = t.Integer({ minimum: 0, maximum: 86400 });
  const retryAt = t.Union([t.String({ format: 'date-time' }), t.Null()]);
  const slowMode = t.Object(
    {
      intervalSeconds: interval,
      retryAt,
      nextEligibleAt: retryAt,
      canChange: t.Boolean(),
      exempt: t.Boolean(),
      admissionState: t.Union([t.Literal('ready'), t.Literal('interval'), t.Literal('pending')]),
      retryAfterSeconds: interval,
    },
    closed,
  );
  const watchRevision = t.Integer({ minimum: 0, maximum: 2147483646 });
  const watchState = t.Object({ watching: t.Boolean(), revision: watchRevision }, closed);
  const watchAdvice = t.Union([t.Literal('available'), t.Literal('denied'), t.Literal('not-applicable')]);
  const watchPage = t.Object(
    {
      placeId: ContentIdSchema,
      accountId: ContentIdSchema,
      viewer: t.Object(
        {
          state: t.Literal('current'),
          ...watchState.properties,
          scope: t.Optional(t.Union([WatchScopeSchema, t.Null()])),
        },
        closed,
      ),
      actions: t.Object({ watch: watchAdvice, unwatch: watchAdvice, replace: watchAdvice }, closed),
      source: t.Object({ epoch: t.Integer(), position: t.String() }, closed),
    },
    closed,
  );
  const pinResult = t.Object(
    {
      placeId: ContentIdSchema,
      threadId: BoardThreadPinResponseSchema.properties.threadId,
      pinned: BoardThreadPinResponseSchema.properties.pinned,
      pinPosition: BoardThreadPinResponseSchema.properties.pinPosition,
    },
    closed,
  );
  const pinAdviceWithSelection = BoardPinAdviceResponseSchema.anyOf[1];
  const pinAdvice = t.Union([
    BoardPinAdviceResponseSchema.anyOf[0],
    t.Object(
      {
        state: pinAdviceWithSelection.properties.state,
        placeId: ContentIdSchema,
        viewer: pinAdviceWithSelection.properties.viewer,
        pinRevision: pinAdviceWithSelection.properties.pinRevision,
        management: pinAdviceWithSelection.properties.management,
        threads: pinAdviceWithSelection.properties.threads,
      },
      closed,
    ),
  ]);
  const accountSecurity = [{ bearerAuth: [] }];
  const readSecurity = [{ bearerAuth: [] }, {}];
  const privateOperation = { 'x-exposure': 'public', 'x-private-response': true };
  return app
    .get(
      '/v1/publication-places/:placeId/answer-policy',
      {
        params,
        response: {
          200: withHeaders(
            t.Object(
              { placeId: ContentIdSchema, mode: answerMode, revision: policyRevision, canManage: t.Boolean() },
              closed,
            ),
            sessionHeader(),
          ),
          ...failures(),
        },
        detail: {
          ...privateOperation,
          operationId: 'publication_place.answer_policy',
          description: 'Read this place’s discussion answer policy and the current caller’s management authority.',
          'x-action': 'board:read',
          security: readSecurity,
        },
      },
      ({ params: { placeId }, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return controlOperation(() =>
          admission.run('normal', job, async () => {
            const policy = await controlPolicy(
              dependencies,
              { placeId, kind: 'discussion' },
              { actor, deadline: job.deadline },
            );
            await policy.disclose();
            const result = await readAnswerSettings(dependencies, actor, { placeId, boardId: policy.id }, job.deadline);
            const final = await policy.disclose();
            if (result.anchor.epoch !== final.anchor.epoch || result.anchor.position !== final.anchor.position)
              throw new ProblemError('dependency_unavailable');
            session.record(position(final.anchor));
            return result.value;
          }),
        );
      },
    )
    .put(
      '/v1/publication-places/:placeId/answer-policy',
      {
        params,
        headers: commandHeaders(),
        body: strictContentSchema(t.Object({ mode: answerMode, expectedRevision: policyRevision }, closed)),
        response: {
          204: withHeaders(t.Void(), sessionHeader()),
          ...failures(),
          412: problemSchema('precondition_failed'),
        },
        detail: {
          ...privateOperation,
          operationId: 'publication_place.set_answer_policy',
          description:
            'As a Realm manager or Global moderator, allow accepted answers on questions, all discussions or neither.',
          'x-action': 'realm:manage',
          'x-resource-types': ['community.realm'],
          'x-alternate-resource-actions': { 'semantic.context': 'moderation:takedown' },
          'x-rate-limit': writeRate(),
          security: accountSecurity,
        },
      },
      ({ params: { placeId }, body, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const viewer = account(actor);
        return controlOperation(() =>
          admission.run('normal', job, async () => {
            const policy = await controlPolicy(
              dependencies,
              { placeId, kind: 'discussion' },
              { actor, deadline: job.deadline },
            );
            const result = await setAnswerPolicy(
              dependencies,
              viewer,
              { placeId, boardId: policy.id },
              body,
              requestContext(request, job.deadline),
              async () => {
                await policy.current();
                await policy.disclose();
              },
            );
            session.record(result);
            set.status = 204;
          }),
        );
      },
    )
    .get(
      '/v1/publication-places/:placeId/review-summaries/:subjectId',
      {
        params: summaryParams,
        query: t.Object({ previewPostId: t.Optional(ContentIdSchema) }, closed),
        response: { 200: withHeaders(summaryResponse, sessionHeader()), ...failures() },
        detail: {
          ...privateOperation,
          operationId: 'publication_place.review_summary',
          description: 'Resolve the selected Post now. Only a moderator of this place can preview a replacement.',
          'x-action': 'board:read',
          security: readSecurity,
        },
      },
      ({ params: target, query, actor, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return controlOperation(() =>
          admission.run('normal', job, async () => {
            const context = { actor, deadline: job.deadline };
            const policy = await controlPolicy(dependencies, { placeId: target.placeId, kind: 'review' }, context);
            await policy.disclose();
            const result = await readReviewSummary(dependencies, target, context, query.previewPostId);
            const final = await policy.disclose();
            session.record(position(final.anchor));
            session.record(position(result.anchor));
            return result.value;
          }),
        );
      },
    )
    .put(
      '/v1/publication-places/:placeId/review-summaries/:subjectId',
      {
        params: summaryParams,
        headers: commandHeaders(),
        body: strictContentSchema(t.Object({ expectedSelectionId: selectionId, article }, closed)),
        response: {
          204: withHeaders(t.Void(), sessionHeader()),
          ...failures(),
          412: problemSchema('precondition_failed'),
        },
        detail: {
          ...privateOperation,
          operationId: 'publication_place.set_review_summary',
          description: 'Follow future published edits to a previewed Post here, replace it, or clear the selection.',
          'x-action': 'moderation:takedown',
          'x-rate-limit': writeRate(),
          security: accountSecurity,
        },
      },
      ({ params: target, body, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        account(actor);
        return controlOperation(() =>
          admission.run('normal', job, async () => {
            const policy = await controlPolicy(
              dependencies,
              { placeId: target.placeId, kind: 'review' },
              { actor, deadline: job.deadline },
            );
            const result = await setReviewSummary(
              dependencies,
              target,
              actor,
              body,
              requestContext(request, job.deadline),
              async () => {
                await policy.current();
                await policy.disclose();
              },
            );
            session.record(result);
            set.status = 204;
          }),
        );
      },
    )
    .get(
      '/v1/publication-places/:placeId/slow-mode',
      {
        params,
        query,
        response: { 200: withHeaders(slowMode, sessionHeader()), ...failures() },
        detail: {
          ...privateOperation,
          operationId: 'publication_place.get_slow_mode',
          'x-action': 'board:read',
          security: readSecurity,
        },
      },
      ({ params: { placeId }, query, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return controlOperation(() =>
          admission.run('normal', job, async () => {
            const policy = await controlPolicy(dependencies, selection(request, placeId, query), {
              actor,
              deadline: job.deadline,
            });
            const initial = await policy.disclose();
            const before = await readBoardSlowMode(dependencies, actor, policy.id, placeId, job.deadline);
            const after = await readBoardSlowMode(dependencies, actor, policy.id, placeId, job.deadline);
            const final = await policy.disclose();
            await policy.current();
            if (
              initial.anchor.epoch !== final.anchor.epoch ||
              initial.anchor.position !== final.anchor.position ||
              initial.value.securityRevision !== final.value.securityRevision ||
              before.intervalSeconds !== after.intervalSeconds ||
              before.exempt !== after.exempt ||
              before.admissionState !== after.admissionState
            )
              throw new ProblemError('dependency_unavailable');
            session.record(position(final.anchor));
            return after;
          }),
        );
      },
    )
    .put(
      '/v1/publication-places/:placeId/slow-mode',
      {
        params,
        query,
        headers: commandHeaders(),
        body: strictContentSchema(t.Object({ intervalSeconds: interval }, closed)),
        response: { 200: withHeaders(slowMode, sessionHeader()), ...failures() },
        detail: {
          ...privateOperation,
          operationId: 'publication_place.set_slow_mode',
          'x-action': 'moderation:takedown',
          'x-rate-limit': writeRate(),
          security: accountSecurity,
        },
      },
      ({ params: { placeId }, query, body, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        account(actor);
        return controlOperation(() =>
          admission.run('normal', job, async () => {
            const context = requestContext(request, job.deadline);
            const policy = await controlPolicy(dependencies, selection(request, placeId, query), {
              actor,
              deadline: job.deadline,
            });
            const result = await setBoardSlowMode(
              dependencies,
              actor,
              policy.id,
              placeId,
              body.intervalSeconds,
              context,
              async () => {
                await policy.current();
                await policy.disclose();
              },
            );
            session.record(result);
            return result.value;
          }),
        );
      },
    )
    .get(
      '/v1/publication-places/:placeId/watch',
      {
        params,
        query,
        response: { 200: withHeaders(watchPage, sessionHeader()), ...failures() },
        detail: {
          ...privateOperation,
          operationId: 'publication_place.get_watch',
          'x-action': 'account:read',
          security: accountSecurity,
        },
      },
      ({ params: { placeId }, query, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        watchOwner(actor);
        return controlOperation(() =>
          admission.run('normal', job, async () => {
            const policy = await controlPolicy(dependencies, selection(request, placeId, query), {
              actor,
              deadline: job.deadline,
            });
            const result = await readBoardWatchPage(dependencies, actor, policy.id, job.deadline);
            await policy.current();
            session.record(position(result.anchor));
            const { boardId: _policyId, ...value } = result.value;
            return { ...value, placeId };
          }),
        );
      },
    )
    .put(
      '/v1/publication-places/:placeId/watch',
      {
        params,
        query,
        headers: commandHeaders(),
        body: strictContentSchema(
          t.Object(
            {
              watching: t.Boolean(),
              expectedRevision: watchRevision,
              replace: t.Optional(t.Literal(true)),
              selection: t.Optional(WatchSelectionSchema),
            },
            closed,
          ),
        ),
        response: { 200: withHeaders(watchState, sessionHeader()), ...failures() },
        detail: {
          ...privateOperation,
          operationId: 'publication_place.set_watch',
          'x-action': 'account:update',
          'x-rate-limit': writeRate(),
          security: accountSecurity,
        },
      },
      ({ params: { placeId }, query, body, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        watchOwner(actor);
        return controlOperation(() =>
          admission.run('normal', job, async () => {
            const context = requestContext(request, job.deadline);
            const policy = await controlPolicy(dependencies, selection(request, placeId, query), {
              actor,
              deadline: job.deadline,
            });
            if (body.selection && (query.kind !== 'discussion' || placeId === GLOBAL_CONTEXT))
              throw new ProblemError('invalid_request');
            const result = await setBoardWatch(
              dependencies,
              actor,
              { boardId: policy.id, ...body },
              context,
              policy.current,
            );
            session.record(result);
            return result.value;
          }),
        );
      },
    )
    .put(
      '/v1/publication-places/:placeId/pins/:threadId',
      {
        params: pinParams,
        query,
        headers: commandHeaders(),
        body: strictContentSchema(BoardThreadPinInputSchema),
        response: { 200: withHeaders(pinResult, sessionHeader()), ...failures() },
        detail: {
          ...privateOperation,
          operationId: 'publication_place.set_pin',
          'x-action': 'moderation:takedown',
          'x-rate-limit': writeRate(),
          security: accountSecurity,
        },
      },
      ({ params: { placeId, threadId }, query, body, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        account(actor);
        return controlOperation(() =>
          admission.run('normal', job, async () => {
            const context = requestContext(request, job.deadline);
            const policy = await controlPolicy(dependencies, selection(request, placeId, query), {
              actor,
              deadline: job.deadline,
            });
            const result = await setBoardThreadPin(
              dependencies,
              actor,
              { boardId: policy.id, threadId, pinned: body.pinned },
              context,
              policy.current,
            );
            session.record(result);
            const { boardId: _policyId, ...value } = result.value;
            return { ...value, placeId };
          }),
        );
      },
    )
    .post(
      '/v1/publication-places/:placeId/pin-advice',
      {
        params,
        query,
        body: strictContentSchema(BoardPinAdviceInputSchema),
        response: { 200: withHeaders(pinAdvice, sessionHeader()), ...failures() },
        detail: {
          ...privateOperation,
          ...previewRead(),
          operationId: 'publication_place.inspect_pin_advice',
          'x-action': 'board:pin_advice',
          security: accountSecurity,
        },
      },
      ({ params: { placeId }, query, body, actor, request, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const viewer = account(actor);
        if (body.selected.some((item) => item.placeId !== placeId)) throw new ProblemError('invalid_request');
        return controlOperation(() =>
          admission.run('normal', job, async () => {
            const context = { actor: viewer, deadline: job.deadline };
            const policy = await controlPolicy(dependencies, selection(request, placeId, query), context);
            const result = await readSelectedBoardPinAdvice(
              dependencies,
              policy.id,
              { ...body, selected: body.selected.map((item) => ({ ...item, placeId: policy.id })) },
              context,
            );
            await policy.current();
            for (const anchor of result.anchors) session.record(position(anchor));
            if (result.value.state !== 'ready') return result.value;
            const { boardId: _policyId, threads, ...value } = result.value;
            return {
              ...value,
              placeId,
              threads: threads.map((thread) => ({ ...thread, actions: [...thread.actions] })),
            };
          }),
        );
      },
    );
}
