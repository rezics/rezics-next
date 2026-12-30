import type { DocumentReadingInput } from '@rezics/editor/reader-input';
import type { ReactNode } from 'react';
import {
  bookLanguagePreferenceWithinBounds,
  sameBookLanguagePreference,
  type BookLanguagePreference,
  type BookLanguageSource,
} from './languages';

/** Consumer bounds, not a claim that a generated Content operation is installed. */
export const BOOK_CONTENTS_LIMIT = 40;
export const BOOK_ANCESTOR_LIMIT = 24;
export const BOOK_CURSOR_LIMIT = 8192;

export type BookPublication = Readonly<{
  /** Native catalogue ID. */
  id: string;
  structureRevisionId: string;
  /** Native publication revision, distinct from its source structure. Required by the native adapter. */
  releaseRevisionId?: string;
}>;
/** The publication supplies the catalogue for a chapter document. Posts keep their original identity. */
export type BookBodySelection = Readonly<
  ({ postId: string } | { documentId: string }) & { revisionId: string; sha256: string }
>;
export type BookSelection = Readonly<{ occurrenceId: string; body: BookBodySelection; bodyLanguage?: string }>;
export type BookChapterAddress = Readonly<{
  kind: 'chapter';
  publication: BookPublication;
  selection: BookSelection;
  languagePreference?: BookLanguagePreference;
}>;
export type BookContentsAddress = Readonly<{
  kind: 'contents';
  publication: BookPublication;
  parentOccurrenceId: string | null;
  cursor: string | null;
  selection: BookSelection | null;
  languagePreference?: BookLanguagePreference;
}>;
export type BookAddress = BookChapterAddress | BookContentsAddress;

export type BookAncestor = Readonly<{
  occurrenceId: string;
  title: string;
  contents: BookContentsAddress;
}>;
type OccurrenceBase = Readonly<{ occurrenceId: string; parentOccurrenceId: string | null; title: string }>;
export type BookOccurrence = OccurrenceBase &
  (
    | Readonly<{ kind: 'container'; contents: BookContentsAddress }>
    | Readonly<{ kind: 'chapter'; chapter: BookChapterAddress }>
    | Readonly<{ kind: 'container-with-body'; chapter: BookChapterAddress; contents: BookContentsAddress }>
    | Readonly<{ kind: 'unavailable' }>
  );
export type BookNavigation =
  | Readonly<{ state: 'available'; title: string; address: BookChapterAddress }>
  | Readonly<{ state: 'end' | 'unavailable' }>;

/** The original document renderer owns spoilers, references and admitted media rendering. */
export type BookDocument = DocumentReadingInput<ReactNode>;
type PageBase = Readonly<{
  publicationTitle: string;
  /** Current context is separately observed; it cannot rewrite the frozen publication selection. */
  currentStructureRevisionId: string;
  /** Current publication release observed by the native binding, independently of the frozen address. */
  currentReleaseRevisionId?: string;
  /** Root to immediate parent, in native order; never reconstructed from title strings. */
  ancestors: readonly BookAncestor[];
}>;
export type BookChapterPage = PageBase &
  Readonly<{
    kind: 'chapter';
    address: BookChapterAddress;
    byline?: Readonly<{ subjectId?: string; label: string }>;
    title: string;
    language: string | null;
    currentLocationUnavailable?: true;
    /** An earlier edition can have a different path from the current placement. */
    releaseParentOccurrenceId?: string | null;
    direction: 'ltr' | 'rtl' | 'auto';
    body: BookDocument;
    /** Only the exact admitted original chapter carries its saved licence and optional references. */
    manuscript?: Readonly<{ licence: string; subjectIds: readonly string[] }>;
    /** Current location; a move may change it without changing the selection. */
    contents: BookContentsAddress;
    previous: BookNavigation;
    next: BookNavigation;
  }>;
export type BookContentsPage = PageBase &
  Readonly<{
    kind: 'contents';
    address: BookContentsAddress;
    title: string;
    rows: readonly BookOccurrence[];
    /** A previous sibling window. Null requests the first page, omission means no earlier window. */
    previousCursor?: string | null;
    /** Empty/sparse rows may still have a continuation. The cursor is opaque. */
    continuation: Readonly<{ state: 'more'; cursor: string }> | Readonly<{ state: 'end' | 'unavailable' }>;
    /** Exact selected body remains selectable when its occurrence has moved out of this level. */
    selected:
      | Readonly<{ state: 'here' | 'moved'; chapter: BookChapterAddress; contents: BookContentsAddress }>
      | Readonly<{ state: 'unavailable' }>
      | null;
  }>;
