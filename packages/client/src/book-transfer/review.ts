import type { KernelClient } from '../index.ts';
import type { BookSourceRow } from './source.ts';

type PreviewCall = KernelClient['libraryImports']['goodreads']['$preview']['post'];
export type BookPreviewRow = NonNullable<Awaited<ReturnType<PreviewCall>>['data']>['rows'][number];
export type BookMatch = Pick<BookPreviewRow, 'ordinal' | 'basis' | 'match' | 'candidates'>;
export type BookLookup = Pick<BookSourceRow, 'ordinal' | 'title' | 'author' | 'isbn' | 'isbn13' | 'exclusiveShelf'>;
export type BookChoice = {
  targetId: string;
  edition: string;
  state: string;
  stateLabel: string;
  existing: boolean;
  basis: 'isbn' | 'title';
  automatic: boolean;
};
export type BookConsent = { completions: boolean; ratings: boolean; reviews: boolean; labels: boolean };
export type BookJournal = Pick<BookSourceRow, 'startDate' | 'finishDate' | 'units' | 'reflection'> & {
  complete: boolean;
};
export type BookSelection = {
  lookup: BookLookup;
  choice: BookChoice;
  journal: BookJournal | null;
  labels: string[];
};

// Explicit projection keeps journal text, tags and unrelated export columns local until selected.
export function bookLookup({ ordinal, title, author, isbn, isbn13, exclusiveShelf }: BookSourceRow): BookLookup {
  return { ordinal, title, author, isbn, isbn13, exclusiveShelf };
}

export function bookChoice(match: BookMatch, targetId: string, stateId: string, automatic = false): BookChoice | null {
  const candidate = match.candidates.find((entry) => entry.id === targetId);
  const state = candidate?.states.find((entry) => entry.id === stateId);
  if (
    !candidate ||
    !state ||
    match.basis === 'duplicate' ||
    (candidate.existingState !== null && candidate.existingState !== stateId) ||
    (automatic && (match.basis !== 'isbn' || match.match !== 'exact' || match.candidates.length !== 1))
  )
    return null;
  return {
    targetId,
    edition: candidate.label,
    state: state.id,
    stateLabel: state.label,
    existing: candidate.existingState !== null,
    basis: match.basis,
    automatic,
  };
}

/** Run only after finishing every lookup. A second row can name the very same Edition by another ISBN. */
export function reliableBookChoices(source: BookSourceRow[], matches: BookMatch[]): Map<number, BookChoice> {
  if (matches.length !== source.length) throw new RangeError('Incomplete book preview');
  const selected = new Map<number, BookChoice>();
  const targets = new Map<string, number>();
  const name = (text: string) => text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
  for (const [index, row] of source.entries()) {
    const match = matches[index]!;
    if (match.ordinal !== row.ordinal) throw new RangeError('Unexpected source row');
    const candidate = match.candidates[0];
    if (!candidate || match.match !== 'exact' || match.basis !== 'isbn') continue;
    const other = targets.get(candidate.id);
    if (other !== undefined) {
      selected.delete(other);
      continue;
    }
    targets.set(candidate.id, row.ordinal);
    if (
      name(candidate.label) !== name(row.title) ||
      !row.state ||
      row.duplicateOf !== null ||
      row.issues.some((field) => /isbn|uid/i.test(field))
    )
      continue;
    const choice = bookChoice(match, candidate.id, row.state, true);
    if (choice) selected.set(row.ordinal, choice);
  }
  return selected;
}

export function selectBookFields(row: BookSourceRow, choice: BookChoice, consent: BookConsent): BookSelection {
  const dated = row.duplicateOf === null && row.state === 'completed' && choice.state === 'completed' && row.finishDate;
  const units = consent.ratings === true ? row.units : null;
  const reflection = consent.reviews === true ? row.reflection : null;
  const complete = consent.completions === true;
  const journal =
    dated && (complete || units !== null || reflection !== null)
      ? { complete, finishDate: dated, startDate: complete ? row.startDate : null, units, reflection }
      : null;
  return { lookup: bookLookup(row), choice, journal, labels: consent.labels === true ? [...row.labels] : [] };
}

export class BookTransferError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfter: string | null = null,
  ) {
    super('Book transfer interrupted');
  }
}

export const transport = { cache: 'no-store', redirect: 'error' } as const;

const quote = (value: string | null) => '"' + (value ?? '').replaceAll('"', '""') + '"';

export async function observeBookBatch(client: KernelClient, rows: readonly BookLookup[]) {
  if (rows.length < 1 || rows.length > 8 || new Set(rows.map((r) => r.ordinal)).size !== rows.length)
    throw new RangeError('Expected one to eight distinct source rows');
  const csv = [
    'Title,Author,ISBN,ISBN13,Exclusive Shelf',
    ...rows.map((row) => [row.title, row.author, row.isbn, row.isbn13, row.exclusiveShelf].map(quote).join(',')),
  ].join('\r\n');
  const reply = await client.libraryImports.goodreads.$preview.post({ csv, after: -1 }, { fetch: transport });
  const data = reply.data;
  if (
    reply.error ||
    !data ||
    data.after !== -1 ||
    data.total !== rows.length ||
    data.next !== null ||
    data.rows.length !== rows.length ||
    data.rows.some((row, i) => {
      const expected = rows[i]!;
      return (
        row.ordinal !== i ||
        row.title !== expected.title ||
        row.author !== expected.author ||
        row.isbn !== expected.isbn ||
        row.isbn13 !== expected.isbn13 ||
        row.exclusiveShelf !== expected.exclusiveShelf
      );
    })
  )
    throw new BookTransferError(reply.status, new Headers(reply.headers).get('retry-after'));
  return data.rows;
}

/** One native preview. A token is deliberately short-lived and never forms part of saved progress. */
export async function previewBookBatch(client: KernelClient, rows: readonly BookLookup[]): Promise<BookMatch[]> {
  const observed = await observeBookBatch(client, rows);
  return observed.map(({ basis, match, candidates }, i) => ({ ordinal: rows[i]!.ordinal, basis, match, candidates }));
}
