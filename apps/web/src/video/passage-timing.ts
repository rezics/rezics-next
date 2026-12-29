import type { VideoResolution } from '@rezics/definitions/video';
import type { VideoReference } from '@rezics/document/snapshot';
import { passageReference, type Passage } from './passage';
import { resolveVideo } from './resolve';

/** An existing citation is readable without disclosing its draft times or looking up a source. */
export function timingTarget(subjectId: string, value: Passage) {
  if (!value.timelineId || value.durationMs !== undefined || value.externalTiming) return;
  return passageReference(subjectId, { ...value, start: '', end: '' }) ?? undefined;
}

/** Check the chosen identity against the same destinations as the player. Never change a pin to fit a result. */
export function passageTiming(
  reference: VideoReference,
  value: Passage,
  delivery: VideoResolution,
): Passage | { cursor: string } | 'whole' | 'unavailable' {
  const { restricted, options } = resolveVideo({ reference, delivery });
  if (restricted) return 'unavailable';
  // An unchecked encode remains an option only while it is still available for this cut.
  const { packageRevisionId, ...cut } = value;
  const stream = options.find((option) => option.mode === 'stream');
  if (stream) {
    const timed = {
      ...(packageRevisionId === stream.source.packageRevisionId ? value : cut),
      durationMs: stream.source.durationMs,
    };
    return passageReference(reference.subjectId, timed) ? timed : 'unavailable';
  }
  if (options.some((option) => option.mode === 'youtube')) return { ...cut, externalTiming: 'approximate' };
  if (delivery.nextCursor) return { cursor: delivery.nextCursor };
  return options.length ? 'whole' : 'unavailable';
}
