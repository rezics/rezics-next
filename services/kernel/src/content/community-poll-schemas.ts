import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { CoverSummarySchema } from '../semantic/contract/summaries.ts';

const closed = { additionalProperties: false };
const id = t.String({ format: 'uuid' });
const question = t.String({ minLength: 1, maxLength: 500 });
const label = t.String({ minLength: 1, maxLength: 200 });
const date = t.String({ format: 'date-time' });
const text = t.Object({ kind: t.Literal('text'), label }, closed);
const subject = { kind: t.Literal('subject'), subjectId: id };
const selection = t.Union([id, t.Null()]);
const revision = t.Integer({ minimum: 0, maximum: 2147483647 });

export const CommunityPollInputSchema = t.Object(
  {
    question,
    options: t.Array(t.Union([text, t.Object(subject, closed)]), { minItems: 2, maxItems: 16 }),
    closesAt: t.Optional(date),
  },
  closed,
);

export const CommunityPollBallotInputSchema = t.Object({ optionId: selection, expectedRevision: revision }, closed);

export function CommunityPollResponseSchema() {
  return memoizedValue(CommunityPollResponseSchema, () =>
    t.Object(
      {
        poll: t.Union([
          t.Null(),
          t.Object(
            {
              question,
              state: t.Union([t.Literal('open'), t.Literal('closed')]),
              closesAt: t.Union([date, t.Null()]),
              options: t.Array(
                t.Object(
                  {
                    id,
                    count: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
                    target: t.Union([
                      text,
                      t.Object(
                        { ...subject, title: t.Union([t.String(), t.Null()]), cover: CoverSummarySchema },
                        closed,
                      ),
                    ]),
                  },
                  closed,
                ),
                { maxItems: 16 },
              ),
              own: t.Union([t.Null(), t.Object({ optionId: selection, revision, hasSelection: t.Boolean() }, closed)]),
              actions: t.Object({ vote: t.Boolean(), close: t.Boolean() }, closed),
            },
            closed,
          ),
        ]),
      },
      closed,
    ),
  );
}
