import type { VerificationConfig } from '../../report/contract/contribution-actions';
import type { HostedDiscoveryPage } from './discovery';
import type { HostedCatalogueApi, HostedEstimates, HostedFailure } from './native-api';
import {
  bookPublicationFromNative,
  bookSelectionFromNative,
  HOSTED_BOOK_PAGE_LIMIT,
  sameRevision,
} from './native-mapper';
import { nativeBookPreference, nativeBookSelection } from './languages';
import { bookPreferenceFromSearch, pinnedBookSelection, type HostedBookVisitInput } from './address';
import type { HostedBookViewer } from './native-read';
import type { NativeHostedBookAdmission } from './native-source';
import { chapterPrintHref } from './chapter-print-offer';
import {
  sameBookBody,
  samePublication,
  type BookAddress,
  type BookContentsAddress,
  type BookSelection,
} from './source';

export type HostedBookVisit =
  | (HostedFailure & { returnViewer?: string })
  | Readonly<{ state: 'opening'; catalogueId: string; openingRevision?: string }>
  | Readonly<{ state: 'catalogues'; page: HostedDiscoveryPage; sessionReader?: string }>
  | Readonly<{
      state: 'ready';
      hasPublicOpening?: true;
      estimates?: HostedEstimates;
      subjectId?: string;
      epubExportHref?: string;
      narrataPlayHref?: string;
      selectedChapterTitle?: string;
      gamebookEntryId?: string;
      printHref?: string;
      reportVerification?: VerificationConfig;
      address: BookAddress;
      contentsReturn: BookContentsAddress | null;
      admission: Extract<NativeHostedBookAdmission, { state: 'current' }>;
    }>;

/** An optional revision is an equality guard for a report, never a private version lookup. */
export function openingVisit({ catalogueId, search }: HostedBookVisitInput): HostedBookVisit {
  return {
    state: 'opening',
    catalogueId,
    ...(search.openingRevision ? { openingRevision: search.openingRevision } : {}),
  };
}

/**
 * The internal host trusts the prepared viewer and generated native observations. Route operands choose only
 * what to ask Content for; the current public release and every selected target still require native disclosure.
 */
