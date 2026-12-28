import { redirect } from '@tanstack/react-router';
import { bookWorkReturn, hostedBookHref, type HostedBookVisitInput } from './address';
import { solePublication } from './catalogue-navigation';
import { readHostedBookVisit } from './native-visit';
import { loadOfflineBookVisit } from './offline-visit';

/** Only a complete, first discovery page can bypass the publication chooser. */
export async function loadBookReaderVisit(data: HostedBookVisitInput, signal: AbortSignal) {
  if (data.search.view === 'opening') return readHostedBookVisit({ data, signal });
  const visit = (await loadOfflineBookVisit(data, signal)) ?? (await readHostedBookVisit({ data, signal }));
  if (visit.state !== 'catalogues') return visit;
  const book = solePublication(visit.page, data.search.cursor);
  if (!book) return visit;
  const { subjectId } = visit.page;
  // Discussion still needs discovery evidence. Exit goes straight to the work.
  throw redirect({
    href: hostedBookHref(book.catalogueId, data.locale, {
      subject: subjectId,
      release: book.revisionId,
      workReturn: bookWorkReturn(data.search.workReturn, data.locale) ?? `/${data.locale}/subjects/${subjectId}`,
      catalogueReturn: '1',
    }),
    replace: true,
    statusCode: 302,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
