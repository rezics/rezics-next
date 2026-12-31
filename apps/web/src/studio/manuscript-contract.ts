import * as v from 'valibot';
import { locales } from '../paraglide/runtime.js';
import type { StudioResult } from './contract';
import {
  hostedDocumentTarget,
  hostedId,
  hostedKey,
  hostedOwnerViewer,
  type HostedDocumentTarget,
} from './hosted-contract';
import { chapterInput, manuscriptInput, manuscriptView, type ManuscriptView } from './manuscript-document';

export { manuscriptInput, manuscriptView, type ManuscriptView };

const cursor = v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096)));
const item = v.strictObject({
  ...hostedDocumentTarget.entries,
  title: manuscriptView.entries.title,
  updatedAt: v.pipe(
    v.string(),
    v.regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/),
    v.check((s) => Number.isFinite(Date.parse(s))),
  ),
});
export const manuscriptPage = v.strictObject({
  headRevisionId: v.exactOptional(hostedId),
  items: v.pipe(v.array(item), v.maxLength(20), v.readonly()),
  nextCursor: cursor,
});

const visit = { expectedViewer: hostedOwnerViewer, locale: v.optional(v.picklist(locales)) };
const book = { catalogueId: hostedId };
const document = { ...book, documentId: hostedId };
const write = { ...visit, idempotencyKey: hostedKey };
export const readDocumentInput = v.strictObject({ ...visit, ...document, revisionId: v.exactOptional(hostedId) });
export const listDocumentsInput = v.strictObject({ ...visit, ...book, cursor });
export const listRevisionsInput = v.strictObject({ ...visit, ...document, cursor });
export const createBookInput = v.strictObject({ ...write, body: manuscriptInput });
export const createDocumentInput = v.strictObject({ ...write, ...book, body: chapterInput });
export const reviseDocumentInput = v.strictObject({
  ...write,
  ...document,
  expectedRevisionId: hostedId,
  titleFromRevisionId: v.exactOptional(hostedId),
  replaceErasedTitle: v.exactOptional(v.literal(true)),
  body: manuscriptInput,
});
export const setVisibilityInput = v.strictObject({
  ...write,
  ...book,
  expectedRevisionId: hostedId,
  visibility: manuscriptView.entries.visibility,
});

export type ManuscriptInput = v.InferOutput<typeof manuscriptInput>;
export type ManuscriptReceipt = HostedDocumentTarget;
export type ManuscriptPage = v.InferOutput<typeof manuscriptPage>;
export type ManuscriptItem = v.InferOutput<typeof item>;

type Read<Input, Output> = (data: Input, signal: AbortSignal) => Promise<StudioResult<Output>>;
type Write<Input, Headers extends unknown[]> = (
  data: Input,
  signal: AbortSignal,
  ...headers: Headers
) => Promise<StudioResult<ManuscriptReceipt>>;

/** Only browser commands cross the session CSRF boundary. Server callers already have an admitted client. */
export interface ManuscriptPort<Headers extends [] | [csrfToken: string]> {
  readDocument: Read<v.InferOutput<typeof readDocumentInput>, ManuscriptView>;
  listDocuments: Read<v.InferOutput<typeof listDocumentsInput>, ManuscriptPage>;
  listRevisions: Read<v.InferOutput<typeof listRevisionsInput>, ManuscriptPage>;
  createBook: Write<v.InferOutput<typeof createBookInput>, Headers>;
  createDocument: Write<v.InferOutput<typeof createDocumentInput>, Headers>;
  reviseDocument: Write<v.InferOutput<typeof reviseDocumentInput>, Headers>;
  setVisibility: Write<v.InferOutput<typeof setVisibilityInput>, Headers>;
}
export type ManuscriptNative = ManuscriptPort<[csrfToken: string]>;
