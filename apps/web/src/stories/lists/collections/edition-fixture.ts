import { readingNote, readingStop, type ReadingTarget } from '@rezics/operations/resource';
import {
  exactCollectionShare,
  exactCollectionShareFixture,
  type SharedChapter,
} from '../../../kernel/fake/collection-exact-share';
import { changeSession } from '../../../library/collections/reader/collection-public-reading/session-notes';

export function editionFixture(
  chapters: readonly [SharedChapter, SharedChapter],
  firstNote: string,
  second: ReadingTarget,
) {
  const [, translation] = chapters;
  const fixture = exactCollectionShareFixture({
    chapters,
    readings: [firstNote, readingNote(second)],
  });
  const stop = readingStop(
    exactCollectionShare.collection.id,
    { ...translation, target: { family: 'subject', id: translation.subjectId } },
    second,
    translation.readingWorkId,
  )!;
  const mark = {
    ...stop,
    guide: 'Winter reading club',
    title: translation.title,
    day: second.day,
    question: '',
    finished: true,
  };
  return {
    ...fixture,
    prepare() {
      const release = fixture.prepare();
      const created = changeSession(null, mark, undefined, mark) === 'saved';
      return () => {
        release();
        if (created) changeSession(null, mark, mark, null);
      };
    },
  };
}
