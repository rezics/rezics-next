import {
  BufferTarget,
  CmafOutputFormat,
  Conversion,
  HlsOutputFormat,
  NullTarget,
  Output,
  OutputTrackGroup,
  PathedTarget,
  Quality,
  canEncodeAudio,
  type ConversionAudioOptions,
  type ConversionVideoOptions,
  type HlsOutputPlaylistInfo,
  type Target,
} from 'mediabunny';
import { VIDEO_MAX_PART_BYTES, type VideoPlan, type VideoTrack } from '@rezics/definitions/video';
import { initLimit, segmentSeconds, videoBitrate } from './profile';
import type { VideoSource } from './source';
import type { VideoChoices } from './types';

export type Emit = (trackId: number, index: number, data: ArrayBuffer) => Promise<void>;

function mediaOutput(plan: VideoPlan, emit: Emit) {
  const videos = plan.tracks.filter((track) => track.kind === 'video' || track.kind === 'muxed');
  const audio = plan.tracks.filter((track) => track.kind === 'audio');

  // Conversion adds tracks in input order, including audio-first files. Playlist numbers need not match plan IDs.
  function id({ tracks }: HlsOutputPlaylistInfo) {
    const first = tracks[0]!;
    const ordinal = output.tracks.filter((track) => track.type === first.type).indexOf(first);
    const track = first.type === 'video' ? videos[ordinal] : audio[ordinal];
    if (!track || (track.kind === 'muxed' ? tracks.length !== 2 : tracks.length !== 1)) {
      throw new Error('Unexpected audio/video pairing.');
    }
    return track.id;
  }

  const output: Output = new Output({
    format: new HlsOutputFormat({
      segmentFormat: new CmafOutputFormat(),
      live: false,
      singleFilePerPlaylist: false,
      targetDuration: segmentSeconds,
      getInitPath: (playlist) => id(playlist) + '-0.m4s',
      getSegmentPath: ({ playlist, n }) => id(playlist) + '-' + n + '.m4s',
    }),
    target: new PathedTarget<Target>('master.m3u8', ({ path }) => {
      if (path.endsWith('.m3u8')) return new NullTarget();
      const match = /^(\d+)-(\d+)\.m4s$/.exec(path);
      if (!match) throw new Error('Unexpected HLS object.');
      const trackId = Number(match[1]);
      const index = Number(match[2]);
      // HLS notifications are synchronous. Only the finalized target waits for admission.
      return new BufferTarget({
        async onFinalize(data) {
          if (!data.byteLength || data.byteLength > (index === 0 ? initLimit : VIDEO_MAX_PART_BYTES)) {
            throw new Error('Media object outside the package budget.');
          }
          await emit(trackId, index, data);
        },
      });
    }),
  });
  return output;
}

function videoOptions(source: VideoSource, track: VideoTrack, single: boolean): ConversionVideoOptions {
  const { width, height } = track;
  if (!width || !height) throw new Error('Missing output dimensions.');
  const original = width === source.inspection.width && height === source.inspection.height;
  if (source.inspection.videoCopy && original && (single || source.aligned)) return { codec: 'avc' };
  return {
    codec: 'avc',
    width,
    height,
    fit: 'contain',
    forceTranscode: true,
    allowTransformationMetadata: false,
    quality: new Quality({ bitrate: videoBitrate({ width, height }) }),
    keyFrameInterval: segmentSeconds,
  };
}

export async function convert(
  source: VideoSource,
  choices: VideoChoices,
  plan: VideoPlan,
  options: {
    trial?: boolean;
    copyOnly?: boolean;
    enableAac?: () => void;
    onProgress?: (conversion: number) => void;
    emit?: Emit;
    signal?: AbortSignal;
  },
) {
  const videos = plan.tracks.filter((track) => track.kind === 'video' || track.kind === 'muxed');
  const variants = videos.map((track) => videoOptions(source, track, videos.length === 1));
  const selected = source.inspection.audio.filter((track) => choices.audioIds.includes(track.id));
  const counts = new Map<number, number>();
  const output = mediaOutput(plan, async (trackId, index, data) => {
    if (index !== (counts.get(trackId) ?? -1) + 1) throw new Error('Discontinuous media sequence.');
    counts.set(trackId, index);
    await options.emit?.(trackId, index, data);
  });
  const conversion = await Conversion.init({
    input: source.input,
    output,
    tracks: 'all',
    tags: {},
    showWarnings: false,
    ...(options.trial ? { trim: { end: source.first + 1 } } : {}),
    ...(options.copyOnly ? { copy: { mode: 'forced' as const } } : {}),
    video: (track) => (track.id === source.video.id ? variants : { discard: true }),
    audio: async (track): Promise<ConversionAudioOptions> => {
      const details = selected.find((item) => item.id === track.id);
      if (!details) return { discard: true };
      // Without an explicit group Mediabunny automatically pairs one video
      // with one audio, even when the plan requires independent tails.
      const pairing =
        videos.length === 1 && selected.length === 1 && videos[0]!.kind === 'video'
          ? { group: new OutputTrackGroup() }
          : {};
      if (details.copy) return { codec: 'aac', ...pairing };
      const numberOfChannels = await track.getNumberOfChannels();
      const config = {
        sampleRate: 48000,
        numberOfChannels,
        quality: new Quality({ bitrate: numberOfChannels === 1 ? 96_000 : 160_000 }),
      };
      if (!(await canEncodeAudio('aac', config))) options.enableAac?.();
      return { codec: 'aac', ...pairing, ...config, forceTranscode: true };
    },
  });
  const lost = conversion.discardedTracks.find((item) => item.reason !== 'discarded_by_user');
  if (!conversion.isValid || lost || conversion.utilizedTracks.length !== variants.length + selected.length) {
    throw new Error('Cannot produce every selected track. ' + (lost?.reason ?? 'Unsupported output configuration.'));
  }
  if (options.onProgress) conversion.onProgress = options.onProgress;
  const cancel = () => void conversion.cancel().catch(() => {});
  options.signal?.throwIfAborted();
  options.signal?.addEventListener('abort', cancel, { once: true });
  try {
    await conversion.execute();
  } finally {
    options.signal?.removeEventListener('abort', cancel);
  }
  const n = counts.get(videos[0]!.id);
  if (!n || videos.some((track) => counts.get(track.id) !== n))
    throw new Error('Video renditions have different boundaries.');
  for (const track of plan.tracks) {
    if (track.kind === 'audio' && !counts.get(track.id)) throw new Error('Empty audio rendition.');
  }
}
