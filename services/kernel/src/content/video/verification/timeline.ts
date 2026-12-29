import { VIDEO_MAX_DURATION_MS, type VideoObjectPart, type VideoTrack } from '@rezics/definitions/video';
import { requireMedia } from './binary.ts';
import { parseFragment, type Span } from './fragment.ts';
import type { Stream } from './init.ts';
import { measure, type Measurements, type VerifiedVideoPackage } from './playlist.ts';

type Clock = { origin: number; decodeOrigin: number; end: number; nextDecode: number; samples: number };
type Boundary = { index: number; scale: number; start: number; end: number };

export type TrackProgress = {
  track: VideoTrack;
  count: number;
  next: number;
  streams: (Stream & { clock?: Clock })[];
  measurements: Measurements;
};

export type VideoVerificationState = {
  durationMs: number;
  lastChapterMs: number;
  lastCueMs: number;
  tracks: TrackProgress[];
  bytes: number;
  boundary: Boundary | null;
};

// Compare absolute media times before converting to floating-point seconds.
// Very large tfdt values and different clocks must not conceal a shifted cut.
function delta(a: number, aScale: number, b: number, bScale: number) {
  return Number(BigInt(a) * BigInt(bScale) - BigInt(b) * BigInt(aScale)) / (aScale * bScale);
}

function align(previous: Boundary | null, index: number, scale: number, span: Span): Boundary {
  const { start, end } = span;
  if (previous?.index !== index) return { index, scale, start, end };
  requireMedia(
    Math.abs(delta(start, scale, previous.start, previous.scale)) <= 0.002 &&
      Math.abs(delta(end, scale, previous.end, previous.scale)) <= 0.002,
    'Video renditions have different switch points',
  );
  return previous;
}

export function advanceMedia(
  progress: TrackProgress,
  part: VideoObjectPart,
  prefix: Uint8Array,
  boundary: Boundary | null,
) {
  const { streams } = progress;
  const final = part.index === progress.count;
  const spans = parseFragment(prefix, part.byteCount, streams, final);
  const primary = streams.findIndex((s) => s.kind === 'video');
  const index = primary < 0 ? 0 : primary;
  const span = spans[index]!;
  const { scale, clock: previous } = streams[index]!;
  // Use successive presentation endpoints. Summing each fragment's own span
  // would lose or duplicate a rounding tick at every fractional frame cut.
  let seconds = (span.end - (previous?.end ?? span.start)) / scale;
  if (primary >= 0) boundary = align(boundary, part.index, scale, span);
  const advanced = streams.map((stream, i) => {
    const current = spans[i]!;
    const { clock } = stream;
    const decodeOrigin = clock?.decodeOrigin ?? current.decodeStart;
    const samples = (clock?.samples ?? 0) + current.samples;
    if (clock) {
      // Separate CMAF outputs round the last sample duration and the next
      // tfdt independently. Only allow a sub-millisecond video tick when
      // both clocks show the same discrepancy. AAC remains sample exact.
      const gap = current.decodeStart - clock.nextDecode;
      const presentationGap = current.start - clock.end;
      requireMedia(
        gap === 0 || (stream.kind === 'video' && stream.scale > 1000 && Math.abs(gap) === 1 && gap === presentationGap),
        'Discontinuous decode time',
      );
      const tolerance = stream.scale >= 1000 ? 1 : 0;
      const elapsed = current.start - clock.origin;
      const decoded = current.decodeStart - clock.decodeOrigin;
      requireMedia(
        Math.abs(presentationGap) <= tolerance && Math.abs(elapsed - decoded) <= tolerance,
        'Discontinuous presentation time',
      );
    }
    if (stream.kind === 'audio') {
      // Check the full AAC clock as well as individual deltas. Rounding each
      // packet in the same direction can otherwise accumulate seconds of drift.
      const drift = delta(current.decodeEnd - decodeOrigin, stream.scale, samples * 1024, stream.sampleRate);
      const tick = Math.min(0.001, 1 / stream.scale);
      requireMedia(
        drift <= tick && drift >= -tick - (final ? 1024 / stream.sampleRate : 0),
        'AAC samples disagree with the media clock',
      );
    }
    if (i !== index) {
      // A muxed segment follows its video boundary. Include leading AAC priming
      // and final padding only once, never sum overlapping audio and video.
      const lead = delta(span.start, scale, current.start, stream.scale);
      const tail = delta(current.end, stream.scale, span.end, scale);
      requireMedia(Math.abs(lead) <= 0.1 && Math.abs(tail) <= 0.1, 'Muxed audio drift');
      if (part.index === 1 && lead > 0) seconds += lead;
      if (final && tail > 0) seconds += tail;
    }
    return {
      ...stream,
      clock: {
        origin: clock?.origin ?? current.start,
        decodeOrigin,
        samples,
        end: current.end,
        nextDecode: current.decodeEnd,
      },
    };
  });
  const measurements = measure(progress.measurements, seconds, part.byteCount, final);
  return { boundary, seconds, streams: advanced, measurements };
}

export function finishVideoVerification(state: VideoVerificationState): VerifiedVideoPackage {
  requireMedia(
    state.tracks.every((p) => p.next === p.count + 1),
    'Incomplete video package',
  );
  const media = state.tracks.filter((p) => p.streams.length > 0);
  const video = media.flatMap((p) => p.streams).find((s) => s.kind === 'video');
  requireMedia(video?.clock, 'Missing video timeline');
  const { origin, end } = video.clock;
  const durationMs = Math.round(((end - origin) / video.scale) * 1000);
  requireMedia(
    durationMs > 0 &&
      durationMs <= VIDEO_MAX_DURATION_MS &&
      Math.abs(durationMs - state.durationMs) <= 50 &&
      state.lastChapterMs < durationMs &&
      state.lastCueMs <= durationMs + 50,
    'Measured video duration disagrees with timeline',
  );
  const target = Math.max(...media.map((p) => p.measurements.target));
  const tracks = media.map(({ track, count, streams, measurements }) => {
    const picture = streams.find((s) => s.kind === 'video');
    const audio = streams.find((s) => s.kind === 'audio');
    if (audio) {
      requireMedia(
        audio.clock &&
          Math.abs(delta(audio.clock.origin, audio.scale, origin, video.scale)) <= 0.1 &&
          Math.abs(delta(audio.clock.end, audio.scale, end, video.scale)) <= 0.1,
        'Audio does not cover the video timeline',
      );
    }
    const average = (8 * measurements.bytes) / measurements.seconds;
    return {
      ...track,
      ...(picture ? { width: picture.width, height: picture.height } : {}),
      count,
      seconds: measurements.seconds,
      codecs: [picture?.codec, audio?.codec].filter(Boolean).join(','),
      channels: audio?.channels ?? 0,
      peak: measurements.peaks[target - 1] || average,
      average,
    };
  });
  return { durationMs, target, tracks };
}
