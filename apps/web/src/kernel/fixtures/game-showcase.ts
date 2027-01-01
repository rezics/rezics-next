import { variantUrl } from '../../../../../fixtures/storybook/images';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { fromPlainText, serializeDocument } from '@rezics/document';
import type { KernelClient, SubjectRead, WorkReleaseCard } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import definitions from '../recorded/definitions-release.json';
import { ageInYears, appearanceRoles as roleNames, characterProfiles, term } from './character-profiles';
import { visualNovelGenre } from './game-genres';
import synopsis from './game-synopsis.json';

/** Invented game, release catalogue and people. Never a provider recording or a real game's bibliography. */
export const gameId = (n: number) => `0193d000-0000-7000-8000-${String(n).padStart(12, '0')}`;
export const game = { id: gameId(1), label: 'Harbour Lights' };
export const gameSparse = { id: gameId(2), label: 'Harbour Lights: The Uncharted Shore' };
export const gameStudio = { id: gameId(3), label: 'North Quay Studio' };
export const gameCoDeveloper = { id: gameId(11), label: 'Breakwater Workshop' };
export const gamePublisher = { id: gameId(4), label: 'Paper Lantern Interactive' };
export const gameCoPublisher = { id: gameId(12), label: 'Tidepool Editions' };
export const gameDirector = { id: gameId(5), label: 'Mira Aoki' };
export const gameComposer = { id: gameId(6), label: 'Jonas Vale' };
export const gameSeries = { id: gameId(7), label: 'Stories from the North Quay' };
export const gameSynopsisId = gameId(90);
export const gameGallery = [
  'North Quay at low tide',
  'Repairing the lighthouse lamp',
  'Following the harbour chart',
  'The station by the cliff',
  'Finding the missing lens',
  'Checking the ferry schedule',
  'Crossing the sea wall',
  'Reading the keeper’s log',
  'Walking the breakwater',
  'The signal from the island',
  'A quiet night on the quay',
].map((title, index) => ({ id: gameId(2000 + index), title }));
export const gameSource = 'https://north-quay.example/harbour-lights/catalogue';
export const gameDefinitions = definitions.release as Release;
export const gameDigest = definitions.digest;
type Subject = SubjectRead['subject'];
type Statement = Subject['statements'][string][number];
type Snak = Statement['qualifiers'][number];
type Summary = NonNullable<SubjectRead['summary']> & { label: { value: string; language: string } };
type GameDocument = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['documents']>['get']>>['data']>['document'];
let serial = 10000;
export const gameSnak = (property: string, content: unknown): Snak => ({
  property: { id: property, data_type: gameDefinitions.properties[property]!.datatype },
  value: { type: 'value', content },
});
export function gameStatement(property: string, content: unknown, qualifiers: Snak[] = []): Statement {
  return {
    id: gameId(serial++),
    rank: 'normal',
    ...gameSnak(property, content),
    qualifiers,
    references: [{ hash: 'synthetic-game-catalogue', parts: [gameSnak('schema:url', gameSource)] }],
    rezics: { release: gameDigest, revision: 1 },
  };
}
export const gameDate = (value: string, precision = 11) => ({
  time: `+${value}T00:00:00Z`,
  precision,
  timezone: 0,
  before: 0,
  after: 0,
  calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
});
function subject(
  n: number | string,
  type: string,
  label: string | Subject['labels'],
  rows: Statement[] = [],
  description = '',
): Subject {
  return {
    id: typeof n === 'number' ? gameId(n) : n,
    type,
    revision: 1,
    release: gameDigest,
    context: PAGE_GLOBAL_CONTEXT,
    labels: typeof label === 'string' ? { en: label } : { ...label },
    descriptions: description ? { en: description } : {},
    aliases: {},
    statements: Object.groupBy(rows, (row) => row.property.id) as Subject['statements'],
    relationCounts: {},
    resolution: {},
    sourceRecords: [{ name: 'Synthetic North Quay catalogue', url: gameSource, licence: { id: 'CC0-1.0' } }],
  };
}
const primary = subject(1, 'schema:VideoGame', game.label, [
  gameStatement('rezics:galleryVideo', gameId(930), [
    gameSnak('schema:position', '2'),
    gameSnak('rezics:galleryVideoPurpose', 'trailer'),
    gameSnak('rezics:galleryCaption', { language: 'en', text: 'Launch trailer' }),
    gameSnak('rezics:galleryCredit', gameStudio.label),
  ]),
  ...gameGallery.map(({ id, title }, index) =>
    gameStatement('rezics:galleryImage', id, [
      gameSnak('schema:position', String(index === 0 ? 1 : index + 2)),
      gameSnak('rezics:galleryImagePurpose', 'screenshot'),
      gameSnak('rezics:galleryCaption', { language: 'en', text: title }),
    ]),
  ),
  gameStatement('rezics:galleryArtwork', gameId(933), [
    gameSnak('schema:position', '13'),
    gameSnak('rezics:galleryCaption', { language: 'en', text: 'Original panorama' }),
  ]),
  gameStatement('rezics:galleryVideo', gameId(934), [
    gameSnak('schema:position', '14'),
    gameSnak('rezics:galleryVideoPurpose', 'opening'),
  ]),
  gameStatement('rezics:galleryVideo', gameId(936), [
    gameSnak('schema:position', '15'),
    gameSnak('rezics:galleryVideoPurpose', 'gameplay'),
    gameSnak('rezics:galleryCredit', gameStudio.label),
  ]),
  gameStatement('rezics:galleryVideo', gameId(937), [
    gameSnak('schema:position', '16'),
    gameSnak('rezics:galleryVideoPurpose', 'behind_the_scenes'),
    gameSnak('rezics:galleryCredit', gameStudio.label),
  ]),
  gameStatement('schema:abstract', { language: 'en', document: gameSynopsisId, digest: synopsis.digest }),
  gameStatement('wdt:P178', gameStudio.id),
  gameStatement('wdt:P178', gameCoDeveloper.id),
  gameStatement('schema:publisher', gamePublisher.id),
  gameStatement('schema:publisher', gameCoPublisher.id),
  gameStatement('schema:director', gameDirector.id),
  gameStatement('schema:author', gameDirector.id),
  gameStatement('schema:musicBy', gameComposer.id),
  gameStatement('schema:gamePlatform', gameId(20)),
  gameStatement('schema:gamePlatform', gameId(21)),
  gameStatement('schema:gamePlatform', gameId(22)),
  ...['en', 'ja', 'zh-Hant', 'zh-Hans', 'ko', 'de', 'fr', 'es', 'it', 'pt-BR', 'nl'].map((language) =>
    gameStatement('schema:inLanguage', language),
  ),
  gameStatement('schema:datePublished', gameDate('2023-10-12')),
  gameStatement('schema:creativeWorkStatus', gameId(25)),
  gameStatement('wdt:P408', gameId(23)),
  gameStatement('schema:numberOfPlayers', { amount: '+1', unit: '1' }),
  gameStatement('schema:genre', gameId(27)),
  gameStatement('schema:keywords', gameId(28)),
  gameStatement('wdt:P179', gameSeries.id, [gameSnak('schema:position', '1')]),
]);
primary.labels = {
  en: game.label,
  ja: '港の灯り',
  'zh-Hant': '港灣燈火',
  'zh-Hans': '港湾灯火',
  ko: '항구의 불빛',
  de: 'Lichter im Hafen',
  fr: 'Les lumières du port',
  es: 'Luces del puerto',
};
primary.aliases = { en: ['Harbor Lights', 'North Quay Stories: Harbour Lights'], ja: ['みなとのあかり'] };
primary.descriptions = {
  en: 'Explore a seaside town where the tide changes the paths you can take.',
  ja: '潮の満ち引きで道が変わる港町を歩くアドベンチャーゲーム。',
  'zh-Hant': '一款探索海港小鎮的冒險遊戲，潮起潮落會改變腳下的路。',
  'zh-Hans': '一款探索海港小镇的冒险游戏，潮起潮落会改变脚下的路。',
  ko: '밀물과 썰물에 따라 길이 달라지는 항구 마을을 탐험하는 어드벤처 게임입니다.',
  de: 'Erkunde eine Hafenstadt, in der sich die Wege mit den Gezeiten verändern.',
  fr: 'Explorez une ville portuaire dont les chemins changent au gré des marées.',
  es: 'Explora un pueblo costero donde los caminos cambian con las mareas.',
};

