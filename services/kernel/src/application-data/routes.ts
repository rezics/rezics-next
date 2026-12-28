import {
  saveChangeSchema,
  savePageSchema,
  saveReceiptSchema,
  occurrencePattern,
  saveLimits,
  type SaveReceipt,
  type SaveChange,
  type SavePage,
} from '@rezics/narrata';
import { gamebookResources, listGamebooks, readGamebook, readGamebookHints, writeGamebook } from './gamebook.ts';
import { t } from 'elysia';
import type { Pool, PoolClient } from 'pg';
import { Value } from 'typebox/value';
import { runCommand, principalCommandIdentity, type CommandTransaction } from '../command/command.ts';
import { strictContentSchema } from '../content/schema-validation.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { problemSchema, ProblemError } from '../http/problem.ts';
import { type Admission, type JobContext, idempotencyKeyOf, requestDigest } from '../http/request.ts';
import { accessCheck, accessCommandAuthorization, type Access, type Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { gamebookAccess, gameSaveAccess, launcherAccess, type ApplicationAccess } from './access.ts';
import {
  applicationDataLimits as limits,
  applicationDataNamespace,
  applicationDataSchemas,
  isApplicationDataKey,
  isApplicationDataValue,
  type ApplicationDataKey,
  type ApplicationDataRecord,
} from './contract.ts';
import { gameSaveKeySchema, gameSaveValueSchema, isGameSaveValue, type GameSaveValue } from './game-saves.ts';
import { createApplicationDataStore, type Owner, type Mutation } from './store.ts';

type Config = { pool: Pool; access(): Access; clock(): Date; tokens: KeyRing };
type RequestContext = {
  actor: Actor;
  job: JobContext;
  admission: Admission;
  params: { accountId: string };
  set: { headers: Record<string, unknown> };
};
type LauncherValue = NonNullable<ApplicationDataRecord['value']>;
type Product = ApplicationAccess | typeof gamebookAccess;
type Operation = 'read' | 'hints' | 'write' | 'list' | 'export' | 'clear';
function detail(product: Product, verb: Operation) {
  const write = verb === 'write' || verb === 'clear';
  return {
    operationId: product.operation + '.' + verb,
    'x-action': write ? product.write : product.read,
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-exposure': product === gamebookAccess ? 'gate:reading_progress' : 'gate:application_data',
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(write && {
      'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
      'x-body-limit': (product === gamebookAccess ? saveLimits.trialBytes : limits.recordBytes) + 1024,
    }),
  };
}

function ownerOf({ actor, params, set }: RequestContext, product: Product) {
  set.headers['cache-control'] = 'private, no-store';
  // The namespace is a product identity. Only explicitly enrolled clients may act for that product.
  if (
    actor.kind !== 'account' ||
    actor.accountId !== params.accountId ||
    actor.clientId !== product.clientId ||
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

function operations<K extends string, V>(
  config: Config,
  product: Product,
  store: ReturnType<typeof createApplicationDataStore<K, V>>,
) {
  async function read<T extends object>(
    ctx: RequestContext,
    load: (db: Pick<PoolClient, 'query'>, owner: Owner) => Promise<T>,
  ) {
    const { actor, owner } = ownerOf(ctx, product);
    const context = { pool: config.pool, deadline: ctx.job.deadline };
    const check = await accessCheck(config.access(), actor, product.read, owner, context);
    const write = actor.scopes.includes(product.write)
      ? await accessCheck(config.access(), actor, product.write, owner, context)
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

  async function execute(
    ctx: RequestContext & { headers: { 'idempotency-key': string } },
    input: object,
    write: (tx: CommandTransaction, owner: Owner) => Promise<SaveReceipt>,
  ) {
    const { actor, owner } = ownerOf(ctx, product);
    const key = idempotencyKeyOf(ctx.headers['idempotency-key']);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(key)) throw new ProblemError('invalid_request');
    const authorization = await accessCommandAuthorization(
      config.access(),
      actor,
      product.write,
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
          value: await write(tx, owner),
          events: [{ type: 'com.rezics.application-data.changed.v1', data: {} }],
        }),
      ),
    );
  }

  return {
    detail: (verb: Operation) => detail(product, verb),
    read,
    execute,
    command(ctx: RequestContext & { headers: { 'idempotency-key': string } }, input: Mutation<K, V>) {
      return execute(ctx, input, (tx, owner) => store.mutateRecords(tx, config.tokens, owner, input));
    },
    readRecord(ctx: RequestContext, key: { kind: K; id: string }) {
      return read(ctx, (db, owner) => store.readRecord(db, owner, key));
    },
    page(ctx: RequestContext & { query: { cursor?: string; limit?: number } }, mode: 'list' | 'export') {
      return read(ctx, (db, owner) => store.pageRecords(db, config.tokens, owner, mode, ctx.query));
    },
  };
}

