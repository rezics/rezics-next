import { t } from 'elysia';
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
export const PersonalQuestionInput = t.Object(text, closed);
export const PersonalQuestionCreated = t.Object({ id }, closed);
export const PersonalQuestionQuery = t.Object(
  {
    targetId: id,
    questionId: t.Optional(id),
    state: t.Optional(state),
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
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
export const PersonalQuestionPage = t.Object(
  {
    targetId: id,
    questions: t.Array(
      t.Object(
        {
          id,
          ...text,
          lifecycle: RatingQuestionLifecycleSchema,
          grain: t.Literal('work'),
          targetChanged: t.Boolean(),
          scale: t.Object({ min: t.Literal(0), max: t.Literal(10), displayStep: t.Literal(1) }, closed),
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
