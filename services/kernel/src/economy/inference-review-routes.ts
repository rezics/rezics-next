import { t } from 'elysia';
import { PLATFORM_RESOURCE } from '../access/bootstrap-governance.ts';
import type { CommandAuthorization, CommandOutcome } from '../command/command.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf } from '../http/request.ts';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { AuthenticationError, type AccessCheck, type AccountActor, type Actor } from '../request/access.ts';
import type { InferenceOutcome, InferencePage, InferencePageRequest, InferenceReceipt } from './inference.ts';
import { inferencePageQuery, inferencePageSchema, inferenceReceiptSchema } from './inference-routes.ts';

type ReviewRequest = Readonly<{ actor: AccountActor; deadline: number }>;
export interface EconomyInferenceReviewPort {
  list(input: ReviewRequest & InferencePageRequest & { check: AccessCheck }): Promise<InferencePage>;
  reconcile(
    input: ReviewRequest & {
      authorization: CommandAuthorization;
      key: string;
      quoteId: string;
      evidenceId: string;
      outcome: Exclude<InferenceOutcome, { kind: 'uncertain' }>;
    },
  ): Promise<CommandOutcome<InferenceReceipt>>;
}

const path = '/v1/economy/inference/reviews';
const closed = { additionalProperties: false } as const;
const uuid = t.String({ format: 'uuid' });
const tokens = t.Integer({ minimum: 0, maximum: 2_147_483_647 });
const decision = t.Object(
  {
    evidenceId: uuid,
    outcome: t.Union([
      t.Object({ kind: t.Literal('verified'), inputTokens: tokens, outputTokens: tokens }, closed),
      t.Object({ kind: t.Literal('failed') }, closed),
    ]),
  },
  closed,
);
function requireOperator(actor: Actor): asserts actor is AccountActor {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (!actor.scopes.includes('inference:reconcile')) throw new ProblemError('forbidden');
}

export function economyInferenceReviewRoutes(app: ReturnType<typeof createApp>, port?: EconomyInferenceReviewPort) {
  const detail = {
    'x-requires-mount': 'economy-inference',
    'x-exposure': 'gate:economy',
    'x-action': 'inference:reconcile',
    'x-authority-resource-types': ['semantic.context'],
    'x-authority-resource-id': PLATFORM_RESOURCE.id,
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
  };
  const failures = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
    503: problemSchema(
      'dependency_unavailable',
      'deadline_exceeded',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
    ),
  };
  return app
    .get(
      path,
      {
        query: inferencePageQuery,
        response: { 200: inferencePageSchema, ...failures },
        detail: { ...detail, operationId: 'inference.list_reviews' },
      },
      async ({ actor, query, job, admission, authorize, set }) => {
        requireOperator(actor);
        set.headers['cache-control'] = 'private, no-store';
        if (!port) throw new ProblemError('dependency_unavailable');
        const check = await authorize(PLATFORM_RESOURCE);
        return admission.run('normal', job, () =>
          port.list({
            actor,
            check,
            deadline: job.deadline,
            limit: query.limit ?? 20,
            ...(query.after === undefined ? {} : { after: query.after }),
          }),
        );
      },
    )
    .post(
      customMethod('/v1/economy/inference/reviews/:quoteId', 'reconcile'),
      {
        params: t.Object({ quoteId: uuid }, closed),
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String() }),
        body: decision,
        response: {
          200: inferenceReceiptSchema,
          ...failures,
          404: problemSchema('not_found'),
          409: problemSchema('conflict'),
          422: problemSchema('idempotency_conflict'),
        },
        detail: {
          ...detail,
          operationId: 'inference.reconcile',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          'x-body-limit': 1024,
        },
      },
      async ({ actor, params, body, headers, job, admission, authorizeCommand, session, set }) => {
        requireOperator(actor);
        set.headers['cache-control'] = 'private, no-store';
        if (!port) throw new ProblemError('dependency_unavailable');
        const authorization = await authorizeCommand(PLATFORM_RESOURCE, () => new ProblemError('forbidden'));
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          port.reconcile({
            actor,
            authorization,
            deadline: job.deadline,
            key,
            quoteId: params.quoteId.toLowerCase(),
            evidenceId: body.evidenceId.toLowerCase(),
            outcome: body.outcome,
          }),
        );
        session.record(result);
        return result.value;
      },
    );
}
