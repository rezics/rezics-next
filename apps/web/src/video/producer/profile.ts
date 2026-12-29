import {
  VIDEO_MAX_BYTES,
  VIDEO_MAX_CAPTION_BYTES,
  videoCaptionEnd,
  videoLanguageKey,
  VIDEO_MAX_PART_BYTES,
  VIDEO_MAX_PARTS,
  VIDEO_MAX_TRACKS,
  type VideoPlan,
  type VideoTrack,
} from '@rezics/definitions/video';
import type { VideoSource } from './source';
import type { VideoChoices } from './types';

export const segmentSeconds = 4;
export const initLimit = 256 * 1024;
export const jpegLimit = 4 * 1024 * 1024;
const even = (n: number) => 2 * Math.floor(n / 2);

type Dimensions = { width: number; height: number };

export function dimensions({ width, height }: Dimensions, shortSide: number): Dimensions {
  const scale = shortSide / Math.min(width, height);
  return { width: even(width * scale + 0.0001), height: even(height * scale + 0.0001) };
}

export function ladder(source: Dimensions): number[] {
  const short = Math.min(source.width, source.height);
  const long = Math.max(source.width, source.height);
  const best = even(Math.min(short, 1080, (1920 * short) / long));
  if (best < 2) throw new Error('Unsupported video dimensions.');
  return [best, ...[720, 360].filter((size) => size <= best * 0.8)];
}

export function videoBitrate({ width, height }: Dimensions) {
  return Math.min(6_000_000, Math.max(400_000, Math.round(width * height * 2.8)));
}

function imageSize(source: Dimensions, limit: number) {
  const ratio = Math.min(1, limit / Math.max(source.width, source.height));
  return {
    width: Math.max(1, Math.round(source.width * ratio)),
    height: Math.max(1, Math.round(source.height * ratio)),
  };
}

// Validate the exact bytes with the same timing and block limits as the custody job.
export async function readCaptions(file: Blob, durationMs: number) {
  if (!file.size || file.size > VIDEO_MAX_CAPTION_BYTES)
    throw new Error('WebVTT files must be between 1 byte and 2 MiB.');
  const bytes = await file.arrayBuffer();
  videoCaptionEnd(new Uint8Array(bytes), durationMs);
  return bytes;
}

export function videoPlan(
  file: Blob,
  { inspection: source, muxableAudio }: VideoSource,
  choices: VideoChoices,
  suppliedPoster?: Dimensions,
): VideoPlan {
  const { durationMs } = source;
  const { heights, audioIds, captions = [], posterMs = 0 } = choices;
  if (
    !heights.length ||
    heights.length > source.heights.length ||
    new Set(heights).size !== heights.length ||
    heights.some((size) => !source.heights.includes(size))
  )
    throw new Error('Choose available video sizes.');
  const audio = source.audio.filter((track) => audioIds.includes(track.id));
  if (audio.length !== audioIds.length || audio.some((track) => !track.supported))
    throw new Error('Unsupported audio selection.');
  if (!Number.isInteger(posterMs) || posterMs < 0 || posterMs >= durationMs)
    throw new Error('Poster time outside this cut.');
  if (captions.length > VIDEO_MAX_TRACKS) throw new Error('Too many caption files.');

  const tracks: VideoTrack[] = [];
  function add(track: Omit<VideoTrack, 'id'>) {
    tracks.push({ ...track, id: tracks.length + 1 });
  }
  // Only packet copy can prove both final packet times before the session is reserved.
  const muxed =
    heights.length === 1 && heights[0] === source.heights[0] && audio.length === 1 && muxableAudio.has(audio[0]!.id);
  for (const size of [...heights].sort((a, b) => b - a)) {
    const pixels = dimensions(source, size);
    if (muxed) add({ kind: 'muxed', ...pixels, language: audio[0]!.language, label: audio[0]!.name });
    else add({ kind: 'video', ...pixels });
  }
  if (!muxed) for (const track of audio) add({ kind: 'audio', language: track.language, label: track.name });
  const mediaTracks = tracks.length;
  const previewInterval = Math.max(30_000, Math.ceil(durationMs / 120));
  add({ kind: 'poster', ...(suppliedPoster ?? imageSize(source, 1280)) });
  if (choices.previews) add({ kind: 'preview', intervalMs: previewInterval, ...imageSize(source, 320) });
  for (const caption of captions) {
    const language = videoLanguageKey(caption.language.trim());
    if (!language) {
      throw new Error('Choose a language for each WebVTT file.');
    }
    add({ kind: 'subtitle', language, captions: caption.kind === 'captions', label: language });
  }
  if (choices.retainSource) add({ kind: 'master' });
  const masterBytes = choices.retainSource ? file.size : 0;
  const parts =
    mediaTracks * (1 + Math.ceil(durationMs / (segmentSeconds * 1000))) +
    captions.length +
    1 +
    (choices.previews ? Math.ceil(durationMs / previewInterval) : 0) +
    Math.ceil(masterBytes / VIDEO_MAX_PART_BYTES);
  if (tracks.length > VIDEO_MAX_TRACKS || parts > VIDEO_MAX_PARTS || masterBytes >= VIDEO_MAX_BYTES) {
    throw new Error('The selected tracks exceed the package budget.');
  }
  return { durationMs, tracks, ...(source.chapters ? { chapters: source.chapters } : {}) };
}
