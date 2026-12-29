import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { SubjectSummarySchema } from '../semantic/adapters/public-summary-schema.ts';
import { RatingQuestionLifecycleSchema } from './vote-response-schemas.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const revision = t.Integer({ minimum: 1, maximum: 2_147_483_647 });
const state = t.Union([t.Literal('active'), t.Literal('retired')]);
const units = t.Union([t.Integer({ minimum: 0, maximum: 10 }), t.Null()]);
const text = {
  label: t.String({ minLength: 1, maxLength: 200 }),
  meaning: t.String({ minLength: 1, maxLength: 2000 }),
};
const cursor = t.Optional(t.String({ minLength: 1, maxLength: 4096 }));
const page = {
  viewer: t.Object({ accountId: id }, closed),
  next: t.Union([t.String(), t.Null()]),
};
export const PersonalDirectoryInput = t.Object({ state, prefix: t.Optional(t.String({ maxLength: 64 })), cursor }, closed);
export const PersonalAnswersInput = t.Object({ questionId: id, cursor }, closed);

export const PersonalQuestionInput = t.Object(text, closed);
export const PersonalQuestionCreated = t.Object({ id }, closed);
export const PersonalQuestionQuery = t.Object(
  {
    targetId: id,
    questionId: t.Optional(id),
    state: t.Optional(state),
    cursor,
  },
  closed,
);
export const PersonalQuestionTransition = t.Object(
  { state, expectedLifecycleRevision: t.Integer({ minimum: 1, maximum: 2_147_483_646 }) },
  closed,
);
export const PersonalAnswerInput = t.Object(
  { units, expectedLifecycleRevision: revision, expectedRevision: t.Union([revision, t.Null()]) },
  closed,
);
export const PersonalAnswerSaved = t.Object({ revision }, closed);

export function personalQuestionPages() {
  return memoizedValue(personalQuestionPages, () => {
    const definition = {
      id,
      ...text,
      lifecycle: RatingQuestionLifecycleSchema,
      grain: t.Literal('work'),
      scale: t.Object({ min: t.Literal(0), max: t.Literal(10), displayStep: t.Literal(1) }, closed),
    };
    const PersonalDirectoryPage = t.Object(
      { ...page, questions: t.Array(t.Object(definition, closed), { maxItems: 20 }) },
      closed,
    );
    const PersonalAnswersPage = t.Object(
      {
        ...page,
        question: t.Object(definition, closed),
        canClear: t.Boolean(),
        answers: t.Array(
          t.Object(
            {
              targetId: id,
              subject: SubjectSummarySchema,
              targetState: t.Union([t.Literal('current'), t.Literal('merged'), t.Literal('retyped')]),
              units: t.Integer({ minimum: 0, maximum: 10 }),
              revision,
              at: t.String({ format: 'date-time' }),
            },
            closed,
          ),
          { maxItems: 20 },
        ),
      },
      closed,
    );
    const PersonalQuestionPage = t.Object(
      {
        targetId: id,
        questions: t.Array(
          t.Object(
            {
              ...definition,
              targetChanged: t.Boolean(),
              answer: t.Union([t.Object({ units, revision }, closed), t.Null()]),
            },
            closed,
          ),
          { maxItems: 20 },
        ),
        next: t.Union([t.String(), t.Null()]),
      },
      closed,
    );
    return { PersonalDirectoryPage, PersonalAnswersPage, PersonalQuestionPage };
  });
}
