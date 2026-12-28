import type { Author } from './authors';
import { chicagoBook, nameSeparators, type EditionWording, type NoteParts } from './chicago';
import { fits, line, type BibliographySources } from './render';

export type NameReview = { whole?: boolean; family?: string; given?: string };
export type BookReview = { title?: string; names?: NameReview[] };

function reviewName(author: Author, choice?: NameReview): Author | undefined {
  if ('family' in author || choice?.whole) return author;
  // Require every part of the original credit, including initials and particles.
  const family = line(choice?.family ?? '');
  const given = line(choice?.given ?? '');
  const normalize = (s: string) => s.normalize('NFC').replace(/\s+/gu, ' ');
  if (!family || !given) return;
  const printed = normalize(line(author.literal));
  if (
    normalize(family + ', ' + given) !== printed &&
    !nameSeparators.some((separator) => normalize(given + separator + family) === printed)
  )
    return;
  return { family, given };
}

export function bibliographyName(author: Author, first: boolean) {
  if ('literal' in author) return line(author.literal);
  return first ? author.family + ', ' + author.given : author.given + ' ' + author.family;
}

function stop(value: string) {
  return /[.!?]$/u.test(value) ? ' ' : '. ';
}

const english = new Intl.Collator('en', { sensitivity: 'accent' });
function words(value: string) {
  return value
    .normalize('NFC')
    .replace(/[\p{Pd}\s]+/gu, ' ')
    .replace(/\p{P}/gu, '')
    .trim();
}
function authorKey(author?: Author) {
  if (!author) return ['', ''];
  return 'literal' in author ? [words(author.literal), ''] : [words(author.family), words(author.given)];
}

type Entry = { id: string; parts: NoteParts; text: string; key: string[] };
function compare(a: Entry, b: Entry) {
  for (const [index, value] of a.key.entries()) {
    const order = english.compare(value, b.key[index]!);
    if (order) return order;
  }
  return 0;
}

/** Complete English print-book list. A checked source occurs once, regardless of its passage count. */
export function chicagoBibliography(
  sources: BibliographySources,
  edits: ReadonlyMap<string, BookReview>,
  reviewed: ReadonlyMap<string, EditionWording>,
) {
  const entries: Entry[] = [];
  const conflicts = new Map<string, string>();
  const books = sources.map((book) => {
    const { id } = book.source;
    const draft = edits.get(id);
    const title = draft?.title ?? reviewed.get(id)?.full?.title ?? book.source.title;
    const details = chicagoBook(book);
    if (details.issue)
      return { book, title, issue: details.issue, authors: undefined, checked: undefined, imprint: undefined } as const;
    const { authors, csl, publisher, year } = details;
    const imprint = publisher + ', ' + year;
    const checked = authors.map((a, i) => reviewName(a, draft?.names?.[i]));
    const printed = line(title);
    if (!printed || !printed.isWellFormed() || checked.some((a) => !a))
      return {
        book,
        title,
        authors,
        checked,
        imprint,
        issue: !printed || !printed.isWellFormed() ? 'incomplete' : 'name',
      } as const;

    const byline = checked.map((a, i) => bibliographyName(a!, i === 0)).join(', and ');
    const role = csl.translator?.[0]
      ? 'Translated by ' + line(csl.translator[0].literal)
      : csl.editor?.[0]
        ? 'Edited by ' + line(csl.editor[0].literal)
        : '';
    const parts = {
      before: byline + stop(byline),
      title: printed,
      after: stop(printed) + (role ? role + stop(role) : '') + imprint + '.',
    };
    const text = parts.before + parts.title + parts.after;
    // Never silently merge indistinguishable editions or invent a suffix to separate them.
    const rival = entries.find(
      (entry) => english.compare(entry.text.replace(/\s+/gu, ' '), text.replace(/\s+/gu, ' ')) === 0,
    );
    if (rival) {
      conflicts.set(id, rival.id);
      conflicts.set(rival.id, id);
    }
    entries.push({
      id,
      parts,
      text,
      key: [
        ...authorKey(checked[0]),
        ...authorKey(checked[1]),
        words(printed.replace(/^(?:the|an?)\s+/i, '')),
        String(year),
        words(publisher),
        words(role),
      ],
    });
    return { book, title, authors, checked, imprint, issue: undefined } as const;
  });
  if (!entries.length || entries.length !== books.length || conflicts.size)
    return { books, conflicts, state: 'review' } as const;
  entries.sort(compare);
  const text = entries.map((entry) => entry.text).join('\n\n');
  if (!fits(text) || !text.isWellFormed()) return { books, conflicts, state: 'oversized' } as const;
  return { books, conflicts, state: 'ready', text, parts: entries.map((entry) => entry.parts) } as const;
}
