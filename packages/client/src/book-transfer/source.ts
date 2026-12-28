import {
  formatJournalDate,
  parseJournalDateText,
  parseProgressSessionJournalPatch,
  sameJournalDate,
  type ProgressSessionJournalDate,
} from '@rezics/progress';
import { libraryCsvRecords } from './csv-records.ts';
import { isBookTransferLabel } from './labels.ts';

export type BookSourceRow = {
  ordinal: number;
  title: string;
  author: string | null;
  isbn: string | null;
  isbn13: string | null;
  exclusiveShelf: string | null;
  state: 'completed' | 'planned' | 'in_progress' | 'paused' | 'dropped' | null;
  startDate: ProgressSessionJournalDate | null;
  finishDate: ProgressSessionJournalDate | null;
  units: number | null;
  reflection: string | null;
  labels: string[];
  issues: string[];
  duplicateOf: number | null;
};

const columns = {
  goodreads: {
    author: 'Author',
    shelf: 'Exclusive Shelf',
    finish: 'Date Read',
    rating: 'My Rating',
    review: 'My Review',
    labels: 'Bookshelves',
  },
  storygraph: {
    author: 'Authors',
    shelf: 'Read Status',
    finish: 'Last Date Read',
    rating: 'Star Rating',
    review: 'Review',
    labels: 'Tags',
  },
};
type Provider = keyof typeof columns;
type ReadCell = (name: string) => string;
export const bookTransferBytes = 16 * 1024 * 1024;

function stateFor(shelf: string | null): BookSourceRow['state'] {
  switch (shelf?.toLowerCase()) {
    case 'read':
      return 'completed';
    case 'to-read':
      return 'planned';
    case 'currently-reading':
    case 'currently reading':
      return 'in_progress';
    case 'paused':
      return 'paused';
    case 'did-not-finish':
      return 'dropped';
    default:
      return null;
  }
}

function labelNames(cell: string, exclusive?: string | null) {
  if (cell.length > 4096) return null;
  const names = cell.split(',').map((name) => name.trim());
  if (names.length > 64 || names.some((name) => !name || name.length > 256 || /[\p{Cc}\p{Cf}]/u.test(name)))
    return null;
  // StoryGraph tags have no reserved shelf names.
  const reserved = new Set(
    exclusive === undefined ? [] : ['read', 'currently-reading', 'to-read', exclusive?.toLowerCase()],
  );
  return [...new Set(names.filter((name) => !reserved.has(name.toLowerCase())))];
}

/** Preserve case and internal spaces for the existing Goodreads shelf picker. */
export function customShelves(cell: string, exclusive: string | null) {
  return labelNames(cell, exclusive) ?? [];
}

function day(value: string) {
  return /^\d{4}([/-])\d{2}\1\d{2}$/u.test(value) ? parseJournalDateText(value.replaceAll('/', '-')) : null;
}

function readingDates(provider: Provider, read: ReadCell, state: BookSourceRow['state'], issues: string[]) {
  const field = columns[provider].finish;
  const last = read(field);
  const dates = provider === 'storygraph' ? read('Dates Read') : '';
  const count = read('Read Count');
  const completed = state === 'completed';
  const conflict = count !== '' && count !== (completed ? '1' : '0');
  if (conflict) issues.push('Read Count');

  // One row can describe several reads. Never substitute the latest day for an ambiguous occurrence.
  const range = /^(\d{4}[/-]\d{2}[/-]\d{2})\s*-\s*(\d{4}[/-]\d{2}[/-]\d{2})$/u.exec(dates);
  const startDate = range ? day(range[1]!) : null;
  const finishDate = day(range ? range[2]! : dates || last);
  if (
    !completed ||
    conflict ||
    !finishDate ||
    (range && !startDate) ||
    (startDate && formatJournalDate(startDate) > formatJournalDate(finishDate)) ||
    (last && dates && !sameJournalDate(day(last), finishDate))
  ) {
    if (last || (completed && !dates)) issues.push(field);
    if (dates) issues.push('Dates Read');
    return { startDate: null, finishDate: null };
  }
  return { startDate, finishDate };
}

function ratingUnits(provider: Provider, stars: string, issues: string[]) {
  if (!stars || (provider === 'goodreads' && stars === '0')) return null;
  const units = Number(stars) * 4;
  const syntax = provider === 'goodreads' ? /^[1-5]$/u : /^[0-5](?:\.(?:0|00|25|5|50|75))?$/u;
  if (syntax.test(stars) && parseProgressSessionJournalPatch({ revision: 0, assessment: { units } }).ok) return units;
  issues.push(columns[provider].rating);
  return null;
}

function identifier(text: string) {
  return text.replace(/^="([0-9Xx \t-]*)"$/u, '$1').trim() || null;
}

// Compare the twelve data digits of a checked ISBN-13. Kernel still owns Edition resolution.
function isbnKey(value: string) {
  if (value.length > 64) return null;
  const digits = value.replace(/[\s-]/gu, '').toUpperCase();
  if (/^97[89]\d{10}$/u.test(digits)) {
    const sum = [...digits].reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
    return sum % 10 === 0 ? digits.slice(0, 12) : null;
  }
  if (!/^\d{9}[\dX]$/u.test(digits)) return null;
  const sum = [...digits].reduce((total, digit, i) => total + (digit === 'X' ? 10 : Number(digit)) * (10 - i), 0);
  return sum % 11 === 0 ? '978' + digits.slice(0, 9) : null;
}

