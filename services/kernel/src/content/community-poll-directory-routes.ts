import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { ProblemError } from '../http/problem-error.ts';
import { problemSchema } from '../http/problem-schema.ts';
import type { createApp } from '../http/route-metadata.ts';
import type { ContentBoardDependencies } from './boards.ts';
import {
  COMMUNITY_POLL_DIRECTORY_ACTION,
  COMMUNITY_POLL_DIRECTORY_GATE,
  COMMUNITY_POLL_DIRECTORY_LIMIT,
  listRealmCommunityPolls,
} from './community-poll-directory.ts';

const options = { additionalProperties: false };
const id = t.String({ format: 'uuid' });
const cursor = t.String({ minLength: 1, maxLength: 4096 });
const state = t.Union([t.Literal('open'), t.Literal('closed')]);
function page() {
  return memoizedValue(page, () =>
    t.Object(
      {
        items: t.Array(
          t.Object(
            {
              threadId: id,
              boardId: id,
              title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
              question: t.String({ minLength: 1, maxLength: 500 }),
              state,
              closesAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
            },
            options,
          ),
          { maxItems: COMMUNITY_POLL_DIRECTORY_LIMIT },
        ),
        next: t.Union([cursor, t.Null()]),
      },
      options,
    ),
  );
}

export function communityPollDirectoryRoutes(app: ReturnType<typeof createApp>, deps: ContentBoardDependencies) {
  return app.get(
    '/v1/realms/:realmId/polls',
    {
      params: t.Object({ realmId: id }, options),
      query: t.Object(
        {
          status: t.Optional(state),
          limit: t.Optional(t.Integer({ minimum: 1, maximum: COMMUNITY_POLL_DIRECTORY_LIMIT })),
          cursor: t.Optional(cursor),
        },
        options,
      ),
      response: {
        200: page(),
        400: problemSchema('invalid_request', 'invalid_cursor'),
        401: problemSchema('authentication_required', 'invalid_credentials'),
        403: problemSchema('forbidden', 'platform_closed', 'account_suspended'),
        404: problemSchema('not_found'),
        409: problemSchema('stale_cursor'),
        503: problemSchema('overloaded', 'deadline_exceeded', 'partition_unavailable', 'dependency_unavailable'),
      },
      detail: {
        operationId: 'thread.list_polls',
        'x-resource-types': ['community.realm'],
        'x-exposure': `gate:${COMMUNITY_POLL_DIRECTORY_GATE}`,
        'x-action': COMMUNITY_POLL_DIRECTORY_ACTION,
        'x-private-response': true,
        // The action catalogue shares Realm read's security. The exact gate requires an account.
        security: [{ bearerAuth: [] }, {}],
      },
    },
    async ({ actor, params: { realmId }, query, admission, job, session, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      if (actor.kind !== 'account') throw new ProblemError('platform_closed');
      const result = await admission.run('normal', job, () =>
        listRealmCommunityPolls(deps, realmId, { actor, deadline: job.deadline }, query),
      );
      session.record({
        partition: result.anchor.partition.partitionNo,
        epoch: result.anchor.epoch,
        position: result.anchor.position,
      });
      return result.value;
    },
  );
}
