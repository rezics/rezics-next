import { checkDocument, type DocumentSnapshot } from '@rezics/document';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import {
  choiceLimits,
  isChoice,
  type Choice,
  isSaveChange,
  type SaveChange,
  type SavePage,
  type GuestRoute,
} from '@rezics/narrata';
import * as v from 'valibot';
import type { HostedBookSearch } from '../books/reader/address';
import type { BookLanguagePreference } from '../books/reader/languages';
import { hostedId } from '../books/reader/native-api';
import type { saveStatus } from './saved-editions';
import type { Locale } from '../paraglide/runtime';

export const narrataApiPrefix = '/api/narrata/';
export type Edition = { catalogueId: string; release: string };
export type ReaderScope = Edition & {
  gamebookEntryId: string;
  locale: Locale;
  readerOrigin?: HostedBookSearch | undefined;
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
const chapterFields = {
  occurrenceId: hostedId,
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
  language: v.nullable(language),
  href: v.pipe(v.string(), v.regex(/^\/[a-zA-Z-]+\/books\/[a-f0-9-]+\/read\?/)),
};
export const chapterData = v.strictObject({
  ...chapterFields,
  document: v.custom<DocumentSnapshot>(checkDocument),
});
export const chapterProgram = v.strictObject({
  ...chapterFields,
  choices: v.pipe(v.array(v.custom<Choice>(isChoice)), v.maxLength(choiceLimits.points)),
});
export const saveRequest = v.strictObject({
  key: v.pipe(v.string(), v.uuid()),
  input: v.custom<SaveChange>(isSaveChange),
});
export type ChapterProgram = v.InferOutput<typeof chapterProgram>;
export type ChapterData = v.InferOutput<typeof chapterData>;
export type LanguagePage = v.InferOutput<typeof languagePage>;
export type SaveRequest = v.InferOutput<typeof saveRequest>;
export type TrialOffer = { id: string; route: GuestRoute; pending?: SaveRequest; dismiss(): boolean };
export type GamebookSource = {
  anchorKey?: string;
  trial?: 'tab' | 'page';
  readonly offer?: TrialOffer | undefined;
  chapter(id: string, preference?: BookLanguagePreference): Promise<ChapterData>;
  program(id: string, preference?: BookLanguagePreference, signal?: AbortSignal): Promise<ChapterProgram>;
  languages(id: string, cursor?: string): Promise<LanguagePage>;
  read(step?: number, signal?: AbortSignal): Promise<SavePage>;
  status?(signal: AbortSignal): Promise<v.InferOutput<typeof saveStatus>>;
  hints?(keys: string[], generation: number, revision: number, signal: AbortSignal): Promise<readonly string[]>;
  save(request: SaveRequest): Promise<SavePage>;
};
export class ReaderFailure extends Error {
  constructor(
    readonly kind: 'conflict' | 'limit' | 'denied' | 'unavailable' | 'uncertain',
    readonly applied = false,
    readonly retryAfter?: number,
  ) {
    super('Gamebook read or save failed: ' + kind);
  }
}
