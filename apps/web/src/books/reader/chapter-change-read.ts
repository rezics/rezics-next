import type { QuotationSelector } from '../../knowledge/quotation-location';
import { compareChapterPlace, type ChapterChanges } from './chapter-change';
import { readCurrentPlacement } from './current-placement';
import { nativeBodyTarget, nativeBookSelection } from './languages';
import type { HostedCatalogueApi } from './native-api';
import { bookPublicationFromNative, bookSelectionFromNative, decodeHostedBookDocument } from './native-mapper';
import { checkPassageChapter } from './passage-admission';
import type { PassageBookmarkChapter } from './passage-bookmarks';
import { samePublication, type BookChapterAddress } from './source';

type ReadApi = Pick<HostedCatalogueApi, 'body' | 'metadata' | 'catalogue' | 'navigate'>;
export type ChapterReview = {
  state: 'ready';
  earlier: BookChapterAddress;
  current: BookChapterAddress;
  moved: boolean;
  slots?: { earlier: number; current: number };
  changes: ChapterChanges;
};
export type ReviewFailure = { state: 'withheld' | 'changed' | 'unavailable' };
export type ReviewResult = ReviewFailure | ChapterReview;

export function reviewFailure(state: string): ReviewFailure {
  return { state: state === 'changed' || state === 'unavailable' ? state : 'withheld' };
}

async function readBody(api: ReadApi, { publication, selection }: BookChapterAddress, parent: string | null) {
  if (!api.body || !publication.releaseRevisionId) return reviewFailure('unavailable');
  const read = await api.body(publication.id, selection.occurrenceId, {
    kind: 'publication',
    revisionId: publication.releaseRevisionId,
    ...nativeBookSelection(selection),
  });
  if (read.state !== 'ready') return reviewFailure(read.state);
  const release = bookPublicationFromNative(read.value);
  if (!release || !samePublication(release, publication)) return reviewFailure('changed');
  const snapshot = await decodeHostedBookDocument(read.value, selection);
  if (!snapshot) return reviewFailure('withheld');
  const { parentId, position } = read.value.occurrence;
  return parentId === parent ? { state: 'ready' as const, doc: snapshot.doc, position } : reviewFailure('changed');
}

/** Read the two pinned occurrences once. Never resolve another occurrence, neighbour or fallback edition by text. */
export async function readChapterChanges(
  api: ReadApi,
  chapter: PassageBookmarkChapter,
  expected: { release: string; structure: string },
  index: number,
  anchor?: string,
  quote?: QuotationSelector,
): Promise<ReviewResult> {
  if (chapter.publicationRevisionId === expected.release) return reviewFailure('changed');
  const old = await checkPassageChapter(chapter, api);
  if (old.state !== 'ready') return old;
  const selection = bookSelectionFromNative(old.row, chapter.catalogueId);
  if (!selection || old.row.parentId === chapter.occurrenceId) return reviewFailure('changed');
  const earlier: BookChapterAddress = { kind: 'chapter', publication: old.publication, selection };
  const { catalogueId, occurrenceId, bodyLanguage } = chapter;
  const live = await readCurrentPlacement(api, {
    catalogueId,
    occurrenceId,
    expected,
    includeNext: false,
    ...(bodyLanguage ? { preference: { language: bodyLanguage, preferredLanguages: [] } } : {}),
  });
  if (live.state !== 'ready') return reviewFailure(live.state);
  const current = live.address;
  const result = {
    state: 'ready',
    earlier,
    current,
    moved: old.row.parentId !== live.parentOccurrenceId,
  } as const;
  const left = earlier.selection.body;
  const right = current.selection.body;
  const sameSource =
    'postId' in left
      ? 'postId' in right && left.postId === right.postId
      : 'documentId' in right && left.documentId === right.documentId;
  if (!sameSource || current.selection.bodyLanguage !== bodyLanguage)
    return { ...result, changes: { state: 'uncertain' } };
  if (left.revisionId === right.revisionId && left.sha256 !== right.sha256) return reviewFailure('changed');
  if (!anchor) return { ...result, changes: { state: 'empty' } };

  const before = await readBody(api, earlier, old.row.parentId);
  if (before.state !== 'ready') return before;
  if (before.position !== old.row.position) return reviewFailure('changed');
  const after = await readBody(api, current, live.parentOccurrenceId);
  if (after.state !== 'ready') return after;
  const next = {
    catalogueId,
    occurrenceId,
    publicationRevisionId: expected.release,
    ...nativeBodyTarget(right),
    ...(bodyLanguage ? { bodyLanguage } : {}),
  };
  const changes = await compareChapterPlace(
    { chapter, doc: before.doc },
    { chapter: next, doc: after.doc },
    anchor,
    index,
    quote,
  );

  // Retire both sides if access to the old placement closed while the current body was loading.
  const confirmed = await checkPassageChapter(chapter, api);
  if (confirmed.state !== 'ready') return confirmed;
  if (
    !samePublication(confirmed.publication, earlier.publication) ||
    confirmed.row.parentId !== old.row.parentId ||
    confirmed.row.position !== old.row.position
  )
    return reviewFailure('changed');
  // The old release may remain readable after a publish. Fence the head again after reading both bodies.
  const head = await api.catalogue(catalogueId, { kind: 'publication' });
  if (head.state !== 'ready') return reviewFailure(head.state);
  const publication = bookPublicationFromNative(head.value);
  if (!publication || !samePublication(publication, current.publication)) return reviewFailure('changed');
  return {
    ...result,
    changes,
    ...(before.position !== after.position
      ? { slots: { earlier: before.position + 1, current: after.position + 1 } }
      : {}),
  };
}