const concepts = [
  subject(20, 'skos:Concept', 'Windows'),
  subject(21, 'skos:Concept', 'Nintendo Switch'),
  subject(22, 'skos:Concept', 'Linux'),
  subject(23, 'skos:Concept', 'Godot'),
  subject(24, 'skos:Concept', 'macOS'),
  subject(25, 'skos:Concept', 'Released'),
  subject(26, 'skos:Concept', 'In development'),
  subject(27, 'skos:Concept', 'Narrative adventure'),
  subject(visualNovelGenre.id, 'skos:Concept', visualNovelGenre.labels),
  subject(28, 'skos:Concept', 'Coastal life'),
  subject(29, 'skos:Concept', 'Digital download'),
  subject(30, 'skos:Concept', 'Physical game card'),
  subject(31, 'skos:Concept', 'Complete work'),
  subject(32, 'skos:Concept', 'Trial / prologue'),
  subject(33, 'skos:Concept', 'Windows 10 (64-bit)'),
  subject(34, 'skos:Concept', 'Ubuntu 22.04 (64-bit)'),
  subject(35, 'skos:Concept', 'x86-64'),
  subject(36, 'skos:Concept', 'Northbridge D2 processor class'),
  subject(37, 'skos:Concept', 'Breakwater G4 graphics class'),
  subject(38, 'skos:Concept', 'Dialogue adaptation'),
  subject(39, 'skos:Concept', 'Level design'),
];
concepts.find(({ id }) => id === gameId(27))!.labels['zh-Hant'] = '敘事冒險';
concepts.find(({ id }) => id === gameId(28))!.labels['zh-Hant'] = '海濱生活';
const people = [
  subject(
    3,
    'schema:Organization',
    gameStudio.label,
    [],
    'An independent team making stories about places and the people who call them home.',
  ),
  subject(
    4,
    'schema:Organization',
    gamePublisher.label,
    [],
    'Publisher of the North Quay games and their localized releases.',
  ),
  subject(5, 'schema:Person', gameDirector.label, [], 'Writer and director of Harbour Lights.'),
  subject(6, 'schema:Person', gameComposer.label, [], 'Composer of the piano, strings and ship-bell score.'),
  subject(8, 'schema:Person', 'Leila Mori', [], 'Art director and illustrator of the North Quay maps.'),
  subject(9, 'schema:Person', 'Sam Rivera', [], 'English voice of Iona.'),
  subject(10, 'schema:Person', 'Haru Sato', [], 'Japanese localization and dialogue adaptation.'),
  subject(11, 'schema:Organization', gameCoDeveloper.label, [], 'Co-developer of the Harbour Lights work.'),
  subject(12, 'schema:Organization', gameCoPublisher.label, [], 'Co-publisher of the Harbour Lights work.'),
];
primary.statements['schema:illustrator'] = [gameStatement('schema:illustrator', gameId(8))];
primary.statements['schema:contributor'] = [
  gameStatement('schema:contributor', gameId(10), [
    gameSnak('wdt:P3831', gameId(38)),
    gameSnak('schema:inLanguage', 'ja'),
    gameSnak('schema:affiliation', gameCoDeveloper.id),
  ]),
  gameStatement('schema:contributor', gameId(8), [gameSnak('wdt:P3831', gameId(39)), gameSnak('wdt:P518', gameId(62))]),
];
primary.statements['wdt:P725'] = [
  gameStatement('wdt:P725', gameId(9), [gameSnak('wdt:P453', gameId(50)), gameSnak('schema:inLanguage', 'en')]),
];
const appearanceRoles = roleNames.map((labels, n) => ({
  ...subject(500 + n, 'skos:Concept', labels[0]),
  labels: term(labels),
}));
export const gameCharacters = [
  subject(50, 'wd:Q95074', 'Iona, the lighthouse keeper'),
  subject(51, 'wd:Q95074', 'Tariq, the ferry captain'),
  subject(52, 'wd:Q95074', 'Jun, keeper of the night market'),
];
gameCharacters[2]!.labels = term([
  'Jun, keeper of the night market',
  '夜市管理员俊',
  '夜市管理員俊',
  '夜市の番人ジュン',
]);
gameCharacters[2]!.descriptions = term([
  'A neighbour with a story for every tide.',
  '每次涨潮，俊都会给街坊讲一个新故事。',
  '每次漲潮，俊都會給街坊講一個新故事。',
  '潮が満ちるたびに、ご近所に新しい話を聞かせてくれる。',
]);
const characterSpoiler = (level: number) => gameSnak('rezics:spoilerLevel', { amount: '+' + level, unit: '1' });
export const gameProfiles = characterProfiles(
  gameId,
  (n, label) => subject(n, 'skos:Concept', label),
  gameStatement,
  characterSpoiler,
  [
    {
      subject: gameCharacters[0]!,
      portrait: 84,
      name: ['Iona, the lighthouse keeper', '守灯人伊欧娜', '守燈人伊歐娜', '灯台守のイオナ'],
      summary: [
        'A mapmaker learning to find her way home',
        '在灯塔绘制海图的学徒',
        '在燈塔繪製海圖的學徒',
        '灯台で海図を描く見習い',
      ],
      alias: ['Keeper of North Quay', '北码头的守灯人', '北碼頭的守燈人', '北埠頭の灯台守'],
      birthday: '--10-12',
      height: 168,
      gender: ['Woman', '女性', '女性', '女性'],
      bloodType: 'O',
      traits: [
        ['Braided hair', '长辫', '長辮', '三つ編み'],
        ['Blue eyes', '蓝色眼睛', '藍色眼睛', '青い瞳'],
        ['Yellow raincoat', '黄色雨衣', '黃色雨衣', '黄色いレインコート'],
        ['Mapmaking', '绘制海图', '繪製海圖', '海図作り'],
        ['Curious', '好奇心强', '好奇心強', '好奇心旺盛'],
      ],
      biography: [
        'Iona grew up reading the shadows of the rocks at low tide. Back at North Quay, she is learning how to keep the lamp alight. She records each evening crossing on a hand-drawn chart. One night, the line stops halfway across the bay.',
        '伊欧娜从小就会看退潮时礁石的影子。回到北码头后，她开始在灯塔当学徒。每到傍晚，她都在手绘海图上描出渡船的航线。有一晚，那条线停在了海湾中央。',
        '伊歐娜從小就會看退潮時礁石的影子。回到北碼頭後，她開始在燈塔當學徒。每到傍晚，她都在手繪海圖上描出渡船的航線。有一晚，那條線停在了海灣中央。',
        '幼い頃から、潮が引くと岩礁の影を読んでいたイオナ。北埠頭に戻り、灯台守の見習いになった。毎夕、手描きの海図に渡し船の航路を書き込む。ある晩、その線が湾の真ん中で途切れる。',
      ],
    },
    {
      subject: gameCharacters[1]!,
      portrait: 85,
      name: ['Tariq, the ferry captain', '渡船船长塔里克', '渡船船長塔里克', 'ターリク'],
      summary: [
        'He knows every island and avoids one crossing.',
        '熟悉每座岛屿，却避开了一条航线',
        '熟悉每座島嶼，卻避開了一條航線',
        'どの島にも詳しいが、一つだけ避けている航路がある。',
      ],
      alias: ['Captain of the Night Ferry', '夜航船长', '夜航船長', '夜便の船長'],
      birthday: '--05-21',
      height: 181,
      gender: ['Man', '男性', '男性', '男性'],
      bloodType: 'B',
      traits: [
        ['Wavy hair', '卷发', '捲髮', 'くせ毛'],
        ['Brown eyes', '棕色眼睛', '棕色眼睛', '茶色の瞳'],
        ['Short beard', '短须', '短鬚', '短いひげ'],
        ['Peacoat', '水手大衣', '水手大衣', 'ピーコート'],
        ['Soft-spoken', '轻声细语', '輕聲細語', '穏やかな物腰'],
        ['Sailing', '航海', '航海', '航海'],
      ],
      spoilerTrait: ['Collector of lost letters', '收藏遗失的信件', '收藏遺失的信件', '行き場のない手紙を集める'],
      biography: [
        'Tariq has steered the evening ferry since the town still used paper tickets. He can tell the islands apart by their foghorns. When a letter turns up for a passenger who never boarded, he has one crossing to decide who should read it first.',
        '小镇还在用纸船票的时候，塔里克就已经开始开晚班渡船了。即使大雾遮住海岸，他也能凭雾笛声辨认每座岛。一天，他收到一封写给未登船旅客的信，得在靠岸前决定请谁先读。',
        '小鎮還在用紙船票的時候，塔里克就已經開始開晚班渡船了。即使大霧遮住海岸，他也能憑霧笛聲辨認每座島。一天，他收到一封寫給未登船旅客的信，得在靠岸前決定請誰先讀。',
        '紙の切符を使っていた頃から夕方の渡し船の舵を取るターリクは、霧笛の音だけで島を聞き分ける。ある日、乗らなかった客に宛てた手紙が届く。次の島に着く前に、誰に最初に読んでもらうか決めなくてはならない。',
      ],
    },
  ],
);
primary.statements['schema:character'] = gameCharacters.map((item, index) =>
  gameStatement('schema:character', item.id, [
    gameSnak('schema:position', String(index + 1)),
    gameSnak('wdt:P3831', appearanceRoles[index]!.id),
  ]),
);
export const gameContents = ['The Lamp Room', 'Across the Low-Water Road', 'The Night Ferry'].map((label, index) =>
  subject(
    60 + index,
    'wd:Q2620972',
    label,
    [gameStatement('wdt:P361', game.id, [gameSnak('schema:position', String(index + 1))])],
    `Act ${index + 1} of Harbour Lights. Catalogue information about the game narrative; no hosted playable content.`,
  ),
);
export const gameAddon = subject(
  70,
  'wd:Q209163',
  'Harbour Lights: The Last Ferry',
  [
    gameStatement('wdt:P8646', game.id),
    gameStatement('wdt:P178', gameStudio.id),
    gameStatement('schema:datePublished', gameDate('2025-02-20')),
  ],
  'A separate add-on story following Tariq on the winter ferry route. Requires the base game.',
);
const locations = [
  ['Jetty', '棧橋', '栈桥'],
  ['Boathouse', '船屋', '船屋'],
  ['Cliff', '海崖', '海崖'],
  ['Old Quarry', '舊採石場', '旧采石场'],
  ['Market', '魚市場', '鱼市场'],
  ['Workshop', '修船廠', '修船厂'],
  ['Salt Marsh', '鹽沼', '盐沼'],
  ['Signal Station', '信號站', '信号站'],
] as const;
const supplements = [
  [
    'Field Notes',
    '手記',
    '手记',
    'Read the keeper’s sketches and annotations alongside the original route.',
    '沿著巡燈路線，對照守塔人的草圖和筆記。',
  ],
  [
    'Map Set',
    '潮汐地圖集',
    '潮汐地图集',
    'Compare the walking routes at high and low tide.',
    '比較漲潮與退潮時能走的路線。',
  ],
  [
    'Soundwalk',
    '環境錄音',
    '环境录音',
    'Listen to a day of harbour sounds, from the first crossing to the foghorn at dusk.',
    '從清晨第一班船到傍晚的霧笛，聽見港灣一整天的聲音。',
  ],
  [
    'Lighting Study',
    '光影畫集',
    '光影画集',
    'Explore the colour scripts for dawn, rain and winter nights.',
    '翻閱黎明、雨天和冬夜的配色草稿。',
  ],
  [
    'Logbook',
    '航海日誌',
    '航海日志',
    'Follow the harbour pilot’s first season through her logbook.',
    '從航海日誌讀領港員第一季的工作記錄。',
  ],
  [
    'Ferry Story',
    '渡輪番外篇',
    '渡轮番外篇',
    'Play a short crossing from the deckhand’s point of view.',
    '從甲板水手的視角，體驗一趟短程渡輪之旅。',
  ],
  [
    'Island Sketches',
    '場景草圖',
    '场景草图',
    'Compare the earliest pencil studies with the finished backgrounds.',
    '對照最初的鉛筆草圖與遊戲中的場景。',
  ],
  [
    'Puzzle Set',
    '燈號解謎集',
    '灯号解谜集',
    'Use the signal lamp to guide three boats through the fog.',
    '用信號燈指引三艘船穿過濃霧。',
  ],
] as const;
const expansions = [
  gameAddon,
  ...Array.from({ length: 57 }, (_, index) => {
    const location = locations[index % locations.length]!;
    const supplement = supplements[Math.floor(index / locations.length)]!;
    const item = subject(
      300 + index,
      'wd:Q209163',
      `Harbour Lights · ${location[0]} ${supplement[0]}`,
      [gameStatement('wdt:P8646', game.id)],
      supplement[3],
    );
    item.descriptions['zh-Hant'] = supplement[4];
    item.labels['zh-Hant'] = location[1] + supplement[1];
    item.labels['zh-Hans'] = location[2] + supplement[2];
    return item;
  }),
];
// Lead the overview with one sample of each collection. Keep every expansion's exact identity.
const featured = [gameAddon, ...[1, 10, 19, 28, 37, 46, 55, 57].map((index) => expansions[index]!)];
export const gameAddOns = [...featured, ...expansions.filter((item) => !featured.includes(item))];
export const gamePackages = [
  subject(2150, 'rezics:GameEdition', 'Standard Edition', [
    gameStatement('rezics:editionOfGame', game.id),
    gameStatement('rezics:includedWork', game.id),
  ]),
  subject(2151, 'rezics:GameEdition', 'Deluxe Edition', [
    gameStatement('rezics:editionOfGame', game.id),
    gameStatement('rezics:includedWork', game.id),
    gameStatement('rezics:includedWork', gameAddon.id),
  ]),
  subject(2152, 'rezics:GameBundle', 'North Quay Bundle', [
    gameStatement('rezics:bundleOfGame', game.id),
    gameStatement('rezics:includedWork', game.id),
    gameStatement('rezics:includedWork', gameAddon.id),
    gameStatement('rezics:includedWork', gameAddOns[1]!.id),
  ]),
];
const gameQuests = [
  subject(2160, 'rezics:GameQuest', 'Repair the lighthouse lamp'),
  subject(2161, 'rezics:GameQuest', 'Follow the harbour chart'),
  subject(2162, 'rezics:GameLevel', 'The flooded breakwater'),
];
primary.statements['rezics:gamePart'] = gameQuests.map(({ id }, index) =>
  gameStatement('rezics:gamePart', id, [gameSnak('schema:position', String(index + 1))]),
);
export const gameRelated = [
  subject(
    71,
    'schema:VideoGame',
    'The Orchard at Low Tide',
    [
      gameStatement('rezics:sideStoryOf', game.id),
      gameStatement('wdt:P178', gameStudio.id),
      gameStatement('wdt:P179', gameSeries.id, [gameSnak('schema:position', '2')]),
    ],
    'A companion adventure set on the next island in Stories from the North Quay.',
  ),
  subject(
    72,
    'schema:VideoGame',
    'Letters from the Breakwater',
    [
      gameStatement('rezics:sameSetting', game.id),
      gameStatement('wdt:P178', gameStudio.id),
      gameStatement('wdt:P179', gameSeries.id, [gameSnak('schema:position', '3')]),
    ],
    'A letter-writing adventure in the same coastal setting.',
  ),
];
primary.statements['rezics:sameSetting'] = [gameStatement('rezics:sameSetting', gameRelated[1]!.id)];

