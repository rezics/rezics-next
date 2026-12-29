import {
  BlobSource,
  EncodedPacketSink,
  Input,
  MATROSKA,
  MP4,
  MPEG_TS,
  QTFF,
  WEBM,
  canEncodeVideo,
  Quality,
  type InputAudioTrack,
  type InputVideoTrack,
} from 'mediabunny';
import { VIDEO_MAX_DURATION_MS, VIDEO_MAX_TRACKS, videoLanguageKey } from '@rezics/definitions/video';
import { readChapters } from './chapters';
import { dimensions, ladder, segmentSeconds, videoBitrate } from './profile';
import type { VideoInspection } from './types';

export type VideoSource = {
  input: Input;
  video: InputVideoTrack;
  first: number;
  aligned: boolean;
  muxableAudio: Set<number>;
  inspection: VideoInspection;
};

export function openSource(file: Blob) {
  if (!file.size) throw new Error('The source is empty.');
  // A selected file must never turn into a playlist requesting other files or URLs.
  return new Input({
    source: new BlobSource(file, { maxCacheSize: 8 * 1024 * 1024 }),
    formats: [MP4, QTFF, MATROSKA, WEBM, MPEG_TS],
  });
}

async function keyframes(video: InputVideoTrack, first: number, end: number) {
  const packets = new EncodedPacketSink(video);
  let packet = await packets.getFirstPacket({ verifyKeyPackets: true });
  if (!packet || packet.type !== 'key' || Math.abs(packet.timestamp - first) > 0.001) return null;
  const last = await packets.getPacket(Infinity, { metadataOnly: true });
  if (!last) return null;
  const origin = packet.timestamp;
  let aligned = true;
  let previous = origin;
  let start = origin;
  let firstNext = Infinity;
  let firstCut = Infinity;
  // HLS waits for a picture at or beyond the target, then cuts at the last key
  // on or before it (or the first key beyond it). Adjacent GOP lengths alone
  // miss e.g. 0, 0.5, 4.5, 8.5 which produces a half-second non-final segment.
  function cut(timestamp: number) {
    if (timestamp - start < 1) return false;
    firstCut = Math.min(firstCut, timestamp);
    start = timestamp;
    return true;
  }
  while ((packet = await packets.getNextKeyPacket(packet, { verifyKeyPackets: true }))) {
    const gap = packet.timestamp - previous;
    if (gap <= 0 || gap > segmentSeconds + 0.05) return null;
    aligned &&= Math.abs(gap - segmentSeconds) < 0.000001;
    firstNext = Math.min(firstNext, packet.timestamp);
    if (packet.timestamp > start + segmentSeconds && previous > start && !cut(previous)) return null;
    if (packet.timestamp >= start + segmentSeconds && !cut(packet.timestamp)) return null;
    previous = packet.timestamp;
  }
  // A final delta picture can cross the target even without another key.
  if (last.timestamp >= start + segmentSeconds && !cut(previous)) return null;
  if (last.timestamp >= start + segmentSeconds || end - previous > segmentSeconds + 0.05) return null;
  return {
    aligned: aligned && end - previous <= segmentSeconds,
    canMux(audioFirst: number, audioLast: number) {
      // Earlier AAC priming can move the first cut. After a cut, the next
      // segment always starts on its video key because audio is split there.
      const firstTarget = Math.min(origin, audioFirst) + segmentSeconds;
      if (start === origin) return last.timestamp < firstTarget && audioLast < firstTarget;
      if (firstCut !== firstNext && firstCut > firstTarget) return false;
      // Both streams must occupy the final fragment. Even one AAC packet
      // starting on the next target would create a separate audio-only tail.
      return audioLast >= start && audioLast < start + segmentSeconds;
    },
  };
}

