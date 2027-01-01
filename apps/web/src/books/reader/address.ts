import {
  canonicalLanguageKey,
  parseLanguagePreferences,
  MAX_LANGUAGE_PREFERENCES_LENGTH,
} from '@rezics/definitions/language';
import * as v from 'valibot';
import { subjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import { locales, type Locale } from '../../paraglide/runtime.js';
import { parseSearch } from '../../router-search';
import { hostedId } from './native-api';
import type { BookAddress, BookBodySelection, BookContentsAddress, BookSelection } from './source';
import { bookLanguagePreferenceWithinBounds, type BookLanguagePreference } from './languages';

const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const language = v.pipe(
  v.string(),
  v.check((value) => canonicalLanguageKey(value) === value),
);
export const bookLanguagePreferenceSchema = v.pipe(
  v.strictObject({
    language: v.nullable(language),
    preferredLanguages: v.array(language),
  }),
  v.check((preference) => bookLanguagePreferenceWithinBounds(preference)),
);

/** A work return is the Subject owner's public destination, separate from an exact chapter or catalogue. */
export function bookWorkReturn(value: unknown, locale?: Locale): string | undefined {
  // Discovery can name the Subject without knowing its current public slug.
  if (typeof value === 'string') {
    const match = /^\/([^/]+)\/subjects\/([^/]+)$/.exec(value);
    if (match && v.is(v.picklist(locales), match[1]) && (!locale || match[1] === locale) && v.is(hostedId, match[2]))
      return value;
  }
  const accepted = subjectVisitReturn(value, locale);
  return accepted && /^\/[^/]+\/subjects\//.test(accepted) ? accepted : undefined;
}

const searchSchema = v.pipe(
  // Check the opening before the ordinary reader strips unknown query fields.
  v.unknown(),
  v.check(
    (input) =>
      typeof input === 'object' &&
      input !== null &&
      ('view' in input && input.view === 'opening'
        ? Object.keys(input).every((key) => key === 'view' || key === 'openingRevision')
        : !('openingRevision' in input)),
  ),
  v.object({
    openingRevision: v.optional(hostedId),
    start: v.optional(v.literal('chapter')),
    release: v.optional(hostedId),
    bodyLanguage: v.optional(language),
    bodyPost: v.optional(hostedId),
    bodyDocument: v.optional(hostedId),
    bodyRevision: v.optional(hostedId),
    bodySha256: v.optional(v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/))),
    language: v.optional(v.union([v.literal('automatic'), language])),
    preferred: v.optional(
      v.pipe(
        v.string(),
        v.maxLength(MAX_LANGUAGE_PREFERENCES_LENGTH),
        v.check((value) => parseLanguagePreferences(value) !== null),
      ),
    ),
    occurrence: v.optional(hostedId),
    view: v.optional(v.picklist(['chapter', 'contents', 'catalogues', 'opening'])),
    subject: v.optional(hostedId),
    parent: v.optional(hostedId),
    cursor: v.optional(cursor),
    returnParent: v.optional(hostedId),
    returnCursor: v.optional(cursor),
    seek: v.optional(v.literal('chapter')),
    workReturn: v.optional(
      v.pipe(
        v.unknown(),
        v.transform((value) => bookWorkReturn(value)),
      ),
    ),
    // The router JSON-decodes an unquoted query value of 1 before validation.
    catalogueReturn: v.optional(
      v.pipe(
        v.union([v.literal('1'), v.literal(1)]),
        v.transform(() => '1' as const),
      ),
    ),
    catalogueCursor: v.optional(cursor),
  }),
  v.check((search) => {
    const { bodyPost, bodyDocument, bodyRevision, bodySha256, bodyLanguage } = search;
    const unpinned = !bodyPost && !bodyDocument && !bodyRevision && !bodySha256 && !bodyLanguage;
    const pinned =
      !!bodyPost !== !!bodyDocument && !!bodyRevision && !!bodySha256 && !!search.release && !!search.occurrence;
    if (search.seek && (!pinned || search.cursor || search.returnCursor)) return false;
    if (search.start && (!pinned || search.view !== 'chapter')) return false;
    return (unpinned || pinned) && (search.preferred === undefined || search.language !== undefined);
  }),
);
export type HostedBookSearch = v.InferOutput<typeof searchSchema>;
export const hostedBookVisitSchema = v.pipe(
  v.strictObject({
    catalogueId: hostedId,
    locale: v.picklist(locales),
    search: searchSchema,
  }),
  v.check(({ catalogueId, search }) => search.bodyDocument !== catalogueId),
  v.check(
    ({ catalogueId, search }) =>
      !search.openingRevision || catalogueId.slice(24, 28) === search.openingRevision.slice(24, 28),
  ),
);
export type HostedBookVisitInput = v.InferOutput<typeof hostedBookVisitSchema>;