/** Dates belong to distinct authored release identities, never platform/language cross products. */
const releaseSpecs = [
  {
    name: 'Windows digital release',
    platform: 20,
    languages: ['en', 'ja'],
    date: gameDate('2023-10-12'),
    version: '1.0',
    complete: 31,
    format: 29,
  },
  {
    name: 'Nintendo Switch game card',
    platform: 21,
    languages: ['en', 'ja', 'zh-Hant'],
    date: gameDate('2025-05-23'),
    version: '1.2',
    complete: 31,
    format: 30,
  },
  {
    name: 'Linux release',
    platform: 22,
    languages: ['en', 'ja', 'zh-Hant'],
    date: gameDate('2024-08-00', 10),
    version: '1.3',
    complete: 31,
    format: 29,
  },
  {
    name: 'Windows digital reissue',
    platform: 20,
    languages: ['en', 'ja', 'zh-Hant'],
    date: gameDate('2025-02-20'),
    version: '2.0',
    complete: 31,
    format: 29,
  },
  {
    name: 'macOS release',
    platform: 24,
    languages: ['en', 'ja'],
    date: null,
    version: '2.1',
    complete: 31,
    format: 29,
  },
  {
    name: 'Festival prologue',
    platform: 20,
    languages: ['en'],
    date: gameDate('2023-06-00', 10),
    version: '0.8',
    complete: 32,
    format: 29,
  },
] as const;
const ferryRelease = subject(8050, 'wd:Q20631656', 'The Last Ferry · Windows DLC', [
  gameStatement('schema:exampleOfWork', gameAddon.id, [gameSnak('wdt:P31', gameId(31))]),
  gameStatement('schema:gamePlatform', gameId(20)),
  gameStatement('schema:softwareVersion', '1.0'),
  gameStatement('rezics:gameAccessStage', 'full'),
  gameStatement('rezics:gameMarket', 'Japan'),
  gameStatement('rezics:softwareLicense', 'Personal use'),
  gameStatement('rezics:gameRequiredRelease', gameId(100), [gameSnak('schema:softwareVersion', '1.0')]),
  gameStatement('rezics:gameStoreUrl', 'https://store.north-quay.example/harbour/ferry'),
]);
export const gameReleases = releaseSpecs.map((spec, index) => {
  const date = gameStatement('schema:datePublished', spec.date);
  if (!spec.date) date.value = { type: 'somevalue' };
  const item = subject(
    100 + index,
    'wd:Q20631656',
    `${game.label} · ${spec.name}`,
    [
      gameStatement('schema:exampleOfWork', game.id, [gameSnak('wdt:P31', gameId(spec.complete))]),
      gameStatement('schema:gamePlatform', gameId(spec.platform)),
      gameStatement(
        'rezics:gameAccessStage',
        spec.complete === 32 ? 'demo' : index === 4 ? 'early-access' : 'full',
        index === 5
          ? [
              gameSnak('rezics:gameSaveTransfer', 'Prologue saves carry over to Windows version 1.0 only.'),
              gameSnak('rezics:gameFeedbackUrl', 'https://north-quay.example/harbour/prologue/feedback'),
            ]
          : index === 0
            ? [gameSnak('rezics:gameSaveTransfer', 'Imports the Windows festival prologue save on first launch.')]
            : [],
      ),
      ...spec.languages.map((language) => gameStatement('schema:inLanguage', language)),
      date,
      gameStatement('schema:creativeWorkStatus', gameId(spec.date ? 25 : 26)),
      gameStatement('schema:publisher', gamePublisher.id),
      gameStatement('wdt:P178', gameStudio.id),
      gameStatement('schema:producer', gameStudio.id),
      gameStatement('wdt:P437', gameId(spec.format)),
      gameStatement('wdt:P2899', { amount: '+7', unit: 'http://www.wikidata.org/entity/Q577' }),
    ],
    `${spec.name} (${spec.version}). ${spec.complete === 32 ? 'A trial containing the opening act, not the complete work.' : 'A complete release of Harbour Lights.'} ${spec.date ? 'Its date and languages are specific to this release.' : 'The release date has not been announced.'}`,
  );
  item.statements['schema:softwareVersion'] = [gameStatement('schema:softwareVersion', spec.version)];
  if (index === 0 || index === 1 || index === 3) {
    item.statements['rezics:gameDistributionOf'] = [
      gameStatement('rezics:gameDistributionOf', gamePackages[index === 0 ? 0 : index === 3 ? 1 : 2]!.id),
    ];
    item.statements['rezics:gameMarket'] = [gameStatement('rezics:gameMarket', index === 1 ? 'Taiwan' : 'Japan')];
    item.statements['rezics:softwareLicense'] = [gameStatement('rezics:softwareLicense', 'Personal use')];
  }
  if (index === 1 || index === 3) {
    item.statements['schema:exampleOfWork']!.push(
      gameStatement('schema:exampleOfWork', gameAddon.id, [gameSnak('wdt:P31', gameId(31))]),
    );
  }
  if (index === 1) {
    item.statements['schema:exampleOfWork']!.push(
      gameStatement('schema:exampleOfWork', gameAddOns[1]!.id, [gameSnak('wdt:P31', gameId(31))]),
    );
    item.descriptions.en += ' The Switch game card includes The Last Ferry and Jetty Field Notes.';
  }
  if (index === 3) {
    item.statements['rezics:gameIncludedRelease'] = [gameId(100), ferryRelease.id].map((id) =>
      gameStatement('rezics:gameIncludedRelease', id, [gameSnak('schema:softwareVersion', '1.0')]),
    );
    item.descriptions.en += ' Includes The Last Ferry add-on.';
    item.statements['schema:publisher']!.push(gameStatement('schema:publisher', gameCoPublisher.id));
    item.statements['rezics:releaseSupersedes'] = [gameStatement('rezics:releaseSupersedes', gameId(100))];
  }
  if (index === 4) {
    delete item.statements['schema:publisher'];
    delete item.statements['wdt:P178'];
    delete item.statements['schema:producer'];
  }
  const unit = 'http://www.wikidata.org/entity/Q8799';
  if (spec.platform === 20 || spec.platform === 22) {
    item.statements['rezics:gameMinimumSystemRequirements'] = [
      gameStatement('rezics:gameMinimumSystemRequirements', gameId(spec.platform), [
        gameSnak('rezics:gameRequirementOperatingSystem', gameId(spec.platform === 20 ? 33 : 34)),
        gameSnak('rezics:gameRequirementArchitecture', gameId(35)),
        gameSnak('rezics:gameRequirementProcessor', gameId(36)),
        gameSnak('rezics:gameRequirementGraphics', gameId(37)),
        gameSnak('rezics:gameRequirementMemory', { amount: '+4294967296', unit }),
        gameSnak('rezics:gameRequirementStorage', { amount: '+6000000000', unit }),
      ]),
    ];
    if (spec.platform === 20)
      item.statements['rezics:gameRecommendedSystemRequirements'] = [
        gameStatement('rezics:gameRecommendedSystemRequirements', gameId(spec.platform), [
          gameSnak('rezics:gameRequirementOperatingSystem', gameId(33)),
          gameSnak('rezics:gameRequirementArchitecture', gameId(35)),
          gameSnak('rezics:gameRequirementProcessor', gameId(36)),
          gameSnak('rezics:gameRequirementGraphics', gameId(37)),
          gameSnak('rezics:gameRequirementMemory', { amount: '+8589934592', unit }),
          gameSnak('rezics:gameRequirementStorage', { amount: '+6000000000', unit }),
        ]),
      ];
  }
  item.aliases = { en: [spec.name] };
  return item;
});
// Synthetic destinations belong to their individual holders. No work URL supplies a release download.
primary.statements['rezics:gamePlayUrl'] = [
  gameStatement('rezics:gamePlayUrl', 'https://play.north-quay.example/harbour'),
  gameStatement('rezics:gamePlayUrl', 'https://cloud.breakwater.example/harbour'),
];
primary.statements['rezics:gameStoreUrl'] = [
  gameStatement('rezics:gameStoreUrl', 'https://store.north-quay.example/harbour'),
  gameStatement('rezics:gameStoreUrl', 'https://shop.paper-lantern.example/harbour'),
];
for (const [index, traditional, simplified] of [
  [0, 'Windows 數位發行', 'Windows 数字发行'],
  [3, 'Windows 數位再版', 'Windows 数字再版'],
  [1, 'Nintendo Switch 遊戲卡', 'Nintendo Switch 游戏卡'],
] as const) {
  const release = gameReleases[index]!;
  release.labels['zh-Hant'] = `港灣燈火 · ${traditional}`;
  release.labels['zh-Hans'] = `港湾灯火 · ${simplified}`;
}
gameAddon.labels['zh-Hant'] = '末班渡輪';
gameAddon.labels['zh-Hans'] = '末班渡轮';
gameAddon.descriptions['zh-Hant'] = '跟著塔里克登上冬季航線的末班渡輪。遊玩此篇章需要《港灣燈火》本篇。';
gameAddOns[1]!.descriptions['zh-Hant'] = '沿著棧橋重走巡燈路線，對照守塔人的手繪草圖與潮位筆記。';
gameReleases[0]!.statements['rezics:gameDeviceTest'] = [
  ['1.0', 'USB gamepad', 'player', 'works', '2028-06-01'],
  ['1.0', 'Touch', 'platform', 'limited', '2028-06-01'],
  ['1.0', 'Touch', 'player', 'works', '2026-06-01'],
  ['1.1', 'USB gamepad', 'publisher', 'limited', '2028-06-01'],
].map(([version, input, role, result, expires]) =>
  gameStatement('rezics:gameDeviceTest', gameId(20), [
    gameSnak('rezics:gameDeviceName', 'Quay 7 handheld'),
    gameSnak('schema:softwareVersion', version),
    gameSnak('rezics:gameRequirementOperatingSystem', gameId(33)),
    gameSnak('rezics:gameRequirementGraphics', gameId(37)),
    gameSnak('rezics:gameController', input),
    gameSnak('rezics:gameTextReadability', result === 'works' ? '16 px at 1280 × 800' : 'Small text in the inventory'),
    gameSnak('rezics:gameAccessibility', 'Captions and adjustable text size'),
    gameSnak('rezics:gameTestSource', role),
    gameSnak('rezics:gameTestResult', result),
    gameSnak('schema:datePublished', gameDate('2025-12-01')),
    gameSnak('schema:endDate', gameDate(expires!)),
  ]),
);
gameReleases[5]!.statements['schema:downloadUrl'] = [
  gameStatement('schema:downloadUrl', 'https://files.north-quay.example/harbour/demo/0.8'),
];
gameReleases[0]!.statements['schema:downloadUrl'] = [
  gameStatement('schema:downloadUrl', 'https://files.north-quay.example/harbour/pc/1.0'),
  gameStatement(
    'schema:downloadUrl',
    'https://files.north-quay.example/harbour/pc/1.0/HarbourLightsStandaloneWindowsOfflineEdition.zip',
  ),
];
gameReleases[1]!.statements['rezics:gameStoreUrl'] = [
  gameStatement('rezics:gameStoreUrl', 'https://store.north-quay.example/harbour/card'),
];
const sparse = subject(2, 'schema:VideoGame', gameSparse.label);
// These are individual catalogue identities. Only the revision declares the glTF location and reuse terms.
const lantern = subject(
  400,
  'rezics:CreativeAsset',
  'North Quay lantern',
  [
    gameStatement('rezics:assetKind', 'model'),
    gameStatement('schema:author', gameId(8)),
    gameStatement('rezics:assetUsedIn', game.id),
    gameStatement('rezics:depicts', gameId(402)),
    gameStatement('schema:url', 'https://north-quay.example/models/lantern'),
  ],
  'A brass signal lantern with a hinged door and a hand-painted glass lens.',
);
const measurement = (property: string, amount: number) =>
  gameStatement('rezics:' + property, {
    amount: '+' + amount,
    unit: gameDefinitions.properties['rezics:' + property]!.units![0]!,
  });
