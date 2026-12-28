import * as v from 'valibot';
import { libraryCsvRecords } from '../csv-records';
import type { Decision, Decisions } from './decisions';
import { GOODREADS_MAX_ROWS } from './limits';
import type { GoodreadsRow } from './native';

// Covers a 2 MiB source even after JSON escaping, plus 5,000 bounded choices.
const maxBytes = 16 * 1024 * 1024;
const format = 'rezics-goodreads-progress-v1';
const cell = v.pipe(v.string(), v.minLength(1), v.maxLength(1024));
const optionalCell = v.nullable(cell);
const action = v.variant('kind', [
  v.strictObject({ kind: v.literal('skip') }),
  v.strictObject({
    kind: v.picklist(['match', 'keep']),
    targetId: v.pipe(v.string(), v.uuid()),
    stateId: v.pipe(v.string(), v.regex(/^(?:[a-z][a-z0-9_.-]{0,63})?$/u)),
  }),
]);
const choice = v.strictObject({
  ordinal: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(GOODREADS_MAX_ROWS - 1)),
  title: cell,
  author: optionalCell,
  isbn: optionalCell,
  isbn13: optionalCell,
  exclusiveShelf: optionalCell,
  ambiguous: v.boolean(),
  action,
});
const envelope = v.strictObject({
  format: v.literal(format),
  reader: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
  choices: v.pipe(v.array(choice), v.minLength(1), v.maxLength(GOODREADS_MAX_ROWS)),
});

export type SavedChoice = v.InferOutput<typeof choice>;
type Fields = Pick<GoodreadsRow, 'title' | 'author' | 'isbn' | 'isbn13' | 'exclusiveShelf'>;

function key(row: Fields) {
  return JSON.stringify([row.title, row.author, row.isbn, row.isbn13, row.exclusiveShelf]);
}

// Only index an already admitted CSV. Mirror the native parser's spreadsheet ISBN wrapper.
// This index locates evidence. Only a fresh native page can supply a candidate or state.
function indexSource(
  csv: string,
  total: number,
  onRow?: (ordinal: number, read: (name: string) => string | null, row: Fields) => void,
) {
  const records = libraryCsvRecords(csv.replace(/^\uFEFF/u, ''), 64);
  const headers = records.next().value?.map((heading) => heading.trim().toLowerCase());
  if (!headers) throw new Error('Missing headings');
  const rows: Fields[] = [];
  const positions = new Map<string, number | null>();
  for (const fields of records) {
    if (rows.length >= total || fields.length !== headers.length) throw new Error('Source changed');
    const read = (name: string) => fields[headers.indexOf(name)]?.trim() || null;
    const isbn = (name: string) =>
      read(name)
        ?.replace(/^="([0-9Xx \t-]*)"$/u, '$1')
        .trim() || null;
    const title = read('title');
    if (!title) throw new Error('Missing title');
    const row = {
      title,
      author: read('author'),
      isbn: isbn('isbn'),
      isbn13: isbn('isbn13'),
      exclusiveShelf: read('exclusive shelf'),
    };
    const id = key(row);
    positions.set(id, positions.has(id) ? null : rows.length);
    onRow?.(rows.length, read, row);
    rows.push(row);
  }
  if (rows.length !== total) throw new Error('Source changed');
  return { rows, positions };
}

// Goodreads custom memberships are comma-separated inside one CSV cell. Preserve case and
// internal spaces. Never project these values, dates or assignments into portable choices.
function customShelves(cell: string, exclusive: string | null) {
  if (cell.length > 4096) return [];
  const names = cell.split(',').map((name) => name.trim());
  if (names.length > 64 || names.some((name) => !name || name.length > 256 || /[\p{Cc}\p{Cf}]/u.test(name))) return [];
  const reserved = new Set(['read', 'currently-reading', 'to-read', exclusive?.toLowerCase()]);
  return [...new Set(names.filter((name) => !reserved.has(name.toLowerCase())))];
}

