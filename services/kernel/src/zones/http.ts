import { memoizedValue } from '../memoized.ts';
import { bindKernelDispatch } from '../telemetry.ts';
import { t } from 'elysia';
import { withHeaders } from '@elysia/openapi';
import type { Pool } from 'pg';
import type { Static, TSchema } from 'typebox';
import { Compile } from 'typebox/compile';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import type { Access } from '../request/access.ts';
import { geoClusterPageSchema } from '../geo/http-schema.ts';
import { problemSchema } from '../http/problem.ts';
import { actionForRequest, IDEMPOTENCY_HEADER, idempotencyKeyOf } from '../http/request.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { SearchService } from '../search/service-scope.ts';
import { createZoneCollectionAdapter } from '../library/zone-collection-adapter.ts';
import {
  ZoneCollectionListResponseSchema,
  ZoneCreateInputSchema,
  ZoneDuplicateInputSchema,
  ZoneConfigureInputSchema,
  ZonePublishInputSchema,
  ZoneTakedownInputSchema,
  ZoneHoldInputSchema,
  ZonePurgeInputSchema,
  ZoneHoldResponseSchema,
  ZonePurgeResponseSchema,
  ZoneResponseSchema,
  ZoneMetadataResponseSchema,
  ZoneConfigurationResponseSchema,
  ZoneListSchema,
  ZoneDirectorySchema,
  ZonePrimaryLanguageSchema,
  ZonePageRequestSchema,
  ZonePageResponseSchema,
  ZoneSubjectListResponseSchema,
} from './contract.ts';
import {
  ZonePageQuerySchema,
  ZonePageReadProgressSchema,
  ZoneSubjectListQuerySchema,
  ZoneSubjectListProgressSchema,
} from './page-continuation.ts';
import { readStaticZonePage, readZoneSubjects } from './page-runtime.ts';
import type { ZoneBookContentPort } from './book-content-port.ts';
import { bindZonePresentationMedia, type ZonePresentationMediaPort } from './adapters/presentation-media.ts';
import { createZoneResourceAccess } from './adapters/index.ts';
import {
  bindZoneResourceAccess,
  bindZoneResourceApplication,
  createZoneResourceApplication,
  tryZoneResourceAccess,
  tryZoneResourceApplication,
  type ZoneResourceApplication,
} from './resource-application.ts';
import { bindZoneCollectionPort, peekZoneCollectionPort } from './collection-port.ts';
import { readZoneCollections } from './mounted-collections.ts';
import type { ZoneAccountActor, ZoneActor } from './resource-access-port.ts';
import { readZoneDirectory, ZONE_DIRECTORY_PATH } from './directory.ts';

const closed = { additionalProperties: false } as const;
const params = t.Object({ id: t.String() }, closed);
function headers() {
  return memoizedValue(headers, () => t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }));
}
function conditionalHeaders() {
  return memoizedValue(conditionalHeaders, () =>
    t.Object({ ...headers().properties, 'if-match': t.Optional(t.String()) }),
  );
}
/** Keep the contract's intersected safe strings intact: Elysia's object coercion otherwise turns them
 * into empty objects. Validate original JSON and responses through the native Standard Schema port. */
