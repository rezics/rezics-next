import { useContext } from 'react';
import {
  VIDEO_MAX_DURATION_MS,
  VIDEO_SUMMARY_BATCH,
  type VideoSummary,
  type VideoTarget,
} from '@rezics/definitions/video';
import { videoPoster } from './engine';
import { resolveVideo } from './resolve';
import { VideoReaderContext, type VideoReader } from './sources';

export const useRecommendationReader = () => useContext(VideoReaderContext);

export type VideoCandidate = { id: string; cursor?: string };
export type VideoPreview = { durationMs?: number; poster?: string };
type Visit = {
  context: string;
  realm?: string | undefined;
  spoilerLevel: 0 | 1 | 2;
  signedIn: boolean;
};

function preview(source: VideoSummary, id: string) {
  const { durationMs } = source;
  if (
    source.subjectId !== id ||
    !Number.isSafeInteger(durationMs) ||
    durationMs < 1 ||
    durationMs > VIDEO_MAX_DURATION_MS
  )
    throw new Error('Invalid video preview');
  const poster = videoPoster(source.posterUrl);
  return { durationMs, ...(poster && { poster }) };
}

/** Check the destination as a standalone work. No provider, player or playback grant is needed here. */
export async function readRecommendationDelivery<T extends VideoCandidate>(
  client: VideoReader,
  candidates: T[],
  visit: Visit,
  signal: AbortSignal,
) {
  const target = ({ id }: T): VideoTarget => ({
    reference: { subjectId: id },
    context: visit.context,
    ...(visit.realm && { realmId: visit.realm }),
    use: 'watch',
  });
  const admitted = new Map<string, VideoPreview>();
  const page = candidates.slice(0, VIDEO_SUMMARY_BATCH);
  const pending = candidates.slice(page.length);
  const fresh = page.filter((item) => !item.cursor);
  if (fresh.length && visit.signedIn && client.summaries) {
    try {
      const { items } = await client.summaries({ targets: fresh.map(target) }, { signal });
      if (items.length !== fresh.length) throw new Error('Incomplete video summaries');
      items.forEach(({ summary }, index) => {
        const { id } = fresh[index]!;
        if (summary) admitted.set(id, preview(summary, id));
      });
    } catch {
      // Public destinations are independently resolvable, including for readers without hosted grants.
      signal.throwIfAborted();
    }
  }

  // A null summary cannot rule out external links. Read their first page before continuing through
  // publications. Check at most two individual works per step even when all eight lack hosted previews.
  const remaining = page.filter(({ id }) => !admitted.has(id));
  const results = await Promise.allSettled(
    remaining.slice(0, 2).map(async (candidate) => {
      const request = target(candidate);
      const delivery = await client.resolve(
        {
          ...request,
          spoilerLevel: visit.spoilerLevel,
          ...(candidate.cursor && { cursor: candidate.cursor }),
        },
        { signal },
      );
      if (delivery.blocked) return;
      const selected = resolveVideo({ reference: request.reference, delivery }).selected;
      if (selected) {
        admitted.set(candidate.id, selected.mode === 'stream' ? preview(selected.source, candidate.id) : {});
      } else if (delivery.nextCursor) {
        if (delivery.nextCursor === candidate.cursor) throw new Error('Video cursor did not advance');
        return { ...candidate, cursor: delivery.nextCursor };
      }
    }),
  );
  signal.throwIfAborted();
  return {
    admitted,
    failed: results.some(({ status }) => status === 'rejected'),
    pending: [
      ...remaining.slice(2),
      ...pending,
      ...results.flatMap((result) => (result.status === 'fulfilled' && result.value ? [result.value] : [])),
    ],
  };
}
