import { shareAccount } from '../access/account-share.ts';
import { createHmac } from 'node:crypto';
import { t } from 'elysia';
import type { Pool } from 'pg';
import {
  principalCommandIdentity,
  authoritativeTimeValue,
  noEffect,
  runCommand,
  type CommandAuthorization,
} from '../command/command.ts';
import { fetchChunk, recordDownload, stageChunk, type FileStore } from '../content/files/objects.ts';
import { quotaError } from '../content/files/policy.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import {
  IDEMPOTENCY_HEADER,
  idempotencyKeyOf,
  requestDigest,
  type Admission,
  type JobContext,
} from '../http/request.ts';
import { AuthenticationError, type AccessCheck, type Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { SessionComponent } from '../tokens/session.ts';
import { chunk, closed, id, inventory, snapshot, start } from './contract.ts';
import {
  beginFile,
  declareFileHistory,
  completeFile,
  downloadChunk,
  findFile,
  prepareChunk,
  listFiles,
  retireFile,
  uploadChunk,
  type Change,
  type Db,
  type Owner,
} from './store.ts';

const files = '/v1/accounts/:accountId/private-files';
const file = `${files}/:snapshotId`;
const chunks = `${file}/chunks/:chunkIndex`;

type Config = { pool: Pool; clock: () => Date; routeKey: Uint8Array; fileStore: FileStore | undefined };
type ReadContext = {
  actor: Actor;
  params: { accountId: string };
  admission: Admission;
  job: JobContext;
  authorize(owner: Owner): Promise<AccessCheck>;
};
type WriteContext = ReadContext & {
  headers: { [IDEMPOTENCY_HEADER]: string };
  session: { record(component: SessionComponent): void };
  authorizeCommand(owner: Owner, denied: () => Error): Promise<CommandAuthorization>;
};
type Operation = 'begin' | 'upload' | 'complete' | 'retire';

function detail(verb: Operation | 'list' | 'download') {
  const write = verb !== 'list' && verb !== 'download';
  return {
    operationId: `private_file.${verb}`,
    'x-action': write ? 'private_file:write' : 'private_file:read',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-exposure': 'gate:private_files',
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(write
      ? {
          'x-body-limit': verb === 'upload' ? 700_000 : 2048,
          'x-rate-limit': defineRateLimit({ family: verb === 'upload' ? 'save_part' : 'write', units: 1 }),
        }
      : {}),
  };
}

const denied = () => new ProblemError('forbidden');

function ownerOf({ actor, params }: ReadContext) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(actor.accountId);
  if (route === null || actor.accountId !== params.accountId || actor.requestedBy !== null) throw denied();
  return { actor, owner: { route, id: actor.accountId } };
}

function indexOf(input: string) {
  const index = Number(input);
  if (index >= 4096) throw new ProblemError('invalid_request');
  return index;
}

async function read<T>(config: Config, ctx: ReadContext, action: (db: Db, owner: Owner) => Promise<T>) {
  const { owner } = ownerOf(ctx);
  const check = await ctx.authorize(owner);
  return ctx.admission.run('normal', ctx.job, () =>
    withBoundedReadOnlyTransaction(config.pool, ctx.job.deadline, async (db) => {
      const client = await partitionReadClient(db, partitionOf(owner.route));
      if (!(await check(client))) throw denied();
      return action(client, owner);
    }),
  );
}

async function write(
  config: Config,
  ctx: WriteContext,
  verb: Operation,
  input: unknown,
  action: (db: Db, owner: Owner, now: string) => Promise<Change>,
) {
  const { actor, owner } = ownerOf(ctx);
  const authorization = await ctx.authorizeCommand(owner, denied);
  const digest = createHmac('sha256', config.routeKey)
    .update(requestDigest(`private_file.${verb}`, actor, { params: ctx.params, input }))
    .digest();
  const outcome = await ctx.admission
    .run('normal', ctx.job, () =>
      runCommand(
        config.pool,
        {
          partition: partitionOf(owner.route),
          clock: config.clock,
          deadline: ctx.job.deadline,
          authorization,
          ...principalCommandIdentity(actor),
          receipt: {
            kind: 'access.private_file.change',
            key: idempotencyKeyOf(ctx.headers[IDEMPOTENCY_HEADER]),
            digest,
          },
        },
        async (db, { time }) => {
          await shareAccount(db, owner.id);
          const effect = await action(db, owner, authoritativeTimeValue(time));
          const value = { done: true };
          if (effect === 'unchanged') {
            await declareFileHistory(db, owner, false);
            return noEffect(value);
          }
          return { value, events: [{ type: 'com.rezics.access.private-file.changed.v1', data: {} }] };
        },
      ),
    )
    .catch(quotaError);
  ctx.session.record(outcome);
  return outcome.value;
}