/** HTTP selections only. Publication, exact body and viewer are resolved by the native host. */
export function parseHostedBookSearch(search: Record<string, unknown>): HostedBookSearch {
  return v.parse(searchSchema, search);
}

export function bookPreferenceFromSearch(search: HostedBookSearch): BookLanguagePreference | undefined {
  return search.language === undefined
    ? undefined
    : {
        language: search.language === 'automatic' ? null : search.language,
        preferredLanguages: parseLanguagePreferences(search.preferred) ?? [],
      };
}

export function bodySearch(body: BookBodySelection) {
  return {
    ...('documentId' in body ? { bodyDocument: body.documentId } : { bodyPost: body.postId }),
    bodyRevision: body.revisionId,
    bodySha256: body.sha256,
  };
}

export function pinnedBookSelection(search: HostedBookSearch): BookSelection | undefined {
  const { occurrence, bodyPost, bodyDocument, bodyRevision, bodySha256, bodyLanguage } = search;
  if (!search.release || !occurrence || !bodyRevision || !bodySha256) return;
  const source =
    bodyDocument && !bodyPost ? { documentId: bodyDocument } : bodyPost && !bodyDocument ? { postId: bodyPost } : null;
  if (!source) return;
  return {
    occurrenceId: occurrence,
    body: {
      ...source,
      revisionId: bodyRevision,
      sha256: bodySha256,
    },
    ...(bodyLanguage ? { bodyLanguage } : {}),
  };
}

/** Downloads, desktop admission and print offers share one ordered, chapter-only locator. */
export function exactChapter(search: HostedBookSearch) {
  if ((search.view !== undefined && search.view !== 'chapter') || !search.release) return;
  const selection = pinnedBookSelection(search);
  if (!selection) return;
  return {
    selection,
    search: {
      view: 'chapter' as const,
      release: search.release,
      occurrence: selection.occurrenceId,
      ...bodySearch(selection.body),
      ...(selection.bodyLanguage ? { bodyLanguage: selection.bodyLanguage } : {}),
    },
  };
}

export function chapterVisit(href: string) {
  if (href.length > 1024) return;
  const query = href.indexOf('?');
  if (query < 0) return;
  const path = /^\/([^/]+)\/books\/([^/]+)\/read$/.exec(href.slice(0, query));
  if (!path) return;
  const visit = v.safeParse(hostedBookVisitSchema, {
    locale: path[1],
    catalogueId: path[2],
    search: parseSearch(href.slice(query)),
  });
  if (visit.success) return visit.output;
}

// A book update carries the Subject needed for the reader's local mark.
// This additional context is never part of a transferable chapter citation.
export function chapterUpdateTarget(href: string) {
  const visit = chapterVisit(href);
  if (!visit || !visit.search.subject || visit.search.view !== 'chapter') return;
  const chapter = exactChapter(visit.search);
  if (chapter) return { subject: visit.search.subject, catalogue: visit.catalogueId, selection: chapter.selection };
}

