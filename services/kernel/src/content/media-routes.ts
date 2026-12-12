import { contentRequestId } from './adapters/bind.ts';
import { memoizedValue } from '../memoized.ts';
import type { OwnMediaDependencies } from './own-media.ts';
import { withHeaders } from '@elysia/openapi';
import { t } from 'elysia';
import { GrantDeniedError } from '../access/contract/index.ts';
import { customMethod } from '../http/custom-method.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit } from '../http/rate-limit.ts';
import { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { AuthenticationError } from '../access/contract/authentication.ts';
import { routeOf } from '../route/route.ts';
import { threadTarget } from './commands.ts';
import { readDocumentMediaPresentations } from './media-presentation.ts';
import { manuscriptMediaSelectionFromQuery, validManuscriptSelection } from './manuscript-media-selection.ts';
import { knowledgeMediaSelectionFromQuery } from './knowledge-media.ts';
import { readOwnMediaInventory, recordOwnMediaReservation } from './own-media.ts';
import { mutateContentPoint } from './erase-post.ts';
import type { definitionRoutes } from '../semantic/http/definitions.ts';
import {
  reserveMedia,
  readAvatarUploadAdvice,
  NewThreadTargetExistsError,
  completeMedia,
  readReservation,
  decideDownload,
  type MediaDependencies,
  type DownloadVariant,
} from './media.ts';
import {
  MediaReservationInputSchema,
  RealmMediaReservationInputSchema,
  ZoneMediaReservationInputSchema,
  MediaCompletionInputSchema,
  MediaReservationResponseSchema,
  MediaCompletionResponseSchema,
  MediaDownloadQuerySchema,
  MediaDownloadResponseSchema,
  AvatarUploadAdviceQuerySchema,
  AvatarUploadAdviceResponseSchema,
  DocumentMediaInputSchema,
  DocumentMediaPageSchema,
  OwnMediaInventoryQuerySchema,
  OwnMediaInventoryPageSchema,
  strictContentSchema,
} from './schemas.ts';

export type Dependencies = MediaDependencies & OwnMediaDependencies & { routeKey: Uint8Array };
const params = t.Object({ id: t.String() }, { additionalProperties: false });
function readFailures() {
  return memoizedValue(readFailures, () => ({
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
function writeFailures() {
  return memoizedValue(writeFailures, () => ({
    ...readFailures(),
    403: problemSchema('forbidden'),
    409: problemSchema('conflict'),
    422: problemSchema('idempotency_conflict', 'too_many_events'),
    429: problemSchema('rate_limited'),
    503: problemSchema(
      'overloaded',
      'deadline_exceeded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'dependency_unavailable',
      'rate_limit_unavailable',
    ),
  }));
}
function sessionHeader() {
  return memoizedValue(sessionHeader, () => ({ [SESSION_HEADER]: t.String() }));
}
function commandHeaders() {
  return memoizedValue(commandHeaders, () =>
    t.Object({ [IDEMPOTENCY_HEADER]: t.String() }, { additionalProperties: true }),
  );
}
function upload() {
  return memoizedValue(upload, () => defineRateLimit({ family: 'upload', units: 1 }));
}
function write() {
  return memoizedValue(write, () => defineRateLimit({ family: 'write', units: 1 }));
}
const secured = [{ bearerAuth: [] }];
const readSecurity = [...secured, {}];
function context(request: Request, deadline: number) {
  return {
    idempotencyKey: idempotencyKeyOf(request.headers.get(IDEMPOTENCY_HEADER)),
    deadline,
    requestId: contentRequestId(),
  };
}
function existing(id: string) {
  if (routeOf(id) === null) throw new ProblemError('not_found');
}
async function mutation<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    if (error instanceof NewThreadTargetExistsError) throw new ProblemError('conflict');
    throw error;
  }
}
function metadata(media: NonNullable<Awaited<ReturnType<typeof readReservation>>>) {
  if (media.purpose === 'cover') throw new ProblemError('not_found');
  return {
    id: media.id,
    state: media.erased ? ('erased' as const) : media.state,
    byteCount: media.byteCount,
    mediaType: media.mediaType,
    sha256: media.sha256,
    containerId: media.containerId,
    uploaderId: media.uploaderId,
    key: media.key,
    reservationRequestId: media.reservationRequestId,
    ...(media.purpose !== 'post-image' ? { purpose: media.purpose } : {}),
  };
}

export function mediaRoutes(app: ReturnType<typeof definitionRoutes>, dependencies: Dependencies) {
  return app
    .post(
      '/v1/zones/:id/media',
      {
        params,
        body: strictContentSchema(ZoneMediaReservationInputSchema),
        headers: commandHeaders(),
        response: {
          201: withHeaders(strictContentSchema(MediaReservationResponseSchema), {
            ...sessionHeader(),
            location: t.String(),
          }),
          ...writeFailures(),
        },
        detail: {
          operationId: 'zone_media.create',
          'x-exposure': 'public',
          'x-action': 'zone:configure',
          'x-resource-types': ['content.media'],
          'x-rate-limit': upload(),
          security: secured,
        },
      },
      async ({ params: { id }, actor, body, request, admission, job, session, set, status }) =>
        mutation(() =>
          admission.run('normal', job, async () => {
            existing(id);
            if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
            const result = await reserveMedia(
              dependencies,
              actor,
              { ...body, containerId: id },
              context(request, job.deadline),
            );
            await recordOwnMediaReservation(dependencies.pool, actor, result.value.mediaId);
            session.record(result);
            const media = await readReservation(dependencies, result.value.mediaId, { actor, deadline: job.deadline });
            if (!media) throw new ProblemError('not_found');
            set.headers.location = `/v1/media/${media.id}`;
            set.headers['cache-control'] = 'private, no-store';
            return status(201, { media: metadata(media) });
          }),
        ),
    )
    .get(
      '/v1/media',
      {
        query: strictContentSchema(OwnMediaInventoryQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(OwnMediaInventoryPageSchema), sessionHeader()),
          ...readFailures(),
        },
        detail: {
          operationId: 'media.own',
          'x-exposure': 'public',
          'x-action': 'media:read_reservation',
          security: secured,
        },
      },
      async ({ actor, query, admission, job, set }) =>
        admission.run('normal', job, async () => {
          set.headers['cache-control'] = 'private, no-store';
          return readOwnMediaInventory(dependencies, actor, query, job.deadline);
        }),
    )
    .post(
      '/v1/media/presentations',
      {
        body: strictContentSchema(DocumentMediaInputSchema),
        response: {
          200: withHeaders(strictContentSchema(DocumentMediaPageSchema()), sessionHeader()),
          ...readFailures(),
        },
        detail: {
          operationId: 'media.presentations',
          'x-exposure': 'public',
          'x-action': 'media:read',
          security: readSecurity,
        },
      },
      async ({ actor, body, admission, job, set }) =>
        admission.run('normal', job, async () => {
          set.headers['cache-control'] = 'private, no-store';
          if (body.manuscript && (body.knowledge || !validManuscriptSelection(body.manuscript)))
            throw new ProblemError('invalid_request');
          return readDocumentMediaPresentations(dependencies, actor, body.ids, {
            deadline: job.deadline,
            routeKey: dependencies.routeKey,
            ...(body.knowledge === undefined ? {} : { knowledge: body.knowledge }),
            ...(body.manuscript === undefined ? {} : { manuscript: body.manuscript }),
          });
        }),
    )
    .post(
      '/v1/media',
      {
        body: strictContentSchema(MediaReservationInputSchema),
        headers: commandHeaders(),
        response: {
          201: withHeaders(strictContentSchema(MediaReservationResponseSchema), {
            ...sessionHeader(),
            location: t.String(),
          }),
          ...writeFailures(),
        },
        detail: {
          operationId: 'media.create',
          'x-exposure': 'public',
          'x-action': 'media:create',
          'x-resource-types': ['content.media'],
          'x-rate-limit': upload(),
          security: secured,
        },
      },
      async ({ actor, body, request, admission, job, session, status, set }) =>
        mutation(() =>
          admission.run('normal', job, async () => {
            if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
            if (body.purpose === 'avatar' && body.containerId !== actor.accountId) throw new ProblemError('not_found');
            const newThread = 'newThread' in body ? body.newThread : undefined;
            const target = newThread
              ? threadTarget(dependencies.routeKey, actor.accountId, newThread.idempotencyKey)
              : undefined;
            const result = await reserveMedia(dependencies, actor, body, context(request, job.deadline), target);
            await recordOwnMediaReservation(dependencies.pool, actor, result.value.mediaId);
            session.record(result);
            const media = await readReservation(dependencies, result.value.mediaId, { actor, deadline: job.deadline });
            if (!media) throw new ProblemError('not_found');
            set.headers.location = `/v1/media/${media.id}`;
            set.headers['cache-control'] = 'private, no-store';
            return status(201, { media: metadata(media) });
          }),
        ),
    )
    .post(
      '/v1/realms/:realmId/media',
      {
        params: t.Object({ realmId: t.String() }, { additionalProperties: false }),
        body: strictContentSchema(RealmMediaReservationInputSchema),
        headers: commandHeaders(),
        response: {
          201: withHeaders(strictContentSchema(MediaReservationResponseSchema), {
            ...sessionHeader(),
            location: t.String(),
          }),
          ...writeFailures(),
        },
        detail: {
          operationId: 'realm_media.create',
          'x-exposure': 'public',
          'x-action': 'realm:manage',
          'x-resource-types': ['content.media'],
          'x-rate-limit': upload(),
          security: secured,
        },
      },
      async ({ params: { realmId: id }, actor, body, request, admission, job, session, set, status }) =>
        mutation(() =>
          admission.run('normal', job, async () => {
            existing(id);
            if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
            const result = await reserveMedia(
              dependencies,
              actor,
              { ...body, containerId: id },
              context(request, job.deadline),
            );
            await recordOwnMediaReservation(dependencies.pool, actor, result.value.mediaId);
            session.record(result);
            const media = await readReservation(dependencies, result.value.mediaId, { actor, deadline: job.deadline });
            if (!media) throw new ProblemError('not_found');
            set.headers.location = `/v1/media/${media.id}`;
            set.headers['cache-control'] = 'private, no-store';
            return status(201, { media: metadata(media) });
          }),
        ),
    )
    .get(
      '/v1/media/avatar-upload-advice',
      {
        query: strictContentSchema(AvatarUploadAdviceQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(AvatarUploadAdviceResponseSchema), sessionHeader()),
          ...readFailures(),
        },
        detail: {
          operationId: 'media.avatar_upload_advice',
          'x-exposure': 'public',
          'x-action': 'media:create',
          security: secured,
        },
      },
      async ({ actor, admission, job, set }) =>
        admission.run('normal', job, async () => {
          if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
          set.headers['cache-control'] = 'private, no-store';
          return readAvatarUploadAdvice(dependencies, actor, job.deadline);
        }),
    )
    .get(
      '/v1/media/:id',
      {
        params,
        response: {
          200: withHeaders(strictContentSchema(MediaReservationResponseSchema), sessionHeader()),
          ...readFailures(),
        },
        detail: {
          operationId: 'media.read_reservation',
          'x-exposure': 'public',
          'x-action': 'media:read_reservation',
          security: secured,
        },
      },
      async ({ params: { id }, actor, admission, job, set }) =>
        admission.run('normal', job, async () => {
          existing(id);
          set.headers['cache-control'] = 'private, no-store';
          const media = await readReservation(dependencies, id, {
            actor,
            deadline: job.deadline,
          });
          if (!media) throw new ProblemError('not_found');
          return { media: metadata(media) };
        }),
    )
    .post(
      customMethod('/v1/media/:id', 'complete'),
      {
        params,
        body: strictContentSchema(MediaCompletionInputSchema),
        headers: commandHeaders(),
        response: {
          200: withHeaders(strictContentSchema(MediaCompletionResponseSchema), sessionHeader()),
          ...writeFailures(),
        },
        detail: {
          operationId: 'media.complete',
          'x-exposure': 'public',
          'x-action': 'media:complete',
          'x-rate-limit': write(),
          security: secured,
        },
      },
      async ({ params: { id }, actor, body, request, admission, job, session, set }) =>
        mutation(() =>
          admission.run('normal', job, async () => {
            existing(id);
            if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
            const result = await completeMedia(dependencies, actor, id, body, context(request, job.deadline));
            session.record(result);
            set.headers['cache-control'] = 'private, no-store';
            return {
              media: { id: result.value.mediaId, state: result.value.state },
            };
          }),
        ),
    )
    .delete(
      '/v1/media/:id',
      {
        params,
        headers: commandHeaders(),
        response: {
          204: withHeaders(t.Void(), sessionHeader()),
          ...writeFailures(),
        },
        detail: {
          operationId: 'media.erase',
          'x-exposure': 'public',
          'x-action': 'media:erase',
          'x-rate-limit': write(),
          security: secured,
        },
      },
      async ({ params: { id }, actor, request, admission, job, session, set }) => {
        if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
        existing(id);
        await mutation(async () => {
          const result = await admission.run('normal', job, () =>
            mutateContentPoint(
              dependencies,
              actor,
              { action: 'media:erase', kind: 'media', id, reason: 'Author deletion' },
              context(request, job.deadline),
            ),
          );
          session.record(result);
          set.status = 204;
        });
      },
    )
    .get(
      customMethod('/v1/media/:id', 'authorizeDownload'),
      {
        params,
        query: strictContentSchema(MediaDownloadQuerySchema),
        response: {
          200: withHeaders(strictContentSchema(MediaDownloadResponseSchema), sessionHeader()),
          ...readFailures(),
        },
        detail: {
          operationId: 'media.authorize_download',
          'x-exposure': 'public',
          'x-action': 'media:read',
          security: [...secured, {}],
        },
      },
      async ({ params: { id }, query, actor, admission, job, set }) =>
        admission.run('normal', job, async () => {
          existing(id);
          set.headers['cache-control'] = 'private, no-store';
          let knowledge: ReturnType<typeof knowledgeMediaSelectionFromQuery>;
          let manuscript: ReturnType<typeof manuscriptMediaSelectionFromQuery>;
          try {
            knowledge = knowledgeMediaSelectionFromQuery(query);
            manuscript = manuscriptMediaSelectionFromQuery(query);
            if (knowledge && manuscript) throw new ProblemError('invalid_request');
          } catch (error) {
            if (error instanceof TypeError) throw new ProblemError('invalid_request');
            throw error;
          }
          const decision = await decideDownload(
            {
              ...dependencies,
              downloadContext: {
                deadline: job.deadline,
                routeKey: dependencies.routeKey,
                ...(knowledge === undefined ? {} : { knowledge }),
                ...(manuscript === undefined ? {} : { manuscript }),
              },
            },
            id,
            actor,
            query.variant as DownloadVariant,
          );
          if (!decision.allowed) throw new ProblemError('not_found');
          set.headers['cache-control'] = decision.cacheControl;
          return decision;
        }),
    );
}
