import { strict } from './collection-schema-validation.ts';
import { hostedChapterAddressSchema, hostedPassageAddress, hostedReadingFields } from './hosted-reading-schema.ts';
import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { Pool } from 'pg';
import { GrantDeniedError } from '../access/contract/errors.ts';
import type { KernelClock } from '../clock.ts';
import { customMethod, defineRateLimit, type createApp } from '../http/route-metadata.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import type { Access, Actor } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  HOSTED_READING_LIST_LIMIT,
  HOSTED_READING_POSITION_BLOCK_MAX,
  HOSTED_READING_POSITION_OFFSET_MAX,
  type HostedReadingPort,
} from './contract/hosted-reading.ts';
import {
  createHostedReadingCommands,
  createHostedReadingReads,
  validateHostedReadingClear,
  validateHostedReadingSave,
} from './hosted-reading.ts';
import { requireHostedReadingPort } from './hosted-reading-bind.ts';
import { HOSTED_READING_REVISION } from './hosted-reading-validate.ts';
import {
  createPassageBookmarks,
  PASSAGE_BOOKMARK_LIMIT,
  PASSAGE_BOOKMARK_NAME_LIMIT,
  PASSAGE_RELEASES_PER_PAGE,
} from './passage-bookmarks.ts';

const closed = { additionalProperties: false } as const;
const revision = t.String({ pattern: '^[1-9][0-9]{0,18}$' });
const readPosition = t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
function hostedReadingSchemas() {
  return memoizedValue(hostedReadingSchemas, () => {
    const observedRevision = t.String({ pattern: HOSTED_READING_REVISION.source });
    const {
      hostedReadingId: id,
      hostedReadingDigest: digest,
      hostedReadingBodyLanguage: bodyLanguage,
    } = hostedReadingFields();
    const position = t.Object(
      {
        blockId: t.String({ minLength: 1, maxLength: HOSTED_READING_POSITION_BLOCK_MAX }),
        offset: t.Integer({ minimum: 0, maximum: HOSTED_READING_POSITION_OFFSET_MAX }),
      },
      closed,
    );
    const address = hostedChapterAddressSchema({ documentPosition: t.Union([position, t.Null()]) });
    const target = t.Union([
      t.Object({ threadId: id, postId: id, revisionId: id, sha256: digest }, closed),
      t.Object({ catalogueId: id, documentId: id, revisionId: id, sha256: digest }, closed),
    ]);
    const document = t.Object(
      {
        encoding: t.Literal('base64'),
        canonicalBytes: t.String(),
        sha256: digest,
        authorId: id,
        byline: t.Optional(
          t.Object({ subjectId: t.Optional(id), label: t.String({ minLength: 1, maxLength: 512 }) }, closed),
        ),
        licence: t.String({ minLength: 1, maxLength: 128 }),
      },
      closed,
    );
    const resume = t.Union([
      t.Object(
        {
          availability: t.Literal('available'),
          occurrenceId: id,
          parentId: t.Union([id, t.Null()]),
          position: readPosition,
          kind: t.Literal('chapter'),
          title: t.String({ minLength: 1, maxLength: 256 }),
          bodyLanguage: t.Optional(bodyLanguage),
          target,
          document,
        },
        closed,
      ),
      t.Object(
        {
          availability: t.Literal('unavailable'),
          occurrenceId: id,
          kind: t.Union([t.Literal('chapter'), t.Literal('part'), t.Literal('unknown')]),
        },
        closed,
      ),
    ]);
    const metadata = t.Union([
      t.Object(
        {
          availability: t.Literal('available'),
          occurrenceId: id,
          parentId: t.Union([id, t.Null()]),
          position: readPosition,
          kind: t.Literal('chapter'),
          title: t.String({ minLength: 1, maxLength: 256 }),
          bodyLanguage: t.Optional(bodyLanguage),
          target,
        },
        closed,
      ),
      t.Object(
        {
          availability: t.Literal('unavailable'),
          occurrenceId: id,
          kind: t.Union([t.Literal('chapter'), t.Literal('part'), t.Literal('unknown')]),
        },
        closed,
      ),
    ]);

    return { id, position, address, resume, metadata, observedRevision };
  });
}

function getResponse() {
  return memoizedValue(getResponse, () => {
    const { id, address, resume, observedRevision } = hostedReadingSchemas();
    return t.Union([
      t.Object({ state: t.Literal('none'), subjectId: id, revision: observedRevision }, closed),
      t.Object(
        {
          state: t.Literal('saved'),
          subjectId: id,
          revision,
          address,
          resume,
        },
        closed,
      ),
    ]);
  });
}

