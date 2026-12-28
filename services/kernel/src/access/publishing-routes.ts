import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { memoizedValue } from '../memoized.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import {
  idempotencyKeyOf,
  IDEMPOTENCY_HEADER,
  SESSION_HEADER,
  type Admission,
  type JobContext,
} from '../http/request.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import type { Access, Actor } from '../request/access.ts';
import { parseDelegationReference } from './delegation-read.ts';
import { permissionReadClient } from './permission-read-connection.ts';
import { claimPublishingGrant, createPublishingGrant, revokePublishingGrant } from './publishing-grants.ts';
import { publishingForActor, readPublishingGrants } from './publishing-read.ts';
import { GrantDeniedError } from './resource-access-errors.ts';
import { strict } from './route-validation.ts';

const collection = '/v1/accounts/:accountId/publishing-grants';
const entry = `${collection}/:grantId` as const;
const closed = { additionalProperties: false } as const;
const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' });
const pairing = t.String({ pattern: '^[A-Za-z0-9_-]{43}$' });
const fields = {
  recipient: t.Union([
    t.Object({ kind: t.Literal('account'), id }, closed),
    t.Object({ kind: t.Literal('organization'), id, role: t.Union([t.Literal('owner'), t.Literal('member')]) }, closed),
  ]),
  placeId: id,
  threadId: t.Optional(id),
  actions: t.Array(t.Union([t.Literal('thread:create'), t.Literal('post:create')]), {
    minItems: 1,
    maxItems: 2,
    uniqueItems: true,
  }),
  expiresAt: t.String({ format: 'date-time', maxLength: 40 }),
};
const grant = t.Object(
  {
    ...fields,
    accountId: id,
    grantId: id,
    createdAt: t.String({ format: 'date-time' }),
    status: t.Union([t.Literal('active'), t.Literal('pending'), t.Literal('expired'), t.Literal('revoked')]),
  },
  closed,
);
const envelope = t.Object({ grant }, closed);

function publishingSchemas() {
  return memoizedValue(publishingSchemas, () => {
    const account = strict(t.Object({ accountId: id }, closed));
    const reference = strict(t.Object({ accountId: id, grantId: id }, closed));
    const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() });
    const sessionHeader = { [SESSION_HEADER]: t.String() };
    return { account, reference, headers, sessionHeader };
  });
}

function detail(verb: string, action: 'read' | 'manage' | 'claim') {
  return {
    operationId: `publishing_grant.${verb}`,
    'x-action': `publishing_grant:${action}`,
    'x-exposure': 'public',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(action === 'read'
      ? {}
      : {
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          'x-body-limit': 2048,
        }),
  };
}

type Config = { pool: Pool; access(): Access; clock(): Date };
type Context = { job: JobContext; admission: Admission; actor: Actor; set: { headers: Record<string, unknown> } };

export function publishingRoutes(app: ReturnType<typeof createApp>, config: Config) {
  const { account, reference, headers, sessionHeader } = publishingSchemas();
  const failures = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'account_suspended'),
    404: problemSchema('not_found'),
    410: problemSchema('command_result_erased'),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema('overloaded', 'deadline_exceeded', 'partition_unavailable', 'transaction_retry_exhausted'),
  };
  const dependencies = () => ({ pool: config.pool, access: config.access(), clock: config.clock });
  function run<T>(ctx: Context, handler: (context: { pool: Pool; actor: Actor; deadline: number }) => Promise<T>) {
    ctx.set.headers['cache-control'] = 'private, no-store';
    return ctx.admission.run('normal', ctx.job, async () => {
      try {
        return await handler({ pool: config.pool, actor: ctx.actor, deadline: ctx.job.deadline });
      } catch (error) {
        if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
        throw error;
      }
    });
  }
  async function result(actor: Actor, deadline: number, requestedBy: string) {
    const parsed = parseDelegationReference(requestedBy);
    if (!parsed || actor.kind !== 'account') throw new GrantDeniedError();
    const row = await publishingForActor(
      permissionReadClient(config.pool, deadline),
      actor,
      {
        accountId: parsed.principalId,
        grantId: parsed.requestId,
      },
      config.clock().toISOString(),
    );
    if (!row) throw new ProblemError('not_found');
    return { grant: row.grant };
  }
  return app
    .get(
      collection,
      {
        params: account,
        query: t.Object(
          {
            after: t.Optional(id),
            limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, multipleOf: 1 })),
          },
          closed,
        ),
        response: {
          200: t.Object({ grants: t.Array(grant), next: t.Union([id, t.Null()]) }, closed),
          ...failures,
        },
        detail: detail('list', 'read'),
      },
      (ctx) => run(ctx, (context) => readPublishingGrants(config.access(), context, { ...ctx.params, ...ctx.query })),
    )
    .get(
      entry,
      {
        params: reference,
        response: { 200: envelope, ...failures },
        detail: detail('get', 'read'),
      },
      (ctx) =>
        run(ctx, async (context) => {
          const page = await readPublishingGrants(config.access(), context, ctx.params);
          return { grant: page.grants[0]! };
        }),
    )
    .post(
      collection,
      {
        params: account,
        headers,
        body: strict(t.Object({ ...fields, expectedOperatorId: t.Optional(id), pairing: t.Optional(pairing) }, closed)),
        response: { 201: withHeaders(envelope, sessionHeader), ...failures },
        detail: detail('create', 'manage'),
      },
      (ctx) =>
        run(ctx, async (context) => {
          const outcome = await createPublishingGrant(dependencies(), context, {
            ...ctx.params,
            key: idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]),
            grant: ctx.body,
          });
          ctx.session.record(outcome);
          return ctx.status(201, await result(context.actor, context.deadline, outcome.value.requestedBy));
        }),
    )
    .post(
      `${entry}/claim`,
      {
        params: reference,
        headers,
        body: strict(t.Object({ pairing }, closed)),
        response: { 200: withHeaders(envelope, sessionHeader), ...failures },
        detail: detail('claim', 'claim'),
      },
      (ctx) =>
        run(ctx, async (context) => {
          const outcome = await claimPublishingGrant(dependencies(), context, {
            ...ctx.params,
            key: idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]),
            pairing: ctx.body.pairing,
          });
          ctx.session.record(outcome);
          return result(context.actor, context.deadline, outcome.value.requestedBy);
        }),
    )
    .delete(
      entry,
      {
        params: reference,
        headers,
        response: { 200: withHeaders(t.Object({ revoked: t.Literal(true) }, closed), sessionHeader), ...failures },
        detail: detail('revoke', 'manage'),
      },
      (ctx) =>
        run(ctx, async (context) => {
          const outcome = await revokePublishingGrant(dependencies(), context, {
            ...ctx.params,
            key: idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]),
          });
          ctx.session.record(outcome);
          return { revoked: true as const };
        }),
    );
}
