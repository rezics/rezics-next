import type { Static } from 'typebox';
import * as T from 'typebox/type';
import { Value } from 'typebox/value';
import { FIC_DRAFT_BYTES } from './fic-file.ts';
import { isFicSource } from './fic-source.ts';

export { isFicSource };

export const FIC_PAGE_LIMIT = 20;
export const FIC_POST_LIMIT = 32;
export const FIC_READING_LIMIT = 64;
const closed = { additionalProperties: false } as const;
export const FicIdSchema = T.String({
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
  minLength: 36,
  maxLength: 36,
});
export const FicRevisionSchema = T.Integer({ minimum: 1, maximum: 2_147_483_647 });
const text = (maxLength: number) => T.String({ minLength: 1, maxLength, pattern: '\\S' });
const label = text(160);
const labels = T.Array(text(80), { maxItems: 16, uniqueItems: true });
const date = T.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', minLength: 10, maxLength: 10 });
const timestamp = T.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z$' });
const chapter = T.Integer({ minimum: 0, maximum: 1_000_000 });

export const FicPointSchema = T.Object(
  {
    subjectId: T.Optional(FicIdSchema),
    version: label,
    unit: T.Union([T.Literal('chapter'), T.Literal('episode'), T.Literal('volume'), T.Literal('route')]),
    chapter,
  },
  closed,
);
export type FicPoint = Static<typeof FicPointSchema>;

export const FicReadingSchema = T.Object(
  {
    status: T.Union([T.Literal('reading'), T.Literal('paused'), T.Literal('finished'), T.Literal('dropped')]),
    chapter: T.Optional(chapter),
    startedAt: date,
    finishedAt: T.Optional(date),
    note: T.Optional(text(256)),
  },
  closed,
);
export type FicReading = Static<typeof FicReadingSchema>;

/** One chosen version. All prose belongs to the reader. Protected Posts are references only. */
const fields = {
  label,
  note: T.Optional(text(2000)),
  reason: T.Optional(text(500)),
  version: T.Optional(label),
  source: T.Optional(text(2048)),
  subjectId: T.Optional(FicIdSchema),
  author: T.Optional(label),
  fandom: T.Optional(label),
  fandomId: T.Optional(FicIdSchema),
  characterIds: T.Optional(T.Array(FicIdSchema, { maxItems: 16, uniqueItems: true })),
  characters: T.Optional(labels),
  tags: T.Optional(labels),
  relationship: T.Optional(label),
  language: T.Optional(text(64)),
  warnings: T.Optional(labels),
  completion: T.Optional(T.Union([T.Literal('ongoing'), T.Literal('complete')])),
  words: T.Optional(T.Integer({ minimum: 1, maximum: 1_000_000_000 })),
  chapters: T.Optional(T.Integer({ minimum: 1, maximum: 1_000_000 })),
  rating: T.Optional(T.Integer({ minimum: 1, maximum: 5 })),
  waiting: T.Optional(FicPointSchema),
  canon: T.Optional(FicPointSchema),
  postIds: T.Optional(T.Array(FicIdSchema, { maxItems: FIC_POST_LIMIT, uniqueItems: true })),
  readings: T.Optional(T.Array(FicReadingSchema, { maxItems: FIC_READING_LIMIT })),
};
export const FicDraftSchema = T.Object(fields, closed);
export type FicDraft = Static<typeof FicDraftSchema>;
export const FicUpdateSchema = T.Object({ ...fields, revision: FicRevisionSchema }, closed);
export const FicItemSchema = T.Object(
  {
    ...fields,
    id: FicIdSchema,
    revision: FicRevisionSchema,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  closed,
);
export type FicItem = Static<typeof FicItemSchema>;
export const FicCursorSchema = T.String({ minLength: 1, maxLength: 4096 });
export const FicPageSchema = T.Object(
  {
    items: T.Array(FicItemSchema, { maxItems: FIC_PAGE_LIMIT }),
    next: T.Union([FicCursorSchema, T.Null()]),
  },
  closed,
);
export type FicPage = Static<typeof FicPageSchema>;

function calendarDate(date: string) {
  const at = Date.parse(date);
  return Number.isFinite(at) && !date.startsWith('0000') && new Date(at).toISOString().slice(0, 10) === date;
}

function readingDates(reading: FicReading) {
  return (
    calendarDate(reading.startedAt) &&
    (reading.finishedAt === undefined ||
      (reading.status === 'finished' && calendarDate(reading.finishedAt) && reading.finishedAt >= reading.startedAt))
  );
}

export function isFicPoint(input: unknown): input is FicPoint {
  return Value.Check(FicPointSchema, input);
}
export function isFicReading(input: unknown): input is FicReading {
  return Value.Check(FicReadingSchema, input) && readingDates(input);
}

function validDraft(draft: FicDraft) {
  let validText = true;
  const encoded = JSON.stringify(draft, (_key, value: unknown) => {
    if (typeof value === 'string' && /[\u0000\ud800-\udfff]/u.test(value)) validText = false;
    return value;
  });
  return (
    new TextEncoder().encode(encoded).byteLength <= FIC_DRAFT_BYTES &&
    validText &&
    (draft.source === undefined || isFicSource(draft.source)) &&
    (draft.readings ?? []).every(readingDates)
  );
}

export function isFicDraft(input: unknown): input is FicDraft {
  return Value.Check(FicDraftSchema, input) && validDraft(input);
}
export function isFicItem(input: unknown): input is FicItem {
  if (!Value.Check(FicItemSchema, input)) return false;
  const { id: _id, revision: _revision, createdAt, updatedAt, ...draft } = input;
  return (
    [createdAt, updatedAt].every((at) => Number.isFinite(Date.parse(at)) && new Date(at).toISOString() === at) &&
    validDraft(draft)
  );
}
export function isFicPage(input: unknown): input is FicPage {
  return Value.Check(FicPageSchema, input) && input.items.every(isFicItem);
}
