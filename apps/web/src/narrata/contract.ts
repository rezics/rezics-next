import { checkDocument, type DocumentSnapshot } from '@rezics/document';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { isSaveChange, type SaveChange, type SavePage, type SaveReceipt } from '@rezics/narrata';
import * as v from 'valibot';
import type { BookLanguagePreference } from '../books/reader/languages';
import { hostedId } from '../books/reader/native-api';
import type { Locale } from '../paraglide/runtime';

export const narrataApiPrefix = '/api/narrata/';
export type Edition = { catalogueId: string; release: string };
export type ReaderScope = Edition & {
  gamebookEntryId: string;
  locale: Locale;
  preference?: BookLanguagePreference | undefined;
};
const language = v.pipe(
  v.string(),
  v.check((key) => canonicalLanguageKey(key) === key),
);
export const languageCursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
export const languagePage = v.strictObject({
  items: v.pipe(v.array(language), v.maxLength(20)),
  nextCursor: v.nullable(languageCursor),
});
export const chapterData = v.strictObject({
  occurrenceId: hostedId,
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
  language: v.nullable(language),
  href: v.pipe(v.string(), v.regex(/^\/[a-zA-Z-]+\/books\/[a-f0-9-]+\/read\?/)),
  document: v.custom<DocumentSnapshot>(checkDocument),
});
export const saveRequest = v.strictObject({
  key: v.pipe(v.string(), v.uuid()),
  input: v.custom<SaveChange>(isSaveChange),
});
export type ChapterData = v.InferOutput<typeof chapterData>;
export type LanguagePage = v.InferOutput<typeof languagePage>;
export type SaveRequest = v.InferOutput<typeof saveRequest>;
export type GamebookSource = {
  chapter(id: string, preference?: BookLanguagePreference): Promise<ChapterData>;
  languages(id: string, cursor?: string): Promise<LanguagePage>;
  read(step?: number): Promise<SavePage>;
  save(request: SaveRequest): Promise<SaveReceipt>;
};
export class ReaderFailure extends Error {
  constructor(readonly kind: 'conflict' | 'limit' | 'denied' | 'unavailable' | 'uncertain') {
    super('Gamebook read or save failed: ' + kind);
  }
}
