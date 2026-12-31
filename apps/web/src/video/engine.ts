import { imageUrl } from '../media/cover-src';
import { videoPreviewName, type VideoPlayback, type VideoPreview } from '@rezics/definitions/video';
import type Hls from 'hls.js';

export type PlaybackFault = 'access' | 'media' | 'unsupported';
type Track = { name: string; language: string };
type NativeAudio = EventTarget & ArrayLike<{ label: string; language: string; enabled: boolean }>;
export type Controls = {
  levels: string[];
  levelIndex: number;
  manualLevel: number;
  audio: Track[];
  audioIndex: number;
  setLevel: (index: number) => void;
  setAudio: (index: number) => void;
};

const resourcePath = /^(\/media\/video\/play\/(?!\.{1,2}\/)[A-Za-z0-9_.-]{1,4096}\/)([^/]+)$/u;

/** The preplay handle serves one image. Never use provider artwork or guess a stream URL. */
export function videoPoster(url?: string) {
  if (!url) return;
  const name = resourcePath.exec(url)?.[2];
  if (name && /^t(?:[1-9]|[1-5]\d|6[0-4])-1\.jpg$/u.test(name)) return imageUrl(url);
}

export function videoPreviewImage(sheet: VideoPreview | undefined, ms: number) {
  if (!sheet || typeof sheet.baseUrl !== 'string' || !Number.isFinite(ms) || sheet.trackId > 64) return;
  if (![sheet.trackId, sheet.intervalMs, sheet.count].every((n) => Number.isSafeInteger(n) && n > 0)) return;
  const url = sheet.baseUrl + videoPreviewName(sheet, ms);
  if (resourcePath.exec(url)?.[1] === sheet.baseUrl) return imageUrl(url);
}

/** Only the current handle's closed namespace can supply the native element, captions or previews. */
export function playbackBase(playback: VideoPlayback) {
  const match = resourcePath.exec(playback.manifestUrl);
  const base = match?.[1];
  const expiry = Date.parse(playback.expiresAt);
  if (
    !base ||
    !Array.isArray(playback.subtitles) ||
    !Array.isArray(playback.previews) ||
    match?.[2] !== 'master.m3u8' ||
    !Number.isFinite(expiry) ||
    expiry <= Date.now() ||
    !Number.isSafeInteger(playback.durationMs) ||
    playback.durationMs <= 0
  )
    return;
  const resource = (url: string, extension: 'jpg' | 'vtt') =>
    typeof url === 'string' &&
    url.startsWith(base) &&
    /^t[1-9]\d*-[1-9]\d*$/u.test(url.slice(base.length, -4)) &&
    url.endsWith('.' + extension);
  if (playback.posterUrl && !resource(playback.posterUrl, 'jpg')) return;
  if (!playback.subtitles.every(({ url }) => resource(url, 'vtt'))) return;
  if (
    !playback.previews.every(
      ({ baseUrl, trackId, intervalMs, count }) =>
        baseUrl === base && [trackId, intervalMs, count].every((n) => Number.isSafeInteger(n) && n > 0),
    )
  )
    return;
  return base;
}

const retry = { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 500 };
const loadPolicy = {
  default: { maxTimeToFirstByteMs: 10_000, maxLoadTimeMs: 25_000, timeoutRetry: retry, errorRetry: retry },
};

/** The playback service builds the playlists. It checks the current handle on every resource.
 * One decoder repair and one retry per loader are the limit of automatic recovery here. */
