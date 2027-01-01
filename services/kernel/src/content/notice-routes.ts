import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { withHeaders } from '@elysia/openapi';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { AuthenticationError } from '../access/contract/authentication.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  acknowledgeNotice,
  assertCurrentInboxViewer,
  countUnreadNotices,
  DEFAULT_INBOX_SELECTION,
  InboxViewerUnavailableError,
  InvalidInboxCursorError,
  listNoticeInbox,
  markNoticesSeen,
  readNoticeInboxItem,
} from './notice-inbox.ts';
import type { GeoNoticeDisclosure } from './notices.ts';
import { AvatarSummarySchema, strictContentSchema } from './schemas.ts';
import {
  clearConversationNoticeMute,
  CONVERSATION_MUTE_PAGE_SIZE,
  conversationNoticeMute,
  listConversationNoticeMutes,
} from './conversation-mute.ts';

export type Dependencies = {
  inboxChanged?(accountId: string): void;
  pool: import('pg').Pool;
  access: Access;
  tokens: KeyRing;
  routeKey: Uint8Array;
  clock: () => Date;
  geoNoticeDisclosure?: GeoNoticeDisclosure;
};
const params = t.Object({ accountId: t.String() }, { additionalProperties: false });
const noticeParams = t.Object({ accountId: t.String(), noticeId: t.String() }, { additionalProperties: false });
const muteParams = t.Object({ accountId: t.String(), threadId: t.String() }, { additionalProperties: false });
const muteState = t.Object({ muted: t.Boolean() }, { additionalProperties: false });
const muteId = t.String({ format: 'uuid' });
const inboxKind = t.Optional(
  t.Union([
    t.Literal('reply'),
    t.Literal('mention'),
    t.Literal('thread_watch'),
    t.Literal('answer_change'),
    t.Literal('status_change'),
    t.Literal('discussion_view'),
    t.Literal('moderation_decision'),
  ]),
);
function mutePage() {
  return memoizedValue(mutePage, () =>
    t.Object(
      {
        viewer: t.Object({ accountId: t.String() }, { additionalProperties: false }),
        items: t.Array(
          t.Object(
            {
              id: muteId,
              target: t.Union([
                t.Object(
                  {
                    state: t.Literal('available'),
                    threadId: t.String(),
                    title: t.Union([t.String({ maxLength: 512 }), t.Null()]),
                  },
                  { additionalProperties: false },
                ),
                t.Object({ state: t.Literal('withheld') }, { additionalProperties: false }),
              ]),
            },
            { additionalProperties: false },
          ),
          { maxItems: CONVERSATION_MUTE_PAGE_SIZE },
        ),
        next: t.Union([t.String(), t.Null()]),
      },
      { additionalProperties: false },
    ),
  );
}
function failures() {
  return memoizedValue(failures, () => ({
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    404: problemSchema('not_found'),
    500: problemSchema('internal_error'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'dependency_unavailable',
    ),
  }));
}
function sessionHeader() {
  return memoizedValue(sessionHeader, () => ({ [SESSION_HEADER]: t.String() }));
}
function item() {
  return memoizedValue(item, () =>
    t.Object({
      id: t.String(),
      kind: t.Union([
        t.Literal('reply'),
        t.Literal('mention'),
        t.Literal('thread_watch'),
        t.Literal('publication_activity'),
        t.Literal('answer_change'),
        t.Literal('status_change'),
        t.Literal('discussion_view'),
        t.Literal('geo_subscription'),
        t.Literal('moderation_decision'),
      ]),
      createdAt: t.String(),
      actorId: t.Union([t.String(), t.Null()]),
      threadId: t.Union([t.String(), t.Null()]),
      postId: t.Union([t.String(), t.Null()]),
      decisionId: t.Union([t.String(), t.Null()]),
      reportId: t.Union([t.String(), t.Null()]),
      actor: t.Union([
        t.Object(
          {
            state: t.Literal('available'),
            accountId: t.String(),
            displayName: t.String(),
            handle: t.Union([t.String(), t.Null()]),
            avatar: AvatarSummarySchema,
            avatarUrl: t.Null(),
            automated: t.Boolean(),
          },
          { additionalProperties: false },
        ),
        t.Object(
          {
            state: t.Literal('withheld'),
            displayName: t.Literal('Former or unavailable account'),
            handle: t.Null(),
            avatar: t.Null(),
            avatarUrl: t.Null(),
          },
          { additionalProperties: false },
        ),
        t.Object(
          {
            state: t.Literal('system'),
            displayName: t.Union([t.Literal('Moderation team'), t.Literal('Geographic subscriptions')]),
            handle: t.Null(),
            avatar: t.Null(),
            avatarUrl: t.Null(),
          },
          { additionalProperties: false },
        ),
      ]),
      target: t.Object(
        {
          state: t.Union([t.Literal('available'), t.Literal('withheld')]),
          threadId: t.Union([t.String(), t.Null()]),
          postId: t.Union([t.String(), t.Null()]),
          publishedByDelegate: t.Optional(t.Literal(true)),
          place: t.Optional(
            t.Union([
              t.Object({ kind: t.Literal('global') }, { additionalProperties: false }),
              t.Object(
                {
                  kind: t.Literal('realm'),
                  id: t.String(),
                  title: t.String(),
                  address: t.Union([t.String(), t.Null()]),
                },
                { additionalProperties: false },
              ),
            ]),
          ),
          boardId: t.Union([t.String(), t.Null()]),
          threadTitle: t.Union([t.String(), t.Null()]),
          boardTitle: t.Union([t.String(), t.Null()]),
          subjectId: t.Optional(t.String()),
          status: t.Optional(t.String({ minLength: 1, maxLength: 80 })),
        },
        { additionalProperties: false },
      ),
      summary: t.String(),
      actions: t.Object(
        {
          open: t.Union([
            t.Object({ kind: t.Literal('thread'), threadId: t.String() }, { additionalProperties: false }),
            t.Object({ kind: t.Literal('subject'), subjectId: t.String() }, { additionalProperties: false }),
            t.Object(
              { kind: t.Literal('thread_post'), threadId: t.String(), postId: t.String(), revisionId: t.Optional(t.String()) },
              { additionalProperties: false },
            ),
            t.Object(
              { kind: t.Literal('moderation_decision'), decisionId: t.String() },
              { additionalProperties: false },
            ),
            t.Object({ kind: t.Literal('report_outcome'), reportId: t.String() }, { additionalProperties: false }),
            t.Null(),
          ]),
          markSeen: t.Object({ method: t.Literal('POST'), path: t.String() }, { additionalProperties: false }),
        },
        { additionalProperties: false },
      ),
      unread: t.Boolean(),
    }),
  );
}
function noticeDetail() {
  return memoizedValue(noticeDetail, () =>
    t.Object(
      {
        viewer: t.Object({ state: t.Literal('current') }, { additionalProperties: false }),
        notice: item(),
      },
      { additionalProperties: false },
    ),
  );
}
const countResponse = t.Object(
  {
    count: t.Integer({ minimum: 0, maximum: 100 }),
    capped: t.Boolean(),
    basis: t.Union([t.Literal('current-visible-unread'), t.Literal('current-visible-lower-bound')]),
    witness: t.Object({ kind: t.Literal('current-disclosure'), at: t.String({ format: 'date-time' }) }),
  },
  { additionalProperties: false },
);
function seenBody() {
  return memoizedValue(seenBody, () =>
    strictContentSchema(t.Object({ through: t.String() }, { additionalProperties: false })),
  );
}
function headers() {
  return memoizedValue(headers, () => t.Object({ [IDEMPOTENCY_HEADER]: t.String() }, { additionalProperties: true }));
}
function listFailures() {
  return memoizedValue(listFailures, () => ({
    ...failures(),
    400: problemSchema('invalid_request', 'invalid_cursor'),
  }));
}

