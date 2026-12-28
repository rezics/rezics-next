import { t } from 'elysia';
import type { Pool, PoolClient } from 'pg';
import { memoizedValue } from '../memoized.ts';
import { lockMessagingAccounts } from '../access/gates/messaging-admission.ts';
import { throwAccessUnavailable } from '../access/unavailable.ts';
import { withBoundedCommandConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { MESSAGING_DELIVERY_CURSOR_LENGTH } from '../messaging/delivery-cursor.ts';
import { messagingDeliveryPollFor } from '../messaging/delivery-poll.ts';
import {
  InvalidMessagingDeliveryCursor,
  MESSAGING_DELIVERY_PAGE_SIZE,
  readMessagingDelivery,
  setMessagingDeliveryNotifications,
} from '../messaging/delivery-store.ts';
import { accessCheck, actorOf, AuthenticationError, type Access, type Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { createApp } from './app.ts';
import { requireMessagingViewer } from './messaging.ts';
import { ProblemError, problemSchema } from './problem.ts';
import { defineRateLimit } from './route-metadata.ts';
import type { Admission, JobContext } from './request.ts';

function deliverySchemas() {
  return memoizedValue(deliverySchemas, () => {
    const strict = { additionalProperties: false } as const;
    const cursor = t.String({
      minLength: MESSAGING_DELIVERY_CURSOR_LENGTH,
      maxLength: MESSAGING_DELIVERY_CURSOR_LENGTH,
    });
    const id = t.String({ format: 'uuid' });
    const notifications = t.Object({ enabled: t.Boolean() }, strict);
    const problems = {
      400: problemSchema('invalid_request', 'invalid_cursor'),
      401: problemSchema('authentication_required', 'invalid_credentials'),
      403: problemSchema('account_suspended', 'forbidden', 'platform_closed'),
      503: problemSchema('deadline_exceeded', 'dependency_unavailable', 'overloaded', 'partition_unavailable'),
    };
    return { strict, cursor, id, notifications, problems };
  });
}

function detail(operation: string, mutation = false) {
  return {
    operationId: `messaging.${operation}`,
    'x-action': mutation ? 'account:update' : 'account:read',
    'x-exposure': 'gate:messaging',
    'x-private-response': true,
    'x-authority-resource-types': ['access.account'],
    'x-account-authority': 'self',
    ...(mutation ? { 'x-body-limit': 4096, 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
    security: [{ bearerAuth: [] }],
  };
}

type DeliveryRequest = {
  actor: Actor;
  admission: Admission;
  job: JobContext;
  request: Request;
  set: { headers: Record<string, unknown> };
};

type Dependencies = Readonly<{ pool: Pool; access: () => Access; tokens: KeyRing }>;

export function messagingDeliveryRoutes(app: ReturnType<typeof createApp>, { pool, access, tokens }: Dependencies) {
  const { strict, cursor, id, notifications, problems } = deliverySchemas();
  const { poll } = messagingDeliveryPollFor(pool);

  async function run<T>(
    context: DeliveryRequest,
    work: (client: PoolClient, accountId: string) => Promise<T>,
    mutation = false,
    refresh = false,
  ): Promise<T> {
    context.set.headers['cache-control'] = 'private, no-store';
    const { actor, admission, job, request } = context;
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    const { accountId } = actor;
    const route = routeOf(accountId);
    if (route === null) throw new ProblemError('forbidden');
    const accessContext = { pool, deadline: job.deadline, signal: request.signal };
    const action = mutation ? 'account:update' : 'account:read';
    const nativeAccess = access();
    const current = refresh
      ? await admission.verify(job, true, () => actorOf(nativeAccess, request, accessContext))
      : actor;
    if (current.kind !== 'account' || current.accountId !== accountId)
      throw new AuthenticationError(401, 'Bearer error="invalid_token"');
    if (!current.scopes.includes(action)) throw new ProblemError('forbidden');

    return admission.run('normal', job, async (permit) => {
      const allowed = await admission.prepare(
        job,
        () => accessCheck(nativeAccess, current, action, { route, id: accountId }, accessContext),
        permit,
      );
      const authorize = (client: PoolClient) => requireMessagingViewer(client, allowed, accountId);
      const options = { signal: request.signal };
      if (!mutation) {
        return withBoundedReadOnlyTransaction(
          pool,
          job.deadline,
          async (client) => {
            await authorize(client);
            return work(client, accountId);
          },
          options,
        );
      }
      return withBoundedCommandConnection(
        pool,
        job.deadline,
        async (client) => {
          await client.query('BEGIN');
          const locked = await lockMessagingAccounts(client, [accountId]);
          if (locked === 'unavailable') throw new ProblemError('dependency_unavailable');
          await authorize(client);
          if (locked !== 'allowed') throw new ProblemError('forbidden');
          const result = await work(client, accountId);
          await client.query('COMMIT');
          return result;
        },
        options,
      );
    });
  }

  return app
    .get(
      '/v1/messaging/changes',
      {
        query: t.Object(
          { after: t.Optional(cursor), wait: t.Optional(t.Union([t.Literal('true'), t.Literal('false')])) },
          strict,
        ),
        response: {
          200: t.Object(
            {
              cursor,
              changes: t.Array(
                t.Union([
                  t.Object(
                    { kind: t.Literal('message'), conversationId: id, messageId: id, notify: t.Boolean() },
                    strict,
                  ),
                  t.Object({ kind: t.Literal('read'), conversationId: id }, strict),
                  t.Object({ kind: t.Literal('conversations') }, strict),
                ]),
                { maxItems: MESSAGING_DELIVERY_PAGE_SIZE },
              ),
              hasMore: t.Boolean(),
              reset: t.Boolean(),
              notificationsEnabled: t.Boolean(),
            },
            strict,
          ),
          ...problems,
        },
        detail: detail('read_changes'),
      },
      async (context) => {
        const { actor, job, query, request } = context;
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        try {
          let refresh = false;
          return await poll({
            accountId: actor.accountId,
            ...(query.after === undefined ? {} : { after: query.after }),
            wait: query.wait === 'true',
            deadline: job.deadline,
            signal: request.signal,
            read() {
              const reauthenticate = refresh;
              refresh = true;
              return run(
                context,
                (client, accountId) => readMessagingDelivery(client, tokens, accountId, query.after),
                false,
                reauthenticate,
              );
            },
          });
        } catch (error) {
          if (error instanceof InvalidMessagingDeliveryCursor) throw new ProblemError('invalid_cursor');
          throwAccessUnavailable(error, job.deadline);
          throw error;
        }
      },
    )
    .put(
      '/v1/messaging/notificationPreference',
      {
        body: notifications,
        response: { 200: notifications, ...problems },
        detail: detail('set_notification_preference', true),
      },
      async (context) => {
        try {
          return await run(
            context,
            async (client, accountId) => ({
              enabled: await setMessagingDeliveryNotifications(client, accountId, context.body.enabled),
            }),
            true,
          );
        } catch (error) {
          throwAccessUnavailable(error, context.job.deadline);
          throw error;
        }
      },
    );
}
