import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { ProblemError, problemSchema } from '../http/problem.ts';
import {
  idempotencyKeyOf,
  IDEMPOTENCY_HEADER,
  SESSION_HEADER,
  type Admission,
  type JobContext,
} from '../http/request.ts';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import type { Access, Actor } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { changeAgentClaim, createPenName } from './agent-claim-commands.ts';
import { listAgentClaims, listPublicAgentClaims, readAgentClaim } from './agent-claim-reads.ts';
import {
  AgentVerificationConflictError,
  AgentVerificationDeniedError,
  type VerificationContext,
} from './agent-verification.ts';
import { GrantDeniedError } from './resource-access-errors.ts';
import { strict } from './route-validation.ts';

const collection = '/v1/accounts/:accountId/agent-claims';
const entry = `${collection}/:claimId` as const;
const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const secondary = t.Union([t.Literal('pen_name'), t.Literal('representative')]);
export const relationship = t.Union([t.Literal('self'), t.Literal('pen_name'), t.Literal('representative')]);
export const visibility = t.Union([t.Literal('private'), t.Literal('public')]);
const visibilityRevision = t.String({ pattern: '^[1-9][0-9]{0,18}$' });
const shared = {
  accountId: id,
  subjectId: id,
  relationship: secondary,
  origin: t.Union([t.Literal('created'), t.Literal('reviewed')]),
};
const label = t.String({ minLength: 1, maxLength: 256 });
const claim = t.Object(
  {
    ...shared,
    id,
    label: t.Union([label, t.Null()]),
    visibility,
    visibilityRevision,
    usable: t.Boolean(),
    createdAt: t.String(),
    viewerActions: t.Array(
      t.Object({ action: t.String(), operations: t.Array(t.String(), { minItems: 1, uniqueItems: true }) }, closed),
    ),
  },
  closed,
);
const envelope = t.Object({ claim }, closed);
const pageFields = {
  cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, multipleOf: 1 })),
};
const next = t.Union([t.String(), t.Null()]);
const page = t.Object({ claims: t.Array(claim, { maxItems: 50 }), next }, closed);
const publicPage = t.Object(
  {
    claims: t.Array(t.Object({ ...shared, label }, closed), { maxItems: 50 }),
    next,
  },
  closed,
);
type Config = { pool: Pool; routeKey: Uint8Array; access(): Access; clock(): Date; tokens: KeyRing };
type Context = {
  job: JobContext;
  admission: Admission;
  actor: Actor;
  set: { headers: Record<string, unknown> };
};
const options = (query: { cursor?: string | undefined; limit?: number | string | undefined }) => ({
  cursor: query.cursor,
  limit: query.limit === undefined ? undefined : Number(query.limit),
});

function detail(operationId: string, action: 'read' | 'update' | 'review' | 'revoke' | 'create') {
  const review = action === 'review' || action === 'revoke';
  return {
    operationId,
    security: [{ bearerAuth: [] }],
    'x-private-response': true,
    'x-exposure': review ? 'gate:agent_verification' : 'public',
    'x-action': review ? 'account:verify_agent' : action === 'read' ? 'account:read' : 'account:update',
    ...(!review && {
      'x-account-authority': action === 'create' ? 'self' : 'verification',
      'x-authority-resource-types': ['access.account'],
    }),
    ...(action !== 'review' &&
      action !== 'read' && {
        'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        'x-body-limit': 4096,
      }),
  };
}

