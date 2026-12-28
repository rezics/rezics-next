import type { FootprintLoad } from '../../footprint/server';
import { game, gameId, gameReleases } from './game-showcase';

type Entry = Extract<FootprintLoad, { kind: 'ready' }>['page']['entries'][number];

const port = gameReleases[0]!.id;
const card = gameReleases[1]!.id;
const platformId = gameId(21);
export const playTitles = {
  [game.id]: game.label,
  [port]: gameReleases[0]!.labels.en!,
  [card]: gameReleases[1]!.labels.en!,
  [gameReleases[2]!.id]: gameReleases[2]!.labels.en!,
  [gameId(20)]: 'Windows',
  [platformId]: 'Nintendo Switch',
};

// Same-looking repeats, a late entry, unknown time and an older correction beyond row twenty.
export function playTimes(): Entry[] {
  const base = {
    targetId: card,
    recordedAt: '2026-11-03T10:00:00Z',
    measurement: 'reported' as const,
    revision: 1,
    platformId,
  };
  const plays: Entry[] = Array.from({ length: 22 }, (_, i) => ({
    ...base,
    id: gameId(9100 + i),
    day: '2026-10-' + String(Math.min(i + 1, 21)).padStart(2, '0'),
    ...(i === 19 ? {} : { durationSeconds: i === 0 ? 920 : i === 18 ? 0 : 600 }),
  }));
  return [
    ...plays,
    { ...base, id: gameId(9122), durationSeconds: 120 },
    { ...base, id: gameId(9123), day: '2026-09-30', durationSeconds: 900 },
    { ...base, id: gameId(9124), targetId: port, day: '2026-10-21', platformId: gameId(20), durationSeconds: 2700 },
    { ...base, id: gameId(9125), targetId: game.id, day: '2026-10-21', durationSeconds: 300 },
    {
      targetId: card,
      recordedAt: base.recordedAt,
      revision: 1,
      measurement: 'reported',
      id: gameId(9126),
      day: '2026-10-21',
      durationSeconds: 420,
    },
  ];
}