export function applicationDataRoutes(app: ReturnType<typeof createApp>, config: Config) {
  const launcherStore = createApplicationDataStore<ApplicationDataKey['kind'], LauncherValue>({
    name: applicationDataNamespace,
    isKey: isApplicationDataKey,
    isValue: isApplicationDataValue,
  });
  const closed = { additionalProperties: false } as const;
  const gameRecord = t.Object({ kind: t.Literal('game'), id: gameSaveKeySchema }, closed);
  const saveStore = createApplicationDataStore<'game', GameSaveValue>({
    name: 'game_saves',
    isKey: (key): key is { kind: 'game'; id: string } => Value.Check(gameRecord, key),
    isValue: (_kind, input): input is GameSaveValue => isGameSaveValue(input),
  });
  const base = '/v1/accounts/:accountId/application-data';
  const path = `${base}/launcher`;
  const recordPath = `${path}/:kind/:id`;
  const gamePath = `${base}/game-saves/:gameKey`;
  const accountId = t.String({ format: 'uuid' });
  const gameParams = t.Object({ accountId, gameKey: gameSaveKeySchema }, closed);
  const gameValue = t.Union([gameSaveValueSchema, t.Null()]);
  const kind = t.Unsafe<ApplicationDataKey['kind']>(
    t.Union(Object.keys(applicationDataSchemas).map((k) => t.Literal(k))),
  );
  const id = t.String({ minLength: 1, maxLength: 36 });
  const account = t.Object({ accountId }, closed);
  const recordParams = t.Object({ accountId, kind, id }, closed);
  const headers = t.Object({ 'idempotency-key': t.String({ minLength: 3, maxLength: 1024 }) });
  const revision = t.Integer({ minimum: 0, maximum: 2147483647 });
  const expectedRevision = t.Integer({ minimum: 0, maximum: 2147483646 });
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
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'dependency_unavailable',
      'partition_unavailable',
      'transaction_retry_exhausted',
    ),
  };
  const { gamebooks } = gamebookResources();
  const books = operations(config, gamebookAccess, gamebooks);
  const bookPath = '/v1/accounts/:accountId/gamebooks/:catalogueId/saves/:releaseId';
  const editionId = t.String({ pattern: occurrencePattern });
  const before = t.String({ pattern: '^[1-9][0-9]{0,15}$' });
  const catalogueProgress = t.Object(
    {
      items: t.Array(
        t.Object(
          {
            catalogueId: editionId,
            releaseId: editionId,
            revision,
            generation: revision,
            cursor: revision,
            count: revision,
            language: t.Union([t.String({ maxLength: 128 }), t.Null()]),
            bookmarks: revision,
            endings: revision,
            updatedAt: t.String({ format: 'date-time' }),
          },
          closed,
        ),
        { maxItems: 8 },
      ),
      before: t.Union([before, t.Null()]),
      writable: t.Boolean(),
      usedRecords: revision,
      maxRecords: revision,
      usedBytes: revision,
      maxBytes: revision,
    },
    closed,
  );
  const bookParams = t.Object({ accountId, catalogueId: editionId, releaseId: editionId }, closed);
  const launcher = operations(config, launcherAccess, launcherStore);
  const games = operations(config, gameSaveAccess, saveStore);
  return app
    .get(
      path,
      {
        params: account,
        query,
        response: { 200: page, ...failures },
        detail: launcher.detail('list'),
      },
      (ctx) => launcher.page(ctx, 'list'),
    )
    .get(
      `${path}/export`,
      {
        params: account,
        query,
        response: { 200: page, ...failures },
        detail: launcher.detail('export'),
      },
      (ctx) => launcher.page(ctx, 'export'),
    )
    .get(
      recordPath,
      {
        params: recordParams,
        response: { 200: t.Object({ ...fields, writable: t.Boolean() }, closed), ...failures },
        detail: launcher.detail('read'),
      },
      (ctx) => launcher.readRecord(ctx, keyOf(ctx.params)),
    )
    .put(
      recordPath,
      {
        params: recordParams,
        headers,
        body: strictContentSchema(t.Object({ expectedRevision, generation: revision, value }, closed)),
        response: { 200: record, ...failures },
        detail: launcher.detail('write'),
      },
      async (ctx) => {
        const key = keyOf(ctx.params);
        const body = ctx.body;
        const outcome = await launcher.command(ctx, { operation: 'write', key, ...body });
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
        detail: launcher.detail('clear'),
      },
      async (ctx) => {
        const outcome = await launcher.command(ctx, { operation: 'clear', cursor: ctx.body.cursor });
        ctx.session.record(outcome);
        return { generation: outcome.value.generation };
      },
    )
    .get(
      gamePath,
      {
        params: gameParams,
        response: {
          200: t.Object({ generation: revision, revision, value: gameValue, writable: t.Boolean() }, closed),
          ...failures,
        },
        detail: games.detail('read'),
      },
      async (ctx) => {
        const { generation, revision, value, writable } = await games.readRecord(ctx, {
          kind: 'game',
          id: ctx.params.gameKey,
        });
        return { generation, revision, value, writable };
      },
    )
    .put(
      gamePath,
      {
        params: gameParams,
        headers,
        body: strictContentSchema(t.Object({ expectedRevision, generation: revision, value: gameValue }, closed)),
        response: { 200: t.Object({ generation: revision, revision }, closed), ...failures },
        detail: games.detail('write'),
      },
      async (ctx) => {
        const outcome = await games.command(ctx, {
          operation: 'write',
          key: { kind: 'game', id: ctx.params.gameKey },
          ...ctx.body,
        });
        ctx.session.record(outcome);
        return outcome.value;
      },
    )
    .get(
      '/v1/accounts/:accountId/gamebooks',
      {
        params: account,
        query: t.Object({ before: t.Optional(before) }, closed),
        response: { 200: catalogueProgress, ...failures },
        detail: books.detail('list'),
      },
      (ctx) => books.read(ctx, (db, owner) => listGamebooks(db, owner, ctx.query.before)),
    )
    .get(
      '/v1/accounts/:accountId/gamebooks/:catalogueId/saves/:releaseId/hints',
      {
        params: bookParams,
        query: t.Object({ generation: revision, revision, keys: t.String({ minLength: 1, maxLength: 2048 }) }, closed),
        response: {
          200: t.Object({ chosen: t.Array(t.String(), { maxItems: 24 }), writable: t.Boolean() }, closed),
          ...failures,
        },
        detail: books.detail('hints'),
      },
      (ctx) => books.read(ctx, (db, owner) => readGamebookHints(db, owner, ctx.params, ctx.query)),
    )
    .get(
      bookPath,
      {
        params: bookParams,
        query: t.Object({ step: t.Optional(t.Integer({ minimum: 0, maximum: saveLimits.visits })) }, closed),
        response: { 200: t.Unsafe<SavePage>(savePageSchema), ...failures },
        detail: books.detail('read'),
      },
      (ctx) => books.read(ctx, (db, owner) => readGamebook(db, owner, ctx.params, ctx.query.step)),
    )
    .put(
      bookPath,
      {
        params: bookParams,
        headers,
        body: strictContentSchema(t.Unsafe<SaveChange>(saveChangeSchema)),
        response: { 200: t.Unsafe<SaveReceipt>(saveReceiptSchema), ...failures },
        detail: books.detail('write'),
      },
      async (ctx) => {
        const { catalogueId, releaseId } = ctx.params;
        const outcome = await books.execute(ctx, { catalogueId, releaseId, ...ctx.body }, (tx, owner) =>
          writeGamebook(tx, config.tokens, owner, ctx.params, ctx.body, config.clock()),
        );
        ctx.session.record(outcome);
        return outcome.value;
      },
    );
}
