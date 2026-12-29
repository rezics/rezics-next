import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { VideoObjectPart, VideoTrack } from '@rezics/definitions/video';
import sharp from 'sharp';
import {
  finishVideoVerification,
  startVideoVerification,
  verifyVideoPart,
  videoMasterPlaylist,
  videoMediaPlaylist,
  VideoVerificationError,
  videoVerificationReadSize,
  type VideoVerificationState,
} from '../../src/content/video/verification/index.ts';

// Construct a minimal closed-GOP container. The payload is intentionally opaque
// after the first NAL header. Decoding remains an independent review step.
function words(...numbers: number[]) {
  const bytes = Buffer.alloc(4 * numbers.length);
  numbers.forEach((number, i) => bytes.writeUInt32BE(number >>> 0, 4 * i));
  return bytes;
}

function box(name: string, ...buffers: Buffer[]) {
  const body = Buffer.concat(buffers);
  return Buffer.concat([words(body.length + 8), Buffer.from(name), body]);
}

function stream(id: number, kind: 'video' | 'audio', scale: number) {
  const video = kind === 'video';
  const size = video ? 16 * 65536 : 0;
  const matrix = words(65536, 0, 0, 0, 65536, 0, 0, 0, 1 << 30);
  const tkhd = box('tkhd', words(3, 0, 0, id, 0, 0), Buffer.alloc(16), matrix, words(size, size));
  const mdhd = box('mdhd', words(0, 0, 0, scale, 0, 0));
  const hdlr = box('hdlr', words(0, 0), Buffer.from(video ? 'vide' : 'soun'), Buffer.alloc(12));
  const entry = video
    ? box(
        'avc1',
        words(0, 1),
        Buffer.alloc(16),
        words(0x00100010),
        Buffer.alloc(50),
        box('avcC', Buffer.from('0142001effe100066742001ef4f201000468ce3c80', 'hex')),
      )
    : box(
        'mp4a',
        words(0, 1, 0, 0, 0x00020010, 0, 48000 * 65536),
        box(
          'esds',
          words(0),
          Buffer.from('031900020004114015', 'hex'),
          Buffer.alloc(11),
          Buffer.from('05021190060102', 'hex'),
        ),
      );
  const table = box(
    'stbl',
    box('stsd', words(0, 1), entry),
    box('stts', words(0, 0)),
    box('stsc', words(0, 0)),
    box('stsz', words(0, 0, 0)),
    box('stco', words(0, 0)),
  );
  const dinf = box('dinf', box('dref', words(0, 1), box('url ', words(1))));
  const header = video ? box('vmhd', words(1, 0, 0)) : box('smhd', words(0, 0));
  return {
    track: box('trak', tkhd, box('mdia', mdhd, hdlr, box('minf', header, dinf, table))),
    defaults: box('trex', words(0, id, 1, 0, 0, 0)),
  };
}

function init(kind: VideoTrack['kind'], scale = 1000) {
  const streams = [];
  if (kind !== 'audio') streams.push(stream(1, 'video', scale));
  if (kind !== 'video') streams.push(stream(2, 'audio', 48000));
  const mvhd = box('mvhd', words(0, 0, 0, 1000, 0), Buffer.alloc(80));
  return Buffer.concat([
    box('ftyp', Buffer.from('iso6'), words(0), Buffer.from('iso6')),
    box('moov', mvhd, ...streams.map((s) => s.track), box('mvex', ...streams.map((s) => s.defaults))),
  ]);
}

function video(base = 10000, offsets = [0, 1000, -1000, 0], duration: number | number[] = 1000) {
  const payload = Buffer.alloc(8 * offsets.length);
  words(4, 0x65800000).copy(payload);
  const version = offsets.some((n) => n < 0) ? 1 : 0;
  const varying = Array.isArray(duration);
  const entries = varying ? offsets.flatMap((value, i) => [duration[i]!, value]) : offsets;
  return {
    payload,
    traf: (offset: number) =>
      box(
        'traf',
        box('tfhd', words(0x20038, 1, varying ? duration[0]! : duration, 8, 0x01010000)),
        box('tfdt', words(1 << 24, 0, base)),
        box('trun', words((version << 24) | (varying ? 0x905 : 0x805), offsets.length, offset, 0x02000000, ...entries)),
      ),
  };
}

