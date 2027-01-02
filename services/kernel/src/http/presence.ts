import { t } from 'elysia';
import {
  PlayInvitationSchema,
  PlayInvitationViewSchema,
  PresenceClientSchema,
  PresenceHeartbeatSchema,
  PresencePreferenceStateSchema,
  PresenceSnapshotSchema,
  PresenceSubscriptionSchema,
  type PresenceHeartbeat,
  type PresenceSubscription,
} from '@rezics/operations/presence';
import { readExplicitExposureGrant } from '../access/gates/catalogue.ts';
import { throwAccessUnavailable, requireAccessDeadline } from '../access/unavailable.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { MESSAGING_GATE } from '../messaging/contract.ts';
import { playInvitation } from '../presence/play.ts';
import { playPair, createPresenceAuthority } from '../presence/authority.ts';
import type { PresenceReader } from '../presence/ports.ts';
import { leasesFor, readPresence, validSelection } from '../presence/service.ts';
import { presenceStreams } from '../presence/stream.ts';
import type { PresenceStore } from '../presence/store.ts';
import { accessCheck, actorOf, AuthenticationError, type Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { createApp } from './app.ts';
import { ProblemError, problemSchema } from './problem.ts';
import { defineRateLimit } from './route-metadata.ts';
import type { Admission, JobContext } from './request.ts';

type Context = {
  actor: Actor;
  request: Request;
  job: JobContext;
  admission: Admission;
  set: { headers: Record<string, unknown> };
};
type Dependencies = Parameters<typeof createPresenceAuthority>[0];

function detail(verb: string, update = false, transient = true) {
  return {
    operationId: 'presence.' + verb,
    'x-action': update ? 'account:update' : 'account:read',
    'x-exposure': 'public',
    'x-private-response': true,
    'x-authority-resource-types': ['access.account'],
    'x-account-authority': 'self',
    ...(transient || update
      ? {
          'x-body-limit': 12288,
          'x-rate-limit': defineRateLimit({ family: transient ? 'presence' : 'write', units: 1 }),
        }
      : {}),
    security: [{ bearerAuth: [] }],
  };
}

export function presenceRoutes(
  app: ReturnType<typeof createApp>,
  dependencies: Dependencies,
  store: PresenceStore | undefined,
) {
  const auth = createPresenceAuthority(dependencies);
  const streams = store && presenceStreams(store);
  const problems = {
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'account_suspended', 'platform_closed'),
    409: problemSchema('conflict'),
    413: problemSchema('content_too_large'),
    429: problemSchema('rate_limited'),
    503: problemSchema(
      'dependency_unavailable',
      'deadline_exceeded',
      'overloaded',
      'partition_unavailable',
      'rate_limit_unavailable',
    ),
  };
  const applied = t.Object({ ok: t.Literal(true) }, { additionalProperties: false });
  const { pool } = dependencies;
  async function run<T>(
    ctx: Context,
    update: boolean,
    work: (reader: PresenceReader, messaging: boolean) => Promise<T>,
    options: { stream?: boolean; refresh?: boolean } = {},
  ) {
    const { actor, admission, request } = ctx;
    if (!options.refresh) ctx.set.headers['cache-control'] = 'private, no-store';
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    const route = routeOf(actor.accountId);
    if (route === null) throw new ProblemError('forbidden');
    const { signal } = request;
    const job = options.refresh ? { deadline: Date.now() + 3000, signal } : ctx.job;
    const { deadline } = job;
    const action = update ? 'account:update' : 'account:read';
    const context = { pool, deadline, signal };
    try {
      const current = options.refresh
        ? await admission.verify(job, true, () => actorOf(dependencies.access, request, context))
        : actor;
      if (
        current.kind !== 'account' ||
        current.accountId !== actor.accountId ||
        current.authnEpoch !== actor.authnEpoch
      )
        throw new AuthenticationError(401, 'Bearer');
      if (current.requestedBy !== null || !current.scopes.includes(action)) throw new ProblemError('forbidden');
      return await admission.run('normal', job, async (permit) => {
        const allowed = await admission.prepare(
          job,
          () => accessCheck(dependencies.access, current, action, { route, id: current.accountId }, context),
          permit,
        );
        const messaging = await withBoundedReadOnlyTransaction(
          pool,
          deadline,
          async (client) => {
            if (!(await allowed(client))) throw new ProblemError('forbidden');
            return (
              options.stream === true && (await readExplicitExposureGrant(client, MESSAGING_GATE, current.accountId))
            );
          },
          { signal },
        );
        const result = await work({ actor: current, deadline, signal }, messaging);
        if (!update) requireAccessDeadline(deadline);
        return result;
      });
    } catch (error) {
      if (error instanceof ProblemError || error instanceof AuthenticationError) throw error;
      throwAccessUnavailable(error, deadline);
      throw new ProblemError('dependency_unavailable');
    }
  }

  function heartbeat(ctx: Context, input: PresenceHeartbeat) {
    if (!store) throw new ProblemError('dependency_unavailable');
    if (new Set(input.activities.map((a) => a.kind)).size !== input.activities.length)
      throw new ProblemError('invalid_request');
    return run(ctx, true, async (reader) => {
      const { version, value } = await auth.preferences(reader);
      const access = !value.invisible && input.activities.length ? await auth.publish(reader, input.activities) : [];
      const leases = leasesFor(reader.actor.accountId, input, access, value);
      reader.signal.throwIfAborted();
      requireAccessDeadline(reader.deadline);
      await store.replace({
        accountId: reader.actor.accountId,
        clientId: input.clientId,
        sequence: input.sequence,
        version,
        leases,
      });
      return { ok: true as const };
    });
  }

  function read(ctx: Context, { topics }: PresenceSubscription, stream = false, refresh = false) {
    if (!store) throw new ProblemError('dependency_unavailable');
    if (!validSelection(topics)) throw new ProblemError('invalid_request');
    return run(
      ctx,
      false,
      async (reader, messaging) => ({
        ...(await readPresence(store, auth, reader, topics)),
        messaging,
      }),
      { stream, refresh },
    );
  }

  return app
    .post(
      '/v1/presence/invitation',
      {
        detail: { ...detail('invitation', true), 'x-exposure': 'gate:messaging' },
        body: PlayInvitationSchema,
        response: { 200: PlayInvitationViewSchema, ...problems },
      },
      (ctx) =>
        run(ctx, true, async (reader) => {
          if (!store?.invitation) throw new ProblemError('dependency_unavailable');
          return playInvitation(store.invitation, ctx.body, async () => {
            const pair = await playPair(dependencies, reader, ctx.body);
            reader.signal.throwIfAborted();
            requireAccessDeadline(reader.deadline);
            return pair;
          });
        }),
    )
    .get(
      '/v1/presence/preferences',
      {
        detail: detail('read_preferences', false, false),
        response: { 200: PresencePreferenceStateSchema, ...problems },
      },
      (ctx) => run(ctx, false, (reader) => auth.preferences(reader)),
    )
    .put(
      '/v1/presence/preferences',
      {
        detail: detail('set_preferences', true, false),
        body: PresencePreferenceStateSchema,
        response: { 200: PresencePreferenceStateSchema, ...problems },
      },
      (ctx) =>
        run(ctx, true, async (reader) => {
          const result = await auth.save(reader, ctx.body.version, ctx.body.value);
          const accountId = reader.actor.accountId;
          // Redis cannot change a committed privacy decision. All named reads recheck it in Access.
          if (store) {
            await store.revoke(accountId, result.version).catch(() => {});
            void store.publish(['privacy:' + accountId]).catch(() => {});
          }
          return result;
        }),
    )
    .post(
      '/v1/presence/heartbeat',
      {
        detail: detail('heartbeat', true),
        body: PresenceHeartbeatSchema,
        response: { 200: applied, ...problems },
      },
      (ctx) => heartbeat(ctx, ctx.body),
    )
    .post(
      '/v1/presence/leave',
      {
        detail: detail('leave', true),
        body: PresenceClientSchema,
        response: { 200: applied, ...problems },
      },
      (ctx) => heartbeat(ctx, { ...ctx.body, activities: [] }),
    )
    .post(
      '/v1/presence/snapshot',
      {
        detail: detail('snapshot'),
        body: PresenceSubscriptionSchema,
        response: { 200: PresenceSnapshotSchema, ...problems },
      },
      async (ctx) => (await read(ctx, ctx.body)).snapshot,
    )
    .post(
      '/v1/presence/stream',
      {
        detail: {
          ...detail('stream'),
          description:
            'Authenticated SSE snapshots and private invalidations. A fresh subscription starts with a complete snapshot.',
          responses: {
            200: {
              description:
                'SSE data frames contain a snapshot with aligned views, or a message, inbox, privacy or ready hint.',
              content: { 'text/event-stream': { schema: { type: 'string' as const } } },
            },
          },
        },
        body: PresenceSubscriptionSchema,
        response: { 200: t.String({ contentMediaType: 'text/event-stream' }), ...problems },
      },
      async (ctx) => {
        if (!streams) throw new ProblemError('dependency_unavailable');
        if (ctx.actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        // Proof-bound callers open a fresh signed snapshot on each request.
        if (ctx.request.headers.has('dpop')) throw new ProblemError('invalid_request');
        const initial = await read(ctx, ctx.body, true);
        const response = streams.open(ctx.actor.accountId, ctx.request.signal, initial, () =>
          read(ctx, ctx.body, true, true),
        );
        if (!response) throw new ProblemError('overloaded');
        return response;
      },
    );
}