export function sourceEvidence(csv: string, total: number) {
  const shelves = new Map<number, string[]>();
  const days = new Map<number, string | null>();
  const { rows } = indexSource(csv, total, (ordinal, read, row) => {
    const cell = read('bookshelves');
    if (cell) {
      const names = customShelves(cell, row.exclusiveShelf);
      if (names.length) shelves.set(ordinal, names);
    }
    const date = read('date read'),
      count = read('read count');
    if (date)
      days.set(
        ordinal,
        (!count || count === '1') && /^\d{4}([/-])\d{2}\1\d{2}$/u.test(date) ? date.replaceAll('/', '-') : null,
      );
  });
  // Hold dates on both sides of repeated evidence, including ISBN-10 and its 978 counterpart.
  const first = new Map<string, number>();
  const normalized = (value: string) => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
  if (days.size)
    rows.forEach((row, ordinal) => {
      const identities = new Set([JSON.stringify([normalized(row.title), normalized(row.author ?? '')])]);
      for (const field of [row.isbn, row.isbn13]) {
        if (!field) continue;
        const digits = field.replace(/[\s-]/gu, '').toUpperCase();
        identities.add(digits.length === 10 ? '978' + digits.slice(0, 9) : digits.slice(0, 12));
      }
      for (const id of identities) {
        const other = first.get(id);
        if (other === undefined) first.set(id, ordinal);
        else {
          if (days.has(other)) days.set(other, null);
          if (days.has(ordinal)) days.set(ordinal, null);
        }
      }
    });
  return {
    csv,
    total,
    days,
    shelves,
    author: (item: Receipt) => rows[item.ordinal]?.author,
    matches: (item: Receipt, row: GoodreadsRow | undefined) =>
      !!row &&
      row.ordinal === item.ordinal &&
      row.duplicateOf === null &&
      !!row.rowToken &&
      (row.match === 'exact' || row.match === 'multiple') &&
      rows[item.ordinal] !== undefined &&
      key(rows[item.ordinal]!) === key(row) &&
      row.candidates.some(
        (candidate) =>
          candidate.id === item.targetId &&
          candidate.label === item.edition.label &&
          candidate.existingState === item.stateId,
      ),
  };
}

export type SourceEvidence = ReturnType<typeof sourceEvidence>;
export type Receipt = Extract<Decision, { kind: 'applied' | 'retained' }>;

export async function compareProgress(file: File, reader: string, csv: string, total: number) {
  if (!file.size || file.size > maxBytes) throw new Error('Invalid progress size');
  const input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())) as unknown;
  if (
    !input ||
    typeof input !== 'object' ||
    !('choices' in input) ||
    !Array.isArray(input.choices) ||
    input.choices.length > GOODREADS_MAX_ROWS
  )
    throw new Error('Invalid progress');
  const data = v.parse(envelope, input, { abortEarly: true });
  if (data.reader !== reader || new Set(data.choices.map((item) => item.ordinal)).size !== data.choices.length)
    throw new Error('Incompatible progress');
  const { positions } = indexSource(csv, total);
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const item of data.choices) {
    const id = key(item);
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  const mapped = new Map<number, SavedChoice>();
  const items = data.choices.map((item) => {
    const id = key(item);
    const current = item.ambiguous || repeated.has(id) ? null : positions.get(id);
    if (current != null) mapped.set(current, item);
    return { item, current };
  });
  return { items, mapped };
}

export type Comparison = Awaited<ReturnType<typeof compareProgress>>;

export function suggestion(row: GoodreadsRow, comparison: Comparison | null) {
  const item = comparison?.mapped.get(row.ordinal);
  return item && key(item) === key(row) && row.duplicateOf === null ? item : undefined;
}

export function progressFile(
  reader: string,
  csv: string,
  total: number,
  decisions: Decisions,
  comparison: Comparison | null,
) {
  const { rows, positions } = indexSource(csv, total);
  const choices: SavedChoice[] = [];
  rows.forEach((row, ordinal) => {
    const decision = decisions.get(ordinal);
    const previous = comparison?.mapped.get(ordinal);
    if (!decision && !previous) return;
    // Explicit projection only. Never serialize a decision, preview or review response.
    const action: SavedChoice['action'] = !decision
      ? previous!.action
      : decision.kind === 'skipped'
        ? { kind: 'skip' }
        : {
            kind: decision.kind === 'retained' || decision.kind === 'applied' ? 'keep' : 'match',
            targetId: decision.targetId,
            stateId: decision.stateId,
          };
    choices.push({ ...row, ordinal, ambiguous: positions.get(key(row)) === null, action });
  });
  const data = v.parse(envelope, { format, reader, choices });
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  if (blob.size > maxBytes) throw new Error('Progress too large');
  return blob;
}