function zoneSchema<S extends TSchema>(schema: S) {
  const validator = Compile(schema);
  return {
    '~standard': {
      version: 1 as const,
      vendor: 'typebox',
      types: undefined as { input: Static<S>; output: Static<S> } | undefined,
      validate(value: unknown) {
        return validator.Check(value)
          ? { value: value as Static<S> }
          : { issues: [{ message: 'Value does not match the Zone schema' }] };
      },
      jsonSchema: { input: () => schema, output: () => schema },
    },
  };
}
function failures() {
  return memoizedValue(failures, () => ({
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict', 'stale_cursor'),
    412: problemSchema('precondition_failed'),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema(
      'semantic_not_ready',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
      'dependency_unavailable',
    ),
  }));
}
function detail(operation: string, action: string, anonymous = false, write = false) {
  return {
    operationId: `zone.${operation}`,
    'x-exposure': 'public' as const,
    'x-action': action,
    security: anonymous ? [{ bearerAuth: [] }, {}] : [{ bearerAuth: [] }],
    ...(write ? { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
  };
}
function cache(set: { headers: Record<string, string | number | readonly string[]> }, revision?: string) {
  set.headers['cache-control'] = 'private, no-store';
  if (revision) set.headers.etag = `"${revision}"`;
}
function ensureZoneCollectionPort() {
  if (!peekZoneCollectionPort()) bindZoneCollectionPort(createZoneCollectionAdapter());
}

function ensureZoneResourceApplication(media: ZonePresentationMediaPort): ZoneResourceApplication {
  const existing = tryZoneResourceApplication();
  if (existing) return existing;
  bindZonePresentationMedia(media);
  const access = tryZoneResourceAccess() ?? bindZoneResourceAccess(createZoneResourceAccess());
  return bindZoneResourceApplication(createZoneResourceApplication(access));
}

/** Resource routes and the one common-page composition over native source owners. */
export function zoneRoutes(
  app: ReturnType<typeof createApp>,
  dependencies: {
    pool: Pool;
    access: () => Access;
    tokens: KeyRing;
    clock: () => Date;
    routeKey: Uint8Array;
    search?: SearchService;
  },
  content: { media: ZonePresentationMediaPort; books: ZoneBookContentPort },
) {
  ensureZoneCollectionPort();
  const resources: ZoneResourceApplication = ensureZoneResourceApplication(content.media);
  const runtime = () => resources.runtime({ ...dependencies, access: dependencies.access() });
  const reads = () => runtime().reads;
  const commands = () => runtime().commands;
  const requireZoneAccount: (actor: ZoneActor) => asserts actor is ZoneAccountActor = resources.requireAccount;
  const zoneIfMatch = resources.ifMatch;
  return app
    .post(
      '/v1/zones',
      {
        headers: headers(),
        body: zoneSchema(ZoneCreateInputSchema()),
        response: { 201: zoneSchema(ZoneResponseSchema()), ...failures() },
        detail: { ...detail('create', 'zone:create', false, true), 'x-resource-types': ['semantic.zone'] },
      },
      async ({ body, headers, actor, admission, job, session, set }) => {
        requireZoneAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () => commands().create(actor, body, key, job.deadline));
        session.record(result);
        set.status = 201;
        set.headers.location = `/v1/zones/${result.value.zone.id}`;
        cache(set, result.value.zone.revision);
        return result.value;
      },
    )
    .post(
      customMethod('/v1/zones/:id', 'duplicate'),
      {
        params,
        headers: conditionalHeaders(),
        body: zoneSchema(ZoneDuplicateInputSchema()),
        response: { 201: zoneSchema(ZoneResponseSchema()), ...failures() },
        detail: { ...detail('duplicate', 'zone:create', false, true), 'x-resource-types': ['semantic.zone'] },
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        requireZoneAccount(actor);
        const expected = zoneIfMatch(headers['if-match']);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          commands().duplicate(actor, params.id, body, expected, key, job.deadline),
        );
        session.record(result);
        set.status = 201;
        set.headers.location = `/v1/zones/${result.value.zone.id}`;
        cache(set, result.value.zone.revision);
        return result.value;
      },
    )
    .get(
      '/v1/zones',
      {
        query: t.Object(
          {
            limit: t.Optional(t.String({ pattern: '^(?:[1-9]|[1-9][0-9]|100)$' })),
            cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
            deleted: t.Optional(t.Union([t.Literal('true'), t.Literal('false')])),
          },
          closed,
        ),
        response: { 200: zoneSchema(ZoneListSchema()), ...failures() },
        // The native action catalogue shares zone:read's anonymous floor with metadata. This owner
        // index independently requires an authenticated account before preparing any resource reads.
        detail: {
          ...detail('list', 'zone:read', true),
          description: 'Requires an authenticated account; lists only its currently owned and readable Zones.',
        },
      },
      async ({ query, actor, admission, job, set }) => {
        requireZoneAccount(actor);
        cache(set);
        return admission.run('normal', job, () =>
          reads().list(
            actor,
            {
              ...(query.limit ? { limit: Number(query.limit) } : {}),
              ...(query.cursor ? { cursor: query.cursor } : {}),
              deleted: query.deleted === 'true',
            },
            job.deadline,
          ),
        );
      },
    )
    .get(
      ZONE_DIRECTORY_PATH,
      {
        query: t.Object(
          {
            limit: t.Optional(t.String({ pattern: '^(?:[1-9]|1[0-9]|2[0-4])$' })),
            cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
            primaryLanguage: t.Optional(ZonePrimaryLanguageSchema()),
          },
          closed,
        ),
        response: { 200: zoneSchema(ZoneDirectorySchema()), ...failures() },
        detail: detail('directory', 'zone:read', true),
      },
      async ({ query, admission, job, set }) => {
        cache(set);
        return admission.run('normal', job, () =>
          readZoneDirectory(
            { ...dependencies, access: dependencies.access(), ports: resources.access },
            {
              ...(query.limit ? { limit: Number(query.limit) } : {}),
              ...(query.cursor ? { cursor: query.cursor } : {}),
              ...(query.primaryLanguage ? { primaryLanguage: query.primaryLanguage } : {}),
            },
            job.deadline,
          ),
        );
      },
    )
    .get(
      '/v1/zones/:id',
      {
        params,
        response: { 200: zoneSchema(ZoneMetadataResponseSchema()), ...failures() },
        detail: detail('get', 'zone:read', true),
      },
      async ({ params, actor, admission, job, set }) => {
        const result = await admission.run('normal', job, () => reads().metadata(actor, params.id, job.deadline));
        cache(set, result.zone.revision);
        return { zone: result.zone };
      },
    )
    .get(
      '/v1/zones/:id/collections',
      {
        params,
        query: t.Object(
          {
            limit: t.Optional(t.String({ pattern: '^(?:[1-9]|[1-9][0-9]|100)$' })),
            cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
          },
          closed,
        ),
        response: {
          ...failures(),
          200: ZoneCollectionListResponseSchema(),
          403: t.Union([failures()[403], problemSchema('platform_closed')]),
          503: withHeaders(failures()[503], { 'retry-after': t.String() }),
        },
        detail: detail('list_collections', 'zone:read', true),
      },
      async ({ params, query, actor, request, route, admission, job, set }) => {
        cache(set);
        return admission.run('normal', job, () =>
          readZoneCollections(
            { ...dependencies, access: dependencies.access() },
            {
              actor,
              id: params.id,
              ...(query.limit ? { limit: Number(query.limit) } : {}),
              ...(query.cursor ? { cursor: query.cursor } : {}),
              deadline: job.deadline,
              clientAction: actionForRequest(app, request, route),
            },
          ),
        );
      },
    )
    .get(
      '/v1/zones/:id/subjects',
      {
        params,
        query: ZoneSubjectListQuerySchema(),
        response: {
          ...failures(),
          200: zoneSchema(ZoneSubjectListResponseSchema()),
          202: zoneSchema(ZoneSubjectListProgressSchema()),
          403: t.Union([failures()[403], problemSchema('platform_closed')]),
          503: withHeaders(failures()[503], { 'retry-after': t.String() }),
        },
        detail: detail('list_subjects', 'zone:read', true),
      },
      async ({ params, query, actor, request, route, admission, job, session, set }) => {
        const result = await admission.run('normal', job, () =>
          readZoneSubjects(
            { ...dependencies, access: dependencies.access() },
            {
              actor,
              id: params.id,
              ...(query.limit ? { limit: Number(query.limit) } : {}),
              ...(query.cursor ? { cursor: query.cursor } : {}),
              deadline: job.deadline,
              clientAction: actionForRequest(app, request, route),
            },
          ),
        );
        session.record(result.component);
        for (const component of result.components) session.record(component);
        cache(set);
        if (result.status === 202) {
          set.status = 202;
          return result.value;
        }
        set.status = 200;
        return result.value;
      },
    )
    .get(
      '/v1/zones/:id/configuration',
      {
        params,
        response: { 200: zoneSchema(ZoneConfigurationResponseSchema()), ...failures() },
        detail: { ...detail('get_configuration', 'zone:configure'), 'x-resource-types': ['semantic.zone'] },
      },
      async ({ params, actor, admission, job, set }) => {
        requireZoneAccount(actor);
        const result = await admission.run('normal', job, () => reads().configuration(actor, params.id, job.deadline));
        cache(set, result.zone.revision);
        return result;
      },
    )
    .post(
      customMethod('/v1/zones/:id', 'readPage'),
      {
        params,
        headers: t.Object({ 'if-match': t.Optional(t.String()) }),
        query: zoneSchema(ZonePageQuerySchema()),
        body: zoneSchema(ZonePageRequestSchema()),
        response: {
          ...failures(),
          403: t.Union([failures()[403], problemSchema('platform_closed')]),
          200: zoneSchema(t.Union([ZonePageResponseSchema(), geoClusterPageSchema])),
          202: zoneSchema(ZonePageReadProgressSchema()),
          409: t.Union([failures()[409], problemSchema('search_restart_required')]),
          422: t.Union([failures()[422], problemSchema('unsupported_query', 'geo_cohort_limit')]),
          503: withHeaders(t.Union([failures()[503], problemSchema('index_not_ready')]), {
            'retry-after': t.String(),
          }),
        },
        detail: { ...detail('read_page', 'zone:read', true), 'x-read-only': true, 'x-private-response': true },
      },
      async ({ params, body, actor, request, route, admission, job, session, set }) => {
        const result = await admission.run('normal', job, () =>
          readStaticZonePage(
            { ...dependencies, access: dependencies.access() },
            {
              actor,
              id: params.id,
              body,
              request,
              clientAction: actionForRequest(app, request, route),
              dispatch: (request) => Promise.resolve(app.handle(bindKernelDispatch(request))),
              deadline: job.deadline,
            },
            content.books,
          ),
        );
        session.record(result.component);
        for (const component of result.components) session.record(component);
        cache(set);
        if (result.status === 202) {
          set.status = 202;
          return result.value;
        }
        set.status = 200;
        return result.value;
      },
    )
    .put(
      '/v1/zones/:id/configuration',
      {
        params,
        headers: conditionalHeaders(),
        body: zoneSchema(ZoneConfigureInputSchema()),
        response: { 200: zoneSchema(ZoneResponseSchema()), ...failures() },
        detail: { ...detail('configure', 'zone:configure', false, true), 'x-resource-types': ['semantic.zone'] },
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        requireZoneAccount(actor);
        const expected = zoneIfMatch(headers['if-match']);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          commands().mutate(actor, params.id, 'configure', body, expected, key, job.deadline),
        );
        session.record(result);
        cache(set, result.value.zone.revision);
        return result.value;
      },
    )
    .post(
      customMethod('/v1/zones/:id', 'publish'),
      {
        params,
        headers: conditionalHeaders(),
        body: zoneSchema(ZonePublishInputSchema),
        response: { 200: zoneSchema(ZoneResponseSchema()), ...failures() },
        detail: { ...detail('publish', 'zone:publish', false, true), 'x-resource-types': ['semantic.zone'] },
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        requireZoneAccount(actor);
        const expected = zoneIfMatch(headers['if-match']);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          commands().mutate(actor, params.id, 'publish', body, expected, key, job.deadline),
        );
        session.record(result);
        cache(set, result.value.zone.revision);
        return result.value;
      },
    )
    .delete(
      '/v1/zones/:id',
      {
        params,
        headers: conditionalHeaders(),
        response: { 200: zoneSchema(ZoneResponseSchema()), ...failures() },
        detail: { ...detail('delete', 'zone:delete', false, true), 'x-resource-types': ['semantic.zone'] },
      },
      async ({ params, headers, actor, admission, job, session, set }) => {
        requireZoneAccount(actor);
        const expected = zoneIfMatch(headers['if-match']);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          commands().mutate(actor, params.id, 'delete', null, expected, key, job.deadline),
        );
        session.record(result);
        cache(set, result.value.zone.revision);
        return result.value;
      },
    )
    .post(
      customMethod('/v1/zones/:id', 'restore'),
      {
        params,
        headers: conditionalHeaders(),
        body: zoneSchema(t.Object({}, closed)),
        response: { 200: zoneSchema(ZoneResponseSchema()), ...failures() },
        detail: { ...detail('restore', 'zone:restore', false, true), 'x-resource-types': ['semantic.zone'] },
      },
      async ({ params, headers, actor, admission, job, session, set }) => {
        requireZoneAccount(actor);
        const expected = zoneIfMatch(headers['if-match']);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          commands().mutate(actor, params.id, 'restore', null, expected, key, job.deadline),
        );
        session.record(result);
        cache(set, result.value.zone.revision);
        return result.value;
      },
    )
    .post(
      customMethod('/v1/zones/:id', 'takedown'),
      {
        params,
        headers: conditionalHeaders(),
        body: zoneSchema(ZoneTakedownInputSchema),
        response: { 200: zoneSchema(ZoneResponseSchema()), ...failures() },
        detail: {
          ...detail('takedown', 'moderation:takedown', false, true),
          'x-resource-types': ['semantic.context'],
        },
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        requireZoneAccount(actor);
        const expected = zoneIfMatch(headers['if-match']);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          commands().mutate(actor, params.id, 'takedown', body, expected, key, job.deadline),
        );
        session.record(result);
        cache(set, result.value.zone.revision);
        return result.value;
      },
    )
    .post(
      customMethod('/v1/zones/:id', 'releaseTakedown'),
      {
        params,
        headers: conditionalHeaders(),
        body: zoneSchema(ZoneTakedownInputSchema),
        response: { 200: zoneSchema(ZoneResponseSchema()), ...failures() },
        detail: {
          ...detail('release_takedown', 'moderation:takedown', false, true),
          'x-resource-types': ['semantic.context'],
        },
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        requireZoneAccount(actor);
        const expected = zoneIfMatch(headers['if-match']);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          commands().mutate(actor, params.id, 'release_takedown', body, expected, key, job.deadline),
        );
        session.record(result);
        cache(set, result.value.zone.revision);
        return result.value;
      },
    )
    .post(
      customMethod('/v1/platform/zones/:id', 'hold'),
      {
        params,
        headers: headers(),
        body: zoneSchema(ZoneHoldInputSchema),
        response: { 200: zoneSchema(ZoneHoldResponseSchema), ...failures() },
        detail: {
          ...detail('hold', 'zone:purge', false, true),
          'x-resource-types': ['semantic.context'],
        },
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        requireZoneAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          commands().platform(actor, params.id, 'hold', body, key, job.deadline),
        );
        session.record(result);
        cache(set);
        return result.value;
      },
    )
    .post(
      customMethod('/v1/platform/zones/:id', 'releaseHold'),
      {
        params,
        headers: headers(),
        body: zoneSchema(t.Object({}, closed)),
        response: { 200: zoneSchema(ZoneHoldResponseSchema), ...failures() },
        detail: {
          ...detail('release_hold', 'zone:purge', false, true),
          'x-resource-types': ['semantic.context'],
        },
      },
      async ({ params, headers, actor, admission, job, session, set }) => {
        requireZoneAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          commands().platform(actor, params.id, 'release_hold', {}, key, job.deadline),
        );
        session.record(result);
        cache(set);
        return result.value;
      },
    )
    .post(
      customMethod('/v1/platform/zones/:id', 'purge'),
      {
        params,
        headers: headers(),
        body: zoneSchema(ZonePurgeInputSchema),
        response: { 200: zoneSchema(ZonePurgeResponseSchema), ...failures() },
        detail: {
          ...detail('purge', 'zone:purge', false, true),
          'x-resource-types': ['semantic.context'],
        },
      },
      async ({ params, body, headers, actor, admission, job, session, set }) => {
        requireZoneAccount(actor);
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const result = await admission.run('normal', job, () =>
          commands().platform(actor, params.id, 'purge', body, key, job.deadline),
        );
        session.record(result);
        cache(set);
        return result.value;
      },
    );
}
