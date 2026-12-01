import { t } from 'elysia';
import type { Pool } from 'pg';
import { throwAccessUnavailable } from '../access/unavailable.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { createApp } from '../http/app.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import type { Admission, JobContext } from '../http/request.ts';
import { AuthenticationError, type AccessCheck, type Actor, type Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import {
  PREDICTION_EVIDENCE_LIMIT,
  type PredictionParticipantPort,
  type PredictionResult,
} from './prediction/contract.ts';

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
const orderTerms = { side, stake: positive, expectedOpposingStake: positive };
const order = t.Object(
  { ...orderTerms, status: t.Union([t.Literal('waiting'), t.Literal('matched'), t.Literal('expired')]) },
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
    acceptingOrders: t.Boolean(),
    order: t.Union([order, t.Null()]),
    offer: t.Union([t.Object(orderTerms, closed), t.Null()]),
  },
  closed,
);

const params = t.Object({ marketId: key }, closed);
const query = t.Object({}, closed);
const failures = {
  400: problemSchema('invalid_request'),
  401: problemSchema('authentication_required', 'invalid_credentials'),
  403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
  404: problemSchema('not_found'),
  429: problemSchema('rate_limited'),
  503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
};

function detail(operationId: string, action: 'spot:read' | 'spot:place') {
  return {
    operationId,
    'x-exposure': 'gate:economy',
    'x-action': action,
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    security: [{ bearerAuth: [] }],
  };
}

type ActorContext = {
  actor: Actor;
  authorize(resource: Resource): Promise<AccessCheck>;
  admission: Admission;
  job: JobContext;
};

async function requireActor(pool: Pool, { actor, authorize, job, admission }: ActorContext) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const accountId = actor.accountId;
  const route = routeOf(accountId);
  if (route === null) throw new ProblemError('forbidden');
  try {
    const check = await authorize({ route, id: accountId });
    const allowed = await admission.run('normal', job, () => withBoundedReadConnection(pool, job.deadline, check));
    if (!allowed) throw new ProblemError('forbidden');
    return accountId;
  } catch (error) {
    throwAccessUnavailable(error, job.deadline);
    throw error;
  }
}

function valueOf<T>(result: PredictionResult<T>): T {
  switch (result.kind) {
    case 'ok':
      return result.value;
    case 'invalid_amount':
    case 'invalid_operation':
      throw new ProblemError('invalid_request');
    case 'market_missing':
      throw new ProblemError('not_found');
    case 'source_denied':
      throw new ProblemError('platform_closed');
    case 'market_closed':
    case 'recipient_denied':
    case 'operation_conflict':
      throw new ProblemError('conflict');
    default:
      throw new ProblemError('dependency_unavailable');
  }
}

export function economyPredictionRoutes(
  app: ReturnType<typeof createApp>,
  deps: { pool: Pool; prediction: PredictionParticipantPort },
) {
  return app
    .get(
      '/v1/economy/prediction/:marketId',
      { params, query, response: { 200: market, ...failures }, detail: detail('prediction.read_market', 'spot:read') },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const { admission, job } = ctx;
        const accountId = await requireActor(deps.pool, ctx);
        const value = valueOf(
          await admission.run('normal', job, () =>
            deps.prediction.readFor({ marketId: ctx.params.marketId, accountId, deadline: job.deadline }),
          ),
        );
        return { ...value, observations: [...value.observations] };
      },
    )
    .post(
      '/v1/economy/prediction/:marketId/orders',
      {
        params,
        query,
        body: t.Object(orderTerms, closed),
        response: { 200: order, ...failures, 409: problemSchema('conflict') },
        detail: detail('prediction.place_order', 'spot:place'),
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const { admission, job } = ctx;
        const accountId = await requireActor(deps.pool, ctx);
        return valueOf(
          await admission.run('normal', job, () =>
            deps.prediction.submit({
              ...ctx.body,
              marketId: ctx.params.marketId,
              accountId,
              deadline: job.deadline,
            }),
          ),
        );
      },
    );
}
