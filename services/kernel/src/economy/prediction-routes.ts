import { t } from 'elysia';
import type { Pool } from 'pg';
import { throwAccessUnavailable } from '../access/unavailable.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { createApp } from '../http/app.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import { AuthenticationError } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { PREDICTION_EVIDENCE_LIMIT, type PredictionReadPort } from './prediction/contract.ts';

const closed = { additionalProperties: false } as const;
const key = t.String({ pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$' });
const positive = t.String({ maxLength: 19, pattern: '^[1-9][0-9]*$' });
const unsigned = t.String({ maxLength: 19, pattern: '^(?:0|[1-9][0-9]*)$' });
const at = t.String({ format: 'date-time' });
const journalId = t.String({ format: 'uuid' });
const side = t.Union([t.Literal('yes'), t.Literal('no')]);
const receiptId = t.String({ minLength: 1, maxLength: 255 });
const observation = t.Object(
  {
    observationId: key,
    sourceReference: t.String({ minLength: 1, maxLength: 256 }),
    sourceSha256: t.String({ pattern: '^[a-f0-9]{64}$' }),
    observedOutcome: t.Union([side, t.Literal('ambiguous')]),
    observedAt: at,
  },
  closed,
);
const resolution = t.Object(
  {
    id: receiptId,
    outcome: t.Union([side, t.Literal('void')]),
    reason: t.Union([t.Literal('source_confirmed'), t.Literal('missing_evidence'), t.Literal('disputed_evidence')]),
    resolvedAt: at,
  },
  closed,
);
const settlement = t.Object(
  {
    receiptId,
    returnedUnits: unsigned,
    paidUnits: unsigned,
    terminalTransactionId: journalId,
    payoutTransactionId: t.Union([journalId, t.Null()]),
  },
  closed,
);
const position = t.Object(
  {
    side,
    stake: positive,
    allocationTransactionId: journalId,
    result: t.Union([settlement, t.Null()]),
  },
  closed,
);
const market = t.Object(
  {
    marketId: key,
    assetId: key,
    question: t.String({ minLength: 1, maxLength: 256 }),
    resolutionRule: t.String({ minLength: 1, maxLength: 1024 }),
    sourceUrl: t.String({ minLength: 1, maxLength: 2048 }),
    closeZone: t.String({ minLength: 1, maxLength: 64 }),
    closesAt: at,
    challengeSeconds: t.Integer({ minimum: 1, maximum: 604800 }),
    challengeEndsAt: at,
    collateralCap: positive,
    state: t.Union([t.Literal('open'), t.Literal('closed'), t.Literal('challenge'), t.Literal('resolved')]),
    observations: t.Array(observation, { maxItems: PREDICTION_EVIDENCE_LIMIT }),
    resolution: t.Union([resolution, t.Null()]),
    position: t.Union([position, t.Null()]),
  },
  closed,
);

export function economyPredictionRoutes(
  app: ReturnType<typeof createApp>,
  deps: { pool: Pool; prediction: PredictionReadPort },
) {
  return app.get(
    '/v1/economy/prediction/:marketId',
    {
      params: t.Object({ marketId: key }, closed),
      query: t.Object({}, closed),
      response: {
        200: market,
        400: problemSchema('invalid_request'),
        401: problemSchema('authentication_required', 'invalid_credentials'),
        403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        404: problemSchema('not_found'),
        429: problemSchema('rate_limited'),
        503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
      },
      detail: {
        operationId: 'prediction.read_market',
        'x-exposure': 'gate:economy',
        'x-action': 'spot:read',
        'x-authority-anchor': 'own-account',
        'x-authority-resource-types': ['access.account'],
        security: [{ bearerAuth: [] }],
      },
    },
    async ({ actor, admission, authorize, job, params, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
      const accountId = actor.accountId;
      const route = routeOf(accountId);
      if (route === null) throw new ProblemError('forbidden');
      try {
        const check = await authorize({ route, id: accountId });
        const allowed = await admission.run('normal', job, () =>
          withBoundedReadConnection(deps.pool, job.deadline, check),
        );
        if (!allowed) throw new ProblemError('forbidden');
      } catch (error) {
        throwAccessUnavailable(error, job.deadline);
        throw error;
      }
      const result = await admission.run('normal', job, () =>
        deps.prediction.readFor({ marketId: params.marketId, accountId, deadline: job.deadline }),
      );
      switch (result.kind) {
        case 'ok':
          return { ...result.value, observations: [...result.value.observations] };
        case 'invalid_operation':
          throw new ProblemError('invalid_request');
        case 'market_missing':
          throw new ProblemError('not_found');
        case 'source_denied':
          throw new ProblemError('platform_closed');
        default:
          throw new ProblemError('dependency_unavailable');
      }
    },
  );
}