export type BookPage = BookChapterPage | BookContentsPage;
export type BookReadResult =
  | Readonly<{ state: 'ready'; page: BookPage }>
  | Readonly<{ state: 'denied' | 'not-found' | 'unavailable' | 'changed' }>;
export type BookReadRequest = Readonly<{
  address: BookAddress;
  /** Seek a single sibling by its occurrence. A cursor instead continues a previous window. */
  around?: string;
  /** Supply a previous cursor on every noninitial sibling page. 'last' enters a branch from below. */
  outlineWindow?: true | 'last';
  locale: string;
  limit: typeof BOOK_CONTENTS_LIMIT;
  ancestorLimit: typeof BOOK_ANCESTOR_LIMIT;
}>;

/**
 * One incarnation of current publication/target access and the prepared viewer. Replacement,
 * even equal-value replacement or A/B/A, must create a fresh object and notify synchronously.
 * This is observation of native admission, never a browser grant of access.
 */
export type BookSourceObservation = Readonly<{
  state: 'current' | 'unavailable' | 'not-installed';
}>;
export type HostedBookSource = Readonly<{
  languages?: BookLanguageSource;
  /** Stable, disjoint windows by occurrence within this publication and preference. Use the same
   * cursor rules as a sibling read in both directions. An empty window can still have neighbours. */
  searchContents?: (
    request: { address: BookChapterAddress; locale: string; text: string; cursor: string | null },
    signal: AbortSignal,
  ) => Promise<{ rows: readonly BookOccurrence[]; previousCursor?: string | null; nextCursor: string | null }>;
  getSnapshot: () => BookSourceObservation;
  subscribe: (retired: () => void) => () => void;
  /** One bounded native observation, including exact body, context and neighbours. No hydration loop. */
  read: (request: BookReadRequest, signal: AbortSignal) => Promise<BookReadResult>;
}>;

const notInstalled: BookSourceObservation = { state: 'not-installed' };
/** Deliberate default until the generated native operation and prepared-viewer binding exist. */
export const uninstalledHostedBookSource: HostedBookSource = {
  getSnapshot: () => notInstalled,
  subscribe: () => () => {},
  read: async () => ({ state: 'unavailable' }),
};

export function samePublication(a: BookPublication, b: BookPublication) {
  return (
    a.id === b.id && a.structureRevisionId === b.structureRevisionId && a.releaseRevisionId === b.releaseRevisionId
  );
}
export function sameBookBody(a: BookBodySelection, b: BookBodySelection) {
  return (
    a.revisionId === b.revisionId &&
    a.sha256 === b.sha256 &&
    ('documentId' in a ? 'documentId' in b && a.documentId === b.documentId : 'postId' in b && a.postId === b.postId)
  );
}
export function sameSelection(a: BookSelection | null, b: BookSelection | null) {
  return a === null || b === null
    ? a === b
    : a.occurrenceId === b.occurrenceId && a.bodyLanguage === b.bodyLanguage && sameBookBody(a.body, b.body);
}
export function sameBookAddress(a: BookAddress, b: BookAddress): boolean {
  if (
    !samePublication(a.publication, b.publication) ||
    !sameSelection(a.selection, b.selection) ||
    !sameBookLanguagePreference(a.languagePreference, b.languagePreference)
  )
    return false;
  return a.kind === 'chapter'
    ? b.kind === 'chapter'
    : b.kind === 'contents' && a.parentOccurrenceId === b.parentOccurrenceId && a.cursor === b.cursor;
}

/** Keep untrusted host coordinates bounded before dispatch; native IDs retain their own grammar. */
export function bookAddressWithinBounds(address: BookAddress): boolean {
  if (!bookLanguagePreferenceWithinBounds(address.languagePreference)) return false;
  const identity = (value: string) => typeof value === 'string' && value.length > 0 && value.length <= 1024;
  if (!identity(address.publication.id) || !identity(address.publication.structureRevisionId)) return false;
  if (address.publication.releaseRevisionId !== undefined && !identity(address.publication.releaseRevisionId))
    return false;
  const selection = address.selection;
  if (
    selection &&
    ((selection.bodyLanguage !== undefined &&
      !bookLanguagePreferenceWithinBounds({ language: selection.bodyLanguage, preferredLanguages: [] })) ||
      !identity(selection.occurrenceId) ||
      ('documentId' in selection.body
        ? 'postId' in selection.body ||
          !identity(selection.body.documentId) ||
          selection.body.documentId === address.publication.id
        : !identity(selection.body.postId)) ||
      !identity(selection.body.revisionId) ||
      !/^[a-f0-9]{64}$/i.test(selection.body.sha256))
  )
    return false;
  return (
    address.kind === 'chapter' ||
    ((address.parentOccurrenceId === null || identity(address.parentOccurrenceId)) &&
      (address.cursor === null || (address.cursor.length > 0 && address.cursor.length <= BOOK_CURSOR_LIMIT)))
  );
}

