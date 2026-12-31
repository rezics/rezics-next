import { t } from 'elysia';
import type { Pool } from 'pg';
import { ProblemError, problemSchema } from '../http/problem.ts';
import type { createApp } from '../http/route-metadata.ts';
import type { InferenceMeter } from './inference.ts';
import { requireEconomyAccount } from './routes.ts';

const closed = { additionalProperties: false } as const;
const time = t.String({ format: 'date-time' });
const amount = t.String({ maxLength: 19, pattern: '^(?:0|[1-9][0-9]*)$' });
const tokens = t.Integer({ minimum: 0, maximum: 2147483647 });
const name = t.String({ minLength: 1, maxLength: 64 });
export const inferencePurposeSchema = t.Union([
  t.Literal('book_plan'),
  t.Literal('book_shortlist'),
  t.Literal('book_preview'),
  t.Literal('feed_tuning'),
  t.Literal('list_order'),
]);

const terms = {
  quoteId: t.String({ format: 'uuid' }),
  purpose: inferencePurposeSchema,
  model: t.String({ minLength: 1, maxLength: 128 }),
  assetId: name,
  scale: t.Integer({ minimum: 0, maximum: 18 }),
  priceVersion: name,
  inputPerMillion: amount,
  outputPerMillion: amount,
  maxInputTokens: tokens,
  maxOutputTokens: tokens,
  maximum: amount,
  expiresAt: time,
};
export const inferenceQuoteSchema = t.Object(terms, closed);
export const inferenceReceiptSchema = t.Object(
  {
    ...terms,
    reservedAt: time,
    status: t.Union([t.Literal('reserved'), t.Literal('uncertain'), t.Literal('captured'), t.Literal('released')]),
    inputTokens: t.Union([tokens, t.Null()]),
    outputTokens: t.Union([tokens, t.Null()]),
    cost: t.Union([amount, t.Null()]),
  },
  closed,
);

const cursor = t.String({ minLength: 61, maxLength: 61 });
export const inferencePageQuery = t.Object(
  {
    after: t.Optional(cursor),
    limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1 })),
  },
  closed,
);
export const inferencePageSchema = t.Object(
  { entries: t.Array(inferenceReceiptSchema, { maxItems: 100 }), next: t.Union([cursor, t.Null()]) },
  closed,
);

export function economyInferenceRoutes(
  app: ReturnType<typeof createApp>,
  pool: Pool,
  meter?: Pick<InferenceMeter, 'history'>,
) {
  return app.get(
    '/v1/economy/inference',
    {
      query: inferencePageQuery,
      response: {
        200: inferencePageSchema,
        400: problemSchema('invalid_request'),
        401: problemSchema('authentication_required', 'invalid_credentials'),
        403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
      },
      detail: {
        operationId: 'wallet.inference_history',
        'x-requires-mount': 'economy-inference',
        'x-exposure': 'gate:economy',
        'x-action': 'wallet:read',
        'x-private-response': true,
        'x-authority-anchor': 'own-account',
        'x-authority-resource-types': ['access.account'],
        security: [{ bearerAuth: [] }],
      },
    },
    async (ctx) => {
      ctx.set.headers['cache-control'] = 'private, no-store';
      const accountId = await requireEconomyAccount(pool, ctx);
      if (!meter) throw new ProblemError('dependency_unavailable');
      return ctx.admission.run('normal', ctx.job, () =>
        meter.history({
          accountId,
          deadline: ctx.job.deadline,
          limit: ctx.query.limit ?? 20,
          ...(ctx.query.after === undefined ? {} : { after: ctx.query.after }),
        }),
      );
    },
  );
}
