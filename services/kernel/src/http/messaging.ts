import { t } from 'elysia';
import type { Pool, PoolClient } from 'pg';
import { readAccountCommandState, readPublicIdentityObservations } from '../access/account-data.ts';
import { readExplicitExposureGrant } from '../access/gates/catalogue.ts';
import { lockMessagingAccounts, preferMessagingOwner } from '../access/gates/messaging-admission.ts';
import { throwAccessUnavailable } from '../access/unavailable.ts';
import { withBoundedCommandConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import {
  MESSAGING_BODY_LIMIT,
  MESSAGING_GATE,
  MESSAGING_HISTORY_PAGE,
  MESSAGING_INBOX_PAGE,
  MESSAGING_MEMBER_LIMIT,
  MESSAGING_TITLE_LIMIT,
  MessagingError,
  type Message,
  type MessagingMember,
} from '../messaging/contract.ts';
import { messagingDeliveryPollFor } from '../messaging/delivery-poll.ts';
import { emitMessagingChange } from '../messaging/delivery-store.ts';
import { MessagingStore } from '../messaging/store.ts';
import { AuthenticationError, type AccessCheck, type Actor, type Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { createApp } from './app.ts';
import { idempotencyKeyOf } from './idempotency-key.ts';
import { ProblemError, problemSchema } from './problem.ts';
import { defineRateLimit } from './route-metadata.ts';
import type { Admission, AdmissionYield, JobContext } from './request.ts';

const prefix = '/v1/messaging/conversations';
const idPattern = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

function routeDetail(operation: string, mutation = false) {
  return {
    operationId: `messaging.${operation}`,
    'x-action': mutation ? 'account:update' : 'account:read',
    'x-exposure': 'gate:messaging',
    'x-private-response': true,
    'x-authority-resource-types': ['access.account'],
    'x-account-authority': 'self',
    ...(mutation ? { 'x-body-limit': 25_000, 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
    security: [{ bearerAuth: [] }],
  };
}

type RouteRequest = {
  actor: Actor;
  admission: Admission;
  authorize(resource: Resource, permit?: AdmissionYield): Promise<AccessCheck>;
  job: JobContext;
  set: { headers: Record<string, unknown> };
};

type ProjectedAccount = { accountId: string; displayName: string | null; handle: string | null };
type Summary = Omit<Awaited<ReturnType<MessagingStore['detail']>>, 'members'>;

async function identities(client: PoolClient, ids: (string | null)[]) {
  const distinct = [...new Set(ids.filter((value): value is string => value !== null))];
  const current = new Map<string, ProjectedAccount>();
  if (distinct.length === 0) return current;
  const accounts = await readPublicIdentityObservations(client, distinct);
  for (const entry of accounts) {
    if (entry.state !== 'active' || entry.authnFenced || entry.kind !== 'actor') continue;
    current.set(entry.id, { accountId: entry.id, displayName: entry.displayName, handle: entry.handle });
  }
  return current;
}

function projectMessage(message: Message | null, current: ReadonlyMap<string, ProjectedAccount>) {
  if (!message?.senderAccountId || current.has(message.senderAccountId)) return message;
  return { id: message.id, senderAccountId: null, body: null, createdAt: null };
}

function summaryAccounts(summary: Summary) {
  return [
    summary.ownerAccountId,
    summary.titleAuthorId,
    summary.peerAccountId,
    summary.latestMessage?.senderAccountId ?? null,
  ];
}

function projectSummary(entry: Summary, current: ReadonlyMap<string, ProjectedAccount>) {
  const { titleAuthorId, ...value } = entry;
  const peer = value.peerAccountId === null ? null : (current.get(value.peerAccountId) ?? null);
  return {
    ...value,
    title: titleAuthorId !== null && !current.has(titleAuthorId) ? 'Group conversation' : value.title,
    ownerAccountId: value.ownerAccountId && current.has(value.ownerAccountId) ? value.ownerAccountId : null,
    peerAccountId: peer?.accountId ?? null,
    peer,
    latestMessage: projectMessage(value.latestMessage, current),
  };
}

async function projectDetail(client: PoolClient, entry: Summary & { members: MessagingMember[] }) {
  const { members, ...summary } = entry;
  const current = await identities(client, [...summaryAccounts(summary), ...members.map((member) => member.accountId)]);
  return {
    ...projectSummary(summary, current),
    members: members.flatMap((member) => {
      const profile = current.get(member.accountId);
      return profile ? [{ ...profile, ...member }] : [];
    }),
  };
}

type Operation<T> = (store: MessagingStore, client: PoolClient, accountId: string) => Promise<T>;

export async function requireMessagingViewer(client: PoolClient, allowed: AccessCheck, accountId: string) {
  if (!(await allowed(client))) throw new ProblemError('forbidden');
  const route = routeOf(accountId);
  if (route === null) throw new ProblemError('forbidden');
  const current = await readAccountCommandState(client, route, accountId);
  if (current?.state !== 'active' || current.fenced || current.kind !== 'actor') throw new ProblemError('forbidden');
  if (!(await readExplicitExposureGrant(client, MESSAGING_GATE, accountId))) throw new ProblemError('platform_closed');
}

export function messagingRoutes(
  app: ReturnType<typeof createApp>,
  pool: Pool,
  tokens: KeyRing,
  wake?: (ids: ReadonlySet<string>) => void,
) {
  const delivery = messagingDeliveryPollFor(pool);
  const id = t.String({ pattern: idPattern, minLength: 36, maxLength: 36 });
  const closed = { additionalProperties: false } as const;
  const nullableId = t.Union([id, t.Null()]);
  const timestamp = t.String({ maxLength: 40 });
  const body = t.String({ minLength: 1, maxLength: MESSAGING_BODY_LIMIT });
  const cursor = t.String({ minLength: 1, maxLength: 4096 });
  const membership = t.Union([t.Literal('active'), t.Literal('invited')]);
  const message = t.Object(
    { id, senderAccountId: nullableId, body: t.Union([body, t.Null()]), createdAt: t.Union([timestamp, t.Null()]) },
    closed,
  );
  const read = {
    readThroughMessageId: nullableId,
    unreadCount: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
  };
  const account = {
    accountId: id,
    displayName: t.Union([t.String(), t.Null()]),
    handle: t.Union([t.String(), t.Null()]),
  };
  const summary = {
    id,
    kind: t.Union([t.Literal('direct'), t.Literal('group')]),
    title: t.Union([t.String({ maxLength: MESSAGING_TITLE_LIMIT }), t.Null()]),
    ownerAccountId: nullableId,
    peerAccountId: nullableId,
    peer: t.Union([t.Object(account, closed), t.Null()]),
    state: t.Union([t.Literal('pending'), t.Literal('open'), t.Literal('closed')]),
    membership,
    membershipId: id,
    updatedAt: timestamp,
    latestMessage: t.Union([message, t.Null()]),
    ...read,
  };
  const detail = t.Object(
    {
      ...summary,
      members: t.Array(t.Object({ ...account, membership, membershipId: id }, closed), {
        maxItems: MESSAGING_MEMBER_LIMIT,
      }),
    },
    closed,
  );
  const params = t.Object({ conversationId: id }, closed);
  const tenure = t.Object({ membershipId: id }, closed);
  const target = t.Object({ accountId: id }, closed);
  const applied = t.Object({ ok: t.Literal(true) }, closed);
  const failures = {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('account_suspended', 'forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    413: problemSchema('content_too_large'),
    503: problemSchema('deadline_exceeded', 'dependency_unavailable', 'overloaded', 'partition_unavailable'),
  };

  async function run<T>(ctx: RouteRequest, work: Operation<T>, mutation = false): Promise<T> {
    ctx.set.headers['cache-control'] = 'private, no-store';
    const { actor, admission, job } = ctx;
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    const { accountId } = actor;
    const route = routeOf(accountId);
    if (route === null) throw new ProblemError('forbidden');

    try {
      return await admission.run('normal', job, async (permit) => {
        const allowed = await ctx.authorize({ route, id: accountId }, permit);
        const authorizeViewer = (client: PoolClient) => requireMessagingViewer(client, allowed, accountId);
        if (!mutation) {
          return withBoundedReadOnlyTransaction(pool, job.deadline, async (client) => {
            await authorizeViewer(client);
            return work(new MessagingStore(client, accountId), client, accountId);
          });
        }
        const { response, recipients } = await withBoundedCommandConnection(pool, job.deadline, async (client) => {
          const recipients = new Set<string>();
          await client.query('BEGIN');
          await authorizeViewer(client);
          const store = new MessagingStore(client, accountId, {
            async requireAccounts(ids) {
              const result = await lockMessagingAccounts(client, ids);
              if (result === 'unavailable') throw new ProblemError('dependency_unavailable');
              if (result === 'denied') {
                await authorizeViewer(client);
                throw new ProblemError('not_found');
              }
            },
            async signal(change) {
              for (const recipient of await emitMessagingChange(client, change, { returnRecipients: true })) {
                recipients.add(recipient);
              }
            },
            preferOwner: (candidates) => preferMessagingOwner(client, candidates),
          });
          const response = await work(store, client, accountId);
          await authorizeViewer(client);
          const commit = await client.query('COMMIT');
          return { response, recipients: commit.command === 'COMMIT' ? recipients : [] };
        });
        delivery.wake(recipients);
        if (recipients instanceof Set) wake?.(recipients);
        return response;
      });
    } catch (error) {
      if (error instanceof MessagingError) throw new ProblemError(error.code);
      throwAccessUnavailable(error, job.deadline);
      throw error;
    }
  }

  return app
    .get(
      prefix,
      {
        query: t.Object({ cursor: t.Optional(cursor) }, closed),
        response: {
          200: t.Object(
            {
              viewerAccountId: id,
              items: t.Array(t.Object(summary, closed), { maxItems: MESSAGING_INBOX_PAGE }),
              nextCursor: t.Union([cursor, t.Null()]),
            },
            closed,
          ),
          ...failures,
        },
        detail: routeDetail('list'),
      },
      (ctx) =>
        run(ctx, async (store, client, accountId) => {
          const binding = { route: `GET ${prefix}`, viewer: accountId, query: {} };
          let after: { at: string; conversationId: string } | undefined;
          if (ctx.query.cursor) {
            const decoded = await decodeListCursor(tokens, binding, ctx.query.cursor, new Date());
            if (!decoded.ok || decoded.after.length !== 2) throw new MessagingError('invalid_cursor');
            const [at, conversationId] = decoded.after;
            if (
              typeof at !== 'string' ||
              typeof conversationId !== 'string' ||
              !Number.isFinite(Date.parse(at)) ||
              !new RegExp(idPattern).test(conversationId)
            )
              throw new MessagingError('invalid_cursor');
            after = { at, conversationId };
          }
          const page = await store.inbox(after);
          const current = await identities(client, page.items.flatMap(summaryAccounts));
          return {
            viewerAccountId: accountId,
            items: page.items.map((entry) => projectSummary(entry, current)),
            nextCursor: page.next
              ? await encodeListCursor(
                  tokens,
                  binding,
                  { epoch: 1, after: [page.next.at, page.next.conversationId] },
                  new Date(),
                )
              : null,
          };
        }),
    )
    .get(
      `${prefix}/direct`,
      { query: target, response: { 200: detail, ...failures }, detail: routeDetail('find_direct') },
      (ctx) => run(ctx, async (store, client) => projectDetail(client, await store.findDirect(ctx.query.accountId))),
    )
    .post(
      `${prefix}/direct`,
      {
        body: t.Object({ accountId: id, body, clientMessageId: id }, closed),
        response: {
          200: t.Object({ ...detail.properties, initialMessageId: nullableId }, closed),
          ...failures,
        },
        detail: routeDetail('start_direct', true),
      },
      (ctx) =>
        run(
          ctx,
          async (store, client) => {
            const { entry, initialMessageId } = await store.openDirect(ctx.body.accountId, ctx.body);
            return { ...(await projectDetail(client, entry)), initialMessageId };
          },
          true,
        ),
    )
    .post(
      `${prefix}/group`,
      {
        headers: t.Object({ 'idempotency-key': t.String({ minLength: 3, maxLength: 600 }) }),
        body: t.Object(
          {
            title: t.String({ minLength: 1, maxLength: MESSAGING_TITLE_LIMIT }),
            accountIds: t.Optional(t.Array(id, { maxItems: MESSAGING_MEMBER_LIMIT - 1, uniqueItems: true })),
          },
          closed,
        ),
        response: { 200: detail, ...failures },
        detail: routeDetail('create_group', true),
      },
      (ctx) =>
        run(
          ctx,
          async (store, client) =>
            projectDetail(
              client,
              await store.createGroup(
                ctx.body.title,
                ctx.body.accountIds ?? [],
                idempotencyKeyOf(ctx.headers['idempotency-key']),
              ),
            ),
          true,
        ),
    )
    .get(
      `${prefix}/:conversationId`,
      { params, response: { 200: detail, ...failures }, detail: routeDetail('detail') },
      (ctx) => run(ctx, async (store, client) => projectDetail(client, await store.detail(ctx.params.conversationId))),
    )
    .get(
      `${prefix}/:conversationId/messages`,
      {
        params,
        query: t.Object({ before: t.Optional(id), after: t.Optional(t.Union([id, t.Literal('start')])) }, closed),
        response: {
          200: t.Object(
            { items: t.Array(message, { maxItems: MESSAGING_HISTORY_PAGE }), nextCursor: nullableId },
            closed,
          ),
          ...failures,
        },
        detail: routeDetail('history'),
      },
      (ctx) =>
        run(ctx, async (store, client) => {
          if (ctx.query.before && ctx.query.after) throw new MessagingError('invalid_cursor');
          const page = await store.history(ctx.params.conversationId, ctx.query);
          const current = await identities(
            client,
            page.items.map(({ senderAccountId }) => senderAccountId),
          );
          return { ...page, items: page.items.map((item) => projectMessage(item, current)!) };
        }),
    )
    .post(
      `${prefix}/:conversationId/messages`,
      {
        params,
        body: t.Object({ body, clientMessageId: id, membershipId: id }, closed),
        response: { 200: message, ...failures },
        detail: routeDetail('send', true),
      },
      (ctx) => run(ctx, (store) => store.send(ctx.params.conversationId, ctx.body), true),
    )
    .put(
      `${prefix}/:conversationId/read`,
      {
        params,
        body: t.Object({ messageId: id }, closed),
        response: { 200: t.Object(read, closed), ...failures },
        detail: routeDetail('mark_read', true),
      },
      (ctx) => run(ctx, (store) => store.markRead(ctx.params.conversationId, ctx.body.messageId), true),
    )
    .post(
      `${prefix}/:conversationId/accept`,
      { params, body: tenure, response: { 200: detail, ...failures }, detail: routeDetail('accept', true) },
      (ctx) =>
        run(
          ctx,
          async (store, client) =>
            projectDetail(client, await store.accept(ctx.params.conversationId, ctx.body.membershipId)),
          true,
        ),
    )
    .post(
      `${prefix}/:conversationId/decline`,
      { params, body: tenure, response: { 200: applied, ...failures }, detail: routeDetail('decline', true) },
      (ctx) => run(ctx, (store) => store.depart(ctx.params.conversationId, ctx.body.membershipId, true), true),
    )
    .post(
      `${prefix}/:conversationId/leave`,
      { params, body: tenure, response: { 200: applied, ...failures }, detail: routeDetail('leave', true) },
      (ctx) => run(ctx, (store) => store.depart(ctx.params.conversationId, ctx.body.membershipId, false), true),
    )
    .post(
      `${prefix}/:conversationId/members`,
      { params, body: target, response: { 200: detail, ...failures }, detail: routeDetail('invite', true) },
      (ctx) =>
        run(
          ctx,
          async (store, client) =>
            projectDetail(client, await store.invite(ctx.params.conversationId, ctx.body.accountId)),
          true,
        ),
    )
    .delete(
      `${prefix}/:conversationId/members/:accountId`,
      {
        params: t.Object({ conversationId: id, accountId: id }, closed),
        response: { 200: detail, ...failures },
        detail: routeDetail('remove_member', true),
      },
      (ctx) =>
        run(
          ctx,
          async (store, client) =>
            projectDetail(client, await store.remove(ctx.params.conversationId, ctx.params.accountId)),
          true,
        ),
    )
    .put(
      `${prefix}/:conversationId/owner`,
      { params, body: target, response: { 200: detail, ...failures }, detail: routeDetail('transfer', true) },
      (ctx) =>
        run(
          ctx,
          async (store, client) =>
            projectDetail(client, await store.transfer(ctx.params.conversationId, ctx.body.accountId)),
          true,
        ),
    );
}
