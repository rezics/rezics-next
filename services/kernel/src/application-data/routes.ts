import { DEVICE_AUTHORIZATION_CLIENT_ID } from '@rezics/auth-contract';
import { t } from 'elysia';
import type { Pool, PoolClient } from 'pg';
import { runCommand, principalCommandIdentity } from '../command/command.ts';
import { strictContentSchema } from '../content/schema-validation.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { createApp } from '../http/app.ts';
import { problemSchema, ProblemError } from '../http/problem.ts';
import { type Admission, type JobContext, idempotencyKeyOf, requestDigest } from '../http/request.ts';
import { defineRateLimit } from '../http/route-metadata.ts';
import { accessCheck, accessCommandAuthorization, type Access, type Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  applicationDataLimits as limits,
  applicationDataNamespace,
  applicationDataSchemas,
  isApplicationDataKey,
  isApplicationDataValue,
  type ApplicationDataKey,
  type ApplicationDataRecord,
} from './contract.ts';
import { createApplicationDataStore, type Owner, type Mutation } from './store.ts';

type Config = { pool: Pool; access(): Access; clock(): Date; tokens: KeyRing };
type RequestContext = { actor: Actor; job: JobContext; admission: Admission; params: { accountId: string } };
type LauncherMutation = Mutation<ApplicationDataKey['kind'], NonNullable<ApplicationDataRecord['value']>>;
const store = createApplicationDataStore<ApplicationDataKey['kind'], NonNullable<ApplicationDataRecord['value']>>({
  name: applicationDataNamespace,
  isKey: isApplicationDataKey,
  isValue: isApplicationDataValue,
});
const closed = { additionalProperties: false } as const;
const path = '/v1/accounts/:accountId/application-data/launcher';
const recordPath = `${path}/:kind/:id`;
const accountId = t.String({ format: 'uuid' });
const kind = t.Unsafe<ApplicationDataKey['kind']>(
  t.Union(Object.keys(applicationDataSchemas).map((k) => t.Literal(k))),
);
const id = t.String({ minLength: 1, maxLength: 36 });
const account = t.Object({ accountId }, closed);
const recordParams = t.Object({ accountId, kind, id }, closed);
const headers = t.Object({ 'idempotency-key': t.String({ minLength: 3, maxLength: 1024 }) });
const revision = t.Integer({ minimum: 0, maximum: 2147483647 });
const cursor = t.String({ minLength: 1, maxLength: 4096 });
const query = t.Object(
  {
    cursor: t.Optional(cursor),
    limit: t.Optional(t.Integer({ minimum: 1, maximum: limits.page })),
  },
  closed,
);
const value = t.Unsafe<ApplicationDataRecord['value']>(t.Union([...Object.values(applicationDataSchemas), t.Null()]));
const fields = { kind, id, revision, generation: revision, value };
const record = t.Object(fields, closed);
const page = t.Object(
  {
    items: t.Array(record, { maxItems: limits.page }),
    cursor,
    hasMore: t.Boolean(),
    generation: revision,
    writable: t.Boolean(),
  },
  closed,
);

const failures = {
  400: problemSchema('invalid_request', 'invalid_cursor'),
  401: problemSchema('authentication_required', 'invalid_credentials'),
  403: problemSchema('platform_closed', 'forbidden', 'account_suspended'),
  409: problemSchema('conflict', 'stale_cursor'),
  410: problemSchema('command_result_erased'),
  413: problemSchema('content_too_large'),
  422: problemSchema('idempotency_conflict'),
  429: problemSchema('rate_limited'),
  503: problemSchema(
    'overloaded',
    'deadline_exceeded',
    'dependency_unavailable',
    'partition_unavailable',
    'transaction_retry_exhausted',
  ),
};
function detail(verb: string, write = false) {
  return {
    operationId: 'application_data.' + verb,
    'x-action': write ? 'app_data:write' : 'app_data:read',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-exposure': 'gate:application_data',
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(write && {
      'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
      'x-body-limit': limits.recordBytes + 1024,
    }),
  };
}

function ownerOf({ actor, params }: RequestContext) {
  // The namespace is a product identity. Only explicitly enrolled clients may act for that product.
  if (
    actor.kind !== 'account' ||
    actor.accountId !== params.accountId ||
    actor.clientId !== DEVICE_AUTHORIZATION_CLIENT_ID ||
    actor.requestedBy !== null
  )
    throw new ProblemError('forbidden');
  const route = routeOf(actor.accountId);
  if (route === null) throw new ProblemError('invalid_request');
  return { actor, owner: { route, id: actor.accountId } };
}

