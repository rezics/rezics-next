import type { NotebookDownloadPort } from '../../../library/passage-notebook/download';
import { parsePassageNotebookPage, type PassageNotebook } from '../../../library/passage-notebook/model';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const continuation = 'passage-edition-five';

/** Fictional owner bookmarks, kept separate from the recorded Library archive. */
export function notebookExample(owner: string, interrupted: boolean, failSave: boolean): NotebookDownloadPort {
  return {
    async read({ expectedReader, cursor }) {
      if (expectedReader !== owner) return { kind: 'denied' };
      if (cursor !== null && cursor !== continuation) return { kind: 'stale' };
      if (cursor && interrupted) {
        interrupted = false;
        return { kind: 'unavailable' };
      }
      const notebook: PassageNotebook = {
        format: 'https://rezics.com/formats/passage-notebook',
        version: 1,
        sourceAccountId: owner,
        rows: Array.from({ length: cursor ? 1 : 128 }, (_, index) => {
          const ordinal = cursor ? 128 : index;
          const edition = Math.floor(ordinal / 32);
          return {
            sourceBookmarkId: id(1000 + ordinal),
            name: ordinal === 128 ? 'The return voyage' : `The crossing · §${ordinal + 1}`,
            address: {
              catalogueId: id(1),
              publicationRevisionId: id(10 + edition),
              occurrenceId: id(20 + edition),
              targetPostId: id(30 + edition),
              targetRevisionId: id(40 + edition),
              targetSha256: 'b'.repeat(64),
              documentPosition: { blockId: `p-${ordinal}`, offset: 0 },
            },
          };
        }),
      };
      const page = { notebook, nextCursor: cursor ? null : continuation };
      return { kind: 'download', ...parsePassageNotebookPage(page, expectedReader, cursor) };
    },
    deliver() {
      const offered = !failSave;
      failSave = false;
      return offered;
    },
  };
}