function metadataResponse() {
  return memoizedValue(metadataResponse, () => {
    const { id, address, metadata, observedRevision } = hostedReadingSchemas();
    return t.Union([
      t.Object({ state: t.Literal('none'), subjectId: id, revision: observedRevision }, closed),
      t.Object(
        {
          state: t.Literal('saved'),
          subjectId: id,
          revision,
          address,
          metadata,
        },
        closed,
      ),
    ]);
  });
}

function listResponse() {
  return memoizedValue(listResponse, () => {
    const { id, address, metadata } = hostedReadingSchemas();
    return t.Object(
      {
        items: t.Array(
          t.Object(
            {
              subjectId: id,
              revision,
              address,
              activityAt: t.String(),
              metadata,
            },
            closed,
          ),
          { maxItems: HOSTED_READING_LIST_LIMIT },
        ),
        nextCursor: t.Union([t.String({ minLength: 1, maxLength: 4096 }), t.Null()]),
      },
      closed,
    );
  });
}

function saveResponse() {
  return memoizedValue(saveResponse, () => {
    const { id, address } = hostedReadingSchemas();
    return t.Object(
      {
        subjectId: id,
        revision,
        address,
      },
      closed,
    );
  });
}

function clearResponse() {
  return memoizedValue(clearResponse, () => {
    const { id } = hostedReadingSchemas();
    return t.Object({ subjectId: id, cleared: t.Literal(true) }, closed);
  });
}

function unauthorized() {
  return memoizedValue(unauthorized, () => problemSchema('authentication_required', 'invalid_credentials'));
}
function forbidden() {
  return memoizedValue(forbidden, () => problemSchema('forbidden'));
}
function invalid() {
  return memoizedValue(invalid, () => problemSchema('invalid_request'));
}
function conflict() {
  return memoizedValue(conflict, () => problemSchema('conflict'));
}
function notFound() {
  return memoizedValue(notFound, () => problemSchema('not_found'));
}
function unavailable() {
  return memoizedValue(unavailable, () =>
    problemSchema(
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
      'dependency_unavailable',
    ),
  );
}
function idempotencyHeaders() {
  return memoizedValue(idempotencyHeaders, () =>
    t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
  );
}

function detail(operationId: string, actionName: string, isWrite = false) {
  return {
    operationId,
    'x-exposure': 'gate:reading_progress',
    'x-action': actionName,
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': Object.keys(bundledRelease.types),
    security: [{ bearerAuth: [] }],
    ...(isWrite ? { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) } : {}),
  };
}

function requireAccount(actor: Actor) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  return actor;
}

function mapCommandError(error: unknown): never {
  if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
  throw error;
}

export type HostedReadingRouteDependencies = {
  pool: Pool;
  tokens: KeyRing;
  access: () => Access;
  clock?: KernelClock;
  content?: HostedReadingPort;
};

