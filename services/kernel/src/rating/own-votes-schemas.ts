import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { SubjectSummarySchema } from '../semantic/adapters/public-summary-schema.ts';
import { VoteAudienceSchema, RatingQuestionResponseSchema, RatingVoteResponseSchema } from './vote-response-schemas.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const path = t.String();
export const OwnVoteActionsSchema = t.Union([
  t.Object({ state: t.Literal('editable'), put: path, clear: path, readback: path }, closed),
  t.Object(
    {
      state: t.Literal('clear_only'),
      reason: t.Literal('target_changed'),
      clear: path,
      readback: path,
    },
    closed,
  ),
  t.Object(
    {
      state: t.Literal('retired'),
      reason: t.Literal('question_retired'),
      clear: path,
      readback: path,
    },
    closed,
  ),
  t.Object(
    {
      state: t.Literal('unavailable'),
      reason: t.Union([t.Literal('merged_source'), t.Literal('identity_pending'), t.Literal('read_only')]),
    },
    closed,
  ),
]);
export function OwnVotesPageSchema() {
  return memoizedValue(OwnVotesPageSchema, () =>
    t.Object(
      {
        viewer: t.Object({ accountId: id }, closed),
        votes: t.Array(
          t.Object(
            {
              targetId: id,
              questionId: id,
              subject: SubjectSummarySchema,
              subjectHref: path,
              question: RatingQuestionResponseSchema,
              realmTitle: t.Optional(t.String({ minLength: 1, maxLength: 1024 })),
              own: RatingVoteResponseSchema,
              actions: OwnVoteActionsSchema,
            },
            closed,
          ),
          { maxItems: 20 },
        ),
        next: t.Union([t.String(), t.Null()]),
      },
      closed,
    ),
  );
}
const cursor = t.Optional(t.String({ minLength: 1, maxLength: 4096 }));
export function OwnVotesPageQuerySchema() {
  return memoizedValue(OwnVotesPageQuerySchema, () =>
    t.Object({ cursor, audience: t.Optional(VoteAudienceSchema) }, closed),
  );
}
export const PublicVotesPageQuerySchema = t.Object({ cursor }, closed);
export function PublicVotesPageSchema() {
  return memoizedValue(PublicVotesPageSchema, () =>
    t.Object(
      {
        account: t.Object({ accountId: id, handle: t.String({ minLength: 1 }) }, closed),
        votes: t.Array(
          t.Object(
            { subject: SubjectSummarySchema, question: RatingQuestionResponseSchema, units: t.Integer() },
            closed,
          ),
          { maxItems: 20 },
        ),
        next: t.Union([t.String(), t.Null()]),
      },
      closed,
    ),
  );
}
