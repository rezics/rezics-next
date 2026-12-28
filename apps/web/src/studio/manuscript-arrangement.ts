import { documentTextOutsideSpoilers } from '@rezics/document';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { bookTocIndex } from './book-toc';
import { sameBookDocument, type StudioFailure } from './contract';
import { hostedBookNative } from './hosted-actions';
import { chapterGroupLimit, HostedBookAdapter, type ChapterInsertion } from './hosted-adapter';
import { hostedFailure } from './hosted-native';
import type { ManuscriptItem } from './manuscript-contract';
import { Changed, Denied, type ReleaseComparison } from './release-comparison';

export type Arrangement = {
  chapters: { saved: ManuscriptItem; title: string }[];
  parent: string | null;
  before: string | null;
};

export function canReviseOutline(audit: ReleaseComparison) {
  if (!audit.complete || audit.draft.rows.size > 512) return false;
  for (const { item } of audit.draft.rows.values()) if (item.availability !== 'available') return false;
  return true;
}

export function availablePlaces(audit: ReleaseComparison) {
  if (!canReviseOutline(audit)) return 0;
  return Math.min(chapterGroupLimit, 512 - audit.draft.rows.size);
}

export function validPlacementTitle(title: string) {
  return !!title.trim() && title.isWellFormed() && !title.includes('\0') && [...title.trim()].length <= 256;
}

function refused(error: StudioFailure): never {
  if (error.kind === 'denied' || error.kind === 'withdrawn') throw new Denied();
  if (error.kind === 'stale' || error.kind === 'invalid') throw new Changed();
  throw new Error(error.kind);
}

/** A list of observed positions is never submitted as the editable tree. Admit
 * the exact complete structure through the organizer and match both readings. */
export async function openArrangement(audit: ReleaseComparison, signal: AbortSignal) {
  const { visit, locale, state } = audit;
  const { catalogueId, headRevisionId } = state.owner;
  if (!canReviseOutline(audit)) throw new Changed();
  await audit.verify(signal);
  const editor = new HostedBookAdapter(
    hostedBookNative,
    visit.isCurrent,
    async (document, s) => {
      // Called for new targets only. Existing placements retain their native
      // addresses, including Post threads and prior manuscript versions.
      const stale = () => hostedFailure('stale', m.studio_document_stale({}, { locale }));
      if (!('documentId' in document)) return stale();
      const saved = audit.documents.rows.get(document.documentId);
      if (!saved || !sameBookDocument(saved, document)) return stale();
      try {
        await audit.currentSave(saved, s);
        return { ok: true, value: document };
      } catch (error) {
        if (error instanceof Changed) return stale();
        if (error instanceof Denied) return hostedFailure('denied', m.studio_visit_ended({}, { locale }));
        return hostedFailure('unavailable', m.studio_workspace_unavailable({}, { locale }));
      }
    },
    undefined,
    visit.viewer,
  );
  const result = await readWithin((s) => editor.load(catalogueId, s, headRevisionId), signal, 20000);
  if (!result.ok) return refused(result.error);
  const index = bookTocIndex(result.value);
  if (index.rows.length !== audit.draft.rows.size) throw new Changed();
  for (const [i, row] of index.rows.entries()) {
    const p = row.placement;
    const seen = audit.draft.rows.get(p.occurrenceId);
    const item = seen?.item;
    if (
      !seen ||
      seen.number !== i + 1 ||
      item?.availability !== 'available' ||
      item.kind !== p.target.kind ||
      item.parentId !== p.parentOccurrenceId ||
      item.position !== row.index ||
      item.title !== p.title ||
      (item.kind === 'chapter' &&
        (p.target.kind !== 'chapter' ||
          !sameBookDocument(p.target.document, item.target) ||
          p.chapterRole !== item.chapterRole ||
          (p.defaultLanguage ?? null) !== (item.selectedLanguage ?? null)))
    )
      throw new Changed();
  }
  await audit.verify(signal);
  return { editor, index };
}
export type ArrangementEditor = Awaited<ReturnType<typeof openArrangement>>;

export async function reviewArrangement(audit: ReleaseComparison, choice: Arrangement, signal: AbortSignal) {
  const { chapters, parent, before } = choice;
  if (
    !chapters.length ||
    chapters.length > availablePlaces(audit) ||
    !chapters.every((row) => validPlacementTitle(row.title))
  )
    throw new Changed();
  await audit.verify(signal);
  const excerpts: string[] = [];
  // Read one chosen chapter at a time. Retain only a short visible passage
  // for disambiguating identically named drafts in this review.
  for (const { saved } of chapters) {
    const head = await audit.currentSave(saved, signal);
    const first =
      documentTextOutsideSpoilers(head.body)
        .find((t) => t.trim())
        ?.trim() ?? '';
    const excerpt = Array.from(first.slice(0, 321)).slice(0, 160).join('');
    excerpts.push(first.length > excerpt.length ? excerpt + '…' : excerpt);
  }
  await audit.verify(signal);
  const request: ChapterInsertion = {
    catalogueId: audit.state.owner.catalogueId,
    expectedRevision: audit.state.owner.headRevisionId,
    idempotencyKey: crypto.randomUUID(),
    change: {
      kind: 'insert-chapters',
      parentOccurrenceId: parent,
      beforeOccurrenceId: before,
      chapters: chapters.map(({ saved: { catalogueId, documentId, revisionId, sha256 }, title }) => ({
        title: title.trim(),
        document: { catalogueId, documentId, revisionId, sha256 },
      })),
    },
  };
  return { request, excerpts };
}
export type ArrangementReview = Awaited<ReturnType<typeof reviewArrangement>>;
