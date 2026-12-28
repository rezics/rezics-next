import type { Locale } from '../../paraglide/runtime.js';
import type { CheckpointView } from './checkpoint-api';
import type { CheckpointTransport } from './checkpoint-intent';
import { matchesResolvedCheckpoint } from './checkpoint-position';
import { resolveCurrentChapter } from './native-current-chapter';
import { samePublication, sameSelection, type BookChapterPage } from './source';

/** The save identifies the work and language. The active reading supplies its own placement and body. */
export function canMarkChapter(value: CheckpointView, subjectId: string, page: BookChapterPage) {
  const { publication, selection } = page.address;
  return (
    value.state === 'saved' &&
    value.subjectId === subjectId &&
    value.resume.availability === 'available' &&
    value.address.catalogueId === publication.id &&
    (value.address.bodyLanguage ?? value.resume.canonicalLanguage) === selection.bodyLanguage &&
    !!page.currentReleaseRevisionId &&
    page.currentReleaseRevisionId === publication.releaseRevisionId &&
    page.currentStructureRevisionId === publication.structureRevisionId &&
    !page.currentLocationUnavailable &&
    (value.address.publicationRevisionId !== publication.releaseRevisionId ||
      value.address.occurrenceId !== selection.occurrenceId ||
      matchesResolvedCheckpoint(value, page))
  );
}

/** A long reading may outlive either admission. Recheck on a deliberate change, never on scroll. */
export async function verifyChapterMark(
  read: CheckpointTransport['read'],
  data: { viewer: string; subjectId: string; locale: Locale },
  revision: string,
  page: BookChapterPage,
  signal: AbortSignal,
): Promise<'ready' | 'changed' | 'denied' | 'not-found' | 'unavailable'> {
  const saved = await read({ data, signal });
  if (saved.state !== 'ready') return saved.state;
  const { currentReleaseRevisionId, currentStructureRevisionId } = page;
  if (
    signal.aborted ||
    !currentReleaseRevisionId ||
    saved.value.state !== 'saved' ||
    saved.value.revision !== revision ||
    !canMarkChapter(saved.value, data.subjectId, page)
  )
    return 'changed';
  const { publication, selection } = page.address;
  const live = await resolveCurrentChapter({
    data: {
      catalogueId: publication.id,
      occurrenceId: selection.occurrenceId,
      currentReleaseRevisionId,
      currentStructureRevisionId,
      includeNext: false,
      ...(selection.bodyLanguage && { preference: { language: selection.bodyLanguage, preferredLanguages: [] } }),
      locale: data.locale,
      viewer: { kind: 'session', subject: data.viewer },
    },
    signal,
  });
  if (live.state !== 'ready') return live.state;
  return samePublication(live.address.publication, publication) &&
    sameSelection(live.address.selection, selection) &&
    live.parentOccurrenceId === page.contents.parentOccurrenceId
    ? 'ready'
    : 'changed';
}
