import * as v from 'valibot';
import { readingAddressSchema } from '../../books/reader/checkpoint-api';
import { hostedId } from '../../books/reader/native-api';

export const passageNotebookBytes = 512 * 1024;
export const passageNotebookSelectionLimit = 20;
export const passageNotebookCursorLimit = 4096;
const passageNotebookRowLimit = 128;

const passageNotebookSchema = v.strictObject({
  format: v.literal('https://rezics.com/formats/passage-notebook'),
  version: v.literal(1),
  sourceAccountId: hostedId,
  rows: v.pipe(
    v.array(
      v.strictObject({
        sourceBookmarkId: hostedId,
        name: v.pipe(
          v.string(),
          v.minLength(1),
          v.maxLength(96),
          v.check((value) => value === value.trim() && value.isWellFormed() && !/\p{Cc}/u.test(value)),
        ),
        address: readingAddressSchema({
          documentPosition: v.strictObject({
            blockId: v.pipe(
              v.string(),
              v.minLength(1),
              v.maxLength(128),
              v.check((value) => value.isWellFormed() && !/[\u0000-\u001f\u007f]/.test(value)),
            ),
            offset: v.literal(0),
          }),
        }),
      }),
    ),
    v.maxLength(passageNotebookRowLimit),
    v.check((rows) => new Set(rows.map(passageNotebookRowIdentity)).size === rows.length),
  ),
});

export type PassageNotebook = v.InferOutput<typeof passageNotebookSchema>;
export type PassageNotebookSelection = { notebook: PassageNotebook; ordinals: number[] };
export type PassageNotebookStatus = 'ready' | 'already_imported' | 'unavailable' | 'full' | 'restored';
export type PassageNotebookResult = { ordinal: number; status: PassageNotebookStatus };

export function passageNotebookRowIdentity({
  sourceBookmarkId,
  address,
}: {
  sourceBookmarkId: string;
  address: { catalogueId: string; publicationRevisionId: string };
}): string {
  return `${address.catalogueId}/${address.publicationRevisionId}/${sourceBookmarkId}`;
}

export function passageNotebookText(notebook: PassageNotebook): string {
  const text = JSON.stringify(notebook);
  if (new TextEncoder().encode(text).byteLength > passageNotebookBytes) throw new Error('Passage Notebook size');
  return text;
}

export function parsePassageNotebook(value: unknown): PassageNotebook {
  const notebook = v.parse(passageNotebookSchema, value);
  passageNotebookText(notebook);
  return notebook;
}

const cursorSchema = v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(passageNotebookCursorLimit)));
const pageSchema = v.strictObject({ notebook: passageNotebookSchema, nextCursor: cursorSchema });

export function parsePassageNotebookCursor(value: unknown) {
  return v.parse(cursorSchema, value);
}

/** Only the inner notebook is a recoverable file. Never serialize the transport cursor into it. */
export function parsePassageNotebookPage(value: unknown, reader: string, cursor: string | null) {
  const { notebook, nextCursor } = v.parse(pageSchema, value);
  if (
    notebook.sourceAccountId !== reader ||
    (nextCursor !== null && nextCursor === cursor) ||
    (!notebook.rows.length && (cursor !== null || nextCursor !== null))
  )
    throw new Error('Invalid Passage Notebook page');
  passageNotebookText(notebook);
  return { notebook, nextCursor };
}

export function readPassageNotebook(bytes: Uint8Array): PassageNotebook {
  if (bytes.byteLength > passageNotebookBytes) throw new Error('Passage Notebook size');
  return parsePassageNotebook(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown);
}

export function validPassageNotebookOrdinals(value: unknown, rowCount: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= passageNotebookSelectionLimit &&
    new Set(value).size === value.length &&
    value.every(
      (ordinal: unknown) =>
        typeof ordinal === 'number' && Number.isInteger(ordinal) && ordinal >= 0 && ordinal < rowCount,
    )
  );
}

const resultSchema = v.strictObject({
  rows: v.pipe(
    v.array(
      v.strictObject({
        ordinal: v.pipe(v.number(), v.integer()),
        status: v.picklist(['ready', 'already_imported', 'unavailable', 'full', 'restored']),
      }),
    ),
    v.maxLength(passageNotebookSelectionLimit),
  ),
});

export function parsePassageNotebookResults(
  value: unknown,
  ordinals: readonly number[],
  stage: 'preview' | 'restore',
): PassageNotebookResult[] {
  const { rows } = v.parse(resultSchema, value);
  const remaining = new Set(ordinals);
  for (const { ordinal, status } of rows) {
    if (!remaining.delete(ordinal) || (stage === 'preview' ? status === 'restored' : status === 'ready'))
      throw new Error('Passage Notebook result');
  }
  if (remaining.size) throw new Error('Incomplete Passage Notebook result');
  return rows;
}