export async function observeHostedBookVisit(
  api: HostedCatalogueApi,
  input: HostedBookVisitInput,
  viewer: HostedBookViewer,
  fallbackTitle: string,
  printOffer?: string,
): Promise<HostedBookVisit> {
  const { catalogueId, search } = input;
  if (search.view === 'opening') return openingVisit(input);
  const preference = bookPreferenceFromSearch(search);
  const preferenceAddress = preference ? { languagePreference: preference } : {};
  const rootContents =
    !preference && !search.parent && (search.view === 'contents' || (search.view === undefined && !search.occurrence));
  const current = await api.catalogue(catalogueId, {
    kind: 'publication',
    includeTitle: '1',
    ...(rootContents && { includeEstimates: '1' }),
  });
  if (current.state !== 'ready') return current;
  const currentPublication = bookPublicationFromNative(current.value);
  if (!currentPublication || currentPublication.id !== catalogueId) return { state: 'unavailable' };
  const frozen =
    search.release && search.release !== current.value.revisionId
      ? await api.catalogue(catalogueId, { kind: 'publication', revisionId: search.release })
      : current;
  if (frozen.state !== 'ready') return frozen;
  const publication = bookPublicationFromNative(frozen.value);
  if (
    !publication ||
    publication.id !== catalogueId ||
    (search.release && publication.releaseRevisionId !== search.release)
  )
    return { state: 'unavailable' };
  let selection: BookSelection | null = null;
  let selectedChapterTitle: string | undefined;
  let chapterParent: string | null = null;
  let restoredCursor: string | null = null;
  if (search.occurrence) {
    const pinned = pinnedBookSelection(search);
    const resolved = await api.metadata(catalogueId, search.occurrence, {
      kind: 'publication',
      revisionId: frozen.value.revisionId,
      ...(pinned ? nativeBookSelection(pinned) : nativeBookPreference(preference)),
    });
    if (resolved.state !== 'ready') return resolved;
    const row = resolved.value.occurrence;
    if (
      resolved.value.catalogueId !== catalogueId ||
      resolved.value.kind !== 'publication' ||
      resolved.value.revisionId !== frozen.value.revisionId ||
      resolved.value.sourceRevisionId !== frozen.value.sourceRevisionId ||
      row.occurrenceId !== search.occurrence
    )
      return { state: 'unavailable' };
    if (row.availability !== 'available') return { state: 'denied' };
    if (row.kind !== 'chapter') return { state: 'not-found' };
    chapterParent = row.parentId;
    selectedChapterTitle = row.title;
    selection = bookSelectionFromNative(row, catalogueId);
    if (!selection) return { state: 'unavailable' };
    if (
      pinned &&
      (!sameBookBody(pinned.body, selection.body) ||
        (search.bodyLanguage !== undefined && search.bodyLanguage !== selection.bodyLanguage))
    )
      return { state: 'changed' };
    if (search.seek && row.position >= HOSTED_BOOK_PAGE_LIMIT) {
      // A children response has cursors for adjacent windows. Seek the selected
      // chapter, then read its predecessor to get a fresh forward continuation.
      // This costs two bounded reads at any depth, without replaying the old viewer's cursor.
      const query = {
        kind: 'publication' as const,
        revisionId: frozen.value.revisionId,
        ...nativeBookPreference(preference),
        ...(chapterParent && { parentId: chapterParent }),
        limit: String(HOSTED_BOOK_PAGE_LIMIT),
      };
      const window = await api.children(catalogueId, { ...query, around: row.occurrenceId, outlineWindow: '1' });
      if (window.state !== 'ready') return window;
      if (
        !sameRevision(window.value, frozen.value) ||
        window.value.previousCursor === undefined ||
        !window.value.items.some((item) => item.occurrenceId === row.occurrenceId && item.parentId === chapterParent)
      )
        return { state: 'changed' };
      const previous = await api.children(catalogueId, {
        ...query,
        ...(window.value.previousCursor ? { cursor: window.value.previousCursor } : {}),
      });
      if (previous.state !== 'ready') return previous;
      if (!sameRevision(previous.value, frozen.value) || !previous.value.nextCursor) return { state: 'changed' };
      restoredCursor = previous.value.nextCursor;
    }
  }
  const chapter = search.view === 'chapter' || (search.view === undefined && !!selection);
  if (chapter && !selection) return { state: 'not-found' };
  const contents: BookContentsAddress = {
    kind: 'contents',
    publication,
    selection,
    ...preferenceAddress,
    parentOccurrenceId: search.seek ? chapterParent : (search.parent ?? null),
    cursor: search.cursor ?? restoredCursor,
  };
  // Native disclosure selected the exact frozen target. The reader rechecks its current access on every read.
  const address: BookAddress =
    chapter && selection ? { kind: 'chapter', publication, selection, ...preferenceAddress } : contents;
  const printHref = printOffer ? chapterPrintHref(printOffer, address, input.locale) : undefined;
  return {
    state: 'ready',
    ...(chapter && selectedChapterTitle && { selectedChapterTitle }),
    ...(frozen.value.gamebookEntryId && { gamebookEntryId: frozen.value.gamebookEntryId }),
    ...(current.value.hasPublicOpening ? { hasPublicOpening: true as const } : {}),
    ...(rootContents &&
      samePublication(publication, currentPublication) &&
      current.value.estimates && { estimates: current.value.estimates }),
    ...(search.subject ? { subjectId: search.subject } : {}),
    ...(printHref ? { printHref } : {}),
    address,
    contentsReturn: chapter
      ? {
          kind: 'contents',
          publication,
          selection,
          ...preferenceAddress,
          // A saved position has no browsing window. Start at its actual part in this release.
          // An explicit root continuation still belongs to the root.
          parentOccurrenceId: search.seek
            ? chapterParent
            : (search.returnParent ?? (search.returnCursor ? null : chapterParent)),
          cursor: search.returnCursor ?? restoredCursor,
        }
      : null,
    admission: {
      state: 'current',
      publication,
      publicationTitle: current.value.title || fallbackTitle,
      viewer,
      currentReleaseRevisionId: current.value.revisionId,
      currentStructureRevisionId: currentPublication.structureRevisionId,
    },
  };
}
