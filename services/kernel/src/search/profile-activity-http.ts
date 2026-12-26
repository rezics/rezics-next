import { t } from 'elysia';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import type { createApp } from '../http/route-metadata.ts';
import { customMethod } from '../http/custom-method.ts';
import { problemSchema } from '../http/problem.ts';
import type { Access } from '../request/access.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import { globalReadEligibility } from '../semantic/eligibility.ts';
import { LIST_CURSOR_BOUNDS } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  PROFILE_ACTIVITY_OPERATION,
  PROFILE_ACTIVITY_PAGE_LIMIT,
  PROFILE_ACTIVITY_TEXT_LIMIT,
  searchProfileActivity,
} from './profile-activity.ts';

const closed = { additionalProperties: false } as const;
const uuid = t.String({ format: 'uuid' });
const cursor = t.String({ minLength: 1, maxLength: LIST_CURSOR_BOUNDS.search.maxTokenLength });
const hit = t.Object(
  {
    id: uuid,
    threadId: uuid,
    postId: uuid,
    revisionId: uuid,
    kind: t.Union([t.Literal('post'), t.Literal('comment'), t.Literal('discussion')]),
    title: t.Union([t.String(), t.Null()]),
    createdAt: t.String({ format: 'date-time' }),
    placeId: uuid,
  },
  closed,
);

export function profileContributionSearchRoutes(
  app: ReturnType<typeof createApp>,
  dependencies: { pool: Pool; tokens: KeyRing; clock: KernelClock; contentAccess: () => Access },
) {
  return app.post(
    customMethod('/v1/accounts/:accountId', 'searchContributions'),
    {
      params: t.Object({ accountId: uuid }, closed),
      body: t.Object(
        {
          handle: t.String({ minLength: 1, maxLength: 64 }),
          view: t.Union([t.Literal('posts'), t.Literal('comments'), t.Literal('discussion')]),
          text: t.Optional(t.String({ maxLength: PROFILE_ACTIVITY_TEXT_LIMIT })),
          realmId: t.Optional(uuid),
          limit: t.Optional(t.Integer({ minimum: 1, maximum: PROFILE_ACTIVITY_PAGE_LIMIT })),
          cursor: t.Optional(cursor),
        },
        closed,
      ),
      response: {
        200: t.Object(
          { hits: t.Array(hit, { maxItems: PROFILE_ACTIVITY_PAGE_LIMIT }), next: t.Union([cursor, t.Null()]) },
          closed,
        ),
        400: problemSchema('invalid_request'),
        401: problemSchema('authentication_required', 'invalid_credentials'),
        403: problemSchema('forbidden', 'platform_closed'),
        404: problemSchema('not_found'),
        409: problemSchema('search_restart_required'),
        503: problemSchema('dependency_unavailable', 'partition_unavailable', 'overloaded', 'deadline_exceeded'),
      },
      detail: {
        operationId: PROFILE_ACTIVITY_OPERATION,
        'x-read-only': true,
        'x-exposure': 'gate:profile_search',
        'x-private-response': true,
        'x-action': 'subject:read',
        description: 'Search currently disclosed contributions for the exact account and its current handle.',
        security: [{ bearerAuth: [] }, {}],
      },
    },
    async ({ actor, admission, authorize, body, job, params, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      return admission.run('normal', job, async (permit) => {
        const global = { route: 0, id: GLOBAL_CONTEXT, eligibility: globalReadEligibility('subject:read') };
        const check = await authorize(global, permit);
        const { pool, tokens, clock, contentAccess } = dependencies;
        return searchProfileActivity(
          { pool, tokens, clock, access: contentAccess() },
          { actor, deadline: job.deadline },
          { ...body, accountId: params.accountId },
          check,
        );
      });
    },
  );
}
