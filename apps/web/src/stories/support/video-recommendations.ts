import type { VideoClient } from '@rezics/definitions/video';
import { trailerAppearance } from '../../kernel/fake/game-showcase';
import { gameId } from '../../kernel/fixtures/game-showcase';
import { harbourClip, trailerStream } from './harbour-lights';

const clips = [harbourClip('gameplay', gameId(936)), harbourClip('journal', gameId(937))];
export const recommendationStream = (id: string) => clips.find(({ source }) => id === source.subjectId);

export const recommendationSummaries: VideoClient['summaries'] = async ({ targets }) => ({
  items: targets.map(({ reference }) => {
    const source =
      reference.subjectId === trailerStream.source.subjectId
        ? trailerStream.source
        : recommendationStream(reference.subjectId)?.source;
    if (!source) return { summary: null, nextCursor: null };
    const { subjectId, publicationId, revision, timelineId, packageRevisionId, durationMs, posterUrl } = source;
    return {
      summary: {
        subjectId,
        publicationId,
        revision,
        timelineId,
        packageRevisionId,
        durationMs,
        ...(posterUrl && { posterUrl }),
      },
      nextCursor: null,
    };
  }),
});

export const recommendationAppearances: VideoClient['appearances'] = async ({ subjectId, cursor }) => {
  if (subjectId !== trailerStream.source.subjectId) return { items: [], nextCursor: null };
  if (!cursor) return { items: [], nextCursor: 'after-hidden-citation' };
  if (cursor !== 'after-hidden-citation') throw new Error('Unexpected citation page');
  return { items: [trailerAppearance()], nextCursor: null };
};
