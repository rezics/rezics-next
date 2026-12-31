import {
  InferencePromptFingerprintSchema,
  inferenceReplyLimit,
  InferenceRequestSchema,
} from '@rezics/operations/inference';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { admitGroup } from '../access/gates/admission.ts';
import type { KernelClock } from '../clock.ts';
import type { Access } from '../request/access.ts';
import type { InferenceMeter } from '../economy/inference.ts';
import { inferenceQuoteSchema, inferenceReceiptSchema } from '../economy/inference-routes.ts';
import { requireEconomyAccount, type EconomyScope } from '../economy/routes.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf } from '../http/request.ts';
import type { createApp } from '../http/route-metadata.ts';
import type { InferenceProvider } from './provider.ts';
import { hostedInference } from './run.ts';

const closed = { additionalProperties: false } as const;
const failures = () => ({
  400: problemSchema('invalid_request'),
  401: problemSchema('authentication_required', 'invalid_credentials'),
  403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
  404: problemSchema('not_found'),
  409: problemSchema('conflict'),
  412: problemSchema('precondition_failed'),
  422: problemSchema('idempotency_conflict'),
  503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
});
function detail(verb: 'quote' | 'run') {
  return {
    operationId: 'inference.' + verb,
    'x-requires-mount': 'hosted-inference',
    'x-exposure': 'gate:platform_agent',
    'x-required-exposures': ['gate:platform_agent', 'gate:economy'],
    'x-action': 'inference:' + verb,
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
  };
}

export function inferenceRoutes(
  app: ReturnType<typeof createApp>,
  { pool, access, clock }: { pool: Pool; access(): Access; clock: KernelClock },
  meter?: InferenceMeter,
  provider?: InferenceProvider,
) {
  const service = meter && provider ? hostedInference(meter, provider) : null;
  async function caller(ctx: EconomyScope, verb: 'quote' | 'run') {
    if (ctx.actor.kind !== 'account') throw new ProblemError('platform_closed');
    await admitGroup({
      pool,
      access,
      clock,
      actor: ctx.actor,
      group: 'economy',
      clientAction: 'inference:' + verb,
      deadline: ctx.job.deadline,
    });
    const accountId = await requireEconomyAccount(pool, ctx);
    if (!service) throw new ProblemError('dependency_unavailable');
    return { service, viewer: { accountId, authnEpoch: ctx.actor.authnEpoch, job: ctx.job, admission: ctx.admission } };
  }
  return app
    .post(
      '/v1/inference/quote',
      {
        body: InferenceRequestSchema,
        response: {
          200: t.Object(
            { ...inferenceQuoteSchema.properties, promptFingerprint: InferencePromptFingerprintSchema },
            closed,
          ),
          ...failures(),
        },
        detail: detail('quote'),
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const { service, viewer } = await caller(ctx, 'quote');
        return service.quote(viewer, ctx.body);
      },
    )
    .post(
      '/v1/inference/run',
      {
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String() }),
        body: t.Object(
          {
            ...InferenceRequestSchema.properties,
            quoteId: t.String({ format: 'uuid' }),
            authorizedMaximum: t.String({ maxLength: 19, pattern: '^(?:0|[1-9][0-9]*)$' }),
          },
          closed,
        ),
        response: {
          200: t.Object(
            {
              receipt: inferenceReceiptSchema,
              text: t.Union([t.String({ maxLength: inferenceReplyLimit }), t.Null()]),
              replayed: t.Boolean(),
            },
            closed,
          ),
          ...failures(),
        },
        detail: detail('run'),
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const { service, viewer } = await caller(ctx, 'run');
        return service.run(viewer, {
          ...ctx.body,
          quoteId: ctx.body.quoteId.toLowerCase(),
          idempotencyKey: idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]),
        });
      },
    );
}