export const lanternVersion = subject(
  401,
  'rezics:AssetVersion',
  'North Quay lantern · 1.2',
  [
    gameStatement('rezics:versionOfAsset', lantern.id),
    gameStatement('rezics:versionLabel', '1.2'),
    gameStatement('rezics:assetKind', 'model'),
    gameStatement('schema:author', gameId(8)),
    gameStatement('rezics:assetUsedIn', game.id),
    gameStatement('rezics:realizes', gameId(402)),
    gameStatement('rezics:usesAsset', gameId(403)),
    gameStatement('rezics:assetSubtype', 'Prop'),
    gameStatement('rezics:usesMaterial', gameId(408)),
    gameStatement('rezics:hasFile', gameId(415)),
    gameStatement('rezics:animatedBy', gameId(409)),
    measurement('triangleCount', 30048),
    measurement('vertexCount', 20419),
    measurement('meshCount', 77),
    measurement('materialCount', 6),
    gameStatement('rezics:compatibleWith', gameId(23), [gameSnak('rezics:versionConstraint', '4.x')]),
    gameStatement('schema:encodingFormat', 'glTF'),
    gameStatement('rezics:licenseName', 'CC-BY-4.0'),
    gameStatement('schema:license', 'https://creativecommons.org/licenses/by/4.0/'),
    gameStatement('schema:contentUrl', 'https://north-quay.example/models/lantern/1.2/lantern.gltf', [
      gameSnak('schema:encodingFormat', 'glTF'),
    ]),
    gameStatement('rezics:galleryImage', gameGallery[0]!.id, [
      gameSnak('schema:position', '1'),
      gameSnak('rezics:galleryCaption', { language: 'en', text: 'Lanterns along the quay in Harbour Lights' }),
    ]),
    gameStatement('rezics:galleryVideo', gameId(931), [
      gameSnak('schema:position', '2'),
      gameSnak('rezics:galleryCaption', { language: 'en', text: 'Lantern turntable' }),
      gameSnak('rezics:galleryCredit', 'North Quay Studio'),
    ]),
    gameStatement('rezics:galleryVideo', gameId(932), [
      gameSnak('rezics:spoilerLevel', { amount: '+2', unit: '1' }),
      gameSnak('rezics:galleryCaption', { language: 'en', text: 'Final lantern sequence' }),
    ]),
  ],
  'This revision adds an animated door and a glass shader for the lighthouse scene.',
);
const quayPack = subject(404, 'rezics:Package', 'North Quay lighting kit', [
  gameStatement('rezics:packageKind', 'asset-pack'),
  gameStatement('schema:author', gameStudio.id),
]);
export const quayPackRelease = subject(
  405,
  'rezics:PackageRelease',
  'North Quay lighting kit · 2.0',
  [
    gameStatement('rezics:releaseOfPackage', quayPack.id),
    gameStatement('rezics:versionLabel', '2.0'),
    gameStatement('rezics:packageKind', 'asset-pack'),
    gameStatement('schema:author', gameStudio.id),
    gameStatement('schema:datePublished', gameDate('2024-07-26')),
    gameStatement('rezics:includesAsset', lanternVersion.id),
    gameStatement('rezics:includesAsset', gameId(403)),
    gameStatement('rezics:includesAsset', gameId(407)),
    gameStatement('rezics:requires', gameId(406), [gameSnak('rezics:versionConstraint', '>=1.4')]),
    gameStatement('rezics:recommends', gameId(418)),
  ],
  'Models, effects and status icons for the harbour lights.',
);
const harbourAssets = [
  subject(933, 'rezics:CreativeAsset', 'Harbour Lights · North Quay at dawn', [
    gameStatement('rezics:assetKind', 'art'),
    gameStatement('rezics:usesAsset', lanternVersion.id),
    gameStatement('schema:image', gameGallery[0]!.id),
    gameStatement('schema:author', gameId(8)),
  ]),
  lantern,
  lanternVersion,
  quayPack,
  quayPackRelease,
  subject(402, 'rezics:GameElement', 'Signal lantern', [
    gameStatement('rezics:elementKind', 'item'),
    gameStatement('rezics:elementOf', game.id),
  ]),
  subject(403, 'rezics:CreativeAsset', 'Glass glow', [
    gameStatement('rezics:assetKind', 'vfx'),
    gameStatement('rezics:assetSubtype', 'Particle system'),
    measurement('emissionRate', 109),
    measurement('particleLifetime', 3.8),
    measurement('maxParticles', 1100),
    gameStatement('rezics:blendMode', 'Additive'),
    gameStatement('rezics:simulationSpace', 'Local'),
    gameStatement('rezics:realizes', gameId(402)),
  ]),
  subject(406, 'rezics:Package', 'Quay lighting runtime', [
    gameStatement('rezics:packageKind', 'runtime'),
    gameStatement('rezics:requires', game.id),
  ]),
  subject(407, 'rezics:CreativeAsset', 'Signal status display', [
    gameStatement('rezics:assetKind', 'ui'),
    gameStatement('rezics:assetSubtype', 'HUD'),
    gameStatement('rezics:uiFramework', 'Canvas 2D'),
    gameStatement('rezics:usesAsset', gameId(411)),
    gameStatement('rezics:depicts', gameId(402)),
  ]),
  subject(408, 'rezics:CreativeAsset', 'Lantern enamel', [
    gameStatement('rezics:assetKind', 'material'),
    gameStatement('rezics:shadingModel', 'Metallic-roughness'),
    gameStatement('rezics:alphaMode', 'Opaque'),
  ]),
  subject(409, 'rezics:CreativeAsset', 'Handle swing', [
    gameStatement('rezics:assetKind', 'animation'),
    gameStatement('rezics:assetSubtype', 'Keyframe animation'),
    measurement('clipDuration', 4),
    gameStatement('rezics:loopMode', 'Repeat'),
  ]),
  subject(410, 'rezics:CreativeAsset', 'Lantern chime', [
    gameStatement('rezics:assetKind', 'audio'),
    gameStatement('rezics:realizes', gameId(402)),
    gameStatement('schema:encodingFormat', 'WAV'),
    gameStatement('rezics:audioCodec', 'PCM'),
    ...['north-quay.example', 'mirror.north-quay.example'].map((host) =>
      gameStatement('schema:contentUrl', 'https://' + host + '/chime.wav', [
        gameSnak('schema:encodingFormat', 'WAV'),
        gameSnak('schema:sha256', '9365a40874745b18e3d5842a8e0bdd9cf46e8b840a8c22b99555d5e83ac71b85'),
        gameSnak('wdt:P3575', { amount: '+768044', unit: 'http://www.wikidata.org/entity/Q8799' }),
      ]),
    ),
    measurement('sampleRate', 48000),
    measurement('bitDepth', 16),
    measurement('audioChannels', 2),
    measurement('clipDuration', 4),
  ]),
  subject(411, 'rezics:CreativeAsset', 'Lantern moth', [
    gameStatement('rezics:assetKind', 'sprite'),
    gameStatement('schema:encodingFormat', 'PNG'),
    measurement('pixelWidth', 192),
    measurement('pixelHeight', 96),
    measurement('spriteColumns', 4),
    measurement('spriteRows', 2),
    measurement('frameRate', 10),
    measurement('frameCount', 6),
  ]),
  ...['1.4.3', '1.3', '2.0'].map((version, index) =>
    subject([412, 413, 422][index]!, 'rezics:PackageRelease', 'Quay lighting runtime · ' + version, [
      gameStatement('rezics:releaseOfPackage', gameId(406)),
      gameStatement('rezics:packageKind', 'runtime'),
      gameStatement('rezics:versionLabel', version),
      gameStatement('rezics:requires', game.id),
      ...(version === '2.0' ? [gameStatement('rezics:conflictsWith', quayPack.id)] : []),
    ]),
  ),
  subject(414, 'rezics:AssetVersion', 'North Quay lantern · 1.1', [
    gameStatement('rezics:versionOfAsset', lantern.id),
    gameStatement('rezics:assetKind', 'model'),
    gameStatement('rezics:versionLabel', '1.1'),
    gameStatement('schema:encodingFormat', 'OBJ'),
    measurement('triangleCount', 46080),
    measurement('meshCount', 77),
    measurement('materialCount', 8),
  ]),
  subject(
    415,
    'schema:MediaObject',
    'Harbour lantern · GLB',
    [
      gameStatement('schema:author', gameId(8)),
      gameStatement('schema:encodingFormat', 'model/gltf-binary'),
      gameStatement('wdt:P4092', 'ff44d8be0ed6c18a1c52d2c6b10cc00fde911dd756bab05a05f238d2ccce5e45', [
        gameSnak('rezics:hashAlgorithm', 'SHA-256'),
      ]),
      gameStatement('wdt:P3575', { amount: '+913208', unit: 'http://www.wikidata.org/entity/Q8799' }),
      gameStatement(
        'schema:contentUrl',
        'https://github.com/rezics-example/harbour-lights/releases/download/v1.2/lantern.glb',
      ),
      gameStatement('schema:contentUrl', 'https://north-quay.example/lantern.glb'),
    ],
    'A binary glTF model of the North Quay signal lantern. The hinged door, lens and handle are packed in a single file.',
  ),
  subject(416, 'rezics:Package', 'Festival lights', [
    gameStatement('rezics:packageKind', 'mod'),
    gameStatement('rezics:packagesWork', game.id),
  ]),
  subject(
    417,
    'rezics:PackageRelease',
    'Festival lights · 1.0',
    [
      gameStatement('rezics:packageKind', 'mod'),
      gameStatement('schema:author', gameId(8)),
      gameStatement('schema:datePublished', gameDate('2025-06-15')),
      gameStatement('rezics:releaseOfPackage', gameId(416)),
      gameStatement('rezics:versionLabel', '1.0'),
      gameStatement('rezics:replacesAsset', gameId(414)),
      gameStatement('rezics:requires', quayPack.id, [gameSnak('rezics:versionConstraint', '^2.0')]),
    ],
    'A community mod for Harbour Lights. Replace the lamps along the quay with a string of hand-painted lanterns for the midsummer festival.',
  ),
  subject(418, 'rezics:Package', 'The lantern walk', [
    gameStatement('rezics:packageKind', 'dlc'),
    gameStatement('rezics:packagesWork', game.id),
  ]),
  subject(
    419,
    'rezics:PackageRelease',
    'The lantern walk · 1.0',
    [
      gameStatement('rezics:packageKind', 'dlc'),
      gameStatement('schema:author', gameStudio.id),
      gameStatement('schema:datePublished', gameDate('2024-12-10')),
      gameStatement('rezics:releaseOfPackage', gameId(418)),
      gameStatement('rezics:versionLabel', '1.0'),
      gameStatement('rezics:requires', game.id),
      gameStatement('rezics:includesAsset', gameId(410)),
      gameStatement('rezics:distributedOn', gameId(423), [
        gameSnak('rezics:platformItemId', 'lantern-walk'),
        gameSnak('rezics:purchaseUrl', 'https://north-quay.example/shop/lantern-walk'),
      ]),
    ],
    'Follow the sound of a brass chime across the harbour. This add-on for Harbour Lights opens a new walk between the market and the lighthouse.',
  ),
  subject(420, 'rezics:GameElement', 'Send a signal', [
    gameStatement('rezics:elementKind', 'skill'),
    gameStatement('rezics:elementOf', game.id),
    gameStatement('rezics:elementCharacter', gameId(50)),
    gameStatement('rezics:usesElement', gameId(402)),
  ]),
  subject(421, 'rezics:GameElement', 'Festival lantern', [
    gameStatement('rezics:elementKind', 'item'),
    gameStatement('rezics:elementOf', game.id),
    gameStatement('rezics:elementVariantOf', gameId(402)),
  ]),
];
const letterWriter = subject(503, 'wd:Q95074', 'Nell, the letter writer');
letterWriter.labels = term(['Nell, the letter writer', '写信人内尔', '寫信人內爾', '手紙を書くネル']);
letterWriter.descriptions = term([
  'She posts a letter on the first day of every month.',
  '每月一号，她都会寄出一封信。',
  '每月一日，她都會寄出一封信。',
  '毎月一日に手紙を一通出す。',
]);
gameCharacters[1]!.statements['wdt:P3373'] = [gameStatement('wdt:P3373', letterWriter.id, [characterSpoiler(2)])];
const letterActor = subject(
  504,
  'schema:Person',
  'Mei Lin',
  [],
  'Voice actor playing the ferry captain in The Ferryman’s Letters.',
);
letterActor.labels['zh-Hant'] = '林美';
const appearance = (person: Subject, role: Subject, ...details: Snak[]) =>
  gameStatement('schema:character', person.id, [gameSnak('wdt:P3831', role.id), ...details]);