/** Reject cross-publication and misassociated projections without turning them into another read. */
export function bookPageMatches(request: BookReadRequest, page: BookPage): boolean {
  const address = request.address;
  if (!sameBookAddress(address, page.address) || page.ancestors.length > BOOK_ANCESTOR_LIMIT) return false;
  const validContents = (value: BookContentsAddress) =>
    samePublication(address.publication, value.publication) && bookAddressWithinBounds(value);
  const validChapter = (value: BookChapterAddress) =>
    samePublication(address.publication, value.publication) && bookAddressWithinBounds(value);
  const ancestors = new Set<string>();
  for (const ancestor of page.ancestors) {
    if (
      ancestors.has(ancestor.occurrenceId) ||
      !validContents(ancestor.contents) ||
      ancestor.contents.parentOccurrenceId !== ancestor.occurrenceId
    )
      return false;
    ancestors.add(ancestor.occurrenceId);
  }
  if (page.kind === 'chapter') {
    const byline = page.byline;
    if (
      byline !== undefined &&
      (!('documentId' in page.address.selection.body) ||
        !byline ||
        typeof byline.label !== 'string' ||
        !byline.label.trim() ||
        byline.label.length > 1024 ||
        (byline.subjectId !== undefined &&
          (typeof byline.subjectId !== 'string' || !byline.subjectId || byline.subjectId.length > 1024)))
    )
      return false;
    const manuscript = page.manuscript;
    if (
      manuscript !== undefined &&
      (!('documentId' in page.address.selection.body) ||
        !manuscript ||
        typeof manuscript.licence !== 'string' ||
        !manuscript.licence ||
        manuscript.licence.length > 128 ||
        !Array.isArray(manuscript.subjectIds) ||
        manuscript.subjectIds.length > 128 ||
        manuscript.subjectIds.some((id) => typeof id !== 'string' || !id || id.length > 1024) ||
        new Set(manuscript.subjectIds).size !== manuscript.subjectIds.length)
    )
      return false;
    if (
      !validContents(page.contents) ||
      !sameSelection(page.contents.selection, page.address.selection) ||
      page.contents.parentOccurrenceId !== (page.ancestors.at(-1)?.occurrenceId ?? null)
    )
      return false;
    return [page.previous, page.next].every(
      (step) =>
        step.state !== 'available' ||
        (validChapter(step.address) && step.address.selection.occurrenceId !== page.address.selection.occurrenceId),
    );
  }
  if (
    page.previousCursor != null &&
    (!page.previousCursor ||
      page.previousCursor.length > BOOK_CURSOR_LIMIT ||
      page.previousCursor === page.address.cursor)
  )
    return false;
  if (page.rows.length > BOOK_CONTENTS_LIMIT || !validContents(page.address)) return false;
  if (
    page.continuation.state === 'more' &&
    (!page.continuation.cursor ||
      page.continuation.cursor.length > BOOK_CURSOR_LIMIT ||
      page.continuation.cursor === page.address.cursor)
  )
    return false;
  const seen = new Set<string>();
  for (const row of page.rows) {
    if (
      seen.has(row.occurrenceId) ||
      ancestors.has(row.occurrenceId) ||
      row.occurrenceId === page.address.parentOccurrenceId ||
      row.parentOccurrenceId !== page.address.parentOccurrenceId
    )
      return false;
    seen.add(row.occurrenceId);
    if ('contents' in row && (!validContents(row.contents) || row.contents.parentOccurrenceId !== row.occurrenceId))
      return false;
    if ('chapter' in row && (!validChapter(row.chapter) || row.chapter.selection.occurrenceId !== row.occurrenceId))
      return false;
  }
  if (page.selected && page.selected.state !== 'unavailable') {
    if (
      !validChapter(page.selected.chapter) ||
      !validContents(page.selected.contents) ||
      !sameSelection(page.selected.chapter.selection, page.address.selection) ||
      !sameSelection(page.selected.contents.selection, page.address.selection) ||
      (page.selected.state === 'here' &&
        !page.rows.some((row) => 'chapter' in row && sameSelection(row.chapter.selection, page.address.selection)))
    )
      return false;
  } else if (page.address.selection !== null && page.selected === null) return false;
  return true;
}
