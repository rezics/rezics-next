import { journalsFor, libraryFor } from '../../renderer/stories/library';
import type { VisualNovelJournalDesktopApi } from '@rezics/launcher-contract';

export function interruptedJournal(): VisualNovelJournalDesktopApi {
  const journals = journalsFor(libraryFor('copies'), false);
  let interrupted = true;
  return {
    ...journals,
    async updateVisualNovelJournal(...args) {
      if (interrupted) {
        interrupted = false;
        await new Promise((resolve) => setTimeout(resolve, 4500));
        throw new Error('Could not write the journal. Your draft is still here.');
      }
      return journals.updateVisualNovelJournal(...args);
    },
    async importVisualNovelJournal() {
      return {
        title: 'Night Train · Earlier notebook',
        draft: {
          status: 'paused',
          rating: 7,
          notes: 'Start at the ticket office.',
          routes: [{ name: 'Waiting room', completed: false }],
        },
      };
    },
  };
}
