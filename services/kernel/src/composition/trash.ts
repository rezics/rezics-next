import { t } from 'elysia';
import type { Pool } from 'pg';
import { GLOBAL_CONTEXT } from '../access/gates/catalogue.ts';
import { shareAccount } from '../access/account-share.ts';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandTransaction,
} from '../command/command.ts';
import {
  consumeTrash,
  endTrashRecovery,
  findTrashItem,
  reopenTrashRecovery,
  trashCeiling,
  trashPage,
  type TrashAdapter,
  type TrashContext,
  type TrashReference,
} from '../command/trash.ts';
import { withBoundedReadOnlyTransaction, partitionReadClient } from '../database/pool.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import {
  idempotencyKeyOf,
  IDEMPOTENCY_HEADER,
  requestDigest,
  type Admission,
  type JobContext,
} from '../http/request.ts';
import { accessCheck, accessCommandAuthorization, type Access, type Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { seal, unseal, type KeyRing } from '../tokens/seal.ts';
import type { SessionComponent } from '../tokens/session.ts';
import { archiveTrash } from '../library/archive-trash.ts';
import { driveTrash } from '../content/files/trash.ts';
import { libraryTrash } from '../library/trash.ts';
import { otherContentTrash } from '../content/other-trash.ts';
import { favoriteTrash } from '../content/favorites.ts';
import { discussionTrash } from '../content/discussion-trash.ts';
import { postTrash } from '../content/post-trash.ts';
import { applicationDataTrash } from '../application-data/trash.ts';
import { privateFileTrash } from '../private-files/trash.ts';
import { createFootprintTrash } from '../footprint/trash.ts';
import { canLinkFootprintProgress } from '../library/footprint-progress-link.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { memoizedValue } from '../memoized.ts';
import { openingTrash } from '../openings/trash.ts';
import { catalogueTrash } from './catalogue-trash.ts';

type Config = { node?: string; pool: Pool; access(): Access; clock(): Date; routeKey: Uint8Array; tokens: KeyRing };
type Request = {
  actor: Actor;
  params: { accountId: string };
  set: { headers: Record<string, unknown> };
  admission: Admission;
  job: JobContext;
};
type Write = Request & {
  params: { ticket: string };
  headers: { [IDEMPOTENCY_HEADER]: string };
  session: { record(value: SessionComponent): void };
};
const denied = () => new ProblemError('forbidden');
const missing = () => new ProblemError('not_found');
const pageSize = 20;
const closed = { additionalProperties: false } as const;
const uuid = t.String({ format: 'uuid' });
const base = '/v1/accounts/:accountId/trash';
const retained = '/v1/platform/accounts/:accountId/retained';
const itemView = t.Object(
  {
    reference: t.Optional(t.String()),
    ticket: uuid,
    kind: t.String(),
    deletedAt: t.String({ format: 'date-time' }),
    restoreUntil: t.String({ format: 'date-time' }),
  },
  closed,
);
const page = t.Object({ items: t.Array(itemView, { maxItems: pageSize }), cursor: t.Nullable(t.String()) }, closed);
const preview = t.Object({ title: t.String(), text: t.Optional(t.String()), public: t.Optional(t.Boolean()) }, closed);
const params = t.Object({ accountId: uuid }, closed);
const point = t.Object({ accountId: uuid, ticket: uuid }, closed);
const query = t.Object({ cursor: t.Optional(t.String({ maxLength: 4096 })) }, closed);
function detail(name: string, staff = false, mutation = false) {
  return {
    operationId: 'trash.' + name,
    'x-private-response': true,
    'x-exposure': 'public',
    'x-action': staff ? 'trash:recover' : mutation ? 'account:update' : 'account:read',
    ...(staff
      ? { 'x-authority-resource-types': ['semantic.context'], 'x-authority-resource-id': GLOBAL_CONTEXT.id }
      : { 'x-authority-resource-types': ['access.account'], 'x-account-authority': 'self' }),
    ...(mutation ? { 'x-body-limit': 4096, 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
    security: [{ bearerAuth: [] }],
  };
}

function scope(config: Config, req: Request, staff: boolean) {
  req.set.headers['cache-control'] = 'private, no-store';
  const {
    actor,
    params: { accountId },
  } = req;
  const route = routeOf(accountId);
  if (
    route === null ||
    actor.kind !== 'account' ||
    actor.requestedBy !== null ||
    (!staff && actor.accountId !== accountId)
  )
    throw denied();
  const ctx: TrashContext = {
    ...config,
    actor,
    access: config.access(),
    deadline: req.job.deadline,
    requestId: Bun.randomUUIDv7(),
    idempotencyKey: '',
  };
  return { ctx, target: staff ? GLOBAL_CONTEXT : { id: accountId, route }, ownerId: accountId };
}
function visible(item: TrashReference, staff: boolean) {
  return {
    ...(staff ? { reference: item.id } : {}),
    ticket: item.ticket,
    kind: item.kind,
    deletedAt: new Date(item.deletedAt).toISOString(),
    restoreUntil: new Date(item.restoreUntil).toISOString(),
  };
}
async function selectItem(
  tx: CommandTransaction,
  owner: string,
  ticket: string,
  at: string,
  staff: boolean,
  lock = false,
) {
  const item = await findTrashItem(tx, owner, ticket, at, staff, lock);
  if (!item) throw missing();
  return item;
}

async function read<T>(
  config: Config,
  req: Request,
  staff: boolean,
  run: (db: CommandTransaction, ctx: TrashContext, owner: string) => Promise<T>,
) {
  const { ctx, target, ownerId } = scope(config, req, staff);
  return req.admission.run('normal', req.job, async () => {
    const check = await accessCheck(ctx.access, ctx.actor, staff ? 'trash:recover' : 'account:read', target, ctx);
    return withBoundedReadOnlyTransaction(config.pool, ctx.deadline, async (db) => {
      const client = await partitionReadClient(db, partitionOf(target.route));
      if (!(await check(client))) throw denied();
      return run(client, ctx, ownerId);
    });
  });
}
function list(config: Config, req: Request & { query: { cursor?: string | undefined } }, staff: boolean) {
  return read(config, req, staff, async (db, ctx, owner) => {
    const purpose = ['trash', ctx.actor.accountId, ctx.actor.clientId, ctx.actor.authnEpoch, owner, staff].join('/');
    // Stable upper bound also excludes entries returned to Trash between two pages.
    const start =
      req.query.cursor === undefined
        ? ['infinity', 'ffffffff-ffff-ffff-ffff-ffffffffffff', await trashCeiling(db)]
        : unseal(config.tokens, purpose, req.query.cursor);
    if (!Array.isArray(start) || start.length !== 3 || start.some((s) => typeof s !== 'string'))
      throw new ProblemError('invalid_cursor');
    const rows = await trashPage(db, staff, {
      owner,
      at: ctx.clock().toISOString(),
      position: start[0],
      ticket: start[1],
      ceiling: start[2],
      take: pageSize + 1,
    });
    const last = rows[pageSize - 1];
    return {
      items: rows.slice(0, pageSize).map((row) => visible(row, staff)),
      cursor:
        last && rows.length > pageSize ? seal(config.tokens, purpose, [last.position, last.ticket, start[2]]) : null,
    };
  });
}

function adapterFor(kind: string): TrashAdapter {
  const adapters = memoizedValue(adapterFor, (): readonly TrashAdapter[] => [
    ...libraryTrash(),
    ...archiveTrash,
    ...driveTrash,
    ...otherContentTrash,
    ...postTrash(),
    discussionTrash,
    favoriteTrash,
    ...privateFileTrash,
    createFootprintTrash({ canLinkProgress: canLinkFootprintProgress, subjectSummaries: readCurrentSubjectSummaries }),
    ...applicationDataTrash,
    ...catalogueTrash,
    ...openingTrash,
  ]);
  const adapter = adapters.find((a) => a.kinds.includes(kind));
  if (!adapter) throw missing();
  return adapter;
}
async function view(config: Config, req: Request & { params: { ticket: string } }) {
  const { ctx, target, ownerId } = scope(config, req, false);
  return req.admission.run('normal', req.job, async () => {
    // Never hold an account snapshot across an adapter's product or permission reads.
    const snapshot = async <T>(use: (db: CommandTransaction, item: TrashReference) => Promise<T>) => {
      const check = await accessCheck(ctx.access, ctx.actor, 'account:read', target, ctx);
      return withBoundedReadOnlyTransaction(config.pool, ctx.deadline, async (db) => {
        const client = await partitionReadClient(db, partitionOf(target.route));
        if (!(await check(client))) throw denied();
        const item = await selectItem(client, ownerId, req.params.ticket, ctx.clock().toISOString(), false);
        return use(client, item);
      });
    };
    const selected = await snapshot(async (_db, item) => item);
    const adapter = adapterFor(selected.kind);
    const verify = await adapter.preparePreview?.(selected, ctx);
    return snapshot(async (db, item) => {
      if (item.deletionId !== selected.deletionId || item.kind !== selected.kind || item.route !== selected.route)
        throw missing();
      const home = await partitionReadClient(db, partitionOf(item.route));
      await verify?.(home);
      const preview = await adapter.preview(home, item, ctx);
      if (!preview || Date.parse(item.restoreUntil) <= ctx.clock().getTime()) throw missing();
      return preview;
    });
  });
}
async function change(config: Config, req: Write, verb: 'clear' | 'restore' | 'return', reason?: string) {
  const staff = verb === 'return';
  const { ctx, target, ownerId } = scope(config, req, staff);
  const { actor, deadline, pool, clock } = ctx;
  const ticket = req.params.ticket;
  ctx.idempotencyKey = idempotencyKeyOf(req.headers[IDEMPOTENCY_HEADER]);
  if (staff && !reason?.trim()) throw new ProblemError('invalid_request');
  const outcome = await req.admission.run('normal', req.job, async () => {
    const action = staff ? 'trash:recover' : 'account:update';
    const check = await accessCheck(ctx.access, actor, action, target, ctx);
    const selected = await withBoundedReadOnlyTransaction(pool, deadline, async (db) => {
      const client = await partitionReadClient(db, partitionOf(target.route));
      if (!(await check(client))) throw denied();
      return selectItem(client, ownerId, ticket, clock().toISOString(), staff);
    });
    const adapter = verb === 'restore' ? adapterFor(selected.kind) : undefined;
    if (adapter?.restoreNative) return adapter.restoreNative(selected, ctx);
    const verify = await adapter?.prepareRestore?.(selected, ctx);
    const authorization = await accessCommandAuthorization(ctx.access, actor, action, target, ctx, denied);
    const kind = 'access.trash.change';
    return runCommand(
      pool,
      {
        partition: partitionOf(selected.route),
        deadline,
        clock,
        authorization,
        ...principalCommandIdentity(actor),
        receipt: {
          kind,
          key: ctx.idempotencyKey,
          digest: requestDigest(kind, actor, { verb, ticket, ownerId, reason: reason ?? null }),
        },
      },
      async (tx, { time }) => {
        const at = authoritativeTimeValue(time);
        await shareAccount(tx, ownerId);
        const item = await selectItem(tx, ownerId, ticket, at, staff, true);
        if (item.route !== selected.route) throw missing();
        const accounts = [
          { accountId: actor.accountId, accountRoute: routeOf(actor.accountId)!, roles: ACCOUNT_ROLE_BITS.owner },
        ];
        await declareCommandHistory(tx, kind, {
          response: { artifactType: 'command-receipt/v1', accounts },
          events: [{ artifactType: 'outbox-event/v1', accounts }],
        });
        if (verb === 'clear') {
          if (!(await endTrashRecovery(tx, item, at))) throw missing();
        } else if (staff) {
          if (!(await reopenTrashRecovery(tx, item, at, actor.accountId, reason!.trim()))) throw missing();
        } else {
          if (!adapter?.restore) throw missing();
          await verify?.(tx);
          await adapter.restore(tx, item, ctx);
          if (!(await consumeTrash(tx, item))) throw missing();
        }
        return { value: { done: true }, events: [{ type: 'com.rezics.access.trash.changed.v1', data: {} }] };
      },
    );
  });
  req.session.record(outcome);
  return { done: true };
}

export function trashRoutes(app: ReturnType<typeof createApp>, config: Config) {
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() });
  const errors = {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    410: problemSchema('command_result_erased'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'partition_unavailable', 'overloaded'),
  };
  const write = { params: point, headers, response: { 200: t.Object({ done: t.Boolean() }, closed), ...errors } };
  return app
    .get(base, { params, query, response: { 200: page, ...errors }, detail: detail('list') }, (req) =>
      list(config, req, false),
    )
    .get(
      `${base}/:ticket`,
      { params: point, response: { 200: preview, ...errors }, detail: detail('preview') },
      (req) => view(config, req),
    )
    .post(`${base}/:ticket/clear`, { ...write, detail: detail('clear', false, true) }, (req) =>
      change(config, req, 'clear'),
    )
    .post(`${base}/:ticket/restore`, { ...write, detail: detail('restore', false, true) }, (req) =>
      change(config, req, 'restore'),
    )
    .get(retained, { params, query, response: { 200: page, ...errors }, detail: detail('retained', true) }, (req) =>
      list(config, req, true),
    )
    .post(
      `${retained}/:ticket/return`,
      {
        ...write,
        body: t.Object({ reason: t.String({ minLength: 1, maxLength: 512 }) }, closed),
        detail: detail('return', true, true),
      },
      (req) => change(config, req, 'return', req.body.reason),
    );
}