// Recheck the same write authority and report current progress even on a replay.
// Command receipts retain only the acknowledgement, never file data or metadata.
async function current(config: Config, ctx: WriteContext, snapshotId: string) {
  const file = await read(config, ctx, (db, owner) => findFile(db, owner, snapshotId));
  if (!file) throw new ProblemError('not_found');
  return file;
}

export function privateFileRoutes(app: ReturnType<typeof createApp>, config: Config) {
  const ownerParams = t.Object({ accountId: id }, closed);
  const params = t.Object({ accountId: id, snapshotId: id }, closed);
  const chunkParams = t.Object(
    { ...params.properties, chunkIndex: t.String({ pattern: '^(0|[1-9][0-9]{0,3})$' }) },
    closed,
  );
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() });
  const empty = t.Object({}, closed);
  const acknowledgement = t.Object({ done: t.Boolean() }, closed);
  const failures = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
    404: problemSchema('not_found'),
    422: problemSchema('private_file_integrity'),
    503: problemSchema(
      'dependency_unavailable',
      'deadline_exceeded',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
    ),
  };
  const writeFailures = {
    ...failures,
    409: problemSchema('conflict'),
    410: problemSchema('command_result_erased'),
    413: problemSchema('content_too_large'),
    422: problemSchema('private_file_integrity', 'idempotency_conflict'),
  };
  return app
    .get(
      files,
      {
        params: ownerParams,
        query: t.Object({ before: t.Optional(t.String({ pattern: '^[1-9][0-9]{0,9}$' })) }, closed),
        detail: detail('list'),
        response: { 200: inventory, ...failures },
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const before = Number(ctx.query.before ?? 2147483647);
        if (before > 2147483647) throw new ProblemError('invalid_request');
        return read(config, ctx, (db, owner) => listFiles(db, owner, before));
      },
    )
    .post(
      files,
      {
        params: ownerParams,
        headers,
        body: start,
        detail: detail('begin'),
        response: { 200: snapshot, ...writeFailures },
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        await write(config, ctx, 'begin', ctx.body, (db, owner, now) =>
          beginFile(db, owner, ctx.body, now, !!config.fileStore),
        );
        return current(config, ctx, ctx.body.snapshotId);
      },
    )
    .put(
      chunks,
      {
        params: chunkParams,
        headers,
        body: chunk,
        detail: detail('upload'),
        response: { 200: acknowledgement, ...writeFailures },
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const { snapshotId, chunkIndex } = ctx.params;
        const index = indexOf(chunkIndex);
        const bytes = await read(config, ctx, (db, owner) => prepareChunk(db, owner, snapshotId, index, ctx.body));
        const held =
          bytes &&
          (await ctx.admission.run('normal', ctx.job, () =>
            stageChunk(config.pool, config.fileStore, ctx.params.accountId, bytes, ctx.job.deadline),
          ));
        return write(config, ctx, 'upload', ctx.body, (db, owner) =>
          uploadChunk(db, owner, snapshotId, index, ctx.body, held),
        );
      },
    )
    .get(
      chunks,
      {
        params: chunkParams,
        detail: detail('download'),
        response: { 200: chunk, ...failures },
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        const { snapshotId, chunkIndex } = ctx.params;
        const index = indexOf(chunkIndex);
        const admitted = () => read(config, ctx, (db, owner) => downloadChunk(db, owner, snapshotId, index));
        const part = await admitted();
        const bytes = await ctx.admission.run('normal', ctx.job, () => fetchChunk(config.fileStore, part));
        if ((await admitted()).id !== part.id) throw new ProblemError('not_found');
        await ctx.admission.run('normal', ctx.job, () =>
          recordDownload(config.pool, 'save', ctx.params.accountId, bytes.byteLength, ctx.job.deadline),
        );
        return { base64: Buffer.from(bytes).toString('base64'), sha256: part.sha256 };
      },
    )
    .post(
      customMethod(file, 'complete'),
      {
        params,
        headers,
        body: empty,
        detail: detail('complete'),
        response: { 200: snapshot, ...writeFailures },
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        await write(config, ctx, 'complete', ctx.body, (db, owner) => completeFile(db, owner, ctx.params.snapshotId));
        return current(config, ctx, ctx.params.snapshotId);
      },
    )
    .post(
      customMethod(file, 'retire'),
      {
        params,
        headers,
        body: empty,
        detail: detail('retire'),
        response: { 200: acknowledgement, ...writeFailures },
      },
      async (ctx) => {
        ctx.set.headers['cache-control'] = 'private, no-store';
        return write(config, ctx, 'retire', ctx.body, (db, owner) => retireFile(db, owner, ctx.params.snapshotId));
      },
    );
}