export const visualNovel = subject(
  73,
  'schema:VideoGame',
  'The Ferryman’s Letters',
  [
    ...gameGallery
      .slice(0, 2)
      .map(({ id, title }, index) =>
        gameStatement('rezics:galleryImage', id, [
          gameSnak('schema:position', String(index + 1)),
          gameSnak('rezics:galleryImagePurpose', 'screenshot'),
          gameSnak('rezics:galleryCaption', { language: 'en', text: title }),
        ]),
      ),
    gameStatement('schema:author', gameDirector.id),
    gameStatement('schema:musicBy', gameComposer.id),
    gameStatement('wdt:P725', letterActor.id, [
      gameSnak('wdt:P453', gameCharacters[1]!.id),
      gameSnak('schema:inLanguage', 'zh-Hant'),
    ]),
    gameStatement('wdt:P725', gameId(9), [
      gameSnak('wdt:P453', gameCharacters[0]!.id),
      gameSnak('schema:inLanguage', 'en'),
    ]),
    appearance(gameCharacters[1]!, appearanceRoles[0]!, gameSnak('wdt:P3629', ageInYears(35))),
    appearance(gameCharacters[0]!, appearanceRoles[1]!, gameSnak('wdt:P3629', ageInYears(28))),
    appearance(gameCharacters[2]!, appearanceRoles[2]!, characterSpoiler(1)),
    appearance(letterWriter, appearanceRoles[1]!, characterSpoiler(2)),
    gameStatement('schema:datePublished', gameDate('2025-06-11')),
    gameStatement('schema:inLanguage', 'en'),
    gameStatement('schema:inLanguage', 'zh-Hant'),
    gameStatement('schema:genre', visualNovelGenre.id),
    gameStatement('schema:genre', gameId(27)),
    gameStatement('schema:keywords', gameId(28)),
    gameStatement('rezics:sameSetting', game.id),
    gameStatement('schema:downloadUrl', 'https://files.north-quay.example/letters'),
  ],
  'A visual novel about a letter for a passenger who never boarded the ferry.',
);
visualNovel.labels['zh-Hans'] = '渡船人的信';
visualNovel.descriptions['zh-Hans'] = '一封写给未登船乘客的信，串起了这部视觉小说的故事。';
visualNovel.labels['zh-Hant'] = '渡船人的信';
visualNovel.descriptions['zh-Hant'] = '一部以未登上渡輪的旅客收到的信為線索的視覺小說。';

// The same title ships in two Windows releases. Only one has a Traditional Chinese translation.
export const letterReleases = [
  { platform: 20, date: '2025-06-11', languages: ['en'], version: '1.0' },
  { platform: 21, date: '2025-07-12', languages: ['en', 'zh-Hant'], version: '1.1' },
  { platform: 20, date: '2025-08-30', languages: ['en', 'zh-Hant'], version: '1.2' },
  { platform: 22, date: '2025-10-05', languages: [], version: '1.3' },
].map(({ platform, date, languages, version }, index) => {
  const release = subject(
    510 + index,
    'wd:Q20631656',
    'The Ferryman’s Letters · ' + (platform === 21 ? 'Cartridge' : 'Digital edition'),
    [
      gameStatement('schema:exampleOfWork', visualNovel.id, [gameSnak('wdt:P31', gameId(31))]),
      gameStatement('schema:gamePlatform', gameId(platform)),
      ...languages.map((language) => gameStatement('schema:inLanguage', language)),
      gameStatement('schema:datePublished', gameDate(date)),
      gameStatement('schema:softwareVersion', version),
      gameStatement('wdt:P437', gameId(platform === 21 ? 30 : 29)),
      gameStatement('schema:publisher', gamePublisher.id),
      gameStatement('rezics:gameStoreUrl', 'https://store.north-quay.example/letters/' + version),
    ],
  );
  release.labels['zh-Hans'] = '渡船人的信 · ' + (platform === 21 ? '卡带版' : '数字版');
  release.labels['zh-Hant'] = '渡船人的信 · ' + (platform === 21 ? '卡匣版' : '數位版');
  return release;
});