function requireViewer(actor: Actor, accountId: string): asserts actor is AccountActor {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (actor.accountId !== accountId) throw new ProblemError('not_found');
  if (routeOf(accountId) === null) throw new ProblemError('not_found');
}

/** Mounts the account-private notification API on the content kernel. */
export function noticeRoutes(app: ReturnType<typeof createApp>, dependencies: Dependencies) {
  return app
    .get(
      '/v1/accounts/:accountId/notification-mutes',
      {
        params,
        query: t.Object(
          {
            limit: t.Optional(t.Numeric({ minimum: 1, maximum: CONVERSATION_MUTE_PAGE_SIZE, multipleOf: 1 })),
            cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
          },
          { additionalProperties: false },
        ),
        response: { 200: mutePage(), ...listFailures() },
        detail: {
          operationId: 'notifications.list_conversation_mutes',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { accountId }, query, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        requireViewer(actor, accountId);
        const { limit = CONVERSATION_MUTE_PAGE_SIZE, cursor } = query;
        return admission.run('normal', job, () =>
          listConversationNoticeMutes(dependencies, actor, job.deadline, {
            limit,
            ...(cursor === undefined ? {} : { cursor }),
          }),
        );
      },
    )
    .post(
      customMethod('/v1/accounts/:accountId/notification-mutes', 'clear'),
      {
        params,
        body: strictContentSchema(t.Object({ muteId }, { additionalProperties: false })),
        response: { 204: t.Void(), ...failures() },
        detail: {
          operationId: 'notifications.clear_conversation_mute',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { accountId }, body, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        requireViewer(actor, accountId);
        await admission.run('normal', job, () =>
          clearConversationNoticeMute(dependencies, actor, body.muteId, job.deadline),
        );
        set.status = 204;
      },
    )
    .get(
      '/v1/accounts/:accountId/notification-mutes/:threadId',
      {
        params: muteParams,
        response: { 200: muteState, ...failures() },
        detail: {
          operationId: 'notifications.read_conversation_mute',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { accountId, threadId }, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        requireViewer(actor, accountId);
        return admission.run('normal', job, () => conversationNoticeMute(dependencies, actor, threadId, job.deadline));
      },
    )
    .put(
      '/v1/accounts/:accountId/notification-mutes/:threadId',
      {
        params: muteParams,
        body: strictContentSchema(muteState),
        response: { 200: muteState, ...failures() },
        detail: {
          operationId: 'notifications.set_conversation_mute',
          'x-exposure': 'public',
          'x-action': 'account:update',
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { accountId, threadId }, body, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        requireViewer(actor, accountId);
        return admission.run('normal', job, () =>
          conversationNoticeMute(dependencies, actor, threadId, job.deadline, body.muted),
        );
      },
    )
    .get(
      '/v1/accounts/:accountId/notifications',
      {
        params,
        query: t.Object(
          {
            limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, multipleOf: 1 })),
            cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
            selection: t.Optional(t.Union([t.Literal('all'), t.Literal('unread')])),
            kind: inboxKind,
          },
          { additionalProperties: false },
        ),
        response: {
          200: withHeaders(
            t.Object(
              {
                items: t.Array(item()),
                next: t.Union([t.String(), t.Null()]),
                viewer: t.Object({ accountId: t.String() }, { additionalProperties: false }),
                selection: t.Union([t.Literal('all'), t.Literal('unread')]),
                kind: inboxKind,
                actions: t.Object(
                  {
                    markSeen: t.Union([
                      t.Object(
                        {
                          method: t.Literal('POST'),
                          path: t.String(),
                          through: t.String(),
                        },
                        { additionalProperties: false },
                      ),
                      t.Null(),
                    ]),
                  },
                  { additionalProperties: false },
                ),
              },
              { additionalProperties: false },
            ),
            sessionHeader(),
          ),
          ...listFailures(),
        },
        detail: {
          operationId: 'notifications.list',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { accountId }, query, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        requireViewer(actor, accountId);
        try {
          return await admission.run('normal', job, () =>
            listNoticeInbox(
              {
                pool: dependencies.pool,
                tokens: dependencies.tokens,
                access: dependencies.access,
                routeKey: dependencies.routeKey,
                actor,
                deadline: job.deadline,
                now: dependencies.clock,
                ...(dependencies.geoNoticeDisclosure ? { geoNoticeDisclosure: dependencies.geoNoticeDisclosure } : {}),
              },
              accountId,
              {
                limit: query.limit ?? 20,
                selection: query.selection ?? DEFAULT_INBOX_SELECTION,
                ...(query.kind === undefined ? {} : { kind: query.kind }),
                ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
              },
            ),
          );
        } catch (error) {
          if (error instanceof InvalidInboxCursorError) throw new ProblemError('invalid_cursor');
          if (error instanceof InboxViewerUnavailableError) throw new ProblemError('not_found');
          throw error;
        }
      },
    )
    .get(
      '/v1/accounts/:accountId/notifications/:noticeId',
      {
        params: noticeParams,
        response: { 200: withHeaders(noticeDetail(), sessionHeader()), ...failures() },
        detail: {
          operationId: 'notifications.read_notice',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { accountId, noticeId }, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        requireViewer(actor, accountId);
        try {
          return await admission.run('normal', job, () =>
            readNoticeInboxItem(
              {
                pool: dependencies.pool,
                tokens: dependencies.tokens,
                access: dependencies.access,
                routeKey: dependencies.routeKey,
                actor,
                deadline: job.deadline,
                now: dependencies.clock,
                ...(dependencies.geoNoticeDisclosure ? { geoNoticeDisclosure: dependencies.geoNoticeDisclosure } : {}),
              },
              accountId,
              noticeId,
            ),
          );
        } catch (error) {
          if (error instanceof RangeError || error instanceof InboxViewerUnavailableError)
            throw new ProblemError('not_found');
          throw error;
        }
      },
    )
    .get(
      '/v1/accounts/:accountId/notifications/count',
      {
        params,
        response: { 200: withHeaders(countResponse, sessionHeader()), ...failures() },
        detail: {
          operationId: 'notifications.count',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { accountId }, actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        requireViewer(actor, accountId);
        try {
          return await admission.run('normal', job, () =>
            countUnreadNotices(
              {
                pool: dependencies.pool,
                tokens: dependencies.tokens,
                access: dependencies.access,
                routeKey: dependencies.routeKey,
                actor,
                deadline: job.deadline,
                now: dependencies.clock,
                ...(dependencies.geoNoticeDisclosure ? { geoNoticeDisclosure: dependencies.geoNoticeDisclosure } : {}),
              },
              accountId,
            ),
          );
        } catch (error) {
          if (error instanceof InboxViewerUnavailableError) throw new ProblemError('not_found');
          throw error;
        }
      },
    )
    .post(
      customMethod('/v1/accounts/:accountId/notifications', 'markSeen'),
      {
        params,
        headers: headers(),
        body: seenBody(),
        response: {
          204: withHeaders(t.Void(), sessionHeader()),
          ...failures(),
          403: problemSchema('forbidden'),
          422: problemSchema('idempotency_conflict', 'too_many_events'),
        },
        detail: {
          operationId: 'notifications.mark_seen',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { accountId }, body, headers: requestHeaders, actor, admission, job, set }) => {
        requireViewer(actor, accountId);
        const idempotencyKey = idempotencyKeyOf(requestHeaders[IDEMPOTENCY_HEADER]);
        try {
          await admission.run('normal', job, async () => {
            await assertCurrentInboxViewer(
              {
                pool: dependencies.pool,
                access: dependencies.access,
                tokens: dependencies.tokens,
                routeKey: dependencies.routeKey,
                actor,
                deadline: job.deadline,
                now: dependencies.clock,
              },
              accountId,
            );
            await markNoticesSeen(dependencies.pool, accountId, body.through, {
              idempotencyKey,
              deadline: job.deadline,
              at: dependencies.clock(),
            });
            dependencies.inboxChanged?.(accountId);
          });
        } catch (error) {
          if (error instanceof RangeError) throw new ProblemError('not_found');
          if (error instanceof InboxViewerUnavailableError) throw new ProblemError('not_found');
          throw error;
        }
        set.status = 204;
      },
    )
    .post(
      customMethod('/v1/accounts/:accountId/notifications/:noticeId', 'markSeen'),
      {
        params: noticeParams,
        headers: headers(),
        response: {
          204: withHeaders(t.Void(), sessionHeader()),
          ...failures(),
          403: problemSchema('forbidden'),
          422: problemSchema('idempotency_conflict', 'too_many_events'),
        },
        detail: {
          operationId: 'notifications.mark_one_seen',
          'x-exposure': 'public',
          'x-action': 'account:read',
          security: [{ bearerAuth: [] }],
        },
      },
      async ({ params: { accountId, noticeId }, headers: requestHeaders, actor, admission, job, set }) => {
        requireViewer(actor, accountId);
        const idempotencyKey = idempotencyKeyOf(requestHeaders[IDEMPOTENCY_HEADER]);
        try {
          await admission.run('normal', job, async () => {
            await assertCurrentInboxViewer(
              {
                pool: dependencies.pool,
                access: dependencies.access,
                tokens: dependencies.tokens,
                routeKey: dependencies.routeKey,
                actor,
                deadline: job.deadline,
                now: dependencies.clock,
              },
              accountId,
            );
            await acknowledgeNotice(dependencies.pool, accountId, noticeId, {
              idempotencyKey,
              deadline: job.deadline,
              at: dependencies.clock(),
            });
            dependencies.inboxChanged?.(accountId);
          });
        } catch (error) {
          if (error instanceof RangeError) throw new ProblemError('not_found');
          if (error instanceof InboxViewerUnavailableError) throw new ProblemError('not_found');
          throw error;
        }
        set.status = 204;
      },
    );
}
