import {
  installedSyncAreas,
  syncAreas,
  syncLimits,
  type ReplicaArea,
  type SyncArea,
} from '@rezics/operations/account-sync';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { runCommand, principalCommandIdentity } from '../command/command.ts';
import { strictContentSchema } from '../content/schema-validation.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { problemSchema, ProblemError } from '../http/problem.ts';
import { idempotencyKeyOf, requestDigest, IDEMPOTENCY_HEADER } from '../http/request.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { accessCheck, type Access, type Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { syncAccess } from './access.ts';
import { changeDocuments, readDocuments, readSyncHeads, syncStore } from './sync-store.ts';

type Config = { pool: Pool; access(): Access; clock(): Date; tokens: KeyRing };
const path = '/v1/accounts/:accountId/application-data/sync/:area';
function ownerOf(actor: Actor, accountId: string) {
  if (
    actor.kind !== 'account' ||
    actor.accountId !== accountId ||
    actor.clientId !== syncAccess.clientId ||
    actor.requestedBy !== null
  )
    throw new ProblemError('forbidden');
  const route = routeOf(accountId);
  if (route === null) throw new ProblemError('invalid_request');
  return { actor, owner: { route, id: accountId } };
}

export function accountSyncRoutes(app: ReturnType<typeof createApp>, config: Config) {
  const closed = { additionalProperties: false } as const;
  const params = t.Object(
    {
      accountId: t.String({ format: 'uuid' }),
      area: t.Unsafe<ReplicaArea>(t.Union(installedSyncAreas.map((area) => t.Literal(area)))),
    },
    closed,
  );
  const revision = t.Integer({ minimum: 0, maximum: syncLimits.revision });
  const cursor = t.String({ minLength: 1, maxLength: 4096 });
  const id = t.String({ pattern: syncLimits.key });
  const value = t.Nullable(t.String({ minLength: 2, maxLength: syncLimits.bytes }));
  const change = t.Object(
    { id, expectedRevision: t.Integer({ minimum: 0, maximum: syncLimits.revision - 1 }), value },
    closed,
  );
  const body = t.Union([
    t.Object(
      {
        operation: t.Literal('save'),
        generation: revision,
        changes: t.Array(change, { minItems: 1, maxItems: syncLimits.batch }),
      },
      closed,
    ),
    t.Object({ operation: t.Literal('clear'), cursor }, closed),
  ]);
  const page = t.Object(
    {
      items: t.Array(t.Object({ id, revision, value }, closed), { maxItems: 32 }),
      cursor,
      hasMore: t.Boolean(),
      generation: revision,
      writable: t.Boolean(),
    },
    closed,
  );
  const heads = t.Object(
    {
      writable: t.Boolean(),
      items: t.Array(
        t.Object(
          {
            area: t.Unsafe<SyncArea>(t.Union(syncAreas.map((area) => t.Literal(area)))),
            generation: revision,
            sequence: t.String({ pattern: '^[0-9]{1,16}$' }),
          },
          closed,
        ),
        { maxItems: syncAreas.length },
      ),
    },
    closed,
  );
  const detail = {
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-exposure': 'gate:application_data',
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
  };
  const failures = {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    409: problemSchema('conflict', 'stale_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('platform_closed', 'forbidden', 'account_suspended'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'dependency_unavailable',
      'partition_unavailable',
      'transaction_retry_exhausted',
    ),
  };

  return app
    .get(
      '/v1/accounts/:accountId/application-data/sync-heads',
      {
        params: t.Object({ accountId: t.String({ format: 'uuid' }) }, closed),
        query: t.Object({}, closed),
        response: { 200: heads, ...failures },
        detail: { ...detail, operationId: 'application_data.sync_heads', 'x-action': syncAccess.read },
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const { actor, owner } = ownerOf(ctx.actor, ctx.params.accountId);
        const context = { pool: config.pool, deadline: ctx.job.deadline };
        const read = await accessCheck(config.access(), actor, syncAccess.read, owner, context);
        const write = actor.scopes.includes(syncAccess.write)
          ? await accessCheck(config.access(), actor, syncAccess.write, owner, context)
          : null;
        return ctx.admission.run('normal', ctx.job, () =>
          withBoundedReadOnlyTransaction(config.pool, ctx.job.deadline, async (client) => {
            const db = await partitionReadClient(client, partitionOf(owner.route));
            if (!(await read(db))) throw new ProblemError('forbidden');
            const writable = write ? await write(db) : false;
            return { items: await readSyncHeads(db, owner), writable };
          }),
        );
      },
    )
    .get(
      path,
      {
        params,
        query: t.Object({ cursor: t.Optional(cursor) }, closed),
        response: { 200: page, ...failures },
        detail: { ...detail, operationId: 'application_data.sync_read', 'x-action': syncAccess.read },
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const { actor, owner } = ownerOf(ctx.actor, ctx.params.accountId);
        const context = { pool: config.pool, deadline: ctx.job.deadline };
        const read = await accessCheck(config.access(), actor, syncAccess.read, owner, context);
        const write = actor.scopes.includes(syncAccess.write)
          ? await accessCheck(config.access(), actor, syncAccess.write, owner, context)
          : null;
        return ctx.admission.run('normal', ctx.job, () =>
          withBoundedReadOnlyTransaction(config.pool, ctx.job.deadline, async (client) => {
            const db = await partitionReadClient(client, partitionOf(owner.route));
            if (!(await read(db))) throw new ProblemError('forbidden');
            const writable = write ? await write(db) : false;
            const rows = await readDocuments(
              db,
              config.tokens,
              owner,
              syncStore(ctx.params.area),
              ctx.query.cursor ? { cursor: ctx.query.cursor } : {},
            );
            return { ...rows, writable };
          }),
        );
      },
    )
    .put(
      path,
      {
        params,
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: strictContentSchema(body),
        response: {
          200: t.Object({ generation: revision }, closed),
          ...failures,
          410: problemSchema('command_result_erased'),
          413: problemSchema('content_too_large'),
          422: problemSchema('idempotency_conflict'),
        },
        detail: {
          ...detail,
          operationId: 'application_data.sync_write',
          'x-action': syncAccess.write,
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          'x-body-limit': 2 * syncLimits.bytes + 8192,
        },
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const { actor, owner } = ownerOf(ctx.actor, ctx.params.accountId);
        const requestKey = idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]);
        if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(requestKey))
          throw new ProblemError('invalid_request');
        const input = ctx.body;
        const store = syncStore(ctx.params.area);
        const authorization = await ctx.authorizeCommand(owner, () => new ProblemError('forbidden'));
        const kind = store.commandKind;
        const outcome = await ctx.admission.run('normal', ctx.job, () =>
          runCommand(
            config.pool,
            {
              ...principalCommandIdentity(actor),
              partition: partitionOf(owner.route),
              deadline: ctx.job.deadline,
              clock: config.clock,
              authorization,
              receipt: { kind, key: requestKey, digest: requestDigest(kind, actor, input) },
            },
            async (tx) => ({
              value: await changeDocuments(tx, config.tokens, owner, store, input),
              events: [{ type: 'com.rezics.application-data.changed.v1', data: {} }],
            }),
          ),
        );
        ctx.session.record(outcome);
        return outcome.value;
      },
    );
}
