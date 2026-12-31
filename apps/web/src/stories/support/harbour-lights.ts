import type { VideoTrack } from '@rezics/definitions/video';
import { gameId } from '../../kernel/fixtures/game-showcase';
import { getLocale } from '../../paraglide/runtime.js';
import { storyStream } from './video-stream';

const base = '/media/video/play/harbour-lights';
const trailer = base + '/';
const preview = { baseUrl: trailer, trackId: 3, intervalMs: 6000, count: 11 };
const picture: VideoTrack[] = [
  { id: 1, kind: 'video', width: 960, height: 540 },
  { id: 2, kind: 'poster', width: 960, height: 540 },
];

const chapters = [
  { startMs: 0, en: 'North Quay at dusk', 'zh-Hans': '灯塔下的北码头', 'zh-Hant': '燈塔下的北碼頭' },
  { startMs: 12000, en: 'The missing ferry’s route', 'zh-Hans': '失踪渡轮的航线', 'zh-Hant': '失蹤渡輪的航線' },
  { startMs: 30000, en: 'Relighting the beacon', 'zh-Hans': '重新点亮灯塔', 'zh-Hant': '重新點亮燈塔' },
  { startMs: 48000, en: 'Home along the sea wall', 'zh-Hans': '沿着海堤回家', 'zh-Hant': '沿著海堤回家' },
];

export const trailerStream = storyStream(trailer, {
  subjectId: gameId(930),
  publicationId: gameId(2110),
  timelineId: gameId(2111),
  packageRevisionId: gameId(2112),
  revision: 1,
  featured: true,
  label: 'North Quay Studio',
  durationMs: preview.count * preview.intervalMs,
  posterUrl: trailer + 't2-1.jpg',
  chapterPreview: preview,
  // The catalogue can change languages after this module loads.
  get chapters() {
    const locale = getLocale();
    const language = locale === 'zh-Hans' || locale === 'zh-Hant' ? locale : 'en';
    return chapters.map((chapter) => ({ startMs: chapter.startMs, title: chapter[language] }));
  },
  tracks: [
    ...picture,
    { id: preview.trackId, kind: 'preview', width: 320, height: 180, intervalMs: preview.intervalMs },
    { id: 4, kind: 'subtitle', language: 'en', label: 'English' },
    { id: 5, kind: 'subtitle', language: 'zh-Hans', label: '简体中文' },
    { id: 6, kind: 'subtitle', language: 'zh-Hant', label: '繁體中文' },
  ],
});

export function harbourClip(kind: 'journal' | 'gameplay', subjectId: string) {
  const url = base + '-' + kind + '/';
  const id = kind === 'journal' ? 2113 : 2116;
  return storyStream(url, {
    subjectId,
    publicationId: gameId(id),
    timelineId: gameId(id + 1),
    packageRevisionId: gameId(id + 2),
    revision: 1,
    featured: true,
    label: 'North Quay Studio',
    durationMs: kind === 'journal' ? 18000 : 24000,
    posterUrl: url + 't2-1.jpg',
    tracks: picture,
  });
}