export const novelParts = [
  subject(2170, 'rezics:GameRoute', 'The keeper’s route'),
  subject(2171, 'rezics:GameRoute', 'The ferryman’s route'),
  subject(2172, 'rezics:GameEnding', 'The last morning crossing'),
];
visualNovel.statements['rezics:gamePart'] = novelParts.map(({ id }, index) =>
  gameStatement('rezics:gamePart', id, [
    gameSnak('schema:position', String(index + 1)),
    ...(index === 2 ? [gameSnak('rezics:spoilerLevel', { amount: '+2', unit: '1' })] : []),
  ]),
);
const trailer = subject(930, 'rezics:VideoWork', 'Harbour Lights · Launch trailer', [
  gameStatement('rezics:watchUrl', 'https://www.youtube.com/watch?v=M7lc1UVf-VE'),
  gameStatement('rezics:watchUrl', 'https://north-quay.example/harbour-lights/trailer'),
]);
trailer.labels['zh-Hans'] = '《港湾灯火》发售预告片';
trailer.labels['zh-Hant'] = '《港灣燈火》上市預告片';
trailer.statements['schema:author'] = [gameStatement('schema:author', gameStudio.id)];
trailer.statements['wdt:P179'] = [gameStatement('wdt:P179', gameId(938))];
trailer.statements['schema:keywords'] = [gameStatement('schema:keywords', gameId(28))];
trailer.descriptions = {
  en: 'When the last ferry fails to arrive, a new lighthouse keeper heads out into the fog.',
  'zh-Hant': '末班渡輪遲遲沒有靠岸，新任燈塔看守人走進了濃霧。',
  'zh-Hans': '末班渡轮迟迟没有靠岸，新任灯塔看守人走进了浓雾。',
};
export const trailerDocuments = new Map<string, GameDocument>();
const trailerText = {
  en: 'Watch the launch trailer for Harbour Lights. Mend the lamp with Iona, trace the footprints on the tidal flats and unravel the mystery of the missing crossing before the water returns.',
  'zh-Hant':
    '《港灣燈火》上市預告片帶你走進港灣。和伊歐娜一起修好燈塔，沿著潮間帶的腳印，在海水淹沒小徑之前找出渡輪失蹤的真相。',
  'zh-Hans':
    '《港湾灯火》发售预告片带你走进港湾。和伊欧娜一起修好灯塔，沿着潮间带的脚印，在海水淹没小径之前找出渡轮失踪的真相。',
};
trailer.statements['schema:abstract'] = Object.entries(trailerText).map(([language, text], index) => {
  const id = gameId(2091 + index);
  const body = fromPlainText(text, 'text', () => gameId(2095 + index));
  const digest = bytesToHex(sha256(utf8ToBytes(serializeDocument(body))));
  const statement = gameStatement('schema:abstract', { language, document: id, digest });
  trailerDocuments.set(id, {
    id,
    body,
    digest,
    language,
    subjectId: trailer.id,
    candidateId: statement.id,
    revision: 1,
    author: '01a17a3a-20f5-72aa-9f14-f4cc56678188',
    origin: 'account',
    licence: 'CC0-1.0',
    availability: 'available',
  });
  return statement;
});
export const gameSubjects = [
  trailer,
  subject(931, 'rezics:VideoWork', 'Lantern turntable', [
    gameStatement('rezics:watchUrl', 'https://north-quay.example/previews/lantern'),
  ]),
  subject(932, 'rezics:VideoWork', 'Final lantern sequence', [
    gameStatement('rezics:watchUrl', 'https://north-quay.example/previews/ending'),
  ]),
  subject(934, 'rezics:VideoWork', 'Harbour Lights · The keeper’s first shift', [
    gameStatement('schema:author', gameStudio.id),
    gameStatement('schema:url', 'https://north-quay.example/harbour-lights'),
  ]),
  subject(935, 'rezics:VideoWork', 'Lighting the bay · A video essay', [
    gameStatement('rezics:videoForm', 'standalone'),
    gameStatement('schema:author', gameStudio.id),
    gameStatement('rezics:watchUrl', 'https://north-quay.example/essays/lighting-the-bay'),
  ]),
  subject(936, 'rezics:VideoWork', 'Through the storm on the breakwater', [
    gameStatement('schema:productionCompany', gameStudio.id),
    gameStatement('schema:image', gameGallery[6]!.id),
  ]),
  subject(937, 'rezics:VideoWork', 'From the keeper’s journal to the lamp room', [
    gameStatement('schema:author', gameStudio.id),
    gameStatement('schema:image', gameGallery[7]!.id),
  ]),
  subject(938, 'wd:Q7725310', 'Films from North Quay'),
  subject(939, 'rezics:VideoWork', 'The last ferry from North Quay', [
    gameStatement('wdt:P179', gameId(938)),
    gameStatement('schema:image', gameGallery[5]!.id),
    gameStatement('rezics:watchUrl', 'https://north-quay.example/films/last-ferry'),
  ]),
  subject(940, 'rezics:VideoWork', 'The tide goes out on the island trail', [
    gameStatement('schema:keywords', gameId(28)),
    gameStatement('schema:image', gameGallery[8]!.id),
    gameStatement('rezics:watchUrl', 'https://north-quay.example/films/island-trail'),
  ]),
  ...gamePackages,
  ...gameQuests,
  ...novelParts,
  ...letterReleases,
  ...appearanceRoles,
  ...gameProfiles.concepts,
  letterWriter,
  letterActor,
  ...harbourAssets,
  subject(423, 'rezics:Platform', 'North Quay Store'),
  primary,
  visualNovel,
  sparse,
  ...people,
  ...concepts,
  ...gameCharacters,
  ...gameContents,
  ...gameAddOns,
  ...gameRelated,
  ferryRelease,
  ...gameReleases,
  subject(
    7,
    'wd:Q7725310',
    gameSeries.label,
    [],
    'Three games set around North Quay follow a lighthouse keeper, an orchard tender and a letter writer. Each tells a complete story, and the same ferry calls at all three islands.',
  ),
];

// This separate kit is available on the routed story, outside the Harbour Lights offline export.
const beaconRuntime = subject(433, 'schema:SoftwareApplication', 'Beacon runtime');
const housing = subject(434, 'rezics:CreativeAsset', 'Beacon housing', [gameStatement('rezics:assetKind', 'model')]);
const housingVersion = subject(435, 'rezics:AssetVersion', 'Beacon housing · 1.0', [
  gameStatement('rezics:versionOfAsset', housing.id),
  gameStatement('rezics:versionLabel', '1.0'),
  gameStatement('rezics:assetKind', 'model'),
  gameStatement('schema:encodingFormat', 'model/gltf-binary'),
  gameStatement('rezics:licenseName', 'CC-BY-4.0'),
  gameStatement('schema:contentUrl', 'https://north-quay.example/beacon/1.0/housing.glb', [
    gameSnak('schema:sha256', 'deb8b1a5b701b76024e4902388340d15c795ddf382fe10ebe2d40bb22e8e7358'),
    gameSnak('wdt:P3575', { amount: '+915208', unit: 'http://www.wikidata.org/entity/Q8799' }),
  ]),
]);
const lens = subject(436, 'rezics:CreativeAsset', 'Beacon lens texture', [
  gameStatement('rezics:assetKind', 'texture'),
]);
export const projectKit = subject(
  430,
  'rezics:Package',
  'Breakwater lighting kit',
  [
    gameStatement('rezics:packageKind', 'asset-pack'),
    gameStatement('rezics:includesAsset', housingVersion.id),
    gameStatement('rezics:includesAsset', lens.id),
    gameStatement('rezics:requires', beaconRuntime.id),
  ],
  'A harbour beacon model and a glass lens texture. The second release replaces the lens and needs Beacon runtime 2 or later.',
);

