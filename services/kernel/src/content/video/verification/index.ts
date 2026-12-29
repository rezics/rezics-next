import { createHash } from 'node:crypto';
import {
  VIDEO_MAX_BYTES,
  VIDEO_MAX_DURATION_MS,
  VIDEO_MAX_PART_BYTES,
  VIDEO_MAX_PARTS,
  VIDEO_MAX_TRACKS,
  type VideoObjectPart,
  type VideoPlan,
  type VideoTrack,
  type VideoTrackCount,
} from '@rezics/definitions/video';
import { requireMedia } from './binary.ts';
import { fragmentReadSize } from './fragment.ts';
import { parseInit } from './init.ts';
import { emptyMeasurements } from './playlist.ts';
import { captionEnd, checkImage } from './sidecars.ts';
import { advanceMedia, type TrackProgress, type VideoVerificationState } from './timeline.ts';

export { VideoVerificationError } from './binary.ts';
export { videoMasterPlaylist, videoMediaPlaylist, type VerifiedVideoPackage } from './playlist.ts';
export { finishVideoVerification, type VideoVerificationState } from './timeline.ts';

function media(kind: VideoTrack['kind']) {
  return kind === 'audio' || kind === 'video' || kind === 'muxed';
}

function positive(value: number, ceiling: number) {
  return Number.isSafeInteger(value) && value > 0 && value <= ceiling;
}

function startTrack(track: VideoTrack, count: number, durationMs: number): TrackProgress {
  const { id, kind, language, label, intervalMs } = track;
  requireMedia(positive(id, VIDEO_MAX_TRACKS) && positive(count, VIDEO_MAX_PARTS), 'Invalid video track or count');
  if (language !== undefined) {
    requireMedia(
      language.length <= 35 && /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/.test(language),
      'Invalid track language',
    );
  }
  if (label !== undefined) {
    requireMedia(
      label.length <= 160 && !/["\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(label) && !label.includes('{$'),
      'Invalid track label',
    );
  }
  if (kind === 'preview') {
    requireMedia(
      intervalMs && positive(intervalMs, VIDEO_MAX_DURATION_MS) && count === Math.ceil(durationMs / intervalMs),
      'Incomplete preview series',
    );
  } else if (kind === 'poster' || kind === 'subtitle') {
    requireMedia(count === 1 && (kind === 'poster' || language), 'Invalid poster or subtitle track');
  } else {
    requireMedia(media(kind) || kind === 'master', 'Unknown video track type');
  }
  return { track: { ...track }, count, next: media(kind) ? 0 : 1, streams: [], measurements: emptyMeasurements() };
}

export function startVideoVerification(plan: VideoPlan, counts: readonly VideoTrackCount[]): VideoVerificationState {
  const { durationMs, chapters } = plan;
  requireMedia(positive(durationMs, VIDEO_MAX_DURATION_MS), 'Invalid planned duration');
  requireMedia(
    positive(plan.tracks.length, VIDEO_MAX_TRACKS) && plan.tracks.length === counts.length,
    'Missing or unexpected track counts',
  );
  const expected = new Map(counts.map(({ trackId, count }) => [trackId, count]));
  let parts = 0;
  const tracks = plan.tracks.map((track) => {
    const count = expected.get(track.id);
    requireMedia(count !== undefined, 'Missing or repeated track');
    expected.delete(track.id);
    const progress = startTrack(track, count, durationMs);
    parts += count + (media(track.kind) ? 1 : 0);
    return progress;
  });
  requireMedia(parts <= VIDEO_MAX_PARTS, 'Too many video objects');
  const videos = tracks.filter(({ track }) => track.kind === 'video' || track.kind === 'muxed');
  requireMedia(videos.length && videos.every((p) => p.count === videos[0]!.count), 'Unaligned video track counts');
  if (videos.some((p) => p.track.kind === 'muxed')) {
    requireMedia(tracks.filter((p) => media(p.track.kind)).length === 1, 'Unexpected tracks alongside muxed video');
  }
  for (const kind of ['poster', 'master']) {
    requireMedia(tracks.filter((p) => p.track.kind === kind).length <= 1, 'Duplicate poster or master');
  }
  let lastChapterMs = -1;
  if (chapters) {
    requireMedia(positive(chapters.length, 128), 'Invalid chapter count');
    for (const { startMs, title } of chapters) {
      requireMedia(
        Number.isSafeInteger(startMs) &&
          startMs > lastChapterMs &&
          startMs < durationMs &&
          title.trim() &&
          title.length <= 160,
        'Invalid video chapter',
      );
      lastChapterMs = startMs;
    }
  }
  tracks.sort((a, b) => a.track.id - b.track.id);
  return { durationMs, tracks, lastChapterMs, bytes: 0, boundary: null, lastCueMs: 0 };
}

/** Total prefix to acquire under the same frozen ETag. Pass back the first
 * prefix once for segments. Master chunks require metadata verification only. */
export function videoVerificationReadSize(part: VideoObjectPart, prefix?: Uint8Array): number {
  const { byteCount, kind, index } = part;
  requireMedia(positive(byteCount, VIDEO_MAX_PART_BYTES), 'Invalid object length');
  if (kind === 'master') return 0;
  if (media(kind) && index > 0) return fragmentReadSize(byteCount, kind !== 'audio', prefix);
  const limit = media(kind) ? 256 * 1024 : kind === 'subtitle' ? 2 * 1024 * 1024 : 4 * 1024 * 1024;
  requireMedia(byteCount <= limit, 'Video ancillary object exceeds read budget');
  return byteCount;
}

// The frozen inventory is walked by (index, trackId). The frontier and the
// reference video boundary survive a page ending between two renditions.
function nextTrack(tracks: TrackProgress[]) {
  let next: TrackProgress | undefined;
  for (const item of tracks) {
    if (item.next <= item.count && (!next || item.next < next.next)) next = item;
  }
  return next;
}

export function verifyVideoPart(
  previous: VideoVerificationState,
  part: VideoObjectPart,
  bytes: Uint8Array,
): { state: VideoVerificationState; duration: number | null } {
  const current = nextTrack(previous.tracks);
  requireMedia(
    current && current.track.id === part.trackId && current.next === part.index && current.track.kind === part.kind,
    'Unexpected or missing video object',
  );
  requireMedia(bytes.length === videoVerificationReadSize(part, bytes), 'Incorrect verification read size');
  requireMedia(previous.bytes + part.byteCount <= VIDEO_MAX_BYTES, 'Video exceeds package byte budget');
  if (bytes.length === part.byteCount) {
    requireMedia(createHash('sha256').update(bytes).digest('hex') === part.sha256, 'Video object checksum mismatch');
  }
  const updated = { ...current, next: current.next + 1 };
  const state = {
    ...previous,
    tracks: previous.tracks.map((track) => (track === current ? updated : track)),
    bytes: previous.bytes + part.byteCount,
  };
  let duration = null;
  if (part.kind === 'subtitle') {
    state.lastCueMs = Math.max(state.lastCueMs, captionEnd(bytes, state.durationMs));
  } else if (part.kind === 'poster' || part.kind === 'preview') {
    checkImage(bytes, current.track);
  } else if (media(part.kind)) {
    if (part.index === 0) {
      updated.streams = parseInit(bytes, current.track);
    } else {
      const result = advanceMedia(current, part, bytes, state.boundary);
      state.boundary = result.boundary;
      updated.streams = result.streams;
      updated.measurements = result.measurements;
      duration = result.seconds;
    }
  }
  return { state, duration };
}
