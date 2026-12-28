import type { Static } from 'typebox';
import * as T from 'typebox/type';
import { Value } from 'typebox/value';

export const readingCohorts = ['read', 'planned', 'owned', 'abandoned'] as const;
export const readingDetails = ['activity', 'catalogue', 'feedback', 'both'] as const;
const closed = { additionalProperties: false } as const;
const cohort = T.Unsafe<(typeof readingCohorts)[number]>(T.Union(readingCohorts.map((key) => T.Literal(key))));
const detail = T.Unsafe<(typeof readingDetails)[number]>(T.Union(readingDetails.map((key) => T.Literal(key))));
const year = T.Integer({ minimum: 1, maximum: 9999 });
const cursor = T.String({ minLength: 1, maxLength: 2048 });
export const ReadingReportQuerySchema = T.Object(
  {
    year,
    cohort,
    detail,
    cursor: T.Optional(cursor),
    titles: T.Optional(T.Literal('show')),
    scores: T.Optional(T.Literal('compare')),
    repeat: T.Optional(T.Literal('classify')),
    match: T.Optional(T.Literal('owned')),
  },
  closed,
);

const amount = T.Union([T.Null(), T.String({ pattern: '^[0-9]{1,32}(\\.[0-9]{1,6})?$' })]);
const textCount = T.Union([T.Null(), T.String({ pattern: '^(?:0|[1-9][0-9]{0,31})$' })]);
const term = T.Object(
  {
    id: T.String({ pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' }),
    label: T.String({ minLength: 1, maxLength: 96 }),
  },
  closed,
);
const terms = T.Array(term, { maxItems: 12 });
const codes = T.Array(T.String({ minLength: 1, maxLength: 96 }), { maxItems: 12 });
const dimensions = T.Object(
  {
    country: terms,
    tag: terms,
    genre: terms,
    author: terms,
    language: codes,
    pages: T.Union([T.Null(), T.String({ pattern: '^[1-9][0-9]{0,31}$' })]),
    words: textCount,
    characters: textCount,
    book: T.Union([term, T.Null()]),
    edition: T.Union([term, T.Null()]),
    editionYear: T.Union([year, T.Null()]),
    translator: terms,
    originalLanguage: T.Union([T.String({ maxLength: 128 }), T.Null()]),
    publishedYear: T.Union([year, T.Null()]),
    publication: T.Union([
      T.Literal('serialized'),
      T.Literal('ongoing'),
      T.Literal('paused'),
      T.Literal('cancelled'),
      T.Literal('completed'),
      T.Literal('reopened'),
      T.Null(),
    ]),
  },
  closed,
);
const feedback = T.Object(
  {
    mood: T.Array(T.String({ minLength: 1, maxLength: 96 }), { maxItems: 16 }),
    pace: codes,
    difficulty: codes,
    focus: codes,
    warning: codes,
    reason: codes,
  },
  closed,
);
const pair = T.Object(
  {
    questionId: T.Literal('00000000-0000-7000-8000-000000000001'),
    questionRevision: T.Literal(1),
    ownUnits: T.Integer({ minimum: 0, maximum: 20 }),
    globalMean: T.Number({ minimum: 0, maximum: 10 }),
    globalCount: T.Integer({ minimum: 5 }),
    voteRevision: T.Integer({ minimum: 1 }),
    figureRevision: T.String({ maxLength: 128, pattern: '^[1-9][0-9]*$' }),
  },
  closed,
);
const row = T.Object(
  {
    key: T.String({ minLength: 1, maxLength: 64 }),
    title: T.Union([T.String({ minLength: 1, maxLength: 128 }), T.Null()]),
    editionCaption: T.Union([
      T.Object({ edition: term, language: codes, publishedYear: T.Union([year, T.Null()]) }, closed),
      T.Null(),
    ]),
    purchased: T.Union([T.Boolean(), T.Null()]),
    repetition: T.Union([T.Literal('first'), T.Literal('again'), T.Null()]),
    comparison: T.Union([pair, T.Null()]),
    month: T.Union([T.Null(), T.Integer({ minimum: 1, maximum: 12 })]),
    day: T.Union([T.Null(), T.Integer({ minimum: 1, maximum: 31 })]),
    pages: amount,
    seconds: T.Union([T.Null(), T.String({ pattern: '^[0-9]{1,32}$' })]),
    percent: amount,
    totalPages: amount,
    score: T.Union([T.Null(), T.Integer({ minimum: 0, maximum: 20 })]),
    dimensions: T.Union([dimensions, T.Null()]),
    feedback: T.Union([feedback, T.Null()]),
  },
  closed,
);

export const ReadingReportPageSchema = T.Object(
  {
    year,
    cohort,
    detail,
    revision: T.String({ minLength: 1, maxLength: 64 }),
    rows: T.Array(row, { maxItems: 64 }),
    examined: T.Integer({ minimum: 0, maximum: 64 }),
    unsupported: T.Integer({ minimum: 0, maximum: 64 }),
    next: T.Union([cursor, T.Null()]),
  },
  closed,
);
export type ReadingReportQuery = Static<typeof ReadingReportQuerySchema>;
export type ReadingReportPage = Static<typeof ReadingReportPageSchema>;
export type ReadingObservation = ReadingReportPage['rows'][number];
export function isReadingReportQuery(value: unknown): value is ReadingReportQuery {
  return Value.Check(ReadingReportQuerySchema, value);
}
export function isReadingReportPage(value: unknown, query: ReadingReportQuery): value is ReadingReportPage {
  return (
    Value.Check(ReadingReportPageSchema, value) &&
    value.year === query.year &&
    value.cohort === query.cohort &&
    value.detail === query.detail &&
    value.examined >= value.rows.length + value.unsupported &&
    (value.next === null || (value.examined > 0 && value.next !== query.cursor)) &&
    value.rows.every(
      (row) =>
        (row.day === null || row.month !== null) &&
        (query.titles === 'show' || row.title === null) &&
        (row.editionCaption === null || row.title !== null) &&
        (query.cohort === 'owned' || row.purchased === null) &&
        (query.scores === 'compare' || row.comparison === null) &&
        (query.repeat === 'classify' || row.repetition === null) &&
        (row.dimensions !== null) === (query.detail === 'catalogue' || query.detail === 'both') &&
        (row.feedback !== null) === (query.detail === 'feedback' || query.detail === 'both'),
    )
  );
}
