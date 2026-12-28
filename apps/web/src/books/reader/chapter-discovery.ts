import type { ChapterFacetQuery, ChapterQuery, ChapterSearchPage } from '@rezics/client/chapter-discovery';
import { COLLECTION_PLAN_LIMIT } from '@rezics/operations/resource';
import * as v from 'valibot';
import { withSubjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import type { Locale } from '../../paraglide/runtime.js';
import { subjectViewHref } from '../../subject/subject-href';
import { hostedBookHref, parseCanonicalChapterHref } from './address';
import { withBookCatalogueReturn } from './catalogue-navigation';
import { printedChapterPosition } from './chapter-number';
import { hostedId } from './native-api';

export type ChapterBook = {
  id: string;
  context: string;
  realm?: string | undefined;
  locale: string;
  spoiler: 0 | 1 | 2;
  label: string;
};
export type ChapterResult = ChapterSearchPage['items'][number];
export type ChapterFacet = ChapterFacetQuery['facets'][number]['property'];
export const facets = ['rezics:chapterKind', 'schema:keywords', 'schema:character'] as const;
const uuid = v.pipe(v.string(), v.uuid());
const ids = (limit: number) => v.pipe(v.array(uuid), v.maxLength(limit));
const filters = v.strictObject({
  text: v.pipe(v.string(), v.maxLength(128)),
  'rezics:chapterKind': ids(12),
  'schema:keywords': ids(8),
  'schema:character': ids(12),
  allTags: v.boolean(),
  allCharacters: v.boolean(),
  through: v.optional(
    v.strictObject({
      subject: uuid,
      statement: uuid,
      position: v.pipe(v.string(), v.maxLength(96), v.regex(/^-?[0-9]+(?:[.][0-9]+)?$/)),
    }),
  ),
  stopNumber: v.optional(v.pipe(v.number(), v.safeInteger(), v.minValue(1))),
});
export type ChapterFilters = v.InferOutput<typeof filters>;
export const noFilters: ChapterFilters = {
  text: '',
  'rezics:chapterKind': [],
  'schema:keywords': [],
  'schema:character': [],
  allTags: false,
  allCharacters: false,
};

export function filteredBy(input: ChapterFilters) {
  return !!input.text.trim() || facets.some((key) => input[key].length);
}

/** A facet omits its own predicate. Each other constraint applies to the very same occurrence. */
export function chapterQuery(
  book: ChapterBook,
  scope: ChapterQuery['scope'],
  input: ChapterFilters,
  omit?: ChapterFacet,
): ChapterQuery {
  const query: ChapterQuery = {
    scope,
    context: book.context,
    languages: book.locale === 'en' ? ['en'] : [book.locale, 'en'],
    spoilerThreshold: book.spoiler,
  };
  const kinds = input['rezics:chapterKind'];
  const characters = input['schema:character'];
  const tags = input['schema:keywords'];
  if (input.through) {
    return { ...query, through: input.through, spoilerThreshold: 0, characters: { ids: characters, match: 'all' } };
  }
  if (input.text.trim()) query.text = input.text.trim();
  if (omit !== 'rezics:chapterKind' && kinds.length) query.placementKinds = kinds;
  if (omit !== 'schema:character' && characters.length)
    query.characters = { ids: characters, match: input.allCharacters ? 'all' : 'any' };
  if (omit !== 'schema:keywords' && tags.length) {
    const has = (ids: string[]) => ({ statement: { property: 'schema:keywords' as const, in: ids } });
    query.filter = input.allTags && tags.length > 1 ? { and: tags.map((id) => has([id])) } : has(tags);
  }
  return query;
}

const cursor = v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(8192)));
const visit = v.strictObject({
  token: uuid,
  identity: v.string(),
  history: v.nullable(v.string()),
  expires: v.number(),
  source: v.variant('kind', [
    v.strictObject({ kind: v.literal('catalogue') }),
    v.strictObject({ kind: v.literal('volumes') }),
    v.strictObject({
      kind: v.literal('hosted'),
      catalogueId: hostedId,
      revisionId: hostedId,
      sourceRevisionId: hostedId,
    }),
  ]),
  selection: filters,
  publicationCursor: cursor,
  cursor,
  row: v.string(),
  top: v.number(),
  picks: v.optional(v.pipe(v.array(v.pipe(v.string(), v.maxLength(256))), v.maxLength(COLLECTION_PLAN_LIMIT))),
});
export type DiscoveryVisit = v.InferOutput<typeof visit>;
const visitKey = 'rezics:book:chapter-search';
const identity = (book: ChapterBook, viewer: string | null) =>
  JSON.stringify([book.id, book.context, book.realm, book.locale, book.spoiler, viewer]);

