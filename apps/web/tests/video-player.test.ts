import { expect, test } from 'bun:test';
import type { VideoPlayback, VideoResolution, VideoSource } from '@rezics/definitions/video';
import { playbackBase, videoPoster } from '../src/video/engine';
import { momentReference, readVideoLink, videoHref } from '../src/video/links';
import { equivalentStream, resolveVideo, resumePoint, type WatchChoice } from '../src/video/resolve';

const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const timelineId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const packageRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const recut = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const publicationId = '0192f3a0-6c1e-7b2a-9d4e-000000000005';
const reference = { subjectId };
const excerpt = { subjectId, timelineId, startMs: 8420, endMs: 9600 };
const stream: VideoSource = {
  subjectId,
  timelineId,
  packageRevisionId,
  publicationId,
  revision: 2,
  durationMs: 24000,
  label: 'Festival cut',
  featured: false,
  tracks: [
    { id: 1, kind: 'muxed', language: 'en' },
    { id: 2, kind: 'subtitle', language: 'fr', captions: true },
  ],
};
const delivery: VideoResolution = { sources: [stream], blocked: false, nextCursor: null };
const youtube: WatchChoice = {
  statement: '0192f3a0-6c1e-7b2a-9d4e-000000000011',
  source: { provider: 'youtube', id: 'M7lc1UVf-VE' },
  official: true,
  timelineId,
};
const link: WatchChoice = {
  statement: '0192f3a0-6c1e-7b2a-9d4e-000000000012',
  source: { provider: 'external', href: 'https://studio.example/film' },
  audio: ['ja'],
  timelineId,
};
const destinations = [link, youtube];

test('a withheld occurrence blocks every source while an admitted external-only work keeps its actions', () => {
  const blocked = resolveVideo({ reference, delivery: { ...delivery, blocked: true }, destinations });
  expect(blocked).toMatchObject({ restricted: true, local: false, options: [] });
  const result = resolveVideo({ reference, delivery: { ...delivery, sources: [] }, destinations });
  expect(result.selected).toMatchObject({ mode: 'youtube', href: 'https://www.youtube.com/watch?v=M7lc1UVf-VE' });
  expect(result.options.map(({ mode }) => mode)).toEqual(['youtube', 'link']);
  expect(result.local).toBe(true);
});

test('manual selection, fixed sources and explicit language requirements take precedence over ranking', () => {
  const input = { reference, delivery, destinations };
  const normal = resolveVideo(input);
  expect(normal.selected?.mode).toBe('stream');
  const preferred = resolveVideo({ ...input, destinations: [{ ...link, preferred: true }, youtube] });
  expect(preferred.selected?.mode).toBe('link');
  expect(resolveVideo({ ...input, manual: preferred.selected!.key }).selected?.mode).toBe('link');
  const exact = resolveVideo({ ...input, requirements: { sourceId: youtube.statement } });
  expect(exact.options.map(({ mode }) => mode)).toEqual(['youtube']);
  const inaccessible = resolveVideo({ ...input, requirements: { audio: 'ja', captions: true } });
  expect(inaccessible.selected).toBeUndefined();
  expect(inaccessible.local).toBe(false);
  const matched = resolveVideo({ ...input, requirements: { audio: 'eng', subtitles: 'fra' } });
  expect(matched.selected?.mode).toBe('stream');
  expect(resolveVideo({ ...input, requirements: { audio: 'en-US' } }).selected).toBeUndefined();
  expect(resolveVideo({ ...input, requirements: { subtitles: 'fr', captions: true } }).selected?.mode).toBe('stream');
});

test('a time pin needs a matching seekable cut and a package pin cannot follow a replacement', () => {
  const input = { reference: excerpt, delivery, destinations };
  const timed = resolveVideo(input);
  expect(timed.options.map(({ mode }) => mode)).toEqual(['stream', 'youtube']);
  expect(resumePoint(excerpt, timed.options[1]!, { timelineId: recut, seconds: 9 })).toBe(8.42);
  expect(resumePoint(excerpt, timed.options[1]!, { timelineId, seconds: 9 })).toBe(9);
  expect(resumePoint(excerpt, timed.options[1]!, { timelineId, seconds: 9.6 })).toBe(8.42);
  const replacement = {
    ...delivery,
    sources: [
      { ...stream, packageRevisionId: recut },
      { ...stream, timelineId: recut },
    ],
  };
  expect(resolveVideo({ ...input, delivery: replacement, reference: { ...excerpt, packageRevisionId } })).toMatchObject(
    { options: [], local: false, restricted: false },
  );
  const tooShort = { ...delivery, sources: [{ ...stream, durationMs: 9599 }] };
  expect(resolveVideo({ ...input, delivery: tooShort, destinations: [] }).options).toEqual([]);
});

