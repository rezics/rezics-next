import {
  OPENING_BODY_LIMIT,
  openingCommandSchema,
  openingPageSchema,
  openingQuerySchema,
  openingReceiptSchema,
  type OpeningCommand,
  type OpeningPage,
  type OpeningQuery,
  type OpeningReceipt,
} from '@rezics/openings';
import { t } from 'elysia';
import { ProblemError, problemSchema } from '../http/problem.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf } from '../http/request.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { AuthenticationError, type Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readOpenings, writeOpening, type OpeningConfig } from './index.ts';

const path = '/v1/openings';
const detail = {
  'x-exposure': 'gate:openings',
  'x-private-response': true,
  security: [{ bearerAuth: [] }],
};
const forbidden = () => new ProblemError('forbidden');

function viewer(actor: Actor) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (!actor.scopes.includes('opening:read')) throw forbidden();
  return actor;
}

export function openingRoutes(app: ReturnType<typeof createApp>, config: OpeningConfig) {
  const failures = {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('platform_closed', 'account_suspended', 'forbidden'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict', 'stale_cursor'),
    503: problemSchema(
      'dependency_unavailable',
      'semantic_not_ready',
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
    ),
  };
  return app
    .get(
      path,
      {
        query: t.Unsafe<OpeningQuery>(openingQuerySchema),
        response: { 200: t.Unsafe<OpeningPage>(openingPageSchema), ...failures },
        detail: { ...detail, operationId: 'opening.read', 'x-action': 'opening:read' },
      },
      ({ actor, query, set, admission, job }) => {
        set.headers['cache-control'] = 'private, no-store';
        const account = viewer(actor);
        return admission.run('normal', job, () => readOpenings(config, account, query, job.deadline));
      },
    )
    .post(
      path,
      {
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: t.Unsafe<OpeningCommand>(openingCommandSchema),
        response: {
          200: t.Unsafe<OpeningReceipt>(openingReceiptSchema),
          ...failures,
          409: problemSchema('conflict', { duplicateStandingId: t.Optional(t.String({ format: 'uuid' })) }),
          410: problemSchema('command_result_erased'),
          413: problemSchema('content_too_large'),
          422: problemSchema('idempotency_conflict'),
        },
        detail: {
          ...detail,
          operationId: 'opening.change',
          'x-action': 'opening:write',
          'x-required-actions': ['opening:write', 'opening:read'],
          'x-authority-anchor': 'own-account',
          'x-authority-resource-types': ['access.account'],
          'x-body-limit': OPENING_BODY_LIMIT,
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        },
      },
      async ({ actor, body, headers, set, admission, job, authorizeCommand, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        const account = viewer(actor);
        const route = routeOf(account.accountId);
        if (route === null || !account.scopes.includes('opening:write')) throw forbidden();
        const authorization = await authorizeCommand({ route, id: account.accountId }, forbidden);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const outcome = await admission.run('normal', job, () =>
          writeOpening(config, account, authorization, job.deadline, key, body),
        );
        session.record(outcome);
        return outcome.value;
      },
    );
}
