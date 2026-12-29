import { videoPartName, type VideoTrack } from '@rezics/definitions/video';
import { requireMedia } from './binary.ts';

const maxSeconds = 6;
type Segment = { seconds: number; bytes: number };

export type Measurements = Segment & {
  target: number;
  peaks: number[];
  tail: Segment[];
};

export function emptyMeasurements(): Measurements {
  return { seconds: 0, bytes: 0, target: 1, peaks: Array<number>(maxSeconds).fill(0), tail: [] };
}

// RFC 8216 §4.1 measures peak bandwidth over contiguous windows. The common
// target is known only at finish. Keep a peak for each possible target and
// at most nine seconds of suffixes, irrespective of the length of the work.
export function measure(previous: Measurements, seconds: number, bytes: number, final: boolean): Measurements {
  requireMedia(
    seconds > 0 && seconds <= maxSeconds && (final || seconds >= 1),
    'Segment outside the supported duration range',
  );
  const peaks = [...previous.peaks];
  const tail: Segment[] = [];
  let duration = 0;
  let size = 0;
  for (const item of [{ seconds, bytes }, ...previous.tail]) {
    duration += item.seconds;
    size += item.bytes;
    if (duration > 1.5 * maxSeconds + 1e-9) break;
    tail.push(item);
    for (let target = 1; target <= maxSeconds; target++) {
      if (duration >= 0.5 * target - 1e-9 && duration <= 1.5 * target + 1e-9) {
        peaks[target - 1] = Math.max(peaks[target - 1]!, (8 * size) / duration);
      }
    }
  }
  return {
    target: Math.max(previous.target, Math.round(seconds)),
    seconds: previous.seconds + seconds,
    bytes: previous.bytes + bytes,
    peaks,
    tail,
  };
}

export type VerifiedVideoPackage = {
  durationMs: number;
  target: number;
  tracks: (VideoTrack & {
    count: number;
    seconds: number;
    codecs: string;
    channels: number;
    peak: number;
    average: number;
  })[];
};

function playlistName(id: number) {
  requireMedia(Number.isSafeInteger(id) && id > 0, 'Invalid playlist track ID');
  return 't' + id + '.m3u8';
}

export function videoMasterPlaylist(verified: VerifiedVideoPackage): string {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-INDEPENDENT-SEGMENTS'];
  const audio = verified.tracks.filter((t) => t.kind === 'audio');
  const languages = new Set<string>();
  for (const [index, track] of audio.entries()) {
    const language = track.language ?? 'und';
    const name = (track.label || language).normalize('NFC');
    // Each rendition needs a distinct NAME, even with several audio tracks
    // in one language. Only the first of those is automatically selected.
    const auto = !languages.has(language.toLowerCase());
    languages.add(language.toLowerCase());
    lines.push(
      [
        '#EXT-X-MEDIA:TYPE=AUDIO',
        'GROUP-ID="audio"',
        `NAME="${name} (${track.id})"`,
        `LANGUAGE="${language}"`,
        `DEFAULT=${index ? 'NO' : 'YES'}`,
        `AUTOSELECT=${auto ? 'YES' : 'NO'}`,
        `CHANNELS="${track.channels}"`,
        `URI="${playlistName(track.id)}"`,
      ].join(','),
    );
  }
  const audioPeak = Math.max(0, ...audio.map((t) => t.peak));
  const audioAverage = Math.max(0, ...audio.map((t) => t.average));
  const audioCodecs = new Set(audio.map((t) => t.codecs));
  for (const track of verified.tracks) {
    if (track.kind === 'audio') continue;
    const codecs = [track.codecs, ...audioCodecs].join(',');
    const attributes = [
      `#EXT-X-STREAM-INF:BANDWIDTH=${Math.ceil(track.peak + audioPeak)}`,
      `AVERAGE-BANDWIDTH=${Math.ceil(track.average + audioAverage)}`,
      `CODECS="${codecs}"`,
      `RESOLUTION=${track.width}x${track.height}`,
    ];
    if (audio.length) attributes.push('AUDIO="audio"');
    lines.push(attributes.join(','), playlistName(track.id));
  }
  return lines.join('\n') + '\n';
}

export function videoMediaPlaylist(
  verified: VerifiedVideoPackage,
  trackId: number,
  durations: readonly number[],
): string {
  const track = verified.tracks.find((entry) => entry.id === trackId);
  requireMedia(track && durations.length === track.count, 'Incomplete verified playlist');
  const name = (index: number) => videoPartName({ trackId, index, kind: track.kind });
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    '#EXT-X-PLAYLIST-TYPE:VOD',
    '#EXT-X-TARGETDURATION:' + verified.target,
    '#EXT-X-MEDIA-SEQUENCE:1',
    '#EXT-X-MAP:URI="' + name(0) + '"',
  ];
  let seconds = 0;
  let previousNs = 0;
  for (const [index, duration] of durations.entries()) {
    requireMedia(duration > 0 && Math.round(duration) <= verified.target, 'Invalid verified duration');
    seconds += duration;
    // Round endpoints so that EXTINF precision does not accumulate error.
    const endNs = Math.round(seconds * 1e9);
    const interval = (endNs - previousNs) / 1e9;
    requireMedia(interval > 0, 'Non-advancing playlist interval');
    lines.push('#EXTINF:' + interval.toFixed(9).replace(/\.?0+$/, '') + ',', name(index + 1));
    previousNs = endNs;
  }
  requireMedia(Math.abs(seconds - track.seconds) < 1e-6, 'Playlist does not cover the verified track');
  lines.push('#EXT-X-ENDLIST');
  return lines.join('\n') + '\n';
}
