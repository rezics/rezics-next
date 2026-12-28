import { t } from 'elysia';
import { languageRanges } from '@rezics/definitions';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { GrantDeniedError } from '../access/contract/errors.ts';
import { idempotencyKeyOf } from '../http/idempotency-key.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import { defineRateLimit, type createApp } from '../http/route-metadata.ts';
import type { Actor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import type { LibraryPresentationDependencies } from './adapters/presentation.ts';
import { strict } from './collection-schema-validation.ts';
import { putReadingMatch, readReadingMatchChoices, readReadingMatches } from './reading-matches.ts';

function detail(operationId: 'reading_match.list' | 'reading_match.mine' | 'reading_match.put') {
  const write = operationId === 'reading_match.put';
  return {
    operationId,
    'x-exposure': 'gate:personal_library',
    'x-action': write ? 'library_entry:update' : 'library_entry:list',
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['schema:Book'],
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
    ...(operationId === 'reading_match.list' && {
      'x-required-actions': ['library_entry:list', 'collection:read'],
      'x-required-exposures': ['gate:personal_library', 'gate:collections'],
    }),
    ...(write && { 'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }) }),
  };
}

export function readingMatchRoutes(app: ReturnType<typeof createApp>, config: () => LibraryPresentationDependencies) {
  const closed = { additionalProperties: false };
  const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
  const revision = t.String({ pattern: '^(0|[1-9][0-9]{0,18})$' });
  const cursor = t.Optional(t.String({ minLength: 1, maxLength: 4096 }));
  const nullable = t.Union([t.String(), t.Null()]);
  const choice = { subjectId: id, seeking: t.Boolean(), revision };
  const person = t.Object({ accountId: id, handle: t.String(), displayName: nullable }, closed);
  const item = t.Object({ subjectId: id, revision, title: nullable }, closed);
  const failures = {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict', 'stale_cursor'),
    503: problemSchema(
      'overloaded',
      'partition_unavailable',
      'deadline_exceeded',
      'dependency_unavailable',
      'transaction_retry_exhausted',
    ),
  };
  function context(actor: Actor, deadline: number) {
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    return { ...config(), actor, deadline };
  }
  return app
    .get(
      '/v1/readingMatches',
      {
        query: t.Object({ subjectId: id, cursor }, closed),
        response: {
          200: t.Object(
            { ...choice, eligible: t.Boolean(), records: t.Array(person, { maxItems: 20 }), next: nullable },
            closed,
          ),
          ...failures,
        },
        detail: detail('reading_match.list'),
      },
      async ({ actor, query, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          readReadingMatches(context(actor, job.deadline), query.subjectId, query.cursor),
        );
      },
    )
    .get(
      '/v1/readingMatchChoices',
      {
        query: t.Object({ cursor }, closed),
        response: { 200: t.Object({ choices: t.Array(item, { maxItems: 20 }), next: nullable }, closed), ...failures },
        detail: detail('reading_match.mine'),
      },
      async ({ actor, query, admission, job, set, request }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, () =>
          readReadingMatchChoices(
            context(actor, job.deadline),
            languageRanges(request.headers.get('accept-language')),
            query.cursor,
          ),
        );
      },
    )
    .put(
      '/v1/readingMatches',
      {
        headers: t.Object({ [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }) }),
        body: strict(t.Object({ subjectId: id, seeking: t.Boolean(), expectedRevision: revision }, closed)),
        response: {
          200: t.Object(choice, closed),
          ...failures,
          410: problemSchema('command_result_erased'),
          422: problemSchema('idempotency_conflict'),
        },
        detail: detail('reading_match.put'),
      },
      async ({ actor, body, headers, admission, job, set, session }) => {
        set.headers['cache-control'] = 'private, no-store';
        const key = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        try {
          const result = await admission.run('normal', job, () =>
            putReadingMatch(context(actor, job.deadline), body, key),
          );
          session.record(result);
          return result.value;
        } catch (error) {
          if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
          throw error;
        }
      },
    );
}
