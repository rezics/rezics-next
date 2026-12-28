import { memoizedValue } from '../memoized.ts';
import { withHeaders } from '@elysia/openapi';
import { GEO_RADIUS_LIMIT_METERS } from '@rezics/geo-contract';
import { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';
import { t } from 'elysia';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { strict } from './collection-schema-validation.ts';
import { MAX_GEO_SUBSCRIPTIONS } from './geo-subscription-store.ts';
import type { GeoSubscription, createGeoSubscriptionCommands } from './geo-subscriptions.ts';

const closed = { additionalProperties: false };
const id = t.String({ format: 'uuid' });
const revision = t.Integer({ minimum: 1, maximum: 2147483647 });
const state = t.Union([t.Literal('active'), t.Literal('paused')]);
const utc = t.String({ format: 'date-time' });
const params = t.Object({ subscriptionId: id }, closed);
function geoSubscriptionSchemas() {
  return memoizedValue(geoSubscriptionSchemas, () => {
    const condition = t.Union([
      t.Object({ kind: t.Literal('area'), areaSubjectId: id }, closed),
      t.Object(
        {
          kind: t.Literal('radius'),
          center: t.Tuple([t.Number({ minimum: -180, maximum: 180 }), t.Number({ minimum: -90, maximum: 90 })]),
          radiusMeters: t.Number({ minimum: 1, maximum: GEO_RADIUS_LIMIT_METERS }),
        },
        closed,
      ),
    ]);
    const details = t.Object(
      { id, revision, condition, state, createdAt: utc, updatedAt: utc, enrolledAt: t.Union([utc, t.Null()]) },
      closed,
    );
    const receipt = t.Object(
      { id, revision, state: t.Union([t.Literal('active'), t.Literal('paused'), t.Literal('deleted')]) },
      closed,
    );
    const headers = t.Object({ [IDEMPOTENCY_HEADER]: t.String() }, { additionalProperties: true });
    const responseHeaders = { [SESSION_HEADER]: t.String() };
    return { condition, details, receipt, headers, responseHeaders };
  });
}
function detail(operation: 'list' | 'read' | 'create' | 'update' | 'delete', write = false) {
  return {
    operationId: `geo_subscription.${operation}`,
    'x-action': write ? 'geo:subscribe' : 'geo:read',
    'x-exposure': 'gate:geo_read',
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(write
      ? {
          'x-authority-anchor': 'own-account' as const,
          'x-authority-resource-types': ['access.account'],
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        }
      : {}),
  };
}

function wire(row: GeoSubscription) {
  return {
    ...row,
    condition:
      row.condition.kind === 'area'
        ? row.condition
        : { ...row.condition, center: [...row.condition.center] as [number, number] },
  };
}

export function geoSubscriptionRoutes(
  app: ReturnType<typeof createApp>,
  subscriptions: () => ReturnType<typeof createGeoSubscriptionCommands>,
) {
  const { condition, details, receipt, headers, responseHeaders } = geoSubscriptionSchemas();
  const failures = {
    400: problemSchema('invalid_request', 'invalid_argument'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    422: problemSchema('idempotency_conflict', 'too_many_events'),
    500: problemSchema('internal_error'),
    503: problemSchema(
      'dependency_unavailable',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
    ),
  };
  return app
    .get(
      '/v1/geo/subscriptions',
      {
        response: {
          200: t.Object({ subscriptions: t.Array(details, { maxItems: MAX_GEO_SUBSCRIPTIONS }) }, closed),
          ...failures,
        },
        detail: detail('list'),
      },
      async ({ actor, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const rows = await admission.run('normal', job, () => subscriptions().list(actor, job.deadline));
        return { subscriptions: rows.map(wire) };
      },
    )
    .get(
      '/v1/geo/subscriptions/:subscriptionId',
      { params, response: { 200: details, ...failures }, detail: detail('read') },
      async ({ actor, params: { subscriptionId }, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const row = await admission.run('normal', job, () => subscriptions().read(actor, subscriptionId, job.deadline));
        if (!row) throw new ProblemError('not_found');
        return wire(row);
      },
    )
    .post(
      '/v1/geo/subscriptions',
      {
        headers,
        body: strict(t.Object({ condition, state: t.Optional(state) }, closed)),
        response: { 201: withHeaders(receipt, { ...responseHeaders, location: t.String() }), ...failures },
        detail: detail('create', true),
      },
      async ({ actor, body, headers: requestHeaders, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(requestHeaders[IDEMPOTENCY_HEADER]);
        const command = await admission.run('normal', job, () =>
          subscriptions().create(actor, body, key, job.deadline),
        );
        session.record(command);
        set.status = 201;
        set.headers.location = `/v1/geo/subscriptions/${command.value.id}`;
        return command.value;
      },
    )
    .patch(
      '/v1/geo/subscriptions/:subscriptionId',
      {
        params,
        headers,
        body: strict(
          t.Object({ expectedRevision: revision, condition: t.Optional(condition), state: t.Optional(state) }, closed),
        ),
        response: { 200: withHeaders(receipt, responseHeaders), ...failures },
        detail: detail('update', true),
      },
      async ({ actor, body, params: { subscriptionId }, headers: requestHeaders, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(requestHeaders[IDEMPOTENCY_HEADER]);
        const command = await admission.run('normal', job, () =>
          subscriptions().update(actor, { ...body, id: subscriptionId }, key, job.deadline),
        );
        session.record(command);
        return command.value;
      },
    )
    .delete(
      '/v1/geo/subscriptions/:subscriptionId',
      {
        params,
        headers,
        body: strict(t.Object({ expectedRevision: revision }, closed)),
        response: { 200: withHeaders(receipt, responseHeaders), ...failures },
        detail: detail('delete', true),
      },
      async ({ actor, body, params: { subscriptionId }, headers: requestHeaders, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(requestHeaders[IDEMPOTENCY_HEADER]);
        const command = await admission.run('normal', job, () =>
          subscriptions().remove(actor, { ...body, id: subscriptionId }, key, job.deadline),
        );
        session.record(command);
        return command.value;
      },
    );
}