function audio(samples: number, base = 479040, preroll = 1) {
  return {
    payload: Buffer.alloc(samples * 2),
    traf: (offset: number) =>
      box(
        'traf',
        box('tfhd', words(0x20038, 2, 1024, 2, 0x02000000)),
        box('tfdt', words(0, base)),
        box('trun', words(1, samples, offset)),
        box('sgpd', words(1 << 24), Buffer.from('roll'), words(2, 1), Buffer.from([255, 256 - preroll])),
        box('sbgp', words(0), Buffer.from('roll'), words(2, 1, 0, samples - 1, 0x10001)),
      ),
  };
}

function fragment(...runs: ReturnType<typeof video>[]) {
  const header = box('mfhd', words(0, 1));
  let next = box('moof', header, ...runs.map((run) => run.traf(0))).length + 8;
  const tracks = runs.map((run) => {
    const track = run.traf(next);
    next += run.payload.length;
    return track;
  });
  return Buffer.concat([box('moof', header, ...tracks), box('mdat', ...runs.map((run) => run.payload))]);
}

function part(track: VideoTrack, index: number, bytes: Uint8Array): VideoObjectPart {
  return {
    trackId: track.id,
    kind: track.kind,
    index,
    byteCount: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

function step(state: VideoVerificationState, track: VideoTrack, index: number, bytes: Uint8Array) {
  return verifyVideoPart(state, part(track, index, bytes), bytes).state;
}

const first = { id: 1, kind: 'video' } as const;
const second = { id: 2, kind: 'video' } as const;
const sound = { id: 3, kind: 'audio', language: 'en' } as const;

function prepared(count = 2, durationMs = 5000, scale = 1000) {
  const state = startVideoVerification({ tracks: [first], durationMs }, [{ trackId: 1, count }]);
  return step(state, first, 0, init('video', scale));
}

test('a serialized checkpoint between video renditions retains switch points across timescales and separate AAC coverage', () => {
  let state = startVideoVerification({ durationMs: 5000, tracks: [second, sound, first] }, [
    { trackId: 1, count: 2 },
    { trackId: 2, count: 2 },
    { trackId: 3, count: 1 },
  ]);
  state = step(state, first, 0, init('video'));
  state = step(state, second, 0, init('video', 2000));
  state = step(state, sound, 0, init('audio'));
  state = step(state, first, 1, fragment(video()));
  state = JSON.parse(JSON.stringify(state));
  // Same decode timestamps, but only the second presentation grid aligns.
  expect(() => step(state, second, 1, fragment(video(16000, [4100, 6100, 2100, 4100], 2000)))).toThrow(/switch points/);
  state = step(state, second, 1, fragment(video(16000, [4000, 6000, 2000, 4000], 2000)));
  const shifted = step(state, sound, 1, fragment(audio(235, 0)));
  function complete(current: VideoVerificationState) {
    current = step(current, first, 2, fragment(video(14000, [0])));
    return finishVideoVerification(step(current, second, 2, fragment(video(24000, [4000], 2000))));
  }
  expect(() => complete(shifted)).toThrow(/Audio does not cover/);
  const result = complete(step(state, sound, 1, fragment(audio(235))));
  expect(result.durationMs).toBe(5000);
  const master = videoMasterPlaylist(result);
  expect(master.match(/#EXT-X-STREAM-INF/g)).toHaveLength(2);
  expect(master).toContain('CODECS="avc1.42001e,mp4a.40.2"');
  expect(master).toContain('LANGUAGE="en"');
  expect(master).toContain('URI="t3.m3u8"');
  const playlist = videoMediaPlaylist(result, 2, [4, 1]);
  expect(playlist).toContain('#EXT-X-TARGETDURATION:5');
  expect(playlist).toContain('#EXT-X-MAP:URI="t2-0.m4s"\n#EXTINF:4,\nt2-1.m4s\n#EXTINF:1,\nt2-2.m4s\n#EXT-X-ENDLIST');
  expect(() => videoMediaPlaylist(result, 2, [4])).toThrow(/Incomplete/);
});

test('muxed AAC priming extends only the leading media interval and does not double the timeline', () => {
  const muxed = { id: 1, kind: 'muxed' } as const;
  const state = startVideoVerification({ tracks: [muxed], durationMs: 4000 }, [{ trackId: 1, count: 1 }]);
  const initialized = step(state, muxed, 0, init('muxed'));
  expect(() => step(initialized, muxed, 1, fragment(video(), audio(188, 479040, 2)))).toThrow(/pre-roll/);
  const media = fragment(video(), audio(188));
  const bytes = Buffer.concat([
    box('styp', Buffer.from('iso6'), words(0), Buffer.from('cmfc')),
    box('sidx', words(0, 1, 1000, 9980, 0, 1, media.length, 4020, 0)),
    media,
  ]);
  const verified = verifyVideoPart(initialized, part(muxed, 1, bytes), bytes);
  expect(verified.duration).toBeCloseTo(4.02);
  const result = finishVideoVerification(verified.state);
  expect(result.durationMs).toBe(4000);
  expect(videoMasterPlaylist(result)).not.toContain('GROUP-ID');
  expect(videoMasterPlaylist(result)).toContain('CODECS="avc1.42001e,mp4a.40.2"');
});

test('fractional GOP cuts keep each cumulative EXTINF endpoint on the verified video clock', () => {
  const scale = 57600;
  // At 24000/1001 the second fragment ends at 461260 ticks but frame 192
  // starts at 461261. The 119-frame case rounds in the opposite direction.
  for (const [rate, frames, total] of [
    [24000, 96, 312],
    [30000, 119, 595],
  ] as const) {
    const tick = (frame: number) => Math.round((frame * 1001 * scale) / rate);
    const count = Math.ceil(total / frames);
    const durationMs = Math.round((total * 1001 * 1000) / rate);
    let state = prepared(count, durationMs, scale);
    const durations: number[] = [];
    const endpoints: number[] = [];
    for (let index = 1; index <= count; index++) {
      const start = (index - 1) * frames;
      const length = Math.min(frames, total - start);
      const base = 577229 + tick(start);
      const steps = Array.from({ length }, (_, i) =>
        i === length - 1 ? tick(1) : tick(start + i + 1) - tick(start + i),
      );
      if (rate === 24000 && index === 3) {
        expect(() => step(state, first, index, fragment(video(base + 1, [0], tick(1))))).toThrow(/decode time/);
        expect(() => step(state, first, index, fragment(video(base, [-1], tick(1))))).toThrow(/decode time/);
      }
      const bytes = fragment(video(base, Array<number>(length).fill(0), steps));
      const verified = verifyVideoPart(state, part(first, index, bytes), bytes);
      state = verified.state;
      durations.push(verified.duration!);
      endpoints.push(tick(start + length - 1) + tick(1));
    }
    const result = finishVideoVerification(state);
    expect(result.durationMs).toBe(durationMs);
    const playlist = videoMediaPlaylist(result, first.id, durations);
    let elapsedNs = 0;
    const actual = Array.from(playlist.matchAll(/#EXTINF:([\d.]+),/g), ([, interval]) => {
      elapsedNs += Math.round(Number(interval) * 1e9);
      return elapsedNs;
    });
    expect(actual).toEqual(endpoints.map((end) => Math.round((end / scale) * 1e9)));
  }
});

test('AAC cannot borrow a rounding tick at a muxed video boundary', () => {
  const muxed = { id: 1, kind: 'muxed' } as const;
  const state = startVideoVerification({ tracks: [muxed], durationMs: 5000 }, [{ trackId: 1, count: 2 }]);
  const initial = step(state, muxed, 0, init('muxed'));
  const current = step(initial, muxed, 1, fragment(video(), audio(188)));
  const next = 479040 + 188 * 1024;
  expect(() => step(current, muxed, 2, fragment(video(14000, [0]), audio(47, next + 1)))).toThrow(/decode time/);
});

test('a valid fragment prefix cannot hide a lost tail, a shortened seal, or discontinuous clocks', () => {
  const initial = prepared();
  const current = step(initial, first, 1, fragment(video()));
  expect(() => finishVideoVerification(current)).toThrow(/Incomplete/);
  expect(() => finishVideoVerification(step(prepared(1), first, 1, fragment(video())))).toThrow(/duration/);
  expect(() => step(current, first, 2, fragment(video(14001, [0])))).toThrow(/decode time/);
  expect(() => step(current, first, 2, fragment(video(14000, [100])))).toThrow(/presentation time/);
  expect(() => step(initial, first, 1, fragment(video(10000, [0, 1000, 0, 0])))).toThrow(/composition/);
});

test('box fences, effective sync flags and the IDR header reject inconsistent media before review', () => {
  const state = startVideoVerification({ tracks: [first], durationMs: 4000 }, [{ trackId: 1, count: 1 }]);
  const change = (bytes: Buffer, name: string, offset: number, value: number) => {
    bytes.writeUInt32BE(value, bytes.indexOf(name) + offset);
    return bytes;
  };
  for (const bytes of [
    change(init('video'), 'avcC', -4, 0x10000),
    change(init('video'), 'url ', 4, 0),
    change(init('video'), 'avc1', 28, 0x00100020),
    change(init('video'), 'mdhd', 16, 0),
  ])
    expect(() => step(state, first, 0, bytes)).toThrow(VideoVerificationError);
  const ready = prepared(1, 4000);
  for (const bytes of [
    change(fragment(video()), 'trun', 8, 0xffffffff),
    change(fragment(video()), 'trun', 12, 0x7fffffff),
    change(fragment(video()), 'trun', 16, 0x01010000),
    change(fragment(video()), 'mdat', 8, 0x41800000),
    change(fragment(video()), 'tfdt', 8, 0x00200000),
    fragment(video()).subarray(0, -1),
  ])
    expect(() => step(ready, first, 1, bytes)).toThrow(VideoVerificationError);
});

test('extend a conditional 4 KiB prefix for a large moof and reject oversized extents before reading them', () => {
  const bytes = fragment(video(0, Array<number>(1100).fill(0), 4));
  const slot = part(first, 1, bytes);
  const initial = videoVerificationReadSize(slot);
  expect(initial).toBe(4096);
  const extended = videoVerificationReadSize(slot, bytes.subarray(0, initial));
  expect(extended).toBeGreaterThan(initial);
  expect(extended).toBeLessThan(bytes.length);
  const result = verifyVideoPart(prepared(1, 4000, 1100), slot, bytes.subarray(0, extended));
  expect(result.duration).toBe(4);
  bytes.writeUInt32BE(65536, 0);
  expect(() => videoVerificationReadSize({ ...slot, byteCount: 100000 }, bytes.subarray(0, initial))).toThrow(/budget/);
});

test('local captions, JPEGs and private masters never become media playlists or inject HLS tags', async () => {
  const poster = { id: 2, kind: 'poster' } as const;
  const subtitle = { id: 3, kind: 'subtitle', language: 'en', captions: true } as const;
  const master = { id: 4, kind: 'master' } as const;
  const tracks = [first, poster, subtitle, master];
  const counts = tracks.map(({ id }) => ({ trackId: id, count: 1 }));
  let state = startVideoVerification({ tracks, durationMs: 4000 }, counts);
  state = step(state, first, 0, init('video'));
  state = step(state, first, 1, fragment(video()));
  const jpeg = await sharp({ create: { width: 16, height: 16, channels: 3, background: 'black' } })
    .jpeg()
    .toBuffer();
  expect(() => step(state, poster, 1, jpeg.subarray(0, -2))).toThrow(VideoVerificationError);
  state = step(state, poster, 1, jpeg);
  const caption = Buffer.from('WEBVTT\n\n00:00.000 --> 00:04.000\nOpening\n');
  const changed = Buffer.from(caption.toString().replace('Opening', 'Closing'));
  expect(() => verifyVideoPart(state, part(subtitle, 1, caption), changed)).toThrow(/checksum/);
  expect(() => step(state, subtitle, 1, Buffer.from(caption.toString().replace('04.000', '08.000')))).toThrow(
    /timeline/,
  );
  state = step(state, subtitle, 1, caption);
  const slot = part(master, 1, Buffer.from('archive'));
  expect(videoVerificationReadSize(slot)).toBe(0);
  const result = finishVideoVerification(verifyVideoPart(state, slot, new Uint8Array()).state);
  expect(result.tracks.map((track) => track.id)).toEqual([1]);
  expect(() =>
    startVideoVerification(
      {
        durationMs: 4000,
        tracks: [first, { ...sound, label: 'en"\n#EXT-X-KEY' }],
      },
      [
        { trackId: 1, count: 1 },
        { trackId: 3, count: 1 },
      ],
    ),
  ).toThrow(/label/);
});
