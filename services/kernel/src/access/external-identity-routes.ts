import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import { ProblemError, problemSchema } from '../http/problem.ts';
import {
  idempotencyKeyOf,
  IDEMPOTENCY_HEADER,
  SESSION_HEADER,
  type Admission,
  type JobContext,
} from '../http/request.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import type { Actor } from '../request/access.ts';
import { changeExternalIdentity, listExternalIdentities } from './external-identities.ts';
import { GrantDeniedError } from './resource-access-errors.ts';
import { strict } from './route-validation.ts';

const collection = '/v1/accounts/:accountId/external-identities';
const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });

function detail(verb: 'list' | 'link' | 'unlink') {
  return {
    operationId: 'external_identity.' + verb,
    'x-action': verb === 'list' ? 'account:read' : 'account:update',
    'x-exposure': 'public',
    'x-account-authority': 'self',
    'x-authority-resource-types': ['access.account'],
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(verb === 'list'
      ? {}
      : { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }), 'x-body-limit': 4096 }),
  };
}
type Context = {
  job: JobContext;
  admission: Admission;
  actor: Actor;
  params: { accountId: string };
  set: { headers: Record<string, unknown> };
};

export function externalIdentityRoutes(
  app: ReturnType<typeof createApp>,
  config: Parameters<typeof listExternalIdentities>[0],
) {
  const account = strict(t.Object({ accountId: id }, closed));
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() });
  const failures = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'account_suspended'),
    410: problemSchema('command_result_erased'),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'dependency_unavailable',
    ),
  };
  const response = {
    200: withHeaders(t.Object({ linked: t.Boolean() }, closed), { [SESSION_HEADER]: t.String() }),
    ...failures,
  };
  function run<T>(ctx: Context, handler: (input: Parameters<typeof listExternalIdentities>[1]) => Promise<T>) {
    ctx.set.headers['cache-control'] = 'private, no-store';
    return ctx.admission.run('normal', ctx.job, async () => {
      try {
        return await handler({ accountId: ctx.params.accountId, actor: ctx.actor, deadline: ctx.job.deadline });
      } catch (error) {
        if (
          error instanceof GrantDeniedError ||
          (error && typeof error === 'object' && 'code' in error && error.code === '23505')
        )
          throw new ProblemError('forbidden');
        throw error;
      }
    });
  }
  return app
    .get(
      collection,
      {
        params: account,
        response: {
          200: t.Object(
            {
              telegram: t.Union([
                t.Null(),
                t.Object({ linkId: id, linkedAt: t.String({ format: 'date-time' }) }, closed),
              ]),
              authorizeUrl: t.Union([t.String(), t.Null()]),
            },
            closed,
          ),
          ...failures,
        },
        detail: detail('list'),
      },
      (ctx) => run(ctx, (input) => listExternalIdentities(config, input)),
    )
    .post(
      `${collection}/telegram`,
      {
        params: account,
        headers,
        body: strict(
          t.Object(
            { state: t.String({ maxLength: 128, minLength: 1 }), code: t.String({ minLength: 1, maxLength: 2048 }) },
            closed,
          ),
        ),
        response,
        detail: detail('link'),
      },
      (ctx) =>
        run(ctx, async (input) => {
          const result = await changeExternalIdentity(
            config,
            input,
            ctx.body,
            idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]),
          );
          ctx.session.record(result);
          return result.value;
        }),
    )
    .delete(
      `${collection}/:linkId`,
      {
        params: strict(t.Object({ accountId: id, linkId: id }, closed)),
        headers,
        response,
        detail: detail('unlink'),
      },
      (ctx) =>
        run(ctx, async (input) => {
          const result = await changeExternalIdentity(
            config,
            input,
            { linkId: ctx.params.linkId },
            idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]),
          );
          ctx.session.record(result);
          return result.value;
        }),
    );
}
