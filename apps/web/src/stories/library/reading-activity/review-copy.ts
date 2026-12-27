import { fromPlainText } from '@rezics/document';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { copyParagraphs } from '../../../ratings/own-votes/review-paragraphs';
import { ratingItem, reviewItem, type CopyReader } from '../../../ratings/own-votes/review-copy';
import type { Opening } from '../../../ratings/own-votes/review-copy-read';
import type { OwnVotesPage } from '../../../ratings/own-votes/types';

export function copyFixture(page: OwnVotesPage, windows: OwnVotesPage[], locale: string, changed: boolean): CopyReader {
  let reads = 0;
  let ratingReads = 0;
  let interrupted = false;
  return async ({ kind, target, cursor }) => {
    const [serial, paperback, dialogue] = page.votes;
    if (kind === 'ratings') {
      const { votes, next } = windows[cursor ? 1 : 0]!;
      // Simulate a saved edit elsewhere after the first successful transfer.
      const edited = changed && !cursor && ++ratingReads > 2;
      return {
        rows: votes.map((row) =>
          ratingItem(
            edited && row.targetId === paperback!.targetId
              ? { ...row, own: { ...row.own, units: 1, revision: row.own.revision + 1 } }
              : row,
            locale,
          ),
        ),
        next,
        skipped: false,
      };
    }
    if (changed && !interrupted) {
      interrupted = true;
      return 'unavailable';
    }
    const revised = changed && ++reads > 1;
    const doc = structuredClone(
      fromPlainText('The harbour bells sound different in French.\nThe captain returns in disguise.', 'blocks'),
    );
    doc.doc.content![1]!.content![0]!.marks = [{ type: 'spoiler' }];
    const first: Opening = {
      id: '019a1b2c-3d4e-7042-8a00-5ab1ec700201',
      revision: revised ? 'revision-two' : 'revision-one',
      place: PAGE_GLOBAL_CONTEXT,
      protected: false,
      title: 'Listening to the ferry',
      target: paperback!.targetId,
      name: 'The Lantern Ferry',
      edition: paperback!.subject.description!.value,
      at: '2026-10-28T10:00:00.000Z',
      prose: revised ? 'Revised notes on the harbour bells.' : copyParagraphs(doc),
      citations: [{ questionId: paperback!.questionId, units: 3, revision: 2 }],
    };
    const other: Opening = {
      ...first,
      id: '019a1b2c-3d4e-7042-8a00-5ab1ec700202',
      target: serial!.targetId,
      edition: serial!.subject.description!.value,
      prose: 'The pauses in the serial allow the crossings to breathe.',
      citations: [],
    };
    const club: Opening = {
      ...first,
      id: '019a1b2c-3d4e-7042-8a00-5ab1ec700203',
      place: dialogue!.question.realmId!,
      protected: true,
      prose: 'Our club compared the glossaries on the pier.',
      citations: [],
    };
    const all = revised ? [first] : [first, other, club];
    const rows = target ? all.filter((row) => row.target === target) : cursor ? all.slice(2) : all.slice(0, 2);
    return {
      rows: rows.map((row) => reviewItem(row, locale)),
      next: !target && !cursor && all.length > 2 ? 'club' : null,
      skipped: false,
    };
  };
}
