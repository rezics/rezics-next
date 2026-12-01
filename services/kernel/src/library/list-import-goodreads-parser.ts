export const GOODREADS_CSV_MAX_BYTES = 2 * 1024 * 1024;
export const GOODREADS_CSV_MAX_ROWS = 5_000;

const maxColumns = 64;
const maxRetainedCellLength = 1_024;

export type GoodreadsCsvRow = {
  ordinal: number;
  title: string;
  author: string | null;
  isbn: string | null;
  isbn13: string | null;
  exclusiveShelf: string | null;
};

const failures = {
  invalid_text: 'Expected UTF-8 text',
  too_large: 'Upload exceeds 2 MiB',
  invalid_header: 'Expected a Title column and unique, nonempty headings',
  malformed_csv: 'Malformed CSV or too many columns',
  too_many_rows: 'Upload exceeds 5,000 rows',
  invalid_row: 'Expected the declared columns, a title and source fields of at most 1,024 characters',
} as const;

export class GoodreadsCsvError extends Error {
  constructor(
    readonly code: keyof typeof failures,
    readonly ordinal: number | null = null,
  ) {
    super(`Goodreads CSV${ordinal === null ? '' : ` row ${ordinal + 1}`}: ${failures[code]}`);
  }
}

function* records(csv: string): Generator<string[]> {
  let cursor = csv.charCodeAt(0) === 0xfeff ? 1 : 0;
  let recordIndex = -1;
  const malformed = () => new GoodreadsCsvError('malformed_csv', recordIndex < 0 ? null : recordIndex);

  while (cursor < csv.length) {
    if (csv[cursor] === '\n' || csv[cursor] === '\r') {
      if (csv[cursor++] === '\r' && csv[cursor] === '\n') cursor++;
      continue;
    }

    const cells: string[] = [];
    while (true) {
      if (cells.length === maxColumns) throw malformed();
      if (csv[cursor] === '"') {
        const start = ++cursor;
        while (true) {
          cursor = csv.indexOf('"', cursor);
          if (cursor === -1) throw malformed();
          if (csv[cursor + 1] !== '"') break;
          cursor += 2;
        }
        cells.push(csv.slice(start, cursor++).replaceAll('""', '"'));
      } else {
        const start = cursor;
        while (cursor < csv.length && !isSeparator(csv[cursor]!)) {
          if (csv[cursor] === '"') throw malformed();
          cursor++;
        }
        cells.push(csv.slice(start, cursor));
      }

      const separator = csv[cursor++];
      if (separator === ',') continue;
      if (separator !== undefined && separator !== '\r' && separator !== '\n') throw malformed();
      if (separator === '\r' && csv[cursor] === '\n') cursor++;
      yield cells;
      recordIndex++;
      break;
    }
  }
}

function isSeparator(character: string): boolean {
  return character === ',' || character === '\n' || character === '\r';
}

function readIsbn(cell: string | null): string | null {
  if (!cell) return null;
  // Goodreads surrounds numeric text with a spreadsheet wrapper to keep leading zeros.
  const wrapped = /^="([0-9Xx \t-]*)"$/.exec(cell);
  return wrapped ? wrapped[1]!.trim() || null : cell;
}

export function parseGoodreadsCsv(csv: string): GoodreadsCsvRow[] {
  if (Buffer.byteLength(csv) > GOODREADS_CSV_MAX_BYTES) throw new GoodreadsCsvError('too_large');
  if (!csv.isWellFormed() || csv.includes('\0')) throw new GoodreadsCsvError('invalid_text');
  const recordReader = records(csv);
  const first = recordReader.next();
  if (first.done) throw new GoodreadsCsvError('invalid_header');
  const headings = first.value.map((heading) => heading.trim().toLowerCase());
  const columns = new Map(headings.map((heading, index) => [heading, index]));
  if (!columns.has('title') || columns.has('') || columns.size !== headings.length)
    throw new GoodreadsCsvError('invalid_header');

  const rows: GoodreadsCsvRow[] = [];
  for (const cells of recordReader) {
    const ordinal = rows.length;
    if (ordinal === GOODREADS_CSV_MAX_ROWS) throw new GoodreadsCsvError('too_many_rows', ordinal);
    if (cells.length !== headings.length) throw new GoodreadsCsvError('invalid_row', ordinal);
    const read = (heading: string) => {
      const column = columns.get(heading);
      if (column === undefined) return null;
      const cell = cells[column]!.trim();
      if (cell.length > maxRetainedCellLength) throw new GoodreadsCsvError('invalid_row', ordinal);
      return cell || null;
    };
    const title = read('title');
    if (!title) throw new GoodreadsCsvError('invalid_row', ordinal);
    rows.push({
      ordinal,
      title,
      author: read('author'),
      isbn: readIsbn(read('isbn')),
      isbn13: readIsbn(read('isbn13')),
      exclusiveShelf: read('exclusive shelf'),
    });
  }
  return rows;
}
