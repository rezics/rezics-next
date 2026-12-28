import type { Author } from './authors';
import { fits, line, type BibliographySources, type renderBibliography } from './render';

type Book = BibliographySources[number];
export type CheckedBibliography = NonNullable<ReturnType<typeof renderBibliography>>;
export type NoteParts = { before: string; title: string; after: string };
export type Wording = { title: string; shortAuthor?: string };
export type EditionWording = { full?: Wording; short?: Wording };
export type NoteOptions = Partial<Wording> & { full?: boolean; priorFullNote?: boolean };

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

// The same printed separators can join given and family names or occur inside either one.
export const nameSeparators = [' ', '·', '・'] as const;

// The reader chooses the family name, including particles, or a group name.
// Every credited author must still be represented, in order. Never parse a literal into name parts.
function matchesByline(value: string, authors: Author[]) {
  const normalize = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/gu, ' ');
  function matches(part: string, author: Author) {
    if (!part || !/[\p{L}\p{N}]/u.test(part)) return false;
    if ('family' in author) return part === normalize(author.family);
    const name = normalize(author.literal);
    if (part === name) return true;
    const credit = ' ' + name.replace(/[,，、]/gu, ' ') + ' ';
    if (nameSeparators.some((left) => nameSeparators.some((right) => credit.includes(left + part + right))))
      return true;
    // Unspaced CJK bylines may put the family name on either side.
    return (
      /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+$/u.test(name) &&
      (name.startsWith(part) || name.endsWith(part))
    );
  }
  const text = normalize(value);
  if (!authors[1]) return matches(text, authors[0]!);
  // A group name may itself contain "and".
  for (const split of text.matchAll(/ and /g)) {
    if (matches(text.slice(0, split.index), authors[0]!) && matches(text.slice(split.index + 5), authors[1]))
      return true;
  }
  return false;
}

/** Identical source requirements for a print-book note and its bibliography entry. */
export function chicagoBook(book: Book) {
  const { source } = book;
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
  return { issue: undefined, csl, publisher: line(csl.publisher), year, authors: names(book) } as const;
}

/** One English print-book note body. Position is zero-based in the entire fresh selection. */
export function chicagoNote(
  checked: CheckedBibliography,
  position: number,
  options: NoteOptions = {},
  reviewed?: ReadonlyMap<string, EditionWording>,
) {
  const marker = checked.inline.markers[position];
  if (!marker || !Number.isInteger(position)) throw new RangeError('Invalid citation position');
  const { source, location } = marker;
  const book = checked.sources.find((entry) => entry.source.id === source.id)!;
  const details = chicagoBook(book);
  if (details.issue) return details;
  const { csl, year } = details;
  const page = pages(location);
  if (page === undefined) return { issue: 'pages' } as const;

  // A different kind of locator cannot have supplied an earlier book note here.
  const first = book.positions.find((n) => pages(checked.inline.markers[n - 1]!.location) !== undefined)!;
  const repeated = first < position + 1;
  const author = byline(book);
  const saved = reviewed?.get(source.id);
  const surname = byline(book, true);
  const structured = names(book).every((a) => 'family' in a);
  const titles = (entry: Book) => {
    const wording = reviewed?.get(entry.source.id);
    return [entry.source.title, wording?.full?.title, wording?.short?.title].flatMap((title) =>
      title ? [mainTitle(title)] : [],
    );
  };
  // The first listed passage can also appear later in the manuscript.
  const rivals = checked.sources
    .filter(
      (other) =>
        other.source.id !== source.id &&
        other.source.csl?.type === 'book' &&
        names(other).length > 0 &&
        (same(byline(other, true), surname) || !structured || names(other).some((a) => 'literal' in a)),
    )
    .flatMap(titles);
  const conflicts = (title: string) => rivals.some((other) => same(other, title));
  const ambiguous = [source.title, saved?.full?.title].some((t) => t && conflicts(mainTitle(t)));
  const short = (repeated || options.priorFullNote === true) && !ambiguous && !options.full;
  const wording = short ? saved?.short : saved?.full;
  const who = short ? (structured ? surname : line(options.shortAuthor ?? wording?.shortAuthor ?? '')) : author;
  const title = line(
    options.title ?? wording?.title ?? (short ? mainTitle(saved?.full?.title ?? source.title) : source.title),
  );
  const credit = csl.translator?.[0]
    ? ', trans. ' + line(csl.translator[0].literal)
    : csl.editor?.[0]
      ? ', ed. ' + line(csl.editor[0].literal)
      : '';
  const imprint = short ? '' : `${credit} (${details.publisher}, ${year})`;
  const parts = { before: who + ', ', title, after: imprint + (page ? ', ' + page : '') + '.' };
  const text = parts.before + title + parts.after;
  const issue =
    !who || !title
      ? 'incomplete'
      : short && !structured && !matchesByline(who, names(book))
        ? 'name'
        : short && conflicts(mainTitle(title))
          ? 'collision'
          : !fits(text) || !text.isWellFormed()
            ? 'size'
            : undefined;
  return {
    first,
    repeated,
    short,
    ambiguous,
    author,
    needsShortAuthor: short && !structured,
    who,
    title,
    ...(issue ? ({ issue } as const) : { issue: undefined, text, parts }),
  } as const;
}
