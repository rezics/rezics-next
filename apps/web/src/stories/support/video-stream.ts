import type { VideoClient, VideoSource } from '@rezics/definitions/video';

const base = '/media/video/play/storybook/';

export function sampleStream(subjectId: string) {
  const source: VideoSource = {
    subjectId,
    featured: true,
    posterUrl: base + 't6-1.jpg',
    label: 'Apple · Bip Bop',
    revision: 1,
    durationMs: 600000,
    publicationId: '0192f3a0-6c1e-7b2a-9d4e-000000000021',
    timelineId: '0192f3a0-6c1e-7b2a-9d4e-000000000022',
    packageRevisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000023',
    tracks: [
      { id: 1, kind: 'video', height: 360, width: 640 },
      { id: 2, kind: 'video', height: 540, width: 960 },
      { id: 3, kind: 'video', height: 720, width: 1280 },
      { id: 4, kind: 'audio', language: 'en', label: 'English' },
      { id: 5, kind: 'subtitle', language: 'en', label: 'English', captions: true },
      { id: 7, kind: 'subtitle', language: 'zh-Hant', label: '繁體中文' },
    ],
  };
  const begin: VideoClient['begin'] = async ({ reference, publicationId, revision }) => {
    if (reference.subjectId !== subjectId || publicationId !== source.publicationId || revision !== source.revision)
      throw new Error('Unknown test stream');
    return {
      ...source,
      manifestUrl: base + 'master.m3u8',
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
      chapters: [
        { startMs: 0, title: 'Start' },
        { startMs: 30000, title: 'Thirty seconds' },
        { startMs: 300000, title: 'Halfway' },
      ],
      subtitles: [
        { url: base + 't5-1.vtt', language: 'en', label: 'English', captions: true },
        { url: base + 't7-1.vtt', language: 'zh-Hant', label: '繁體中文', captions: false },
      ],
      previews: [],
    };
  };
  return { source, begin };
}
