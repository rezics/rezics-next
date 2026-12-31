import { walkthroughVideo } from '../../kernel/fake/software-showcase';
import { animeEpisodes, animeSubjectMap } from '../../kernel/fixtures/anime-showcase';
import { gameSubjectMap } from '../../kernel/fixtures/game-showcase';
import type { VideoReader } from '../../video/sources';
import { trailerStream } from './harbour-lights';
import { recommendationAppearances, recommendationStream, recommendationSummaries } from './video-recommendations';
import { sampleStream } from './video-stream';

export { trailerStream };

const streams = new Map(
  [trailerStream, ...animeEpisodes.slice(11, 13).map(({ id }) => sampleStream(id))].map((stream) => [
    stream.source.subjectId,
    stream,
  ]),
);

function streamFor(subjectId: string) {
  return streams.get(subjectId) ?? recommendationStream(subjectId);
}

export const storyVideoReader: VideoReader = {
  async resolve({ reference: { subjectId } }) {
    const stream = streamFor(subjectId);
    const work = gameSubjectMap.get(subjectId) ?? animeSubjectMap.get(subjectId) ?? walkthroughVideo(subjectId);
    const watch = (work?.statements['rezics:watchUrl'] ?? []).flatMap(({ id, value }) =>
      value.type === 'value' && typeof value.content === 'string' ? [{ statementId: id, url: value.content }] : [],
    );
    return {
      blocked: false,
      watch,
      sources: stream ? [stream.source] : [],
      nextCursor: null,
    };
  },
  async begin(request) {
    const stream = streamFor(request.reference.subjectId);
    if (!stream) throw new Error('Unknown story video');
    return stream.begin(request);
  },
  appearances: recommendationAppearances,
  summaries: recommendationSummaries,
};
