import { walkthroughVideo } from '../../kernel/fake/software-showcase';
import { animeSubjectMap } from '../../kernel/fixtures/anime-showcase';
import { gameId, gameSubjectMap } from '../../kernel/fixtures/game-showcase';
import type { VideoReader } from '../../video/sources';
import { sampleStream } from './video-stream';

export const trailerStream = sampleStream(gameId(930));

export const storyVideoReader: VideoReader = {
  async resolve({ reference: { subjectId } }) {
    const work = gameSubjectMap.get(subjectId) ?? animeSubjectMap.get(subjectId) ?? walkthroughVideo(subjectId);
    const watch = (work?.statements['rezics:watchUrl'] ?? []).flatMap(({ id, value }) =>
      value.type === 'value' && typeof value.content === 'string' ? [{ statementId: id, url: value.content }] : [],
    );
    return {
      blocked: false,
      watch,
      sources: subjectId === trailerStream.source.subjectId ? [trailerStream.source] : [],
      nextCursor: null,
    };
  },
  begin: trailerStream.begin,
  async appearances() {
    return { items: [], nextCursor: null };
  },
};