function keyOf({ kind, id }: { kind: string; id: string }): ApplicationDataKey {
  const key = { kind, id };
  if (!isApplicationDataKey(key)) throw new ProblemError('invalid_request');
  return key;
}

export function applicationDataRoutes(app: ReturnType<typeof createApp>, config: Config) {
  async function read<T extends object>(
    ctx: RequestContext,
    load: (db: Pick<PoolClient, 'query'>, owner: Owner) => Promise<T>,
  ) {
    const { actor, owner } = ownerOf(ctx);
    const context = { pool: config.pool, deadline: ctx.job.deadline };
    const check = await accessCheck(config.access(), actor, 'app_data:read', owner, context);
    const write = actor.scopes.includes('app_data:write')
      ? await accessCheck(config.access(), actor, 'app_data:write', owner, context)
      : undefined;
    return ctx.admission.run('normal', ctx.job, () =>
      withBoundedReadOnlyTransaction(config.pool, ctx.job.deadline, async (client) => {
        const db = await partitionReadClient(client, partitionOf(owner.route));
        if (!(await check(db))) throw new ProblemError('forbidden');
        const writable = write ? await write(db) : false;
        return { ...(await load(db, owner)), writable };
      }),
    );
  }

  async function command(ctx: RequestContext & { headers: { 'idempotency-key': string } }, input: LauncherMutation) {
    const { actor, owner } = ownerOf(ctx);
    const key = idempotencyKeyOf(ctx.headers['idempotency-key']);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(key)) throw new ProblemError('invalid_request');
    const authorization = await accessCommandAuthorization(
      config.access(),
      actor,
      'app_data:write',
      owner,
      { pool: config.pool, deadline: ctx.job.deadline },
      () => new ProblemError('forbidden'),
    );
    const kind = store.commandKind;
    return ctx.admission.run('normal', ctx.job, () =>
      runCommand(
        config.pool,
        {
          ...principalCommandIdentity(actor),
          partition: partitionOf(owner.route),
          deadline: ctx.job.deadline,
          clock: config.clock,
          authorization,
          receipt: { kind, key, digest: requestDigest(kind, actor, input) },
        },
        async (tx) => ({
          value: await store.mutateRecords(tx, config.tokens, owner, input),
          events: [{ type: 'com.rezics.application-data.changed.v1', data: {} }],
        }),
      ),
    );
  }

  return app
    .get(
      path,
      {
        params: account,
        query,
        response: { 200: page, ...failures },
        detail: detail('list'),
      },
      (ctx) => read(ctx, (db, owner) => store.pageRecords(db, config.tokens, owner, 'list', ctx.query)),
    )
    .get(
      `${path}/export`,
      {
        params: account,
        query,
        response: { 200: page, ...failures },
        detail: detail('export'),
      },
      (ctx) => read(ctx, (db, owner) => store.pageRecords(db, config.tokens, owner, 'export', ctx.query)),
    )
    .get(
      recordPath,
      {
        params: recordParams,
        response: { 200: t.Object({ ...fields, writable: t.Boolean() }, closed), ...failures },
        detail: detail('read'),
      },
      (ctx) => read(ctx, (db, owner) => store.readRecord(db, owner, keyOf(ctx.params))),
    )
    .put(
      recordPath,
      {
        params: recordParams,
        headers,
        body: strictContentSchema(
          t.Object(
            {
              expectedRevision: t.Integer({ minimum: 0, maximum: 2147483646 }),
              generation: revision,
              value,
            },
            closed,
          ),
        ),
        response: { 200: record, ...failures },
        detail: detail('write', true),
      },
      async (ctx) => {
        const key = keyOf(ctx.params);
        const body = ctx.body;
        const outcome = await command(ctx, { operation: 'write', key, ...body });
        ctx.session.record(outcome);
        // A retry has the exact originally reviewed value. The receipt itself stores counters only.
        return { ...key, ...outcome.value, value: body.value };
      },
    )
    .post(
      `${path}/clear`,
      {
        params: account,
        headers,
        body: strictContentSchema(t.Object({ cursor }, closed)),
        response: { 200: t.Object({ generation: revision }, closed), ...failures },
        detail: detail('clear', true),
      },
      async (ctx) => {
        const outcome = await command(ctx, { operation: 'clear', cursor: ctx.body.cursor });
        ctx.session.record(outcome);
        return { generation: outcome.value.generation };
      },
    );
}
