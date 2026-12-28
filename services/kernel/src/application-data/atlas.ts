import { memoizedValue } from '../memoized.ts';
import { explorationBytes, explorationSchema, isExploration, type Exploration } from '@rezics/document/atlas';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { runCommand, principalCommandIdentity, type CommandTransaction } from '../command/command.ts';
import { strictContentSchema } from '../content/schema-validation.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { problemSchema, ProblemError } from '../http/problem.ts';
import { idempotencyKeyOf, requestDigest, IDEMPOTENCY_HEADER } from '../http/request.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { accessCheck, type Access, type Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { atlasAccess } from './access.ts';
import { createApplicationDataStore, type Owner } from './store.ts';

type Config = { pool: Pool; access(): Access; clock(): Date; tokens: KeyRing };
const key = { kind: 'exploration', id: 'default' } as const;
const path = '/v1/accounts/:accountId/application-data/atlas/exploration';
const closed = { additionalProperties: false } as const;
const params = t.Object({ accountId: t.String({ format: 'uuid' }) }, closed);
const revision = t.Integer({ minimum: 0, maximum: 2147483647 });
const counters = { generation: revision, revision };
const detail = {
  'x-authority-anchor': 'own-account',
  'x-authority-resource-types': ['access.account'],
  'x-exposure': 'gate:application_data',
  'x-private-response': true,
  security: [{ bearerAuth: [] }],
};
function explorationResources() {
  return memoizedValue(explorationResources, () => {
    const store = createApplicationDataStore<'exploration', Exploration>({
      name: 'atlas',
      isKey(input): input is typeof key {
        return (
          !!input &&
          typeof input === 'object' &&
          'kind' in input &&
          input.kind === key.kind &&
          'id' in input &&
          input.id === key.id
        );
      },
      isValue: (_kind, input): input is Exploration => isExploration(input),
    });
    const value = t.Nullable(t.Unsafe<Exploration>(explorationSchema));
    const failures = {
      400: problemSchema('invalid_request'),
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
    return { store, value, failures };
  });
}

function ownerOf(actor: Actor, accountId: string) {
  if (
    actor.kind !== 'account' ||
    actor.accountId !== accountId ||
    actor.clientId !== atlasAccess.clientId ||
    actor.requestedBy !== null
  )
    throw new ProblemError('forbidden');
  const route = routeOf(accountId);
  if (route === null) throw new ProblemError('invalid_request');
  return { actor, owner: { route, id: accountId } };
}

type Change = { generation: number; expectedRevision: number; value: Exploration | null };
async function save(tx: CommandTransaction, tokens: KeyRing, owner: Owner, body: Change) {
  const { store } = explorationResources();
  if (body.value !== null) return store.mutateRecords(tx, tokens, owner, { operation: 'write', key, ...body });

  // The user reviewed the single record. Match that version, then bind clear to the exact index
  // position as well. The store checks it under lock, including any intervening write or reset.
  const page = await store.pageRecords(tx, tokens, owner, 'export', { limit: 1 });
  if (page.hasMore || page.generation !== body.generation || (page.items[0]?.revision ?? 0) !== body.expectedRevision)
    throw new ProblemError('conflict');
  return store.mutateRecords(tx, tokens, owner, { operation: 'clear', cursor: page.cursor });
}

export function atlasExplorationRoutes(app: ReturnType<typeof createApp>, config: Config) {
  const { store, value, failures } = explorationResources();
  return app
    .get(
      path,
      {
        params,
        response: { 200: t.Object({ ...counters, value, writable: t.Boolean() }, closed), ...failures },
        detail: { ...detail, operationId: 'application_data.atlas_read', 'x-action': atlasAccess.read },
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const { actor, owner } = ownerOf(ctx.actor, ctx.params.accountId);
        const context = { pool: config.pool, deadline: ctx.job.deadline };
        const read = await accessCheck(config.access(), actor, atlasAccess.read, owner, context);
        const write = actor.scopes.includes(atlasAccess.write)
          ? await accessCheck(config.access(), actor, atlasAccess.write, owner, context)
          : null;
        return ctx.admission.run('normal', ctx.job, () =>
          withBoundedReadOnlyTransaction(config.pool, ctx.job.deadline, async (client) => {
            const db = await partitionReadClient(client, partitionOf(owner.route));
            if (!(await read(db))) throw new ProblemError('forbidden');
            const writable = write ? await write(db) : false;
            const { generation, revision, value } = await store.readRecord(db, owner, key);
            return { generation, revision, value, writable };
          }),
        );
      },
    )
    .put(
      path,
      {
        params,
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: strictContentSchema(
          t.Object(
            {
              generation: revision,
              expectedRevision: t.Integer({ minimum: 0, maximum: 2147483646 }),
              value,
            },
            closed,
          ),
        ),
        response: {
          200: t.Object(counters, closed),
          ...failures,
          409: problemSchema('conflict'),
          410: problemSchema('command_result_erased'),
          413: problemSchema('content_too_large'),
          422: problemSchema('idempotency_conflict'),
        },
        detail: {
          ...detail,
          operationId: 'application_data.atlas_write',
          'x-action': atlasAccess.write,
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          'x-body-limit': explorationBytes + 1024,
        },
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const { actor, owner } = ownerOf(ctx.actor, ctx.params.accountId);
        const requestKey = idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]);
        if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(requestKey))
          throw new ProblemError('invalid_request');
        const input = ctx.body;
        if (input.value !== null && !isExploration(input.value)) throw new ProblemError('invalid_request');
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
              value: await save(tx, config.tokens, owner, input),
              events: [{ type: 'com.rezics.application-data.changed.v1', data: {} }],
            }),
          ),
        );
        ctx.session.record(outcome);
        return outcome.value;
      },
    );
}
