import {
  BookTransferError,
  type BookJournal,
  type BookLookup,
  type BookMatch,
  type BookOutcome,
  type BookSelection,
} from '@rezics/client/book-transfer';
import { sameJournalDate } from '@rezics/progress';
import { reviewBooks, reviewCreators, reviewId, type ReviewItem } from '../../../kernel/fixtures/collection-showcase';
import type { BookTransferPort } from '../../../library/personal-goodreads-import/books/port';
import { cataloguePreviews } from './catalogue';

const states = [
  { id: 'planned', label: 'Want to read' },
  { id: 'in_progress', label: 'Currently reading' },
  { id: 'completed', label: 'Read' },
  { id: 'paused', label: 'Paused' },
  { id: 'dropped', label: 'Dropped' },
];

const series = ['Marshes of South Bay', 'Birds of Bell Sound', 'Gardens of Lake Ebb', 'Bridges of East Haven'];
const editionId = (number: number) => reviewId(70_000 + number);

function edition(index: number): ReviewItem {
  const book = reviewBooks[index];
  const id = editionId(index);
  if (book) return { ...book, id, type: 'bf:Instance' };
  const volume = 1 + Math.floor((index - reviewBooks.length) / series.length);
  return {
    id,
    type: 'bf:Instance',
    labels: { en: series[index % series.length] + ', Volume ' + volume },
    description: 'A field guide from the coastal survey series.',
    creator: reviewCreators[index % reviewCreators.length]!,
    color: '#304e39',
  };
}

function isbn(index: number) {
  const prefix = '978' + String(index + 1).padStart(9, '0');
  const sum = [...prefix].reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
  return prefix + ((10 - (sum % 10)) % 10);
}

// Row 1,000 repeats row 4. Row 3 has two title-only candidates. Row 5 has no catalogue match.
const books = Array.from({ length: 999 }, (_, index) => edition(index));
const reprint = { ...books[2]!, id: editionId(1000) };
const catalogue = [...books.filter((_, index) => index !== 4), reprint];
const byIsbn = new Map(books.flatMap((book, i) => (i === 2 || i === 4 ? [] : [[isbn(i), book] as const])));
const byTitle = new Map<string, ReviewItem[]>();
for (const item of catalogue) {
  const title = item.labels.en!;
  byTitle.set(title, [...(byTitle.get(title) ?? []), item]);
}

export function prepareBookCatalogue() {
  return cataloguePreviews(Object.fromEntries(catalogue.map((book) => [book.id, book])));
}

function sampleRow(i: number) {
  const book = books[i]!;
  const month = String((i % 12) + 1).padStart(2, '0');
  const status = i === 1 ? 'to-read' : i === 6 ? 'currently-reading' : 'read';
  const read = status === 'read';
  const day = i === 0 ? '2024/02/29' : '2024/' + month + '/18';
  const dates = i === 0 ? '2024/02/12-' + day : i === 5 ? day + ', 2023/06/14' : i === 6 ? day + '-' : read ? day : '';
  return {
    Title: book.labels.en!,
    Authors: book.creator?.label ?? '',
    Contributors: '',
    'ISBN/UID': i === 2 ? '' : i === 4 ? 'B00DEMO123' : isbn(i),
    Format: 'paperback',
    'Read Status': status,
    'Date Added': '2023/01/01',
    'Last Date Read': read ? day : '',
    'Dates Read': dates,
    'Read Count': i === 5 ? '2' : read ? '1' : '0',
    Moods: i === 0 ? 'reflective, adventurous' : '',
    Pace: i === 0 ? 'medium' : '',
    'Character- or Plot-Driven?': '',
    'Strong Character Development?': '',
    'Loveable Characters?': '',
    'Diverse Characters?': '',
    'Flawed Characters?': '',
    'Star Rating': read && i % 3 === 0 ? '4.25' : '',
    Review: i === 0 ? 'I traced the islands on the folding map.\nLook for the second "lost" harbour.' : '',
    'Content Warnings': '',
    'Content Warning Description': '',
    Tags: i === 0 ? 'coast, book-club' : i % 20 === 0 ? 'field-guides' : '',
    'Owned?': i === 0 ? 'Yes' : 'No',
  };
}

const quote = (value: string) => '"' + value.replaceAll('"', '""') + '"';
export const storyGraphCsv = [
  Object.keys(sampleRow(0)).join(','),
  ...Array.from({ length: 1000 }, (_, index) =>
    Object.values(sampleRow(index === 999 ? 3 : index))
      .map(quote)
      .join(','),
  ),
].join('\r\n');

export function bookTransferFixture(interrupt: boolean): BookTransferPort {
  const entries = new Map([[editionId(1), 'planned']]);
  const journals = new Map<string, BookJournal & { sessionId: string }>();
  const labels = new Map<string, Set<string>>();
  let calls = 0;

  function match(row: BookLookup): BookMatch {
    const exact = byIsbn.get(row.isbn13 ?? '');
    const editions = exact ? [exact] : (byTitle.get(row.title) ?? []);
    return {
      ordinal: row.ordinal,
      basis: exact ? 'isbn' : 'title',
      match: !editions.length ? 'unmatched' : editions.length > 1 ? 'multiple' : 'exact',
      candidates: editions.map(({ id, labels }) => ({
        id,
        label: labels.en!,
        states,
        existingState: entries.get(id) ?? null,
      })),
    };
  }

  function history(id: string, input: BookJournal): BookOutcome['history'] {
    const prior = journals.get(id);
    if (
      (!prior && !input.complete) ||
      (prior &&
        (!sameJournalDate(prior.finishDate, input.finishDate) ||
          (input.startDate && !sameJournalDate(prior.startDate, input.startDate)) ||
          (input.units !== null && prior.units !== null && prior.units !== input.units) ||
          (input.reflection !== null && prior.reflection !== null && prior.reflection !== input.reflection)))
    )
      return { outcome: 'conflict', sessionId: null };
    const units = prior?.units ?? input.units;
    const reflection = prior?.reflection ?? input.reflection;
    const present = prior && units === prior.units && reflection === prior.reflection;
    const sessionId = prior?.sessionId ?? crypto.randomUUID();
    journals.set(id, { ...(prior ?? input), sessionId, units, reflection });
    return { outcome: present ? 'present' : 'verified', sessionId };
  }

  function applyRow({ lookup, choice, journal, labels: names }: BookSelection): BookOutcome {
    const { targetId, state } = choice;
    const result: BookOutcome = { ordinal: lookup.ordinal, targetId, entry: 'changed', history: null, labels: null };
    const candidate = match(lookup).candidates.find((item) => item.id === targetId);
    if (!candidate || (candidate.existingState && candidate.existingState !== state)) return result;
    result.entry = entries.has(targetId) ? 'kept' : 'added';
    entries.set(targetId, state);
    if (journal && state === 'completed') result.history = history(targetId, journal);
    if (names.length) {
      const prior = labels.get(targetId) ?? new Set<string>();
      const existing = names.filter((name) => prior.has(name));
      const assigned = names.filter((name) => !prior.has(name));
      labels.set(targetId, new Set([...prior, ...assigned]));
      result.labels = { existing, assigned, skipped: [] };
    }
    return result;
  }

  return {
    async preview(rows) {
      return rows.map(match);
    },
    async apply(rows) {
      if (interrupt && ++calls === 2) throw new BookTransferError(503);
      return rows.map(applyRow);
    },
  };
}