export function agentClaimRoutes(app: ReturnType<typeof createApp>, config: Config) {
  const account = strict(t.Object({ accountId: id }, closed));
  const params = strict(t.Object({ accountId: id, claimId: id }, closed));
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() });
  const session = { [SESSION_HEADER]: t.String() };
  const failures = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'account_suspended'),
    404: problemSchema('not_found'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'dependency_unavailable',
    ),
  };
  const readFailures = { ...failures, 400: problemSchema('invalid_request', 'invalid_cursor') };
  const writes = {
    ...failures,
    409: problemSchema('conflict'),
    410: problemSchema('command_result_erased'),
    422: problemSchema('idempotency_conflict'),
  };
  const response = { 200: withHeaders(t.Object({ claimId: id }, closed), session), ...writes };
  const deps = () => ({ ...config, access: config.access() });
  function run<T>(ctx: Context, invoke: (context: VerificationContext) => Promise<T>) {
    ctx.set.headers['cache-control'] = 'private, no-store';
    return ctx.admission.run('normal', ctx.job, async () => {
      try {
        return await invoke({ pool: config.pool, actor: ctx.actor, deadline: ctx.job.deadline });
      } catch (error) {
        if (error instanceof AgentVerificationConflictError) throw new ProblemError('conflict');
        if (error instanceof AgentVerificationDeniedError || error instanceof GrantDeniedError)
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
        query: strict(
          t.Object({ ...pageFields, use: t.Optional(t.Union([t.Literal('byline'), t.Literal('management')])) }, closed),
        ),
        response: { 200: page, ...readFailures },
        detail: detail('account.list_agent_claims', 'read'),
      },
      (ctx) =>
        run(ctx, (context) =>
          listAgentClaims(deps(), context, ctx.params.accountId, { ...options(ctx.query), use: ctx.query.use }),
        ),
    )
    .get(
      entry,
      {
        params,
        response: { 200: envelope, ...failures },
        detail: detail('account.read_agent_claim', 'read'),
      },
      (ctx) => run(ctx, (context) => readAgentClaim(deps(), context, ctx.params.accountId, ctx.params.claimId)),
    )
    .get(
      '/v1/verification-requests/agent-claims',
      {
        query: strict(t.Object({ ...pageFields, accountId: id }, closed)),
        response: { 200: page, ...readFailures },
        detail: detail('verification_request.list_agent_claims', 'review'),
      },
      (ctx) =>
        run(ctx, (context) =>
          listAgentClaims(deps(), context, ctx.query.accountId, { ...options(ctx.query), use: 'review' }),
        ),
    )
    .get(
      '/v1/public-agent-claims',
      {
        query: strict(
          t.Object({ ...pageFields, accountId: t.Optional(id), subjectId: t.Optional(id) }, closed),
          (query) => (query.accountId === undefined) !== (query.subjectId === undefined),
        ),
        response: { 200: publicPage, ...readFailures },
        detail: {
          operationId: 'agent_claim.list_public',
          'x-action': 'account:read_public_identity',
          'x-exposure': 'public',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      (ctx) =>
        run(ctx, (context) =>
          listPublicAgentClaims(deps(), context, {
            ...options(ctx.query),
            accountId: ctx.query.accountId,
            subjectId: ctx.query.subjectId,
          }),
        ),
    )
    .post(
      '/v1/accounts/:accountId/pen-names',
      {
        params: account,
        headers,
        body: strict(t.Object({ name: t.String({ minLength: 1, maxLength: 80 }) }, closed)),
        response: { 201: withHeaders(envelope, session), ...writes },
        detail: detail('account.create_pen_name', 'create'),
      },
      (ctx) =>
        run(ctx, async (context) => {
          const outcome = await createPenName(deps(), context, {
            ...ctx.params,
            name: ctx.body.name,
            key: idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]),
          });
          ctx.session.record(outcome);
          return ctx.status(201, { claim: outcome.value });
        }),
    )
    .post(
      customMethod(entry, 'setVisibility'),
      {
        params,
        headers,
        body: strict(t.Object({ visibility, expectedRevision: visibilityRevision }, closed)),
        response,
        detail: detail('account.set_agent_claim_visibility', 'update'),
      },
      (ctx) =>
        run(ctx, async (context) => {
          const outcome = await changeAgentClaim(
            deps(),
            context,
            { ...ctx.params, key: idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]) },
            { kind: 'visibility', ...ctx.body },
          );
          ctx.session.record(outcome);
          return outcome.value;
        }),
    )
    .post(
      customMethod(entry, 'release'),
      {
        params,
        headers,
        body: strict(t.Object({}, closed)),
        response,
        detail: detail('account.release_agent_claim', 'update'),
      },
      (ctx) =>
        run(ctx, async (context) => {
          const outcome = await changeAgentClaim(
            deps(),
            context,
            { ...ctx.params, key: idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]) },
            { kind: 'release' },
          );
          ctx.session.record(outcome);
          return outcome.value;
        }),
    )
    .post(
      customMethod(entry, 'revoke'),
      {
        params,
        headers,
        body: strict(t.Object({ reason: t.String({ minLength: 1, maxLength: 500 }) }, closed)),
        response,
        detail: detail('account.revoke_agent_claim', 'revoke'),
      },
      (ctx) =>
        run(ctx, async (context) => {
          const outcome = await changeAgentClaim(
            deps(),
            context,
            { ...ctx.params, key: idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]) },
            { kind: 'revoke', reason: ctx.body.reason },
          );
          ctx.session.record(outcome);
          return { claimId: outcome.value.claimId };
        }),
    );
}
