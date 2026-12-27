import * as v from 'valibot';
import { normalizeBookIsbn } from '../../../books/catalogue/isbn-intake';
import { citationId } from './address';
import { authorLimit, authorsSchema } from './authors';
import type { Finder } from './find';
import { readSources, type ReadSource } from './project';
import { line } from './render';
import { readRis, type RisCredits } from './ris';
import type { Source } from './source';

const fileLimit = 1024 * 1024;
const itemLimit = 500;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function field(value: unknown, limit = 256) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  return typeof value === 'string' && value.length <= limit && value.isWellFormed() ? line(value) : '';
}

function names(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > authorLimit) return;
  const result = v.safeParse(authorsSchema, value);
  return result.success ? result.output : undefined;
}

function issued(value: unknown) {
  const date = record(value);
  const parts = date['date-parts'];
  if (Array.isArray(parts) && parts.length === 1 && Array.isArray(parts[0]) && parts[0].length <= 3) {
    const fields = parts[0].map((part) => field(part, 4));
    if (fields.every((part) => /^\d{1,4}$/.test(part)))
      return fields.map((part, index) => part.padStart(index ? 2 : 4, '0')).join('-');
  }
  return field(date.literal) || field(date.raw);
}

// Keep the file position, never a manager's ID, link, notes or page count.
function describe(input: unknown, index: number) {
  const row = record(input);
  const type = field(row.type, 64);
  const title = typeof row.title === 'string' ? field(row.title, 1024) : '';
  const authors = names(row.author);
  const translators = names(row.translator);
  const book = row.type === 'book' && !!title;
  const isbn = book && typeof row.ISBN === 'string' ? normalizeBookIsbn(row.ISBN) : undefined;
  return {
    position: index + 1,
    type,
    title,
    book,
    isbn,
    number: field(row.ISBN),
    edition: field(row.edition),
    volume: field(row.volume),
    publication: [field(row.publisher), issued(row.issued), field(row.language)].filter(Boolean).join(' · '),
    authors,
    translators,
    unsupportedNames: (row.author != null && !authors) || (row.translator != null && !translators),
  };
}

export type FileItem = ReturnType<typeof describe> & { ris?: RisCredits };

export async function openBibliography(file: File): Promise<{ name: string; items: FileItem[] }> {
  if (file.size > fileLimit) throw new Error('Oversized bibliography');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  const name = line(file.name);
  if (!text.trimStart().startsWith('[')) return { name, items: readRis(text, itemLimit) };
  const input: unknown = JSON.parse(text);
  if (!Array.isArray(input) || !input.length || input.length > itemLimit) throw new Error('Expected CSL items');
  return { name, items: input.map(describe) };
}

export type Editions = Source[] | 'incomplete' | 'unavailable';

export async function currentEditions(
  isbn: string,
  find: Finder,
  read: ReadSource,
  signal: AbortSignal,
): Promise<Editions> {
  const result = await find(isbn, 'bf:Instance', signal);
  if (result.kind === 'isbn-unavailable') return 'incomplete';
  if (result.kind !== 'ready') return 'unavailable';
  if (result.incomplete) return 'incomplete';
  if (result.items.length > 8 || result.items.some((item) => item.isbn !== isbn || !citationId.test(item.id)))
    return 'unavailable';
  const sources = await readSources(
    result.items.map((item) => item.id),
    read,
    signal,
  );
  const editions: Source[] = [];
  for (const item of result.items) {
    const source = sources.get(item.id);
    if (
      !source ||
      source.subjectType !== 'bf:Instance' ||
      !source.isbn ||
      normalizeBookIsbn(source.isbn) !== isbn ||
      !source.details
    )
      return 'unavailable';
    editions.push(source);
  }
  return editions;
}
