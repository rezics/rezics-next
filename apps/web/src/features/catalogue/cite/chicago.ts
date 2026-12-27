import type { Author } from './authors';
import { fits, line, type BibliographySources, type renderBibliography } from './render';

type Book = BibliographySources[number];
export type CheckedBibliography = NonNullable<ReturnType<typeof renderBibliography>>;
export type NoteParts = { before: string; title: string; after: string };
export type NoteOptions = { full?: boolean; title?: string; shortAuthor?: string };

function names({ authors, source }: Book): Author[] {
  return authors ?? (source.csl?.type === 'book' ? source.csl.author : undefined) ?? [];
}

function byline(book: Book, short = false) {
  return names(book)
    .map((a) => ('literal' in a ? line(a.literal) : short ? a.family : a.given + ' ' + a.family))
    .join(' and ');
}

// Never reinterpret a timestamp, a chapter or an already abbreviated endpoint as a page.
function pages(locator: string) {
  if (!locator) return '';
  const match = /^(?:pp?\.?\s*)?([1-9]\d{0,5})(?:\s*[-–]\s*([1-9]\d{0,5}))?$/i.exec(locator);
  if (!match) return;
  const from = match[1]!;
  const to = match[2];
  if (!to) return from;
  if (Number(to) <= Number(from)) return;
  const lastTwo = Number(from) % 100;
  let skip = 0;
  if (from.length === to.length && from.length >= 3 && lastTwo !== 0) {
    const keep = lastTwo < 10 ? 1 : 2;
    while (skip < from.length - keep && from[skip] === to[skip]) skip++;
  }
  return from + '–' + to.slice(skip);
}

function mainTitle(title: string) {
  return (
    title
      .split(/: | — /, 1)[0]!
      .replace(/^(?:the|an?)\s+/i, '')
      .trim() || title
  );
}

function same(a: string, b: string) {
  return a.localeCompare(b, 'en', { sensitivity: 'base', ignorePunctuation: true }) === 0;
}

/** One English print-book note body. Position is zero-based in the entire fresh selection. */
export function chicagoNote(checked: CheckedBibliography, position: number, options: NoteOptions = {}) {
  const marker = checked.inline.markers[position];
  if (!marker || !Number.isInteger(position)) throw new RangeError('Invalid citation position');
  const { source, location } = marker;
  const book = checked.sources.find((entry) => entry.source.id === source.id)!;
  const { csl } = source;
  if (!csl) return { issue: 'size' } as const;
  if (source.subjectType !== 'bf:Instance' || csl.type !== 'book') return { issue: 'edition' } as const;
  if (!names(book).length) return { issue: 'author' } as const;
  const year = csl.issued?.['date-parts'][0]?.[0];
  if (!year || year < 1000 || year > 9999 || !csl.publisher) return { issue: 'publication' } as const;
  if (
    names(book).length > 2 ||
    (csl.translator?.length ?? 0) + (csl.editor?.length ?? 0) > 1 ||
    csl.publisher.includes('; ') ||
    csl.illustrator?.length ||
    csl.contributor?.length
  )
    return { issue: 'roles' } as const;
  const page = pages(location);
  if (page === undefined) return { issue: 'pages' } as const;

  // A different kind of locator cannot have supplied an earlier book note here.
  const first = book.positions.find((n) => pages(checked.inline.markers[n - 1]!.location) !== undefined)!;
  const repeated = first < position + 1;
  const author = byline(book);
  const main = mainTitle(source.title);
  const surname = byline(book, true);
  const structured = names(book).every((a) => 'family' in a);
  // A short form that drops the printing or translation would point at two books.
  const ambiguous =
    repeated &&
    checked.sources.some(
      (other) =>
        other.source.id !== source.id &&
        other.source.csl?.type === 'book' &&
        same(mainTitle(other.source.title), main) &&
        names(other).length > 0 &&
        (same(byline(other, true), surname) || !structured || names(other).some((a) => 'literal' in a)),
    );
  const short = repeated && !ambiguous && !options.full;
  const who = short ? (structured ? surname : line(options.shortAuthor ?? '')) : author;
  const title = line(options.title ?? (short ? main : source.title));
  const credit = csl.translator?.[0]
    ? ', trans. ' + line(csl.translator[0].literal)
    : csl.editor?.[0]
      ? ', ed. ' + line(csl.editor[0].literal)
      : '';
  const imprint = short ? '' : `${credit} (${line(csl.publisher)}, ${year})`;
  const parts = { before: who + ', ', title, after: imprint + (page ? ', ' + page : '') + '.' };
  const text = parts.before + title + parts.after;
  const issue = !who || !title ? 'incomplete' : !fits(text) || !text.isWellFormed() ? 'size' : undefined;
  return {
    first,
    repeated,
    short,
    ambiguous,
    author,
    needsShortAuthor: short && !structured,
    title,
    ...(issue ? ({ issue } as const) : { issue: undefined, text, parts }),
  } as const;
}