test('conflicting claims on one provider ID restore neither edit or time', () => {
  const alternatives = [youtube, { ...youtube, statement: link.statement, timelineId: recut }];
  const input = { delivery: { ...delivery, sources: [] }, destinations: alternatives };
  const follow = resolveVideo({ ...input, reference });
  expect(follow.options.length).toBe(1);
  expect(resumePoint(reference, follow.selected!, { timelineId, seconds: 17 })).toBe(0);
  expect(resolveVideo({ ...input, reference: excerpt }).options).toEqual([]);
});

test('recovery excludes failed attempts, different edits, provider changes and missing accessibility tracks', () => {
  const alternate = { ...stream, publicationId: 'same-cut', packageRevisionId: recut };
  const sources = [
    stream,
    { ...stream, publicationId: 'new-cut', timelineId: recut },
    { ...stream, publicationId: 'no-captions', tracks: stream.tracks.slice(0, 1) },
    alternate,
  ];
  const result = resolveVideo({ reference, delivery: { ...delivery, sources }, destinations });
  const selected = result.selected;
  if (selected?.mode !== 'stream') throw new Error('Missing primary stream');
  const next = equivalentStream(selected, result.options, new Set([selected.key]));
  expect(next).toMatchObject({ mode: 'stream', source: alternate });
  expect(equivalentStream(selected, result.options, new Set([selected.key, next!.key]))).toBeUndefined();
});

test('navigation keeps a source pin outside the wire reference and rejects malformed intervals', () => {
  expect(momentReference(stream, 0)).toEqual({ subjectId, timelineId, startMs: 0 });
  expect(momentReference(stream, 8420, packageRevisionId)).toEqual({
    subjectId,
    timelineId,
    packageRevisionId,
    startMs: 8420,
  });
  const ref = { ...excerpt, packageRevisionId };
  const href = videoHref('/en/subject/film?realm=cinema#overview', ref, publicationId);
  expect(href.startsWith('/en/subject/film?realm=cinema#video?')).toBe(true);
  const hash = href.slice(href.indexOf('#'));
  expect(readVideoLink(subjectId, hash)).toEqual({ reference: ref, sourceId: publicationId });
  expect(readVideoLink(subjectId, hash + '&startMs=0')).toBeNull();
  expect(readVideoLink(subjectId, hash.replace('9600', '8420'))).toBeNull();
  expect(readVideoLink(subjectId, '#video?startMs=10')).toBeNull();
  expect(readVideoLink(subjectId, '#video?sourceId=' + publicationId)).toEqual({ reference, sourceId: publicationId });
});

test('expired grants and resources outside the active handle are rejected before media is mounted', () => {
  const base = '/media/video/play/review-handle/';
  const playback: VideoPlayback = {
    ...reference,
    timelineId,
    packageRevisionId,
    tracks: [],
    durationMs: 24000,
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    manifestUrl: base + 'master.m3u8',
    subtitles: [{ url: base + 't1-1.vtt', captions: true, label: 'English', language: 'en' }],
    previews: [{ baseUrl: base, trackId: 2, intervalMs: 4000, count: 6 }],
  };
  expect(videoPoster(base + 't3-1.jpg')).toBe(base + 't3-1.jpg');
  expect(videoPoster(base + 't65-1.jpg')).toBeUndefined();
  expect(videoPoster(base + 't3-2.jpg')).toBeUndefined();
  expect(videoPoster('/media/video/play/../t3-1.jpg')).toBeUndefined();
  expect(videoPoster('https://studio.example/t3-1.jpg')).toBeUndefined();
  expect(playbackBase(playback)).toBe(base);
  expect(playbackBase({ ...playback, expiresAt: '2000-01-01T00:00:00Z' })).toBeUndefined();
  expect(playbackBase({ ...playback, posterUrl: '/media/video/play/other/t2-1.jpg' })).toBeUndefined();
  expect(playbackBase({ ...playback, manifestUrl: 'https://studio.example/master.m3u8' })).toBeUndefined();
  expect(
    playbackBase({ ...playback, previews: [{ ...playback.previews[0]!, baseUrl: base + '../' }] }),
  ).toBeUndefined();
});
