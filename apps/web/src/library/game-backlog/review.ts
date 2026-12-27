import { progressAddressId } from '../activity/progress/progress-address';
import { readCurrentViewerProgressIndex } from '../activity/progress/progress-server';
import { gameRelease } from '../playlog';
import {
  personalLibraryAddress,
  readShelfLabelReviewPage,
  samePersonalLibraryAddress,
} from '../shelf/personal-library-server';
import type { ShelfOrigin } from '../shelf/personal-shelf-origin';
import { matchesShelfLabelEntry } from '../shelf/shelf-label-request';
import type { PickedRelease } from './selection';

// Verify the original page and incarnation before showing off-page facts. Never locate a replacement by title.
export async function reviewRelease(pick: PickedRelease, origin: ShelfOrigin, locale: string, signal: AbortSignal) {
  const viewer = origin.viewer();
  const current = origin.capture('library_entry.list', 'progress_session.list');
  if (!viewer || !current()) return null;
  const { search, id, incarnation, revision } = pick;
  const window = await readShelfLabelReviewPage({ data: { search, viewer }, signal });
  if (
    signal.aborted ||
    !current() ||
    window?.sessionSubject !== viewer ||
    !samePersonalLibraryAddress(window.requested, personalLibraryAddress(search, locale)) ||
    !window.entries.some((row) => matchesShelfLabelEntry({ subjectId: id, incarnationId: incarnation, revision }, row))
  )
    return null;

  const profileId = 'game.release';
  const history = await readCurrentViewerProgressIndex({ data: { subjectId: id, profileId }, signal });
  const { page, requested } = history;
  if (
    signal.aborted ||
    !current() ||
    history.viewer !== viewer ||
    history.locale !== locale ||
    requested.subjectId !== id ||
    requested.profileId !== profileId ||
    requested.cursor !== null ||
    !page.signedIn ||
    page.viewerState !== 'signed_in' ||
    page.addressIssue ||
    page.staleContinuation ||
    page.subjectId !== id ||
    page.profileId !== profileId ||
    page.selectedSubject?.id !== id ||
    page.selectedSubject.type !== gameRelease ||
    page.sessions.some(
      (s) =>
        s.subjectId !== id || s.subject?.id !== id || s.subject.type !== gameRelease || !progressAddressId.test(s.id),
    )
  )
    return null;
  return { recent: page.sessions.slice(0, 3), more: !!page.next || page.sessions.length > 3 };
}
