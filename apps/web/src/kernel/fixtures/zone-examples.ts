import { characters, comic, volumes, copy, type Copy } from '../../zones/examples/rainfall-station';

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
  labels: Copy,
  descriptions: Copy,
  year: number,
  collections: number,
  platforms = [platformSubjectId],
) {
  return {
    id: '0193cb00-0001-7000-8000-' + String(n).padStart(12, '0'),
    type: 'schema:VideoGame' as const,
    artwork: '0193c100-0005-7000-8000-' + String(cover).padStart(12, '0'),
    labels,
    descriptions,
    year,
    collections,
    platforms,
  };
}

export const dualStoreGame = game(
  4,
  1,
  copy('Kite Courier', '凧の配達人', '風箏信使'),
  copy(
    'Navigate a city of moving rooftops with a paper kite.',
    '紙の凧に乗り、屋根が動く街で手紙を届けよう。',
    '乘著紙風箏，在屋頂會移動的城市裡投遞信件。',
  ),
  2025,
  97,
  [otherStore, platformSubjectId],
);
export const otherStoreGame = game(
  5,
  8,
  copy('Drift Almanac', '漂流暦', '漂流年鑑'),
  copy('Chart the tides of a distant ocean.', '遠い海の潮の満ち引きを記録しよう。', '記錄遠方大洋的潮汐變化。'),
  2026,
  120,
  [otherStore],
);
export const games = [
  game(
    3,
    3,
    copy('Bell Buoy', '霧の港の鐘', '霧港浮鐘'),
    copy(
      'Tune the bells that guide boats through a fogbound harbour.',
      '霧に包まれた港で、船を導く鐘の音を調律しよう。',
      '調好浮鐘的音色，為霧中進港的船隻引路。',
    ),
    2022,
    55,
  ),
  dualStoreGame,
  otherStoreGame,
  game(
    6,
    5,
    copy('Lantern Circuit', '灯の航路', '燈火航線'),
    copy(
      'Race the last ferry across a chain of floating islands.',
      '浮島の間を抜けて最終フェリーと競走しよう。',
      '穿梭於浮島之間，和末班渡輪競速。',
    ),
    2026,
    68,
  ),
  game(
    7,
    6,
    copy('Night Garden', '星明かりの庭', '星夜花園'),
    copy(
      'Grow a garden by starlight on a drifting observatory.',
      '漂う天文台で星明かりを頼りに庭を育てよう。',
      '在漂浮的天文台上，藉著星光培育花園。',
    ),
    2024,
    72,
  ),
  game(
    8,
    7,
    copy('Orbital Café', '軌道上の喫茶店', '軌道咖啡館'),
    copy(
      'Cook for passing pilots in a kitchen with no gravity.',
      '無重力のキッチンで、立ち寄る飛行士に食事を作ろう。',
      '在無重力廚房裡，為過路的飛行員料理餐點。',
    ),
    2025,
    81,
  ),
  game(
    9,
    9,
    copy('Skyward Rails', '空へ続く線路', '雲端鐵道'),
    copy(
      'Plan mountain railways before the first winter snow.',
      '初雪が降る前に山岳鉄道の路線を決めよう。',
      '趕在初雪之前，規劃好山區的鐵道路線。',
    ),
    2023,
    88,
  ),
];
