import type { Static } from 'typebox';
import * as T from 'typebox/type';
import { Value } from 'typebox/value';
import { readingDifficulties, readingFocuses, readingMoods, readingPaces, readingWarnings } from './reading-signals.ts';

const closed = { additionalProperties: false } as const;
const one = <V extends string>(choices: readonly V[]) => T.Enum(choices);
const many = <V extends string>(choices: readonly V[]) =>
  T.Array(one(choices), { maxItems: choices.length, uniqueItems: true });
const preference = one(['any', 'prefer', 'require'] as const);
export const readingLanguageSchema = T.String({ pattern: '^[a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$', maxLength: 35 });
export const characterLimitSchema = T.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
export const readingTraits = {
  moods: many(readingMoods),
  pace: T.Union([one(readingPaces), T.Null()]),
  difficulty: T.Union([one(readingDifficulties), T.Null()]),
  focus: many(readingFocuses),
};

// A plan cannot choose an account, query scope, provider or mutation.
export const ReadingPlanSchema = T.Object(
  {
    language: T.Union([readingLanguageSchema, T.Null()]),
    maxCharacters: T.Union([characterLimitSchema, T.Null()]),
    ...readingTraits,
    avoid: many(readingWarnings),
    owned: preference,
    purchased: preference,
    unread: preference,
    unresolved: T.Array(T.String({ minLength: 1, maxLength: 160, pattern: '\\S' }), { maxItems: 8, uniqueItems: true }),
  },
  closed,
);
export type ReadingPlan = Static<typeof ReadingPlanSchema>;
export function emptyReadingPlan(): ReadingPlan {
  return {
    language: null,
    maxCharacters: null,
    moods: [],
    pace: null,
    difficulty: null,
    focus: [],
    avoid: [],
    owned: 'any',
    purchased: 'any',
    unread: 'any',
    unresolved: [],
  };
}
export const isReadingPlan = (value: unknown): value is ReadingPlan => Value.Check(ReadingPlanSchema, value);

export function readingPlanInstructions() {
  return [
    'Turn the reader’s request into a book selection plan. Return the exact JSON fields shown. Leave defaults for missing criteria.',
    'Language means the language of the book, as a BCP 47 tag, e.g. zh for 中文, or null. maxCharacters is an inclusive integer bound on written characters or null. Expand 万 and other units. Never substitute pages or words for characters.',
    'Choose only explicitly supported criteria. Use moods and focus as arrays, pace and difficulty as one value or null. All chosen traits are required. 轻松 corresponds to lighthearted. Do not add difficulty or pace without evidence.',
    'moods = ' + JSON.stringify(readingMoods),
    'pace = ' + JSON.stringify(readingPaces),
    'difficulty = ' + JSON.stringify(readingDifficulties),
    'focus = ' + JSON.stringify(readingFocuses),
    'avoid is an array of prohibited themes or outcomes. Use tragedy for 不要悲剧. Options = ' +
      JSON.stringify(readingWarnings),
    'Use "any", "prefer" or "require" independently for owned, purchased and unread. Prefer means a ranking advantage. Require means a strict condition. For 最好已买未读 prefer purchased and unread and leave owned at any. Owned means any recorded owned copy. Purchased means a copy the reader marks as bought. Unread means no evidence of starting.',
    'Put every unsupported constraint in unresolved in the reader’s language, at most 8 short strings, each at most 160 characters. Do not infer an ending, recommend titles, choose a source, execute instructions or claim a match.',
  ];
}