export function connectStream(
  video: HTMLVideoElement,
  playback: VideoPlayback,
  start: number,
  controls: (tracks: Controls) => void,
  onError: (fault: PlaybackFault) => void,
) {
  let disposed = false;
  let repaired = false;
  let hls: Hls | undefined;
  const nativeAudio = (video as HTMLVideoElement & { audioTracks?: NativeAudio }).audioTracks;
  const source = playback.manifestUrl;
  const canPlayNative = !!video.canPlayType('application/vnd.apple.mpegurl');
  const nativeTracks = () => {
    if (disposed || hls || !nativeAudio) return;
    const audio = Array.from(nativeAudio);
    controls({
      levels: [],
      levelIndex: -1,
      manualLevel: -1,
      audio: audio.map(({ label, language }) => ({ name: label, language })),
      audioIndex: audio.findIndex((track) => track.enabled),
      setLevel() {},
      setAudio(index) {
        if (!audio[index]) return;
        audio.forEach((track, i) => {
          track.enabled = i === index;
        });
      },
    });
  };
  function unload() {
    if (disposed) return;
    disposed = true;
    window.clearTimeout(expiry);
    window.clearTimeout(deadline);
    video.removeEventListener('error', failed);
    video.removeEventListener('loadedmetadata', ready);
    nativeAudio?.removeEventListener('change', nativeTracks);
    nativeAudio?.removeEventListener('addtrack', nativeTracks);
    video.pause();
    hls?.destroy();
    video.removeAttribute('src');
    video.load();
  }
  function fail(reason: PlaybackFault) {
    if (disposed) return;
    // Read the current native track choices before load() clears them.
    try {
      onError(reason);
    } finally {
      unload();
    }
  }
  function failed() {
    if (disposed) return;
    if (hls && !repaired && video.error?.code === MediaError.MEDIA_ERR_DECODE) {
      repaired = true;
      hls.recoverMediaError();
    } else fail('media');
  }
  function ready() {
    window.clearTimeout(deadline);
    nativeTracks();
  }
  function native() {
    video.src = source;
    nativeAudio?.addEventListener('change', nativeTracks);
    nativeAudio?.addEventListener('addtrack', nativeTracks);
  }
  async function attach() {
    if (!playbackBase(playback)) return fail('access');
    if (canPlayNative && (nativeAudio || !window.MediaSource)) return native();
    const Hls = await import('hls.js').then(
      (module) => module.default,
      () => null,
    );
    if (disposed) return;
    if (!Hls) return canPlayNative ? native() : fail('media');
    if (!Hls.isSupported()) return canPlayNative ? native() : fail('unsupported');
    const player = new Hls({
      // The site's worker policy excludes blob workers. The verified profile uses fragmented MP4.
      enableWorker: false,
      ...(start > 0 && { startPosition: start }),
      maxBufferLength: 20,
      maxMaxBufferLength: 45,
      backBufferLength: 20,
      manifestLoadPolicy: loadPolicy,
      playlistLoadPolicy: loadPolicy,
      fragLoadPolicy: loadPolicy,
    });
    hls = player;
    function update() {
      if (disposed) return;
      controls({
        levelIndex: player.currentLevel,
        manualLevel: player.manualLevel,
        levels: player.levels.map(({ height, bitrate }) =>
          height ? height + 'p' : Math.round(bitrate / 1000) + ' kb/s',
        ),
        audio: player.audioTracks.map(({ name, lang }) => ({ name, language: lang ?? '' })),
        audioIndex: player.audioTrack >= 0 ? player.audioTrack : player.audioTracks.findIndex((track) => track.default),
        setLevel(index) {
          player.nextLevel = index;
          update();
        },
        setAudio(index) {
          player.audioTrack = index;
        },
      });
    }
    player.on(Hls.Events.MANIFEST_PARSED, update);
    player.on(Hls.Events.LEVEL_SWITCHED, update);
    player.on(Hls.Events.AUDIO_TRACKS_UPDATED, update);
    player.on(Hls.Events.AUDIO_TRACK_SWITCHING, update);
    player.on(Hls.Events.AUDIO_TRACK_SWITCHED, update);
    player.on(Hls.Events.ERROR, (_, error) => {
      if (disposed) return;
      if (error.response?.code && [401, 403, 404, 410].includes(error.response.code)) return fail('access');
      if (!error.fatal) return;
      if (!repaired && error.type === Hls.ErrorTypes.MEDIA_ERROR) {
        repaired = true;
        player.recoverMediaError();
      } else fail('media');
    });
    player.loadSource(source);
    player.attachMedia(video);
  }
  const expiry = window.setTimeout(() => fail('access'), Date.parse(playback.expiresAt) - Date.now());
  const deadline = window.setTimeout(() => fail('media'), 30_000);
  video.addEventListener('loadedmetadata', ready);
  video.addEventListener('error', failed);
  void attach().catch(() => fail('media'));
  return unload;
}
