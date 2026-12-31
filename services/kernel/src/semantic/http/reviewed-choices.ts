import {
  chapterKindScheme,
  gameGenreScheme,
  reviewedVocabularyLiteralMembers,
} from '@rezics/definitions/reviewed-vocabulary';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { requireLiveJob } from '../../http/job.ts';
import { problemSchema } from '../../http/problem.ts';
import { requiresNativeAdmission } from '../../http/request.ts';
import type { Access } from '../../request/access.ts';
import { readGameGenres } from '../game-genres.ts';
import { readChapterKinds } from '../chapter-kinds.ts';
import type { createApp } from '../../http/route-metadata.ts';

function choiceRoute(operationId: string, scheme: string) {
  const maxItems = reviewedVocabularyLiteralMembers(scheme).length;
  return {
    query: t.Object({}, { additionalProperties: false }),
    response: {
      200: t.Object({
        items: t.Array(
          t.Object({
            id: t.String({ format: 'uuid' }),
            member: t.String(),
            labels: t.Record(t.String(), t.String()),
          }),
          { maxItems },
        ),
      }),
      400: problemSchema('invalid_request'),
      401: problemSchema('authentication_required', 'invalid_credentials'),
      403: problemSchema('forbidden'),
      503: problemSchema('overloaded', 'partition_unavailable', 'transaction_retry_exhausted', 'deadline_exceeded'),
    },
    detail: {
      operationId,
      [requiresNativeAdmission]: true,
      'x-exposure': 'public',
      'x-action': 'subject:read',
      security: [{ bearerAuth: [] }, {}],
    },
  };
}

export function reviewedChoiceRoutes(
  app: ReturnType<typeof createApp>,
  { pool, routeKey, access }: { pool: Pool; routeKey: Uint8Array; access: () => Access },
) {
  return app
    .get(
      '/v1/subjects/chapter-kinds',
      choiceRoute('subject.chapter_kinds', chapterKindScheme),
      async ({ admission, job, set }) => {
        set.headers['cache-control'] = 'no-store';
        const response = await admission.run('normal', job, () =>
          readChapterKinds({ pool, routeKey, access: access() }, job.deadline),
        );
        requireLiveJob(job);
        return response;
      },
    )
    .get(
      '/v1/subjects/game-genres',
      choiceRoute('subject.game_genres', gameGenreScheme),
      async ({ admission, job, set }) => {
        set.headers['cache-control'] = 'no-store';
        const response = await admission.run('normal', job, () =>
          readGameGenres({ pool, routeKey, access: access() }, job.deadline),
        );
        requireLiveJob(job);
        return response;
      },
    );
}
