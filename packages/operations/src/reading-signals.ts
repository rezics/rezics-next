import type { Static } from 'typebox';
import * as T from 'typebox/type';
import { Value } from 'typebox/value';
import { FicIdSchema } from './fic.ts';

export const readingMoods = [
  'lighthearted',
  'funny',
  'hopeful',
  'uplifting',
  'healing',
  'moving',
  'oppressive',
  'romantic',
  'reflective',
  'adventurous',
  'tense',
  'dark',
  'sad',
  'challenging',
] as const;
export const readingPaces = ['slow', 'steady', 'fast'] as const;
export const readingDifficulties = ['easy', 'moderate', 'demanding'] as const;
export const readingFocuses = ['character', 'plot', 'world'] as const;
export const readingDnfReasons = [
  'pace',
  'style',
  'translation',
  'characters',
  'content',
  'difficulty',
  'lost_interest',
  'timing',
  'other',
] as const;
export const readingWarnings = [
  'tragedy',
  'violence',
  'death',
  'bullying',
  'abuse',
  'sexual_violence',
  'self_harm',
  'discrimination',
  'addiction',
  'sexual_content',
  'animal_harm',
] as const;
export const readingIntensities = ['mention', 'moderate', 'graphic'] as const;
export type ReadingMood = (typeof readingMoods)[number];
export type ReadingPace = (typeof readingPaces)[number];
export type ReadingDifficulty = (typeof readingDifficulties)[number];
export type ReadingFocus = (typeof readingFocuses)[number];
export type ReadingDnfReason = (typeof readingDnfReasons)[number];
export type ReadingWarning = (typeof readingWarnings)[number];
export type ReadingIntensity = (typeof readingIntensities)[number];

// Byline spelling, order and external identifiers do not restrict the scope of an author credit.
const bylineMetadata = new Set(['wdt:P1932', 'schema:position', 'schema:sameAs', 'wdt:P648', 'wdt:P6298', 'wdt:P3180']);
export const readingBylineProperty = (property: string): boolean => bylineMetadata.has(property);

const closed = { additionalProperties: false } as const;
const choice = <V extends string>(values: readonly V[]) => T.Enum(values);
const many = <V extends string>(values: readonly V[]) =>
  T.Array(choice(values), { minItems: 1, maxItems: values.length, uniqueItems: true });
const report = { warning: choice(readingWarnings), intensity: choice(readingIntensities) };
export const ReadingWarningsSchema = T.Array(T.Object(report, closed), {
  maxItems: readingWarnings.length,
  uniqueItems: true,
});
export type ReadingWarnings = Static<typeof ReadingWarningsSchema>;

/** Omitted warnings mean unanswered. Only an explicit empty array records that none were observed. */
export const ReadingFeedbackSchema = T.Object(
  {
    moods: T.Optional(many(readingMoods)),
    pace: T.Optional(choice(readingPaces)),
    difficulty: T.Optional(choice(readingDifficulties)),
    focus: T.Optional(many(readingFocuses)),
    dnfReason: T.Optional(choice(readingDnfReasons)),
    warnings: T.Optional(ReadingWarningsSchema),
  },
  { ...closed, minProperties: 1 },
);
export type ReadingFeedback = Static<typeof ReadingFeedbackSchema>;

export function isReadingWarnings(value: unknown): value is ReadingWarnings {
  return Value.Check(ReadingWarningsSchema, value) && new Set(value.map((item) => item.warning)).size === value.length;
}

export function isReadingFeedback(value: unknown): value is ReadingFeedback {
  return (
    Value.Check(ReadingFeedbackSchema, value) && (value.warnings === undefined || isReadingWarnings(value.warnings))
  );
}

const count = T.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const distribution = <V extends string>(values: readonly V[]) =>
  T.Array(T.Object({ value: choice(values), count }, closed), { maxItems: values.length });
export const ReadingSignalsSchema = T.Object(
  {
    subjectId: FicIdSchema,
    readers: count,
    moods: distribution(readingMoods),
    pace: distribution(readingPaces),
    difficulty: distribution(readingDifficulties),
    focus: distribution(readingFocuses),
    dnfReason: distribution(readingDnfReasons),
    warnings: T.Array(T.Object({ ...report, count }, closed), {
      maxItems: readingWarnings.length * readingIntensities.length,
    }),
    noWarnings: count,
    creator: T.Union([T.Object({ warnings: ReadingWarningsSchema }, closed), T.Null()]),
  },
  closed,
);
export type ReadingSignals = Static<typeof ReadingSignalsSchema>;

export const OwnReadingFeedbackSchema = T.Object(
  {
    subjectId: FicIdSchema,
    revision: FicIdSchema,
    feedback: ReadingFeedbackSchema,
    shared: T.Boolean(),
    creatorCreditId: T.Optional(FicIdSchema),
  },
  closed,
);
export type OwnReadingFeedback = Static<typeof OwnReadingFeedbackSchema>;
export const ReadingFeedbackChangeSchema = T.Object(
  {
    revision: T.Union([FicIdSchema, T.Null()]),
    feedback: ReadingFeedbackSchema,
    shared: T.Boolean(),
    creatorCreditId: T.Optional(FicIdSchema),
  },
  closed,
);
export type ReadingFeedbackChange = Static<typeof ReadingFeedbackChangeSchema>;
