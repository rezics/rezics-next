import { canonicalLanguageKey } from '@rezics/definitions/language';
import * as v from 'valibot';
import { hostedId } from '../books/reader/native-api';

const integer = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
export const earlierSaves = v.pipe(v.string(), v.regex(/^[1-9]\d{0,15}$/));
export const saveStatus = v.strictObject({ generation: integer, revision: integer, writable: v.boolean() });
const progress = {
  catalogueId: hostedId,
  releaseId: hostedId,
  generation: integer,
  revision: integer,
  count: integer,
  cursor: integer,
  language: v.nullable(
    v.pipe(
      v.string(),
      v.maxLength(128),
      v.transform((value) => (canonicalLanguageKey(value) === value ? value : null)),
    ),
  ),
  bookmarks: integer,
  endings: integer,
  updatedAt: v.pipe(v.string(), v.isoTimestamp()),
};
const catalogue = {
  before: v.nullable(earlierSaves),
  usedBytes: integer,
  maxBytes: integer,
  usedRecords: integer,
  maxRecords: integer,
  writable: v.boolean(),
};
const stored = v.pipe(
  v.strictObject(progress),
  v.check((item) => item.cursor <= item.count),
);
export const storedSaves = v.strictObject({ ...catalogue, items: v.pipe(v.array(stored), v.maxLength(8)) });
const item = v.strictObject({
  ...progress,
  title: v.nullable(v.pipe(v.string(), v.maxLength(512))),
  availability: v.picklist(['ready', 'denied', 'unavailable']),
  earlier: v.boolean(),
  latest: v.nullable(hostedId),
});
export const savedEditions = v.strictObject({ ...catalogue, items: v.pipe(v.array(item), v.maxLength(8)) });
export type SavedEdition = v.InferOutput<typeof item>;
export type SavedEditions = v.InferOutput<typeof savedEditions>;
export type SavesTransport = {
  list(before: string | null, signal: AbortSignal): Promise<SavedEditions>;
  status(item: SavedEdition, signal: AbortSignal): Promise<v.InferOutput<typeof saveStatus>>;
  trash(item: SavedEdition, key: string, signal: AbortSignal): Promise<void>;
};