async function inspectAudio(
  track: InputAudioTrack,
  video: InputVideoTrack,
  first: number,
  end: number,
  native: boolean,
) {
  const config = await track.getDecoderConfig();
  const codec = config?.codec ?? (await track.getCodec()) ?? 'unknown';
  const channels = await track.getNumberOfChannels();
  const rate = await track.getSampleRate();
  const copy = codec === 'mp4a.40.2' && [44100, 48000].includes(rate) && channels >= 1 && channels <= 2;
  const supported =
    track.canBePairedWith(video) &&
    channels > 0 &&
    channels <= 2 &&
    !!config &&
    Math.abs((await track.getFirstTimestamp()) - first) <= 0.08 &&
    Math.abs((await track.computeDuration()) - end) <= 0.08 &&
    (copy || (!native && (await track.canDecode())));
  const name = (await track.getName())
    ?.replace(/[\p{C}"\\]/gu, ' ')
    .trim()
    .slice(0, 64);
  return {
    id: track.id,
    name: name || 'Audio ' + track.number,
    language: videoLanguageKey(await track.getLanguageCode()) ?? 'und',
    codec,
    copy,
    supported,
  };
}

export async function inspectSource(input: Input, file: Blob, native = false): Promise<VideoSource> {
  const tracks = await input.getTracks();
  if (tracks.length > VIDEO_MAX_TRACKS) throw new Error('Too many input tracks.');
  const video = await input.getPrimaryVideoTrack();
  if (!video) throw new Error('Choose a file with a video track.');
  const width = await video.getDisplayWidth();
  const height = await video.getDisplayHeight();
  const first = Math.max(0, await video.getFirstTimestamp());
  const end = await video.computeDuration();
  const durationMs = Math.round((end - first) * 1000);
  if (!Number.isSafeInteger(durationMs) || durationMs < 1 || durationMs > VIDEO_MAX_DURATION_MS) {
    throw new Error('Video duration is unavailable or exceeds the package limit.');
  }
  const config = await video.getDecoderConfig();
  if (
    !config ||
    width < 2 ||
    height < 2 ||
    width > 8192 ||
    height > 8192 ||
    width * height > 40_000_000 ||
    (await video.getCodedWidth()) * (await video.getCodedHeight()) > 40_000_000
  ) {
    throw new Error('Unsupported video codec or dimensions.');
  }
  const color = await video.getColorSpace();
  if (
    (await video.hasHighDynamicRange()) ||
    (color.primaries && !['bt709', 'bt470bg', 'smpte170m'].includes(color.primaries)) ||
    (await video.canBeTransparent())
  ) {
    throw new Error('Choose an opaque SDR source. HDR, wide gamut and transparency require a prepared delivery copy.');
  }
  if (!native && !(await video.canDecode())) throw new Error('No decoder for ' + config.codec + ' on this device.');
  const rotation = await video.getRotation();
  const flipped = await video.getFlip();
  const fps = await video.computeFrameRateMetrics({ targetPacketCount: 256 });
  const dropped = tracks
    .filter((track) => track.isVideoTrack() && track.id !== video.id)
    .map((track) => 'Video ' + track.number);
  const format = await input.getFormat();
  const chapters = format === MP4 || format === QTFF ? await readChapters(file, durationMs) : [];
  const warnings = ['Embedded captions and file tags are omitted. Supply separate WebVTT files.'];
  if (!chapters.length) warnings.push('No supported chapter list found. You can enter chapters manually.');
  if (!fps.frameRateIsConstant) warnings.push('Variable frame timing will be preserved.');
  if (rotation || flipped) warnings.push('Orientation will be baked into the output.');
  const sizes = ladder({ width, height });
  const top = dimensions({ width, height }, sizes[0]!);
  const rate = (await video.getAverageBitrate()) ?? (file.size * 8000) / durationMs;
  const description = config.description;
  const avcC =
    description &&
    (ArrayBuffer.isView(description)
      ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
      : new Uint8Array(description));
  const candidate =
    /^avc1\.(42|4d|64)[0-9a-f]{4}$/i.test(config.codec) &&
    avcC?.[0] === 1 &&
    (avcC[4]! & 3) === 3 &&
    !rotation &&
    !flipped &&
    top.width === width &&
    top.height === height &&
    width === (await video.getCodedWidth()) &&
    height === (await video.getCodedHeight()) &&
    rate <= 12_000_000;
  const keys = candidate ? await keyframes(video, first, end) : null;
  const heights: number[] = [];
  for (const size of sizes) {
    const pixels = dimensions({ width, height }, size);
    const canCopy = keys && size === sizes[0];
    if (
      canCopy ||
      (!native &&
        (await canEncodeVideo('avc', {
          ...pixels,
          quality: new Quality({ bitrate: videoBitrate(pixels) }),
          ...(Number.isFinite(fps.bestGuessFrameRate) && fps.bestGuessFrameRate > 0
            ? { frameRate: fps.bestGuessFrameRate }
            : {}),
        })))
    )
      heights.push(size);
  }
  if (!heights.length)
    throw new Error(native ? 'The source requires video transcoding.' : 'No supported AVC output size.');
  if (!keys) warnings.push('Video requires AVC encoding.');
  else if (!keys.aligned && heights.length > 1)
    warnings.push('Multiple sizes require aligned keyframes. The original size will also be encoded.');
  const audio: VideoInspection['audio'] = [];
  const muxableAudio = new Set<number>();
  for (const track of tracks) {
    if (!track.isAudioTrack()) continue;
    const details = await inspectAudio(track, video, first, end, native);
    if (!details.supported) dropped.push(details.name + ' (' + details.codec + ')');
    if (keys && details.supported && details.copy) {
      const last = await new EncodedPacketSink(track).getPacket(Infinity, { metadataOnly: true });
      if (last && keys.canMux(await track.getFirstTimestamp(), last.timestamp)) muxableAudio.add(track.id);
    }
    audio.push(details);
  }
  return {
    input,
    video,
    first,
    aligned: !!keys?.aligned,
    muxableAudio,
    inspection: {
      durationMs,
      ...(chapters.length ? { chapters } : {}),
      width,
      height,
      codec: config.codec,
      rotation,
      videoCopy: !!keys,
      audio,
      dropped,
      warnings,
      heights,
    },
  };
}