function beaconRelease(index: number, constraint: string, artist: string, licence: string, digest: string) {
  const version = index + '.0';
  const author = subject(440 + index, 'schema:Person', artist);
  // The filename and byte count stay the same. The File and the texture carrying the terms both change.
  const file = subject(438 + index, 'schema:MediaObject', 'lens.png', [
    gameStatement('schema:encodingFormat', 'image/png'),
    gameStatement('wdt:P4092', digest, [gameSnak('rezics:hashAlgorithm', 'SHA-256')]),
    gameStatement('wdt:P3575', { amount: '+262144', unit: 'http://www.wikidata.org/entity/Q8799' }),
    gameStatement('schema:contentUrl', 'https://north-quay.example/beacon/' + version + '/lens.png'),
  ]);
  const texture = subject(436 + index, 'rezics:AssetVersion', 'Beacon lens texture · ' + version, [
    gameStatement('rezics:versionOfAsset', lens.id),
    gameStatement('rezics:assetKind', 'texture'),
    gameStatement('rezics:versionLabel', version),
    gameStatement('schema:encodingFormat', 'image/png'),
    gameStatement('schema:author', author.id),
    gameStatement('rezics:licenseName', licence),
    gameStatement('rezics:hasFile', file.id),
  ]);
  const kit = subject(430 + index, 'rezics:PackageRelease', 'Breakwater lighting kit · ' + version, [
    gameStatement('rezics:releaseOfPackage', projectKit.id),
    gameStatement('rezics:packageKind', 'asset-pack'),
    gameStatement('rezics:versionLabel', version),
    gameStatement('rezics:includesAsset', housingVersion.id),
    gameStatement('rezics:includesAsset', texture.id),
    gameStatement('rezics:requires', beaconRuntime.id, [gameSnak('rezics:versionConstraint', constraint)]),
  ]);
  return [kit, texture, file, author] as const;
}
const firstBeacon = beaconRelease(
  1,
  '>=1.4',
  'Lena Chen',
  'CC-BY-4.0',
  'b1c49b744d0f86d5b74fcd1a91d7895a01fbb221884ca417bcc90c83126ef668',
);
const secondBeacon = beaconRelease(
  2,
  '>=2',
  'Marin Ortiz',
  'CC-BY-SA-4.0',
  'f872ac228d5a6d7ba3b888dc597fe6161baecfd0c420c09feedcc0b6065931b8',
);
export const projectKitV1 = firstBeacon[0];
export const projectKitV2 = secondBeacon[0];
const beaconSubjects = [projectKit, beaconRuntime, housing, housingVersion, lens, ...firstBeacon, ...secondBeacon];
// Both layouts would give 32 px cells on a tight grid. Only one is four columns wide.
const tileSheets = [
  { id: 424, name: 'Quay paving tiles', columns: 4, rows: 2, detail: 'Stone paths and corners for the ferry landing.' },
  { id: 425, name: 'Breakwater tiles', columns: 8, rows: 4, detail: 'Foam, rocks and sea walls for a coastal map.' },
].map(({ id, name, columns, rows, detail }) =>
  subject(
    id,
    'rezics:CreativeAsset',
    name,
    [
      gameStatement('rezics:assetKind', 'sprite'),
      gameStatement('schema:encodingFormat', 'PNG'),
      measurement('pixelWidth', 32 * columns),
      measurement('pixelHeight', 32 * rows),
      measurement('spriteColumns', columns),
      measurement('spriteRows', rows),
    ],
    detail,
  ),
);
// Two GLBs with the same terms and two PNG grids with different sheet dimensions.
export const inspectionAssets = [
  subject(
    460,
    'rezics:CreativeAsset',
    'Quayside lantern',
    [gameStatement('rezics:assetKind', 'model')],
    'A brass signal lantern with a hinged door and a hand-painted glass lens.',
  ),
  ...[46080, 30048].map((count, index) => {
    const version = '1.' + (index + 1);
    return subject(
      461 + index,
      'rezics:AssetVersion',
      'Quayside lantern · ' + version,
      [
        gameStatement('rezics:versionOfAsset', gameId(460)),
        gameStatement('rezics:versionLabel', version),
        gameStatement('rezics:assetKind', 'model'),
        gameStatement('schema:encodingFormat', 'model/gltf-binary'),
        gameStatement('rezics:licenseName', 'CC-BY-4.0'),
        measurement('triangleCount', count),
      ],
      index
        ? 'This revision adds an animated door and a glass shader for the lighthouse scene.'
        : 'Brass signal lantern with a fixed door.',
    );
  }),
  ...[48, 32].map((edge, index) =>
    subject(
      463 + index,
      index ? 'rezics:AssetVersion' : 'rezics:CreativeAsset',
      index ? 'Harbour moth · 1.0' : 'Harbour moth',
      [
        ...(index
          ? [
              gameStatement('rezics:versionOfAsset', gameId(463)),
              gameStatement('rezics:versionLabel', '1.0'),
              gameStatement('rezics:licenseName', 'CC-BY-4.0'),
            ]
          : []),
        gameStatement('rezics:assetKind', 'sprite'),
        gameStatement('schema:encodingFormat', 'image/png'),
        measurement('pixelWidth', edge * 4),
        measurement('pixelHeight', edge * 2),
        measurement('spriteColumns', 4),
        measurement('spriteRows', 2),
      ],
      index ? 'A compact sheet of the moth animation.' : 'A moth circling the quay light.',
    ),
  ),
];
// A package may depend on one distribution even when another carries the same title.
const typefaces = [
  'Atkinson',
  'Bitter',
  'Cabin',
  'Crimson',
  'Domine',
  'Figtree',
  'Geist',
  'Hind',
  'Inter',
  'Jost',
  'Karla',
  'Lato',
  'Manrope',
  'Noto Serif',
  'Overpass',
  'Poppins',
  'Quicksand',
  'Rubik',
  'Source Sans',
  'Tinos',
  'Vollkorn',
];
letterReleases[2]!.statements['schema:translator'] = [
  gameStatement('schema:translator', gameId(545), [gameSnak('schema:inLanguage', 'zh-Hant')]),
];
letterReleases[2]!.statements['rezics:releaseSupersedes'] = [
  gameStatement('rezics:releaseSupersedes', letterReleases[0]!.id),
];
const releasePackages = [
  ...typefaces.map((font, index) =>
    subject(550 + index, 'rezics:Package', 'Letters · ' + font + ' typeface mod', [
      gameStatement('rezics:packageKind', 'mod'),
      gameStatement('rezics:requires', letterReleases[3]!.id, [gameSnak('rezics:versionConstraint', '1.3')]),
    ]),
  ),
  subject(540, 'rezics:Package', 'Letters · Traditional Chinese language pack', [
    gameStatement('rezics:packageKind', 'language-pack'),
  ]),
  subject(541, 'rezics:PackageRelease', 'Letters · Traditional Chinese language pack 3.1', [
    gameStatement('rezics:releaseOfPackage', gameId(540)),
    gameStatement('rezics:versionLabel', '3.1'),
    gameStatement('schema:inLanguage', 'zh-Hant'),
    gameStatement('rezics:packageKind', 'language-pack'),
    gameStatement('rezics:requires', letterReleases[0]!.id, [gameSnak('rezics:versionConstraint', '1.0')]),
  ]),
  subject(580, 'rezics:Package', 'Letters · Bilingual reader', [gameStatement('rezics:packageKind', 'language-pack')]),
  subject(546, 'rezics:PackageRelease', 'Letters · Bilingual reader 2.0', [
    gameStatement('rezics:releaseOfPackage', gameId(580)),
    gameStatement('rezics:versionLabel', '2.0'),
    gameStatement('rezics:packageKind', 'language-pack'),
    gameStatement('schema:inLanguage', 'zh-Hant'),
    gameStatement('schema:inLanguage', 'en'),
    gameStatement('rezics:requires', letterReleases[0]!.id, [gameSnak('rezics:versionConstraint', '>=1.1')]),
    gameStatement('rezics:requires', gameId(547), [gameSnak('rezics:versionConstraint', '4.0')]),
  ]),
  subject(
    547,
    'rezics:Package',
    'Parallel text runtime',
    [gameStatement('rezics:packageKind', 'runtime')],
    'Jade Ferry edition for parallel text.',
  ),
  subject(548, 'rezics:Package', 'Letters · Community translation', [
    { ...gameStatement('rezics:packageKind', 'language-pack'), references: [] },
    gameStatement('rezics:requires', letterReleases[0]!.id),
  ]),
  subject(542, 'rezics:Package', 'Letters · Font spacing patch', [
    gameStatement('rezics:packageKind', 'patch'),
    gameStatement('rezics:requires', letterReleases[2]!.id, [gameSnak('rezics:versionConstraint', '>=1.2 <1.3')]),
  ]),
  subject(543, 'rezics:Package', 'Harbour Lights · Controller patch', [
    gameStatement('rezics:packageKind', 'patch'),
    gameStatement('rezics:requires', gameReleases[0]!.id, [gameSnak('rezics:versionConstraint', '1.0')]),
  ]),
  subject(544, 'rezics:Package', 'Harbour Lights · High contrast map', [
    gameStatement('rezics:packageKind', 'mod'),
    gameStatement('rezics:requires', gameReleases[0]!.id),
  ]),
  subject(
    549,
    'rezics:Package',
    'Parallel text runtime',
    [gameStatement('rezics:packageKind', 'runtime')],
    'North Quay edition for parallel text.',
  ),
];

// Identical public names and constraints at opposite ends of the Linux package list.
for (const [owner, target] of [
  [550, 549],
  [570, 547],
] as const) {
  releasePackages
    .find((item) => item.id === gameId(owner))!
    .statements['rezics:requires']!.push(
      gameStatement('rezics:requires', gameId(target), [gameSnak('rezics:versionConstraint', '4.0')]),
    );
}

for (const item of [...letterReleases, ...releasePackages]) {
  const release = item.type === 'wd:Q20631656';
  const properties = release
    ? ['schema:softwareVersion']
    : ['rezics:requires', 'schema:inLanguage', 'rezics:versionLabel', 'rezics:packageKind'];
  for (const fact of properties.flatMap((property) => item.statements[property] ?? [])) {
    if (!fact.references.length) continue;
    const path = release ? 'letters/releases' : 'packages';
    fact.references = [
      {
        hash: 'synthetic-release-evidence',
        parts: [gameSnak('schema:url', 'https://catalogue.north-quay.example/' + path + '/' + item.id + '#' + fact.id)],
      },
    ];
  }
}
const gameAssets = [...releasePackages, ...harbourAssets, ...beaconSubjects, ...tileSheets, ...inspectionAssets];
export const gameStorySubjects = [
  ...gameSubjects,
  subject(545, 'schema:Organization', 'Jade Ferry Translation'),
  ...releasePackages,
  ...beaconSubjects,
  ...tileSheets,
  ...inspectionAssets,
];
/** The twenty-first release is the only one with Japanese on Switch. A later copy shares its title. */
export const languageReleases = Array.from({ length: 22 }, (_, index) => {
  const crossed = index === 20;
  return subject(
    8000 + index,
    'wd:Q20631656',
    index < 20 ? 'North Quay · PC build ' + (index + 1) : 'North Quay · Festival edition',
    [
      gameStatement('schema:exampleOfWork', game.id, [gameSnak('wdt:P31', gameId(31))]),
      gameStatement('schema:gamePlatform', gameId(20), [gameSnak('schema:inLanguage', 'en')]),
      ...(crossed
        ? [
            gameStatement('schema:gamePlatform', gameId(21), [gameSnak('schema:subtitleLanguage', 'ja')]),
            gameStatement('schema:inLanguage', 'ja'),
            gameStatement('rezics:gameStoreUrl', 'https://store.north-quay.example/harbour/card'),
          ]
        : []),
      gameStatement('schema:inLanguage', 'en'),
      gameStatement('schema:softwareVersion', '1.' + index),
      gameStatement('schema:datePublished', gameDate('2025-06-' + String(index + 1).padStart(2, '0'))),
    ],
  );
});
export const gamePlaytests = [false, true].map((ended, index) =>
  subject(
    8040 + index,
    'wd:Q20631656',
    ended ? 'Harbour Lights · Spring playtest' : 'Harbour Lights · Winter playtest',
    [
      gameStatement('schema:exampleOfWork', game.id, [gameSnak('wdt:P31', gameId(32))]),
      gameStatement('schema:gamePlatform', gameId(20)),
      gameStatement('schema:softwareVersion', ended ? '0.5' : '0.7'),
      gameStatement('rezics:gameAccessStage', 'playtest', [
        gameSnak('schema:startDate', gameDate(ended ? '2024-03-01' : '2026-12-01')),
        gameSnak('schema:endDate', gameDate(ended ? '2024-04-30' : '2028-02-29')),
        gameSnak('rezics:gameEligibility', 'Windows players aged 18 and over. Invitations go out in weekly batches.'),
        gameSnak('rezics:gameApplicationUrl', 'https://north-quay.example/tests/apply'),
        gameSnak('rezics:gameApplicationsThrough', gameDate(ended ? '2024-04-15' : '2028-02-14')),
        gameSnak('rezics:gameFeedbackUrl', 'https://north-quay.example/tests/survey'),
        gameSnak('rezics:gameSaveTransfer', 'Playtest saves do not transfer to the Windows full release.'),
      ]),
      gameStatement('rezics:gamePlayUrl', 'https://play.north-quay.example/tests/harbour'),
    ],
  ),
);
export const gameSubjectMap = new Map(
  [...gameStorySubjects, ...languageReleases, ...gamePlaytests].map((item) => [item.id, item]),
);
for (const [id, title] of [
  [935, '灯塔里的光是怎么做的？'],
  [936, '穿过风雨，走上防波堤'],
  [937, '从看守人日志到灯塔透镜'],
  [938, '北码头影像集'],
  [939, '北码头的最后一班船'],
  [940, '沿海散步｜潮水退去之后'],
  [28, '海边生活'],
] as const)
  gameSubjectMap.get(gameId(id))!.labels['zh-Hans'] = title;