function identify(row: BookSourceRow, provider: Provider, first: Map<string, BookSourceRow>) {
  const keys = new Set<string>();
  for (const field of ['isbn', 'isbn13'] as const) {
    const value = row[field];
    if (!value) continue;
    const key = isbnKey(value);
    if (key) keys.add(key);
    else row.issues.push(provider === 'storygraph' ? 'ISBN/UID' : field.toUpperCase());
  }
  if (keys.size > 1) row.issues.push('ISBN', 'ISBN13');
  if (!keys.size) {
    const normalize = (text: string) => text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
    keys.add(JSON.stringify([normalize(row.title), normalize(row.author ?? '')]));
  }
  for (const key of keys) {
    const other = first.get(key);
    if (!other) first.set(key, row);
    else {
      // A later page can disqualify the first row from bulk approval.
      other.duplicateOf ??= row.ordinal;
      row.duplicateOf ??= other.ordinal;
    }
  }
}

function sourceRow(provider: Provider, ordinal: number, raw: ReadCell): BookSourceRow {
  const read = (name: string) => raw(name).trim();
  const fields = columns[provider];
  const title = read('Title');
  const author = read(fields.author) || null;
  const exclusiveShelf = read(fields.shelf) || null;
  const storygraph = provider === 'storygraph';
  const uid = storygraph ? identifier(read('ISBN/UID')) : null;
  const thirteen = uid !== null && /^\d{13}$/u.test(uid.replace(/[\s-]/gu, ''));
  const isbn = storygraph ? (thirteen ? null : uid) : identifier(read('ISBN'));
  const isbn13 = storygraph ? (thirteen ? uid : null) : identifier(read('ISBN13'));
  if (!title || [title, author, exclusiveShelf, isbn, isbn13].some((cell) => cell && cell.length > 1024))
    throw new Error('Expected a title and catalogue fields of at most 1,024 characters');

  const issues: string[] = [];
  const state = stateFor(exclusiveShelf);
  if (exclusiveShelf && !state) issues.push(fields.shelf);
  const names = read(fields.labels);
  const candidates = names ? labelNames(names, storygraph ? undefined : exclusiveShelf) : [];
  const labels = candidates?.filter(isBookTransferLabel) ?? [];
  if (labels.length !== candidates?.length) issues.push(fields.labels);
  const dates = readingDates(provider, read, state, issues);
  const units = ratingUnits(provider, read(fields.rating), issues);
  const review = raw(fields.review);
  let reflection = review.trim() ? review : null;
  if (reflection && !parseProgressSessionJournalPatch({ revision: 0, reflection }).ok) {
    issues.push(fields.review);
    reflection = null;
  }
  // Private assessments and reflections need an identifiable dated reading.
  if (!dates.finishDate) {
    if (units !== null) issues.push(fields.rating);
    if (reflection !== null) issues.push(fields.review);
  }
  return {
    ordinal,
    title,
    author,
    isbn,
    isbn13,
    exclusiveShelf,
    state,
    ...dates,
    units,
    reflection,
    labels,
    issues,
    duplicateOf: null,
  };
}

/** Parse once locally before reviewing any page. Issues and ignored columns contain names only. */
export function parseBookTransfer(csv: string): { provider: Provider; rows: BookSourceRow[]; ignored: string[] } {
  if (csv.length > bookTransferBytes || new TextEncoder().encode(csv).byteLength > bookTransferBytes)
    throw new Error('Book transfer exceeds 16 MiB');
  if (!csv.isWellFormed() || csv.includes('\0')) throw new Error('Expected UTF-8 text');
  const records = libraryCsvRecords(csv.replace(/^\uFEFF/u, ''), 64);
  const firstRecord = records.next();
  if (firstRecord.done) throw new Error('Expected book headings');
  const headings = firstRecord.value.map((name) => name.trim());
  const positions = new Map(headings.map((name, i) => [name.toLowerCase(), i]));
  if (
    !positions.has('title') ||
    positions.has('') ||
    positions.size !== headings.length ||
    positions.has('read status') === positions.has('exclusive shelf')
  )
    throw new Error('Expected unique headings, Title and either Read Status or Exclusive Shelf');
  const provider = positions.has('read status') ? 'storygraph' : 'goodreads';
  const supported = new Set(
    [
      'Title',
      'Read Count',
      ...Object.values(columns[provider]),
      ...(provider === 'storygraph' ? ['ISBN/UID', 'Dates Read'] : ['ISBN', 'ISBN13']),
    ].map((field) => field.toLowerCase()),
  );
  const ignored = headings.filter((name) => !supported.has(name.toLowerCase()));
  const rows: BookSourceRow[] = [];
  const first = new Map<string, BookSourceRow>();
  for (const cells of records) {
    if (rows.length === 5000) throw new Error('Book transfer exceeds 5,000 rows');
    if (cells.length !== headings.length) throw new Error('Expected the declared number of columns');
    const row = sourceRow(provider, rows.length, (name) => cells[positions.get(name.toLowerCase()) ?? -1] ?? '');
    identify(row, provider, first);
    rows.push(row);
  }
  if (!rows.length) throw new Error('Expected at least one book');
  return { provider, rows, ignored };
}
