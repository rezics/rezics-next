export const BOOK_ISBN_INPUT_LIMIT = 64;

function isbn13CheckDigit(prefix: string): number {
  const sum = [...prefix].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10;
}

/** Use one ISBN-13 key for equivalent ISBN-10 and ISBN-13 spellings. */
export function normalizeBookIsbn(input: string): string | undefined {
  if (input.length > BOOK_ISBN_INPUT_LIMIT) return;
  const digits = input.replace(/[\s-]/gu, '').toUpperCase();
  if (/^\d{9}[\dX]$/u.test(digits)) {
    const sum = [...digits].reduce(
      (total, digit, index) => total + (digit === 'X' ? 10 : Number(digit)) * (10 - index),
      0,
    );
    if (sum % 11 !== 0) return;
    const prefix = `978${digits.slice(0, 9)}`;
    return `${prefix}${isbn13CheckDigit(prefix)}`;
  }
  if (/^97[89]\d{10}$/u.test(digits) && isbn13CheckDigit(digits.slice(0, 12)) === Number(digits.at(-1))) return digits;
}

/** Only an explicit ISBN address can identify a book. Never extract arbitrary digits from a source URL. */
export function catalogueIsbn(text: string): string | null | undefined {
  const value = text.trim();
  if (/^https?:/iu.test(value)) {
    const isbn = /^https:\/\/openlibrary\.org\/isbn\/([0-9X-]+)(?:\.json|\/)?$/iu.exec(value)?.[1];
    return (isbn && normalizeBookIsbn(isbn)) || null;
  }
  const digits = value.replace(/^(?:urn:)?ISBN(?:-1[03])?[\s:]+/iu, '');
  const isbn = normalizeBookIsbn(digits);
  if (isbn) return isbn;
  if (digits !== value || /^97[89][0-9]{10}$/u.test(value.replace(/[\s-]/gu, ''))) return null;
}

export type IsbnEdition = Readonly<{
  id: string;
  label: string;
  format?: string;
  language?: string;
}>;

/** The producer supplies current, publicly readable canonical Editions for this exact ISBN-13.
 * Complete results account for every eligible canonical match, including when there are none.
 */
export type ReadBookIsbn = (
  isbn13: string,
  locale: string,
  signal: AbortSignal,
) => Promise<{ state: 'ready'; complete: boolean; editions: readonly IsbnEdition[] } | { state: 'unavailable' }>;

export type BookIsbnLookup =
  | { state: 'invalid' | 'unknown' | 'unavailable' }
  | { state: 'unique'; edition: IsbnEdition }
  | { state: 'ambiguous'; editions: readonly IsbnEdition[]; complete: boolean };

export async function lookUpBookIsbn(
  input: string,
  read: ReadBookIsbn,
  locale: string,
  signal: AbortSignal,
): Promise<BookIsbnLookup> {
  const isbn13 = normalizeBookIsbn(input);
  if (!isbn13) return { state: 'invalid' };

  try {
    signal.throwIfAborted();
    const result = await read(isbn13, locale, signal);
    signal.throwIfAborted();
    if (result.state === 'unavailable') return { state: 'unavailable' };

    const editions = [...new Map(result.editions.map((edition) => [edition.id, edition])).values()];
    if (editions.length > 1) return { state: 'ambiguous', editions, complete: result.complete };
    if (!result.complete) return { state: 'unavailable' };
    const edition = editions[0];
    return edition ? { state: 'unique', edition } : { state: 'unknown' };
  } catch {
    signal.throwIfAborted();
    return { state: 'unavailable' };
  }
}