export function hostedReadingRoutes(app: ReturnType<typeof createApp>, dependencies: HostedReadingRouteDependencies) {
  const { id, position, observedRevision } = hostedReadingSchemas();
  const passageAddress = hostedPassageAddress();
  const passageEdition = { catalogueId: id, publicationRevisionId: id };
  const passageName = t.String({ minLength: 1, maxLength: PASSAGE_BOOKMARK_NAME_LIMIT });
  const content = () => dependencies.content ?? requireHostedReadingPort();
  const reads = () =>
    createHostedReadingReads({
      pool: dependencies.pool,
      tokens: dependencies.tokens,
      access: dependencies.access(),
      ...(dependencies.clock === undefined ? {} : { clock: dependencies.clock }),
      content: content(),
    });
  const commands = () =>
    createHostedReadingCommands({
      pool: dependencies.pool,
      tokens: dependencies.tokens,
      access: dependencies.access(),
      ...(dependencies.clock === undefined ? {} : { clock: dependencies.clock }),
      content: content(),
    });
  const bookmarks = () =>
    createPassageBookmarks({
      pool: dependencies.pool,
      tokens: dependencies.tokens,
      access: dependencies.access(),
      ...(dependencies.clock === undefined ? {} : { clock: dependencies.clock }),
      content: content(),
    });
  return app
    .get(
      '/v1/libraryPassageBookmarks/directory',
      {
        query: t.Object({ cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })) }, closed),
        transform: ({ request, set }) => {
          set.headers['cache-control'] = 'private, no-store';
          const query = new URL(request.url).searchParams;
          if ([...query.keys()].some((key) => key !== 'cursor') || query.getAll('cursor').length > 1)
            throw new ProblemError('invalid_request');
        },
        response: {
          200: strict(
            t.Object(
              {
                items: t.Array(
                  t.Object(
                    {
                      ...passageEdition,
                      rows: t.Array(t.Object({ id, name: passageName }, closed), {
                        minItems: 1,
                        maxItems: PASSAGE_BOOKMARK_LIMIT,
                      }),
                    },
                    closed,
                  ),
                  { maxItems: PASSAGE_RELEASES_PER_PAGE },
                ),
                nextCursor: t.Union([t.String({ minLength: 1, maxLength: 4096 }), t.Null()]),
              },
              closed,
            ),
          ),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          401: unauthorized(),
          403: forbidden(),
          409: problemSchema('stale_cursor'),
          503: unavailable(),
        },
        detail: detail('passage_bookmarks.directory', 'progress_session:list'),
      },
      ({ actor, admission, job, query, request }) =>
        admission.run('normal', job, () => bookmarks().directory(actor, query.cursor, job.deadline, request.signal)),
    )
    .get(
      '/v1/libraryPassageBookmarks',
      {
        query: t.Object(passageEdition, closed),
        transform: ({ request, set }) => {
          set.headers['cache-control'] = 'private, no-store';
          const query = new URL(request.url).searchParams;
          const keys = Object.keys(passageEdition);
          if (
            [...query.keys()].some((key) => !keys.includes(key)) ||
            keys.some((key) => query.getAll(key).length !== 1)
          )
            throw new ProblemError('invalid_request');
        },
        response: {
          200: strict(
            t.Object(
              {
                state: t.Literal('ready'),
                rows: t.Array(t.Object({ id, name: passageName, address: passageAddress }, closed), {
                  maxItems: PASSAGE_BOOKMARK_LIMIT,
                }),
              },
              closed,
            ),
          ),
          400: invalid(),
          401: unauthorized(),
          403: forbidden(),
          503: unavailable(),
        },
        detail: detail('passage_bookmarks.list', 'progress_session:list'),
      },
      ({ actor, admission, job, query, request }) =>
        admission.run('normal', job, () => bookmarks().list(actor, query, job.deadline, request.signal)),
    )
    .post(
      '/v1/libraryPassageBookmarks',
      {
        headers: idempotencyHeaders(),
        transform: ({ set }) => {
          set.headers['cache-control'] = 'private, no-store';
        },
        body: strict(t.Object({ name: passageName, address: passageAddress }, closed)),
        response: {
          200: t.Object({ state: t.Union([t.Literal('ready'), t.Literal('limit')]) }, closed),
          400: invalid(),
          401: unauthorized(),
          403: forbidden(),
          404: notFound(),
          410: problemSchema('command_result_erased'),
          422: problemSchema('idempotency_conflict'),
          503: unavailable(),
        },
        detail: detail('passage_bookmarks.save', 'progress_session:update', true),
      },
      ({ actor, admission, job, body, headers }) =>
        admission.run('normal', job, async () => {
          try {
            return await bookmarks().save(actor, body, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]), job.deadline);
          } catch (error) {
            mapCommandError(error);
          }
        }),
    )
    .post(
      customMethod('/v1/libraryPassageBookmarks', 'remove'),
      {
        headers: idempotencyHeaders(),
        transform: ({ set }) => {
          set.headers['cache-control'] = 'private, no-store';
        },
        body: t.Object({ ...passageEdition, id }, closed),
        response: {
          200: t.Object({ state: t.Literal('ready') }, closed),
          400: invalid(),
          401: unauthorized(),
          403: forbidden(),
          410: problemSchema('command_result_erased'),
          422: problemSchema('idempotency_conflict'),
          503: unavailable(),
        },
        detail: detail('passage_bookmarks.remove', 'progress_session:update', true),
      },
      ({ actor, admission, job, body, headers }) =>
        admission.run('normal', job, async () => {
          try {
            return await bookmarks().remove(actor, body, idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]), job.deadline);
          } catch (error) {
            mapCommandError(error);
          }
        }),
    )
    .get(
      '/v1/libraryHostedReading/checkpoints',
      {
        query: t.Object(
          {
            limit: t.Optional(t.Integer({ minimum: 1, maximum: HOSTED_READING_LIST_LIMIT })),
            cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
          },
          closed,
        ),
        transform: ({ request, set }) => {
          set.headers['cache-control'] = 'private, no-store';
          const query = new URL(request.url).searchParams;
          if (
            [...query.keys()].some((key) => key !== 'limit' && key !== 'cursor') ||
            query.getAll('limit').length > 1 ||
            query.getAll('cursor').length > 1
          )
            throw new ProblemError('invalid_request');
        },
        response: {
          200: strict(listResponse()),
          400: problemSchema('invalid_request', 'invalid_cursor'),
          401: unauthorized(),
          403: forbidden(),
          409: problemSchema('stale_cursor'),
          503: unavailable(),
        },
        detail: detail('hosted_reading.list', 'progress_session:list'),
      },
      async ({ actor, admission, job, query, request }) => {
        const owner = requireAccount(actor);
        return admission.run('normal', job, async () => {
          const page = await reads().list(owner, query, job.deadline, request.signal);
          return { items: [...page.items], nextCursor: page.nextCursor };
        });
      },
    )
    .get(
      '/v1/libraryHostedReading',
      {
        query: t.Object({ subjectId: id }, closed),
        transform: ({ request, set }) => {
          set.headers['cache-control'] = 'private, no-store';
          const query = new URL(request.url).searchParams;
          if ([...query.keys()].some((key) => key !== 'subjectId') || query.getAll('subjectId').length !== 1)
            throw new ProblemError('invalid_request');
        },
        response: {
          200: strict(getResponse()),
          400: invalid(),
          401: unauthorized(),
          403: forbidden(),
          503: unavailable(),
        },
        detail: detail('hosted_reading.get', 'progress_session:list'),
      },
      async ({ actor, admission, job, query, request }) => {
        const owner = requireAccount(actor);
        return admission.run('normal', job, () => reads().get(owner, query.subjectId, job.deadline, request.signal));
      },
    )
    .get(
      '/v1/libraryHostedReading/metadata',
      {
        query: t.Object({ subjectId: id }, closed),
        transform: ({ request, set }) => {
          set.headers['cache-control'] = 'private, no-store';
          const query = new URL(request.url).searchParams;
          if ([...query.keys()].some((key) => key !== 'subjectId') || query.getAll('subjectId').length !== 1)
            throw new ProblemError('invalid_request');
        },
        response: {
          200: strict(metadataResponse()),
          400: invalid(),
          401: unauthorized(),
          403: forbidden(),
          503: unavailable(),
        },
        detail: detail('hosted_reading.metadata', 'progress_session:list'),
      },
      async ({ actor, admission, job, query, request }) => {
        const owner = requireAccount(actor);
        return admission.run('normal', job, () =>
          reads().getMetadata(owner, query.subjectId, job.deadline, request.signal),
        );
      },
    )
    .put(
      '/v1/libraryHostedReading',
      {
        headers: idempotencyHeaders(),
        transform: ({ set }) => {
          set.headers['cache-control'] = 'private, no-store';
        },
        body: strict(
          hostedChapterAddressSchema({
            subjectId: id,
            documentPosition: t.Optional(t.Union([position, t.Null()])),
            expectedRevision: observedRevision,
          }),
        ),
        response: {
          200: strict(saveResponse()),
          400: invalid(),
          401: unauthorized(),
          403: forbidden(),
          404: notFound(),
          409: conflict(),
          422: problemSchema('idempotency_conflict'),
          410: problemSchema('command_result_erased'),
          503: unavailable(),
        },
        detail: detail('hosted_reading.save', 'progress_session:update', true),
      },
      async ({ actor, admission, job, body, headers }) => {
        const owner = requireAccount(actor);
        return admission.run('normal', job, async () => {
          try {
            const result = await commands().save(
              owner,
              validateHostedReadingSave(body),
              idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
              job.deadline,
            );
            return result.value;
          } catch (error) {
            mapCommandError(error);
          }
        });
      },
    )
    .post(
      customMethod('/v1/libraryHostedReading', 'clear'),
      {
        headers: idempotencyHeaders(),
        transform: ({ set }) => {
          set.headers['cache-control'] = 'private, no-store';
        },
        body: t.Object({ subjectId: id, expectedRevision: revision }, closed),
        response: {
          200: clearResponse(),
          400: invalid(),
          401: unauthorized(),
          403: forbidden(),
          409: conflict(),
          422: problemSchema('idempotency_conflict'),
          410: problemSchema('command_result_erased'),
          503: unavailable(),
        },
        detail: detail('hosted_reading.clear', 'progress_session:update', true),
      },
      async ({ actor, admission, job, body, headers }) => {
        const owner = requireAccount(actor);
        return admission.run('normal', job, async () => {
          try {
            const result = await commands().clear(
              owner,
              validateHostedReadingClear(body),
              idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]),
            );
            return result.value;
          } catch (error) {
            mapCommandError(error);
          }
        });
      },
    );
}
