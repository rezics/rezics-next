import { withHeaders } from '@elysia/openapi';
import { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';
import { t } from 'elysia';
import { collectionTargetSchema, resourceSummarySchema, resourceTargetSchema } from '../resource/schemas.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { FAVORITE_GROUP, FAVORITE_LIST, FAVORITE_MANAGE, type FavoriteDependencies } from './favorite-authority.ts';
import {
  changeFavorite,
  FAVORITES_PATH,
  FAVORITE_NOTE_LIMIT,
  FAVORITE_PAGE_LIMIT,
  FAVORITE_POST_STATE_LIMIT,
  listFavorites,
  listFavoriteRecords,
  listPublicFavoriteRecords,
  readFavoriteStates,
} from './favorites.ts';
import { strictContentSchema } from './schemas.ts';

function detail(operationId: string, write = false, body = false) {
  return {
    operationId,
    'x-exposure': `gate:${FAVORITE_GROUP}`,
    'x-action': write ? FAVORITE_MANAGE : FAVORITE_LIST,
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(body ? { 'x-body-limit': 16 * 1024 } : {}),
    ...(write ? { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
  };
}

export function favoriteRoutes(app: ReturnType<typeof createApp>, deps: FavoriteDependencies) {
  const closed = { additionalProperties: false };
  const id = t.String({ format: 'uuid' });
  const params = t.Object({ id }, closed);
  const idResult = t.Object({ id }, closed);
  const cursor = t.String({ minLength: 1, maxLength: 4096 });
  const date = t.String({ format: 'date-time' });
  const note = t.Union([t.String({ maxLength: FAVORITE_NOTE_LIMIT }), t.Null()]);
  const audience = t.Union([t.Literal('public'), t.Literal('private')]);
  const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() });
  const sessionHeaders = { [SESSION_HEADER]: t.String() };
  const readFailures = {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    500: problemSchema('internal_error'),
    503: problemSchema(
      'overloaded',
      'dependency_unavailable',
      'deadline_exceeded',
      'transaction_retry_exhausted',
      'partition_unavailable',
    ),
  };
  const writeFailures = {
    ...readFailures,
    410: problemSchema('command_result_erased'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict', 'too_many_events'),
  };
  const resource = collectionTargetSchema();
  const summary = resourceSummarySchema();
  const target = t.Object({ target: resource }, closed);
  const nullableSummary = t.Union([summary, t.Null()]);
  const publicRecords = t.Object(
    {
      entries: t.Array(
        t.Object(
          { target: resourceTargetSchema({ title: t.Union([t.String(), t.Null()]), threadId: t.Optional(id) }) },
          closed,
        ),
        {
          maxItems: FAVORITE_PAGE_LIMIT,
        },
      ),
      next: t.Union([cursor, t.Null()]),
    },
    closed,
  );
  const records = t.Object(
    {
      entries: t.Array(t.Object({ id, audience, savedAt: date, target: nullableSummary }, closed), {
        maxItems: FAVORITE_PAGE_LIMIT,
      }),
      next: t.Union([cursor, t.Null()]),
    },
    closed,
  );
  const entry = t.Object(
    {
      id,
      audience,
      note,
      addedAt: date,
      updatedAt: date,
      target: t.Union([resource, t.Null()]),
      subjectId: t.Union([id, t.Null()]),
      resource: nullableSummary,
    },
    closed,
  );
  const page = t.Object(
    {
      collectionId: id,
      entries: t.Array(entry, { maxItems: FAVORITE_PAGE_LIMIT }),
      nextCursor: t.Union([cursor, t.Null()]),
    },
    closed,
  );
  const states = t.Object(
    {
      available: t.Boolean(),
      favorite: t.Union([t.Object({ id, audience }, closed), t.Null()]),
      posts: t.Array(t.Object({ postId: id, favoriteId: id, audience }, closed), {
        maxItems: FAVORITE_POST_STATE_LIMIT,
      }),
    },
    closed,
  );
  return app
    .get(
      FAVORITES_PATH,
      {
        query: t.Object(
          {
            favoriteId: t.Optional(id),
            sort: t.Optional(t.Union([t.Literal('manual'), t.Literal('newest'), t.Literal('oldest')])),
            limit: t.Optional(t.Numeric({ minimum: 1, maximum: FAVORITE_PAGE_LIMIT, multipleOf: 1 })),
            cursor: t.Optional(cursor),
          },
          closed,
        ),
        response: { 200: page, ...readFailures },
        detail: detail('content_favorite.list'),
      },
      ({ actor, admission, job, query, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => listFavorites(deps, actor, query, job.deadline));
      },
    )
    .get(
      `${FAVORITES_PATH}/records`,
      {
        query: t.Object({ audience: t.Optional(audience), cursor: t.Optional(cursor) }, closed),
        response: { 200: records, ...readFailures },
        detail: detail('content_favorite.records'),
      },
      ({ actor, query, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => listFavoriteRecords(deps, actor, query, job.deadline));
      },
    )
    .get(
      '/v1/publicFavoriteRecords',
      {
        query: t.Object({ accountId: id, cursor: t.Optional(cursor) }, closed),
        response: { 200: publicRecords, ...readFailures },
        detail: {
          operationId: 'account.public_favorites',
          'x-exposure': 'public',
          'x-action': 'account:read_public_identity',
          'x-private-response': true,
          security: [{ bearerAuth: [] }, {}],
        },
      },
      ({ actor, query, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          listPublicFavoriteRecords(deps, actor, query, job.deadline, query.accountId),
        );
      },
    )
    .get(
      `${FAVORITES_PATH}/states`,
      {
        query: resourceTargetSchema({
          postIds: t.Optional(t.String({ minLength: 36, maxLength: FAVORITE_POST_STATE_LIMIT * 37 - 1 })),
        }),
        response: { 200: states, ...readFailures },
        detail: detail('content_favorite.states'),
      },
      ({ actor, admission, job, query, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () => readFavoriteStates(deps, actor, query, job.deadline));
      },
    )
    .put(
      `${FAVORITES_PATH}/target`,
      {
        headers,
        body: strictContentSchema(target),
        response: { 200: withHeaders(idResult, sessionHeaders), ...writeFailures },
        detail: detail('content_favorite.save', true, true),
      },
      async ({ actor, admission, job, body, headers, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await admission.run('normal', job, () =>
          changeFavorite(
            deps,
            actor,
            {
              kind: 'save',
              target: body.target,
            },
            { idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]), deadline: job.deadline },
          ),
        );
        session.record(result);
        return result.value;
      },
    )
    .patch(
      `${FAVORITES_PATH}/:id`,
      {
        params,
        headers,
        body: strictContentSchema(
          t.Union([
            t.Object({ audience }, closed),
            t.Object({ note, expectedNote: note, moveToFirst: t.Optional(t.Literal(true)) }, closed),
            t.Object({ moveToFirst: t.Literal(true) }, closed),
          ]),
        ),
        response: { 200: withHeaders(idResult, sessionHeaders), 409: problemSchema('conflict'), ...writeFailures },
        detail: detail('content_favorite.update', true, true),
      },
      async ({ actor, admission, job, body, params, headers, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        // Fix the receipt input order independently of how the caller serialized the object.
        const changes =
          'audience' in body
            ? { audience: body.audience }
            : 'note' in body
              ? {
                  note: body.note,
                  expectedNote: body.expectedNote,
                  ...(body.moveToFirst ? { moveToFirst: true as const } : {}),
                }
              : { moveToFirst: true as const };
        const result = await admission.run('normal', job, () =>
          changeFavorite(
            deps,
            actor,
            { kind: 'update', id: params.id, changes },
            { idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]), deadline: job.deadline },
          ),
        );
        session.record(result);
        return result.value;
      },
    )
    .post(
      `${FAVORITES_PATH}/:id/remove`,
      {
        params,
        headers,
        body: strictContentSchema(t.Object({ expectedNote: note }, closed)),
        response: {
          200: withHeaders(t.Object({}, closed), sessionHeaders),
          409: problemSchema('conflict'),
          ...writeFailures,
        },
        detail: detail('content_favorite.remove', true, true),
      },
      async ({ actor, admission, job, params, headers, body, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const result = await admission.run('normal', job, () =>
          changeFavorite(
            deps,
            actor,
            { kind: 'remove', id: params.id, expectedNote: body.expectedNote },
            { idempotencyKey: idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]), deadline: job.deadline },
          ),
        );
        session.record(result);
        return result.value;
      },
    );
}