/** One tab-local return, with no stored labels, bodies or disclosure decisions. */
export function rememberChapterSearch(
  book: ChapterBook,
  viewer: string | null,
  state: Omit<DiscoveryVisit, 'expires' | 'identity'>,
) {
  try {
    const saved: DiscoveryVisit = {
      ...state,
      identity: identity(book, viewer),
      expires: Date.now() + 30 * 60 * 1000,
    };
    window.sessionStorage.setItem(visitKey, JSON.stringify(saved));
    return saved;
  } catch {
    // The public address still returns to the exact catalogue placement without tab storage.
  }
}

export function restoreChapterSearch(
  book: ChapterBook,
  viewer: string | null,
  focus?: string,
  history?: string,
): DiscoveryVisit | undefined {
  try {
    const parsed = v.safeParse(visit, JSON.parse(window.sessionStorage.getItem(visitKey) ?? 'null'));
    if (!parsed.success) return;
    const saved = parsed.output;
    if (saved.expires < Date.now() || saved.identity !== identity(book, viewer)) return;
    const back = !!saved.history && saved.history === history;
    if (back || focus?.endsWith(':' + saved.token)) return saved;
  } catch {
    return;
  }
}

export function forgetChapterSearch(visit: DiscoveryVisit | undefined) {
  if (!visit) return;
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(visitKey) ?? 'null');
    if (saved?.token === visit.token) window.sessionStorage.removeItem(visitKey);
  } catch {
    // Storage may be unavailable in this tab.
  }
}

export function appearanceSelection(focus?: string): (ChapterFilters & { beginRecap?: boolean }) | undefined {
  const [kind, id, second, ...rest] = focus?.split(':') ?? [];
  if ((kind !== 'appearance' && kind !== 'recap') || !v.is(uuid, id) || rest.length) return;
  if (second === undefined)
    return { ...noFilters, 'schema:character': [id], ...(kind === 'recap' ? { beginRecap: true } : {}) };
  if (kind === 'recap') return;
  if (v.is(uuid, second) && second !== id)
    return { ...noFilters, 'schema:character': [id, second], allCharacters: true };
}

export function searchOccurrence(item: ChapterResult) {
  return [
    item.volume?.statement,
    item.placement.statement,
    item.chapter.id,
    printedChapterPosition(item.placement.position) ?? '~',
    item.hostedHref && parseCanonicalChapterHref(item.hostedHref)?.selection.occurrenceId,
  ]
    .filter(Boolean)
    .join(':');
}

export function resultLink(
  book: ChapterBook,
  source: ChapterQuery['scope'],
  item: Pick<ChapterResult, 'chapter' | 'placement' | 'volume' | 'hostedHref'>,
  token: string,
  publicationCursor: string | null,
) {
  const { chapter, placement } = item;
  const locale = book.locale as Locale;
  const params = new URLSearchParams({ context: book.context });
  if (book.realm) params.set('realm', book.realm);
  const target = subjectViewHref({ id: chapter.id, label: chapter.label.value }, locale, 'overview', params.toString());
  if (source.kind === 'hosted') {
    const exact = item.hostedHref && parseCanonicalChapterHref(item.hostedHref);
    if (!exact || exact.input.catalogueId !== source.catalogueId || exact.release !== source.revisionId) return;
    params.set('focus', 'chapter:hosted:' + token);
    const workReturn = subjectViewHref(book, locale, 'contents', params.toString()) + '#book-contents-chapters';
    return withBookCatalogueReturn(
      hostedBookHref(source.catalogueId, locale, { ...exact.input.search, subject: book.id, workReturn }),
      { subjectId: book.id, cursor: publicationCursor },
    );
  }
  if (placement.holder !== (source.kind === 'volumes' ? item.volume?.id : book.id)) return;
  params.set(
    'focus',
    [
      'chapter',
      placement.statement,
      chapter.id,
      printedChapterPosition(placement.position) ?? '~',
      placement.holder,
      token,
    ].join(':'),
  );
  return withSubjectVisitReturn(
    target,
    subjectViewHref(book, locale, 'contents', params.toString()) + '#literary-reader',
    locale,
  );
}
