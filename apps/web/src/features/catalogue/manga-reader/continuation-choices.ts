import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { chapterAddress, chapterFocus } from '../../../books/reader/catalogue-contents';
import type { ChapterPlacement } from '../../../books/reader/catalogue-chapters';
import { printedChapterPosition } from '../../../books/reader/chapter-number';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { bestRank, pageText, spoilerLevel, type Related, type Subject } from '../../pages/shared';
import type { ScreenType } from '../screen-current-visit';
import type { MangaReaderRow } from './model';

export type Book = { id: string; label: string; caption: string };
export type Screen = Book & { type: ScreenType; title?: string | undefined };
export type Picked = {
  book: Book;
  row: ChapterPlacement;
  caption: string;
  href: string;
  language?: { tag: string; statement: string };
  origin?: { id: string; statement: string; chapterId: string; caption: string; href: string; comparison: string };
};
export type Scope = {
  release: string;
  locale: Locale;
  context: string;
  realm?: string | undefined;
  spoiler: 0 | 1 | 2;
};
const counterpart = 'rezics:crossMediaCounterpart';
const screenTypes = new Set(['schema:TVSeries', 'schema:TVSeason', 'schema:Episode', 'schema:Movie']);
export const maxCatchUp = 12;

export function screenWorks(subject: Subject, related: Related, { locale, spoiler }: Scope) {
  const works = new Map<string, string>();
  const types = new Map<string, { type: ScreenType; title: string }>();
  for (const statement of bestRank(subject.statements[counterpart] ?? [])) {
    const target = statement.value.type === 'value' && statement.value.content;
    if (
      statement.property.id !== counterpart ||
      statement.property.data_type !== 'wikibase-item' ||
      spoilerLevel(statement) > spoiler ||
      typeof target !== 'string' ||
      !Object.hasOwn(related, target)
    )
      continue;
    const work = related[target];
    if (!work?.type || !screenTypes.has(work.type)) continue;
    const label = pageText(work.labels, locale).text;
    if (!label) continue;
    const id = work.redirect ?? target;
    types.set(id, { type: work.type as ScreenType, title: label });
    works.set(id, work.type === 'schema:Episode' ? m.screen_episode_reader_episode({}, { locale }) : label);
  }
  return namedChoices(works).map((work): Screen => ({ ...work, ...types.get(work.id)! }));
}

export function positionLabel(row: ChapterPlacement, locale: Locale) {
  const o = { locale };
  return printedChapterPosition(row.position) !== undefined
    ? m.atlas_reader_chapter({ chapter: row.position! }, o)
    : m.literary_edition_chapters_unknown({}, o);
}

// A title can give away more than the chapter number, even in a copied slug.
function destination(book: Book, row: ChapterPlacement, scope: Scope) {
  const href = chapterAddress({ ...row, label: m.book_reader_chapter({}, { locale: scope.locale }) }, book, {
    ...scope,
    id: book.id,
  });
  // An overlong or rejected opener must never fall back to the chapter's default edition.
  const via = new URL(href, 'https://rezics.invalid').searchParams.get('via');
  return via && chapterFocus(via) ? href : undefined;
}

export function namedChoices(items: Map<string, string>): Book[] {
  const values = Array.from(items, ([id, label]) => ({ id, label }));
  const peers = identityPeers(
    values,
    (item) => item.id,
    (item) => [item.label],
  );
  return values.map((item) => ({
    ...item,
    caption: [item.label, (!item.label || peers.has(item.id)) && shortenIdentifier(item.id, peers.get(item.id))]
      .filter(Boolean)
      .join(' · '),
  }));
}

export function holdersFor(subject: Subject, label: string, rows: MangaReaderRow[]) {
  const holders = new Map([[subject.id, label]]);
  for (const row of rows) {
    if (
      row.direction === 'inverse' &&
      row.type === 'schema:PublicationVolume' &&
      row.property === 'wdt:P179' &&
      row.assertion &&
      row.assertion.id === row.statementId &&
      row.assertion.rank !== 'deprecated'
    )
      holders.set(row.id, row.label);
  }
  return namedChoices(holders);
}

export function chapterChoices(rows: ChapterPlacement[], book: Book, scope: Scope, picks: Picked[]) {
  const { locale } = scope;
  const peers = identityPeers(
    [...rows, ...picks.filter((pick) => pick.book.id === book.id).map((pick) => pick.row)],
    (row) => row.statement,
    (row) => [positionLabel(row, locale)],
  );
  return rows.map((row) => ({
    href: destination(book, row, scope),
    book,
    row,
    caption: [
      positionLabel(row, locale),
      (peers.has(row.statement) || !printedChapterPosition(row.position)) &&
        shortenIdentifier(row.statement, peers.get(row.statement)),
    ]
      .filter(Boolean)
      .join(' · '),
  }));
}
