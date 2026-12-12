import { bodySearch, hostedBookHref, type HostedBookVisitInput } from '../../books/reader/address';
import { samePublication } from '../../books/reader/source';
import type { HostedBookVisit } from '../../books/reader/visit';
import type { Locale } from '../../paraglide/runtime.js';
import { reportedChapter } from './manuscript';
import type { ReporterHistoryEntry } from './model';

type ChapterVisit = {
  locale: Locale;
  subject: string;
  current: () => boolean;
  read: (data: HostedBookVisitInput) => Promise<HostedBookVisit>;
  navigate: (href: string) => void;
};

/** History identifies the reported selection. Only a fresh Reader admission supplies its digest. */
export async function openReportedChapter(entry: ReporterHistoryEntry, visit: ChapterVisit): Promise<boolean> {
  const { target, targetSummary, revisionId } = entry;
  if (target.kind !== 'manuscript' || targetSummary.state !== 'available' || !revisionId) return false;
  const chapter = reportedChapter(target.id, targetSummary.href);
  if (!chapter || !visit.current()) return false;
  const { catalogueId, release, occurrence, language } = chapter;
  const result = await visit.read({
    catalogueId,
    locale: visit.locale,
    search: { view: 'chapter', release, occurrence, ...(language ? { language } : {}) },
  });
  if (!visit.current() || result.state !== 'ready' || result.address.kind !== 'chapter') return false;
  const { viewer, publication } = result.admission;
  const { selection } = result.address;
  const { body } = selection;
  if (
    viewer.kind !== 'session' ||
    viewer.subject !== visit.subject ||
    !samePublication(publication, result.address.publication) ||
    publication.id !== catalogueId ||
    publication.releaseRevisionId !== release ||
    selection.occurrenceId !== occurrence ||
    selection.bodyLanguage !== language ||
    !('documentId' in body) ||
    'postId' in body ||
    body.documentId !== target.id ||
    body.revisionId !== revisionId ||
    typeof body.sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(body.sha256)
  )
    return false;

  visit.navigate(
    hostedBookHref(catalogueId, visit.locale, {
      view: 'chapter',
      release,
      occurrence,
      ...bodySearch(body),
      ...(language ? { bodyLanguage: language } : {}),
    }),
  );
  return true;
}
