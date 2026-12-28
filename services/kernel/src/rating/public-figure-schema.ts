import { t } from 'elysia';

const closed = { additionalProperties: false } as const;
const nullableDisplayNumber = t.Union([t.Number({ minimum: 0, maximum: 10 }), t.Null()]);

/** Shared subject-page and search-hit transport; units metadata belongs to the question. */
export const PublicFigureSchema = t.Object(
  {
    questionId: t.String({ format: 'uuid' }),
    populationId: t.String({ format: 'uuid' }),
    scale: t.Object({ min: t.Integer(), max: t.Integer(), displayStep: t.Integer({ minimum: 1 }) }, closed),
    count: t.Integer({ minimum: 0 }),
    state: t.Union([t.Literal('ready'), t.Literal('insufficient_data'), t.Literal('updating')]),
    mean: nullableDisplayNumber,
    score: nullableDisplayNumber,
  },
  closed,
);