export function parseCanonicalChapterHref(href: string) {
  const visit = chapterVisit(href);
  if (!visit) return;
  const { catalogueId, locale, search } = visit;
  const chapter = exactChapter(search);
  if (chapter && href === hostedBookHref(catalogueId, locale, chapter.search)) {
    // Rebuilding a reader address must preserve canonical parameter order
    // before appending the private return trail.
    const input: HostedBookVisitInput = { catalogueId, locale, search: chapter.search };
    return { input, release: chapter.search.release, selection: chapter.selection };
  }
}

/** Only the Reader's public, exact link can be copied into Knowledge or a catalogue statement. */
export function pastedChapter(address: string, origin: string) {
  const href = address.trim();
  const path = href.startsWith(origin + '/') ? href.slice(origin.length) : href;
  return parseCanonicalChapterHref(path) ? path : undefined;
}

/** Keep the active Book's preference for future chapters, independently of the exact body being opened. */
export function hostedBookLanguageSearch(address: BookAddress, catalogueId = address.publication.id) {
  const preference = address.languagePreference;
  if (!preference || catalogueId !== address.publication.id) return {};
  return {
    language: preference.language ?? 'automatic',
    ...(preference.preferredLanguages.length ? { preferred: preference.preferredLanguages.join(',') } : {}),
  };
}

export function hostedBookSearch(address: BookAddress, contentsReturn?: BookContentsAddress | null): HostedBookSearch {
  const release = address.publication.releaseRevisionId;
  const occurrence = address.selection?.occurrenceId;
  const exact = address.selection
    ? {
        ...(address.selection.bodyLanguage ? { bodyLanguage: address.selection.bodyLanguage } : {}),
        ...bodySearch(address.selection.body),
      }
    : {};
  const languagePreference = hostedBookLanguageSearch(address);
  if (address.kind === 'contents')
    return {
      release,
      occurrence,
      ...exact,
      ...languagePreference,
      view: 'contents',
      ...(address.parentOccurrenceId ? { parent: address.parentOccurrenceId } : {}),
      ...(address.cursor ? { cursor: address.cursor } : {}),
    };
  return {
    release,
    occurrence,
    ...exact,
    ...languagePreference,
    view: 'chapter',
    ...(contentsReturn?.parentOccurrenceId ? { returnParent: contentsReturn.parentOccurrenceId } : {}),
    ...(contentsReturn?.cursor ? { returnCursor: contentsReturn.cursor } : {}),
  };
}

/** One localized public path for catalogue, Studio, native links and the mounted route. */
export function hostedBookHref(catalogueId: string, locale: Locale, search: HostedBookSearch = {}): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) if (value !== undefined) query.set(key, value);
  return `/${locale}/books/${encodeURIComponent(catalogueId)}/read${query.size ? `?${query}` : ''}`;
}

/** The opening follows the public head and carries no editing or return coordinates. */
export function hostedOpeningHref(catalogueId: string, locale: Locale) {
  return hostedBookHref(catalogueId, locale, { view: 'opening' });
}

export function hostedBookAddressHref(
  address: BookAddress,
  locale: Locale,
  contentsReturn?: BookContentsAddress | null,
  subjectId?: string,
  workReturn?: string,
) {
  return hostedBookHref(address.publication.id, locale, {
    ...hostedBookSearch(address, contentsReturn),
    ...(subjectId ? { subject: subjectId } : {}),
    ...(workReturn ? { workReturn } : {}),
  });
}

/** Subject discovery uses the same route; the path operand is a Subject only in this view. */
export function hostedBookSubjectHref(subjectId: string, locale: Locale, cursor?: string, workReturn?: string) {
  return hostedBookHref(subjectId, locale, {
    view: 'catalogues',
    ...(cursor ? { cursor } : {}),
    ...(workReturn ? { workReturn } : {}),
  });
}
