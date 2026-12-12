import { characters, comic, volumes } from '../../zones/examples/rainfall-station';

export const seriesZoneId = '0193cb00-0000-7000-8000-000000000002';
export const platformZoneId = '0193cb00-0000-7000-8000-000000000001';
export const platformSubjectId = '0193cb00-0001-7000-8000-000000000001';
export const otherStore = '0193cb00-0001-7000-8000-000000000002';

const seriesId = (n: number) => '0193cb00-0002-7000-8000-' + String(n).padStart(12, '0');
export const seriesBooks = volumes.map((volume, i) => ({
  ...volume,
  id: seriesId(i + 1),
  type: 'schema:Book' as const,
}));
export const seriesComic = { ...comic, id: seriesId(4), type: 'schema:ComicSeries' as const };
export const seriesCharacters = characters.map((character, i) => ({
  ...character,
  id: seriesId(i + 5),
  type: 'wd:Q95074' as const,
}));
export const seriesSubjectId = seriesId(7);

function game(
  n: number,
  cover: number,
  name: string,
  synopsis: string,
  year: number,
  collections: number,
  platforms = [platformSubjectId],
) {
  return {
    id: '0193cb00-0001-7000-8000-' + String(n).padStart(12, '0'),
    type: 'schema:VideoGame' as const,
    artwork: '0193c100-0005-7000-8000-' + String(cover).padStart(12, '0'),
    labels: { en: name },
    descriptions: { en: synopsis },
    year,
    collections,
    platforms,
  };
}

export const dualStoreGame = game(
  4,
  1,
  'Kite Courier',
  'Navigate a city of moving rooftops with a paper kite.',
  2025,
  97,
  [otherStore, platformSubjectId],
);
export const otherStoreGame = game(5, 8, 'Drift Almanac', 'Chart the tides of a distant ocean.', 2026, 120, [
  otherStore,
]);
export const games = [
  game(3, 3, 'Bell Buoy', 'Tune the bells that guide boats through a fogbound harbour.', 2022, 55),
  dualStoreGame,
  otherStoreGame,
  game(6, 5, 'Lantern Circuit', 'Race the last ferry across a chain of floating islands.', 2026, 68),
  game(7, 6, 'Night Garden', 'Grow a garden by starlight on a drifting observatory.', 2024, 72),
  game(8, 7, 'Orbital Café', 'Cook for passing pilots in a kitchen with no gravity.', 2025, 81),
  game(9, 9, 'Skyward Rails', 'Plan mountain railways before the first winter snow.', 2023, 88),
];
