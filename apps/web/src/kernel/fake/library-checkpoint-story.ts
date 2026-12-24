import { nativeBodyTarget } from '@rezics/reader/languages';
import type { FakeRoute } from '../fake-modules';
import { releaseStoryChapter } from './hosted-book-release-story';
import detail from '../recorded/library-progress-session.json';
import accounts from '../recorded/accounts.json';

export const chapterReaderId = accounts.accounts[0]!.id;
let saved: { unavailable: boolean } | undefined;

/** Use the reader's earlier French release even though a newer release is available. */
export function prepareLibraryChapter(unavailable = false) {
  const visit = { unavailable };
  saved = visit;
  return () => {
    if (saved === visit) saved = undefined;
  };
}

export function recoverLibraryChapters() {
  if (saved) saved.unavailable = false;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/libraryHostedReading/checkpoints',
    story: async ({ request }) => {
      if (request.headers.get('authorization') !== 'Bearer recorded-story-token') return;
      if (!saved) return { status: 200, items: [], nextCursor: null };
      if (saved.unavailable) {
        return { status: 503, code: 'unavailable' };
      }
      const { address, occurrence } = await releaseStoryChapter('earlier');
      const { selectedLanguage, ...metadata } = occurrence;
      return {
        status: 200,
        items: [
          {
            subjectId: detail.progressSession.subjectId,
            revision: '1',
            activityAt: '2026-11-12T10:30:00Z',
            address: {
              catalogueId: address.publication.id,
              publicationRevisionId: address.publication.releaseRevisionId,
              occurrenceId: occurrence.occurrenceId,
              bodyLanguage: selectedLanguage,
              ...nativeBodyTarget(address.selection.body),
              documentPosition: null,
            },
            metadata: { ...metadata, bodyLanguage: selectedLanguage },
          },
        ],
        nextCursor: null,
      };
    },
  },
];