export const isGameShowcase = (id: string | undefined): id is string => id !== undefined && gameSubjectMap.has(id);
for (const item of gameStorySubjects)
  item.relationCounts = Object.fromEntries(
    Object.entries(item.statements)
      .filter(([property]) => gameDefinitions.properties[property]!.datatype === 'wikibase-item')
      .map(([property, rows]) => [property, rows.length]),
  );
// The model and its GLB use the lamp close-up. The add-ons show their setting on the quay.
const settingArt = new Map([
  [gameId(930), gameGallery[0]!],
  [gameId(933), gameGallery[0]!],
  [gameId(935), gameGallery[1]!],
  [gameId(936), gameGallery[6]!],
  [gameId(937), gameGallery[7]!],
  [gameId(939), gameGallery[5]!],
  [gameId(940), gameGallery[8]!],
  [visualNovel.id, gameGallery[5]!],
  ...letterReleases.map((release) => [release.id, gameGallery[5]!] as const),
  [gameReleases[1]!.id, gameGallery[0]!],
  [gameReleases[3]!.id, gameGallery[1]!],
  [gameAddon.id, gameGallery[0]!],
  [gameAddOns[1]!.id, gameGallery[1]!],
  [gameSeries.id, gameGallery[0]!],
  [gameRelated[0]!.id, gameGallery[0]!],
  [gameRelated[1]!.id, gameGallery[1]!],
  [lantern.id, gameGallery[1]!],
  [lanternVersion.id, gameGallery[1]!],
  [gameId(415), gameGallery[1]!],
  [quayPackRelease.id, gameGallery[0]!],
  [projectKit.id, gameGallery[1]!],
  [projectKitV1.id, gameGallery[1]!],
  [projectKitV2.id, gameGallery[1]!],
  [gameId(417), gameGallery[0]!],
  [gameId(419), gameGallery[0]!],
]);
export function gameSummary(id: string, locale = 'en'): Summary {
  const item = gameSubjectMap.get(id)!;
  const label = pickText(item.labels, locale);
  const description =
    (item.type === 'wd:Q95074' || item.type === 'rezics:VideoWork') && pickText(item.descriptions, locale);
  const creativeWork =
    gameAssets.includes(item) || item.type === 'rezics:VideoWork'
      ? gameDefinitions.types[item.type]!.bases.includes('schema:CreativeWork')
      : ['schema:VideoGame', 'wd:Q20631656', 'wd:Q209163', 'wd:Q2620972', 'wd:Q7725310'].includes(item.type);
  const promo = id === game.id;
  const assetCover = settingArt.get(id);
  const media =
    assetCover?.id ?? gameId(promo ? 2080 : item.type === 'wd:Q20631656' ? 81 : item.id === gameAddon.id ? 82 : 80);
  return {
    id,
    type: item.type,
    types: [item.type, ...gameDefinitions.types[item.type]!.bases],
    label: { value: label.text, language: label.lang ?? 'en' },
    ...(description &&
      description.text && { description: { value: description.text, language: description.lang ?? 'en' } }),
    creativeWork,
    cover:
      creativeWork &&
      (item.type !== 'rezics:VideoWork' || assetCover) &&
      id !== gameSparse.id &&
      ((!gameAssets.includes(item) && item.type !== 'wd:Q209163') || assetCover)
        ? {
            media,
            width: promo || assetCover ? 960 : 640,
            height: assetCover ? 540 : promo ? 448 : 896,
            placeholder: { thumbhash: '', color: '#173e4c' },
            variants: [
              { format: 'webp', width: 320 },
              ...(!assetCover ? [{ format: 'webp' as const, width: 640 }] : []),
              ...(promo || assetCover ? [{ format: 'webp' as const, width: 960 }] : []),
            ],
            focalPoint: null,
            credit: {
              rightsHolder: 'REZICS synthetic Game showcase',
              license: 'CC0-1.0',
              obligations: [],
              via: {
                name: assetCover
                  ? assetCover.title
                  : promo
                    ? 'Original Harbour Lights landscape title art'
                    : 'Original Harbour Lights cover illustration',
                url: variantUrl(media, promo || assetCover ? 960 : 640),
              },
            },
          }
        : (gameProfiles.portraits.get(id) ?? null),
  };
}
export const gameIntroduction = Object.fromEntries(
  ['zh-Hant', 'zh-Hans', 'en'].map(
    (language, index) => [language, { postId: gameId(2120 + index), revisionId: gameId(2140 + index) }] as const,
  ),
);
primary.statements['rezics:aboutPost'] = Object.entries(gameIntroduction).map(([language, target]) =>
  gameStatement('rezics:aboutPost', { language, text: `/posts/${target.postId}/revisions/${target.revisionId}` }),
);

export const gameCovers = [
  gameStatement('schema:image', gameId(2080), [
    gameSnak('rezics:imageRole', 'cover'),
    gameSnak('rezics:imageAspectRatio', '16:9'),
    gameSnak('rezics:imageFocusX', '24'),
  ]),
  gameStatement('schema:image', gameId(81), [gameSnak('rezics:imageRole', 'cover')]),
  gameStatement('schema:image', gameId(2080), [
    gameSnak('rezics:imageRole', 'cover'),
    gameSnak('rezics:imageAspectRatio', '1:1'),
    gameSnak('rezics:imageFocusX', '94'),
    gameSnak('rezics:imageZoom', '120'),
  ]),
];

export function gameSubjectRead(id: string, locale = 'en', context = PAGE_GLOBAL_CONTEXT): SubjectRead {
  const item = gameSubjectMap.get(id)!;
  const targets = Object.values(item.statements)
    .flat()
    .flatMap((row) => [row, ...row.qualifiers, ...row.references.flatMap((ref) => ref.parts)]);
  const related = Object.fromEntries(
    targets.flatMap((snak) =>
      snak.value.type === 'value' && typeof snak.value.content === 'string' && gameSubjectMap.has(snak.value.content)
        ? [
            [
              snak.value.content,
              { ...gameSummary(snak.value.content, locale), labels: gameSubjectMap.get(snak.value.content)!.labels },
            ],
          ]
        : [],
    ),
  );
  const labels =
    gameAssets.includes(item) || item.type === 'rezics:VideoWork' || item.type === 'wd:Q95074'
      ? Object.fromEntries(
          targets.map(({ property }) => [property.id, { labels: gameDefinitions.properties[property.id]!.labels }]),
        )
      : {};
  return {
    subject: { ...item, context },
    summary: gameSummary(id, locale),
    related: { ...labels, ...related },
    account: null,
  };
}
export function gameSynopsisDocument(): GameDocument {
  return {
    id: gameSynopsisId,
    subjectId: game.id,
    candidateId: primary.statements['schema:abstract']![0]!.id,
    revision: 1,
    origin: 'account',
    author: '01a17a3a-20f5-72aa-9f14-f4cc56678188',
    licence: 'CC0-1.0',
    language: 'en',
    digest: synopsis.digest,
    availability: 'available',
    body: synopsis.body as NonNullable<GameDocument['body']>,
  };
}

export function gamePageSubjectRead(id: string, locale: string) {
  const read = gameSubjectRead(id, locale);
  const biography = gameProfiles.bySubject.get(id);
  if (biography) return { ...read, documents: biography };
  if (id === trailer.id) {
    const documents = Object.fromEntries(
      [...trailerDocuments.values()].map((document) => [document.candidateId, document]),
    );
    return { ...read, documents };
  }
  if (id !== game.id) return read;
  const document = gameSynopsisDocument();
  return { ...read, documents: { [document.candidateId]: document } };
}

export function gameReleaseCard(id: string, locale: string, statement?: string): WorkReleaseCard {
  const read = gameSubjectRead(id, locale);
  const properties = [
    'schema:gamePlatform',
    'wdt:P437',
    'schema:inLanguage',
    'schema:datePublished',
    'schema:creativeWorkStatus',
    'wdt:P5804',
    'rezics:releaseStatus',
    'wdt:P2899',
    'schema:contentRating',
    'schema:publisher',
    'schema:producer',
    'wdt:P162',
    'wdt:P178',
  ] as const;
  const related = Object.fromEntries(Object.keys(read.related).map((key) => [key, gameSummary(key, locale)]));
  return {
    subject: id,
    type: read.subject.type,
    summary: gameSummary(id, locale),
    membership: read.subject.statements['schema:exampleOfWork']!.find((row) => !statement || row.id === statement)!,
    related,
    fields: Object.fromEntries(
      properties.map((property) => [
        property,
        read.subject.statements[property]?.length
          ? { state: 'available', statements: read.subject.statements[property], related }
          : {
              state: gameDefinitions.types[read.subject.type]!.properties.includes(property)
                ? 'missing'
                : 'unsupported',
            },
      ]),
    ) as WorkReleaseCard['fields'],
  };
}
