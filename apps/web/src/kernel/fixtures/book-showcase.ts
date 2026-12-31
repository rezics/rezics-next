import { variantUrl } from '../../../../../fixtures/storybook/images';
import { illustratedCover } from '../../../../../fixtures/storybook/artwork';
import { chooseArtwork } from '@rezics/composition/display';
import { atlasLandscapeCover } from './atlas-about';
import { authorAvatar } from './profile-artwork';
import type { KernelClient, SubjectRead } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import { discoveryArtwork } from './manga-anime-discovery-artwork';
import synopsis from './book-synopsis.json';
import history from './book-history.json';
import { catalogueStressSubjects, harborBook } from './book-catalogue-stress';
import { atlasAuthorBiography, atlasAuthorBookCount, atlasRelatedBooks } from './book-overview-atlas';
import recordedDefinitions from '../recorded/definitions-release.json';

/** Invented bibliography shared by the real-page showcase and its transport. */
export const bookId = (n: number) => `0193b000-0000-7000-8000-${String(n).padStart(12, '0')}`;
export const book = { id: bookId(1), label: 'The Atlas of Borrowed Days' };
export const bookSeries = { id: bookId(2), label: 'The Tide Archive' };
export const bookAuthor = { id: bookId(3), label: 'Nao Mizuno' };
export const atlasBiographyDocumentId = bookId(92);
export const atlasHistoryDocumentId = bookId(93);
const atlasBiographyDigest = '942c8a3a16332ebd35b81d5455da3f235848b58a02c95f78460351304775d8cc';
export const bookCoauthor = { id: bookId(4), label: 'Elian Vale' };
export const bookIllustrator = { id: bookId(5), label: 'Leila Haddad' };
export const bookPublisher = { id: bookId(6), label: 'Lantern Quay Press' };
const illustratorRole = bookId(22);
const cartographyRole = bookId(35);
const letteringRole = bookId(36);
export const bookTranslator = { id: bookId(7), label: 'Mara Chen' };
export const bookRealm = bookId(8);
export const readingGroupNames = ['The Tide Archive reading group', 'Night Ferry Book Club', 'Harbour Translators', 'Mapmakers’ Circle'];
export const bookGroupTotal = 10_000;
export const numberedClub = (index: number) => ({
  id: index === 1 ? bookRealm : bookId(100_000 + index),
  title: readingGroupNames[index - 1] ?? 'Northlight Reading Club ' + String(index).padStart(5, '0'),
  address: index === 1 ? 'tide-archive' : 'northlight-' + String(index).padStart(5, '0'),
});
export function bookGroupIndex(id: string) {
  if (id === bookRealm) return 1;
  const index = Number(id.slice(-12)) - 100_000;
  return index > 1 && index <= bookGroupTotal && numberedClub(index).id === id ? index : 0;
}
export const bookContext = bookId(9);
export const bookSparse = { id: bookId(10), label: 'A Map Still Unfolding' };
export const bookShort = { id: bookId(12), label: 'The Night Crossing' };
export const bookShortSynopsis = 'An off-duty ferryman makes one last crossing to deliver an undeliverable letter.';
export const bookLong = {
  id: bookId(11),
  label:
    'The Atlas of Borrowed Days — Letters from the City Beyond the Last Tide, an Annotated Chronicle of Names, Memory and Returning Home',
};
export const bookCover = bookId(70);
export const bookSource = 'https://lantern-quay.example/books/atlas';

type Subject = SubjectRead['subject'];
type Statement = Subject['statements'][string][number];
type Snak = Statement['qualifiers'][number];
type Summary = NonNullable<SubjectRead['summary']>;
type LabelledSummary = Summary & { label: NonNullable<Summary['label']> };
export const bookShowcaseDefinitions = {
  digest: recordedDefinitions.digest,
  release: recordedDefinitions.release as Release,
};
const { digest, release } = bookShowcaseDefinitions;
export const bookStoryLabels = {
  author: release.properties['schema:author']?.labels.en,
  bookType: release.types['schema:Book']?.labels.en,
  position: release.properties['schema:position']?.labels.en,
  translator: release.properties['schema:translator']?.labels.en,
  publisher: release.properties['schema:publisher']?.labels.en,
};
let assertion = 10000;
const snak = (property: string, content: unknown): Snak => ({
  property: { id: property, data_type: release.properties[property]!.datatype },
  value: { type: 'value', content },
});
const reference = (url = bookSource) => ({ hash: 'book-bibliography', parts: [snak('schema:url', url)] });
export function bookStatement(property: string, content: unknown, qualifiers: Snak[] = []): Statement {
  return {
    id: bookId(assertion++),
    rank: 'normal',
    ...snak(property, content),
    qualifiers,
    references: [reference()],
    rezics: { release: digest, revision: 1 },
  };
}
const date = (value: string, precision = 11) => ({
  time: `+${value}T00:00:00Z`,
  precision,
  calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
});
const quantity = (amount: number) => ({ amount: `+${amount}`, unit: '1' });
const statements = (...rows: Statement[]): Subject['statements'] =>
  Object.groupBy(rows, (row) => row.property.id) as Subject['statements'];
const position = (value: number) => [snak('schema:position', String(value))];
const sources: Subject['sourceRecords'] = [
  {
    name: 'Lantern Quay bibliography',
    url: bookSource,
    attribution: 'Lantern Quay editorial collective',
    licence: { id: 'CC0-1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  },
  {
    name: 'Tide Archive bibliographic register',
    url: 'https://tide-archive.example/catalogue/atlas',
    attribution: 'Tide Archive librarians and volunteer bibliographers',
    licence: { id: 'CC-BY-4.0' },
  },
];
function subject(id: string, type: string, label: string, rows: Statement[] = []): Subject {
  return {
    id,
    type,
    revision: 1,
    release: digest,
    context: '00000000-0000-8000-8000-000000000000',
    resolution: {},
    relationCounts: {},
    labels: { en: label },
    descriptions: {},
    aliases: {},
    statements: statements(...rows),
    sourceRecords: [],
  };
}
const primary = subject(book.id, 'schema:Book', book.label, [
  bookStatement('schema:author', bookAuthor.id, position(1)),
  bookStatement('schema:author', bookCoauthor.id, position(2)),
  bookStatement('schema:contributor', bookIllustrator.id, [...position(1), snak('wdt:P3831', illustratorRole)]),
  bookStatement('schema:datePublished', date('2014-09-18')),
  bookStatement('schema:inLanguage', 'ja'),
  bookStatement('schema:wordCount', quantity(128400)),
  bookStatement('rezics:characterCount', quantity(642000)),
  bookStatement('rezics:chapterCount', quantity(15)),
  bookStatement('schema:genre', bookId(20)),
  bookStatement('schema:keywords', bookId(21)),
  bookStatement('wdt:P179', bookSeries.id, position(1)),
  bookStatement('schema:abstract', { language: 'en', document: bookId(90), digest: synopsis.digest }),
  bookStatement('rezics:bangumiRelatedTo', bookId(600)),
  ...atlasRelatedBooks.map(({ ordinal }) => bookStatement('rezics:bangumiRelatedTo', bookId(ordinal))),
]);
primary.labels = {
  en: book.label,
  ja: '借りた日々の地図帳',
  'zh-Hant': '借來時光的地圖集',
  'zh-Hans': '借来时光的地图集',
  ko: '빌린 날들의 지도책',
  de: 'Atlas der geliehenen Tage',
  fr: 'Atlas des jours empruntés',
  es: 'Atlas de los días prestados',
};
primary.descriptions = {
  en: 'An illustrated literary fantasy about a harbour city, forgotten days and finding a way home.',
  ja: '忘れられた日々を記す地図帳と、港町をめぐる物語。',
  'zh-Hans': '在一座港城，少女用地图找回被人遗忘的日子。',
  'zh-Hant': '在一座港城，少女用地圖找回被人遺忘的日子。',
};
primary.aliases = {
  en: ['Borrowed Days', 'The Cartographer’s Tide', 'Atlas, Volume One'],
  ja: ['借日地図', '港町の地図帳'],
  'zh-Hant': ['借日圖志'],
  fr: ['Les cartes de la marée'],
};
primary.sourceRecords = sources;
const catalogueEntry = (page: string) => ({
  hash: 'lantern-quay-' + page,
  parts: [
    snak('schema:name', { text: 'Lantern Quay Press · Autumn catalogue', language: 'en' }),
    snak('schema:url', bookSource),
    snak('schema:pagination', page),
  ],
});
primary.statements['schema:author']![0]!.references = [catalogueEntry('18')];
primary.statements['schema:datePublished']![0]!.references = [catalogueEntry('19')];
primary.statements['rezics:editorialNote'] = [
  bookStatement('rezics:editorialNote', {
    text: 'The first publication date refers to the Japanese hardback. The English translation followed in 2018.',
    language: 'en',
  }),
];
primary.statements['rezics:furtherReadingUrl'] = [
  bookStatement('rezics:furtherReadingUrl', 'https://tide-archive.example/essays/atlas', [
    snak('schema:name', { text: 'Mapping a city of borrowed time', language: 'en' }),
    snak('schema:inLanguage', 'en'),
  ]),
];
primary.statements['wdt:P973'] = [
  bookStatement('wdt:P973', bookSource, [snak('schema:name', { text: 'Publisher’s page', language: 'en' })]),
];
export const editionFormats = [
  {
    id: bookId(41),
    labels: {
      en: 'Hardcover',
      'zh-Hans': '精装',
      'zh-Hant': '精裝',
      ja: '上製本',
      ko: '양장본',
      de: 'Gebunden',
      fr: 'Relié',
      es: 'Tapa dura',
    },
  },
  {
    id: bookId(42),
    labels: {
      en: 'Paperback',
      'zh-Hans': '平装',
      'zh-Hant': '平裝',
      ja: '並製本',
      ko: '무선제본',
      de: 'Taschenbuch',
      fr: 'Broché',
      es: 'Tapa blanda',
    },
  },
  {
    id: bookId(43),
    labels: {
      en: 'E-book',
      'zh-Hans': '电子书',
      'zh-Hant': '電子書',
      ja: '電子書籍',
      ko: '전자책',
      de: 'E-Book',
      fr: 'Livre numérique',
      es: 'Libro electrónico',
    },
  },
];
export const editionSpecs = [
  ['First Japanese hardback', 'ja', '2014-09-18', 384, '9784991000003', bookId(41)],
  ['Japanese paperback', 'ja', '2016-04-12', 416, '9784991000010', bookId(42)],
  ['English translation · hardback', 'en', '2018-03-06', 352, '9784991000027', bookId(41)],
  ['English translation · paperback', 'en', '2019-05-21', 368, '9784991000034', bookId(42)],
  ['Traditional Chinese translation', 'zh-Hant', '2019-10-08', 392, '9784991000041', bookId(41)],
  ['Simplified Chinese translation', 'zh-Hans', '2020-06-16', 392, '9784991000058', bookId(42)],
  ['Korean translation', 'ko', '2020-11-03', 408, '9784991000065', bookId(42)],
  ['French translation', 'fr', '2021-02-11', 376, '9784991000072', bookId(42)],
  ['German translation', 'de', '2021-08-24', 400, '9784991000089', bookId(42)],
  ['Spanish translation', 'es', '2022-04-19', 360, '9784991000096', bookId(42)],
  ['Revised Japanese hardback', 'ja', '2023-09-18', 432, '9784991000102', bookId(41)],
  ['English digital edition', 'en', '2024-01-09', null, '9784991000119', bookId(43)],
  ['Japanese digital edition', 'ja', '2024-02-20', null, '9784991000126', bookId(43)],
  ['Illustrated anniversary edition', 'ja', '2024-09-18', 448, '9784991000133', bookId(41)],
  ['Revised English digital edition', 'en', '2025-05-13', null, '9784991000140', bookId(43)],
] as const;
export function editionPublisher(index: number) {
  return index === 4 || index === 5 ? { id: bookId(44), label: 'Tide Archive Press' } : bookPublisher;
}

export const bookEditions = editionSpecs.map(([name, language, published, pages, isbn, format], index) => {
  const publisher = editionPublisher(index);
  const edition = subject(bookId(100 + index), 'bf:Instance', `${book.label} — ${name}`, [
    bookStatement('schema:exampleOfWork', book.id),
    bookStatement('schema:publisher', publisher.id),
    bookStatement('wdt:P437', format),
    bookStatement('schema:datePublished', date(published)),
    bookStatement('schema:inLanguage', language),
    bookStatement('schema:isbn', isbn),
    ...(index === 2
      ? [bookStatement('rezics:characterCount', quantity(687300)), bookStatement('rezics:chapterCount', quantity(16))]
      : []),
    ...(pages ? [bookStatement('schema:numberOfPages', quantity(pages))] : []),
    ...(language === 'en'
      ? [bookStatement('schema:translator', bookTranslator.id, [snak('schema:inLanguage', language)])]
      : []),
  ]);
  edition.descriptions = {
    en: `${name}. ${pages ? `${pages} pages` : 'Reflowable digital publication'}. Published by ${publisher.label}.`,
  };
  edition.aliases = { en: [name] };
  edition.sourceRecords = sources;
  return edition;
});

/** In the reading example these three Japanese listings share the Work's title. */
export const atlasEditions = [
  { id: bookEditions[12]!.id, description: 'Web serial. The voyage begins with a blank map.' },
  { id: bookEditions[1]!.id, description: 'Bunko edition. A different opening and an extra chapter.' },
  { id: bookEditions[0]!.id, description: 'First printing. Hardcover only.' },
] as const;
const interludeTitles = [
  'The Clockmaker’s Window',
  'Postcards from Low Water',
  'A Letter in Two Languages',
  'The Orchard under the Station',
  'Night Ferry',
  'A Room for Returning',
  'The Salt Garden',
  'Margins in Blue Ink',
  'What the Diver Kept',
  'The Last Open Library',
  'A Stranger’s Birthday',
  'The Unfinished Bridge',
  'Maps for the Departing',
  'The City at Four in the Morning',
  'A Day to Give Back',
];
const bookPartSpecs = [
  ['Part I — Low Water', 'The harbour begins to give back the things its residents thought were lost.'],
  ['Part II — Names in the Margins', 'Letters and maps connect the people who remember the city differently.'],
  ['Part III — Returning Tide', 'The final interludes follow the city as it makes room for return.'],
] as const;
export const bookContents = interludeTitles.map((title, index) => {
  const partIndex = Math.floor(index / 5);
  const item = subject(bookId(200 + index), 'schema:Book', title, [
    bookStatement('wdt:P361', bookId(220 + partIndex), position((index % 5) + 1)),
    bookStatement('schema:author', index % 2 ? bookCoauthor.id : bookAuthor.id),
    bookStatement('schema:inLanguage', 'ja'),
  ]);
  item.descriptions = {
    en: `Interlude ${index + 1}, Part ${partIndex + 1} of the composite novel. Catalogue metadata only; no hosted chapter text is supplied.`,
  };
  item.sourceRecords = sources;
  return item;
});
const volumeTitles = ['The Orchard of Returning Ships', 'Letters from the Low-Water City', 'The Ferryman’s Almanac'];
export const seriesVolumes = [
  primary,
  ...volumeTitles.map((title, index) =>
    subject(bookId(300 + index), 'schema:Book', title, [
      bookStatement('wdt:P179', bookSeries.id, position(index + 2)),
      bookStatement('schema:author', bookAuthor.id),
      bookStatement('schema:datePublished', date(`${2016 + index * 2}-09-18`)),
      bookStatement('schema:inLanguage', 'ja'),
    ]),
  ),
];
const series = subject(bookSeries.id, 'schema:BookSeries', bookSeries.label, [
  bookStatement('schema:datePublished', date('2014-09-18')),
  bookStatement('schema:author', bookAuthor.id),
]);
series.labels = { ...series.labels, 'zh-Hant': '潮汐檔案', 'zh-Hans': '潮汐档案' };
series.descriptions = {
  en: 'Four novels follow the families of a harbour where the streets change with every tide.',
  'zh-Hant': '潮水一漲，港城的街道便換了位置。四部小說沿著海岸，記下幾個家族在這座城裡的聚散。',
  'zh-Hans': '潮水一涨，港城的街道便换了位置。四部小说沿着海岸，记下几个家族在这座城里的聚散。',
};
for (const [index, [traditional, simplified]] of [
  ['歸船的果園', '归船的果园'],
  ['退潮城來信', '退潮城来信'],
  ['渡船人的年曆', '渡船人的年历'],
].entries()) {
  const volume = seriesVolumes[index + 1]!;
  volume.labels = { ...volume.labels, 'zh-Hant': traditional!, 'zh-Hans': simplified! };
}
seriesVolumes[1]!.descriptions.en = 'Fruit trees bloom when a ship comes home.';
seriesVolumes[2]!.descriptions.en = 'A postman walks the seabed at low tide.';
seriesVolumes[3]!.descriptions.en = 'One crossing is missing from the log.';
const people = [
  subject(bookAuthor.id, 'schema:Person', bookAuthor.label, [
    bookStatement('schema:abstract', {
      language: 'en',
      document: atlasBiographyDocumentId,
      digest: atlasBiographyDigest,
    }),
  ]),
  subject(bookCoauthor.id, 'schema:Person', bookCoauthor.label),
  subject(bookIllustrator.id, 'schema:Person', bookIllustrator.label),
  subject(bookPublisher.id, 'schema:Organization', bookPublisher.label),
  subject(bookTranslator.id, 'schema:Person', bookTranslator.label),
  ...[
    'Ada Finch',
    'Tomás Reyes',
    'Hana Mori',
    'Noor Saleh',
    'Jules Marchand',
    'Sofia Lin',
    'Otto Weiss',
    'Mei Tan',
    'Emil Park',
    'Iris Bell',
  ].map((name, index) => subject(bookId(400 + index), 'schema:Person', name)),
];
people[0]!.labels.ja = '水野ナオ';
const characters = [
  'Sora, the apprentice cartographer',
  'The nameless ferryman',
  'Iona, keeper of letters',
  'Tariq, the retired translator',
  'The clockmaker',
  'Jun of the night market',
  'The observatory diver',
  'The river librarian',
  'Mina, the gardener',
  'The returning sailor',
  'Ari, the bridge builder',
  'The salt merchant',
  'The station musician',
  'The child with the red atlas',
  'The keeper of low water',
].map((name, index) => subject(bookId(500 + index), 'wd:Q95074', name));
for (const [index, character] of characters.entries()) {
  (primary.statements['schema:character'] ??= []).push(
    bookStatement('schema:character', character.id, position(index + 1)),
  );
}
for (const [index, person] of people.slice(5).entries()) {
  (primary.statements['schema:contributor'] ??= []).push(
    bookStatement('schema:contributor', person.id, [
      ...position(index + 2),
      ...(index < 2 ? [snak('wdt:P3831', cartographyRole)] : []),
      ...(index === 3 || index === 4 ? [snak('wdt:P3831', letteringRole)] : []),
      snak('wdt:P1932', person.labels.en === 'Tomás Reyes' ? 'T. Reyes' : person.labels.en!),
      ...(person.labels.en === 'Hana Mori' ? [snak('rezics:spoilerLevel', quantity(1))] : []),
    ]),
  );
}
export const sideStories = (
  [
    [
      'The Ferryman Before Dawn',
      'A passenger asks for a vanished pier. The ferryman has until dawn to find it.',
      '黎明前的摆渡人',
      '乘客要去的码头早已消失。',
      '黎明前的擺渡人',
      '乘客要去的碼頭早已消失。',
    ],
    [
      'An Atlas for Iona',
      'Lost friends give the streets their names. Iona finds the map inside a letter she wrote as a child.',
      '伊奥娜的地图集',
      '她忘记的人，都成了街名。',
      '伊奧娜的地圖集',
      '她忘記的人，都成了街名。',
    ],
    [
      'Lanterns at the Edge of the Map',
      'A lamplighter marks a missing road. Every evening he lights one more lamp.',
      '地图边缘的灯火',
      '每晚点亮一盏灯，找回一条路。',
      '地圖邊緣的燈火',
      '每晚點亮一盞燈，找回一條路。',
    ],
  ] as const
).map(([title, synopsis, simplifiedTitle, simplified, traditionalTitle, traditional], index) => {
  const story = subject(bookId(600 + index), 'schema:Book', title, [
    bookStatement('rezics:sideStoryOf', book.id),
    bookStatement('schema:author', bookAuthor.id),
  ]);
  story.labels = { en: title, 'zh-Hans': simplifiedTitle, 'zh-Hant': traditionalTitle };
  story.descriptions = { en: synopsis, 'zh-Hans': simplified, 'zh-Hant': traditional };
  return story;
});
const sparse = subject(bookSparse.id, 'schema:Book', bookSparse.label);
const short = subject(bookShort.id, 'schema:Book', bookShort.label, [bookStatement('schema:author', bookAuthor.id)]);
short.descriptions.en = bookShortSynopsis;
short.statements['wdt:P155'] = [bookStatement('wdt:P155', bookId(600))];
const long = structuredClone(primary);
long.id = bookLong.id;
// The long-title sample is an alternative presentation of the first novel.
delete long.statements['wdt:P179'];
long.statements['schema:contributor'] = long.statements['schema:contributor']!.slice(0, 3);
for (const row of Object.values(long.statements).flat()) row.id = bookId(assertion++);
long.statements['schema:abstract']![0]!.value = {
  type: 'value',
  content: { language: 'en', document: bookId(91), digest: synopsis.digest },
};
long.labels = Object.fromEntries(
  Object.entries(primary.labels).map(([locale, title]) => [
    locale,
    `${title} — ${locale === 'ja' ? '最後の潮の向こうにある街からの手紙、名前と記憶と帰郷についての長い年代記' : bookLong.label.split(' — ')[1]}`,
  ]),
);
long.aliases.en!.push(
  'An extraordinarily long alternate bibliographic title: an atlas of every day that was borrowed, misplaced, translated, remembered and returned to the people of the harbour',
);
const companionLetters = ['The Map Room', 'The Clock Tower', 'The Night Ferry'].map((name, index) =>
  subject(bookId(6851 + index), 'schema:Book', `Letters from the City Beyond the Last Tide — ${name}`),
);
long.statements['rezics:bangumiRelatedTo'] = companionLetters.map(({ id }) =>
  bookStatement('rezics:bangumiRelatedTo', id),
);
export const bookParts = bookPartSpecs.map(([title, description], index) => {
  const part = subject(bookId(220 + index), 'schema:Book', title, [
    bookStatement('wdt:P361', book.id, position(index + 1)),
    bookStatement('schema:author', bookAuthor.id),
    bookStatement('schema:inLanguage', 'ja'),
  ]);
  part.descriptions = {
    en: `${description} Synthetic catalogue grouping only; hosted chapter text is not supplied.`,
  };
  part.sourceRecords = sources;
  return part;
});
const atlasKeywords = [
  ['Cartography', '製圖', '制图', '地図作り'],
  ['Port cities', '港口城市', '港口城市', '港町'],
  ['Time', '時間', '时间', '時間'],
  ['Friendship', '友情', '友情', '友情'],
  ['Homecoming', '歸鄉', '归乡', '帰郷'],
  ['Lost letters', '失落的書信', '遗失的书信', '失われた手紙'],
] as const;
const extraTopics = atlasKeywords.map(([en, traditional, simplified, ja], index) => ({
  ...subject(bookId(24 + index), 'skos:Concept', en),
  labels: { en, 'zh-Hant': traditional, 'zh-Hans': simplified, ja },
}));
primary.statements['schema:keywords']!.push(...extraTopics.map(({ id }) => bookStatement('schema:keywords', id)));
const longTopics = ['Family histories', 'Lighthouses', 'Bookbinding', 'Sea voyages', 'Oral history'].map(
  (name, index) => subject(bookId(30 + index), 'skos:Concept', name),
);
long.statements['schema:keywords']!.push(
  ...[...extraTopics, ...longTopics].map(({ id }) => bookStatement('schema:keywords', id)),
);
primary.statements['wdt:P7937'] = [bookStatement('wdt:P7937', bookId(23))];
// The ranked result and the four ordered Works share the same Series record.
export const tideSeries = [
  subject(bookId(8700), series.type, 'Turn of the Tide'),
  subject(bookId(8701), series.type, 'The High Tide Detectives'),
  subject(bookId(8702), series.type, 'Field Notes at Low Tide'),
  subject(bookId(8703), series.type, 'The Tide Archive Mysteries'),
  series,
  subject(bookId(8705), series.type, 'The Tides of Aran'),
  subject(bookId(8706), series.type, 'Tide Tables of the Northern Isles'),
  subject(bookId(8707), series.type, 'A Rising Tide'),
  subject(bookId(8708), series.type, 'The Midnight Tide'),
];
export const bookSubjects: Subject[] = [
  primary,
  ...tideSeries,
  ...seriesVolumes.slice(1),
  ...bookEditions,
  ...editionFormats.map(({ id, labels }) => ({ ...subject(id, 'skos:Concept', labels.en), labels })),
  subject(bookId(44), 'schema:Organization', 'Tide Archive Press'),
  ...bookParts,
  ...bookContents,
  ...people,
  ...characters,
  ...sideStories,
  ...companionLetters,
  sparse,
  short,
  long,
  {
    ...subject(bookId(20), 'skos:Concept', 'Literary fantasy'),
    labels: { en: 'Literary fantasy', 'zh-Hant': '奇幻文學', 'zh-Hans': '奇幻文学', ja: '幻想文学' },
  },
  {
    ...subject(bookId(21), 'skos:Concept', 'Memory and belonging'),
    labels: { en: 'Memory and belonging', 'zh-Hant': '記憶與歸屬', 'zh-Hans': '记忆与归属', ja: '記憶と居場所' },
  },
  {
    ...subject(bookId(23), 'skos:Concept', 'Bunko novel'),
    labels: { en: 'Bunko novel', 'zh-Hant': '文庫小說', 'zh-Hans': '文库小说', ja: '文庫小説', ko: '문고 소설' },
  },
  ...extraTopics,
  ...longTopics,
  subject(illustratorRole, 'skos:Concept', 'Illustrator'),
  subject(cartographyRole, 'skos:Concept', 'Cartographer'),
  subject(letteringRole, 'skos:Concept', 'Lettering'),
  ...catalogueStressSubjects(digest),
];
atlasRelatedBooks.forEach((entry, index) => {
  const { ordinal, title } = entry;
  const work = subject(bookId(ordinal), 'schema:Book', title, [
    bookStatement('schema:author', people[5 + (index % 10)]!.id),
  ]);
  if ('description' in entry) work.descriptions.en = entry.description;
  if (ordinal === 6802) {
    work.labels = { en: title, 'zh-Hans': '铜果园', 'zh-Hant': '銅果園' };
    work.descriptions['zh-Hans'] = '铁匠种出了一树铜铃。';
    work.descriptions['zh-Hant'] = '鐵匠種出了一樹銅鈴。';
  }
  if (ordinal === 6801) {
    work.labels = { en: title, 'zh-Hans': '雨绘之城', 'zh-Hant': '雨繪之城' };
    work.descriptions = {
      en: 'Rain reveals a second city at dusk.',
      'zh-Hans': '暮雨里，另一座城浮现了。',
      'zh-Hant': '暮雨裡，另一座城浮現了。',
    };
  }
  bookSubjects.push(work);
});
const authoredBooks = bookSubjects.filter(
  (book) =>
    book.type === 'schema:Book' &&
    book.statements['schema:author']?.some(
      (credit) => credit.value.type === 'value' && credit.value.content === bookAuthor.id,
    ),
);
for (let index = authoredBooks.length; index < atlasAuthorBookCount; index += 1) {
  bookSubjects.push(
    subject(bookId(7000 + index), 'schema:Book', `River notebooks · Volume ${index - authoredBooks.length + 1}`, [
      bookStatement('schema:author', bookAuthor.id),
    ]),
  );
}
bookSubjects.push(
  subject(bookId(94), 'schema:Place', 'Lantern Harbour'),
  subject(bookId(95), 'skos:Concept', 'North Pier Illustration Prize'),
  subject(harborBook.id, 'schema:Book', harborBook.label),
);
primary.statements['wdt:P840'] = [bookStatement('wdt:P840', bookId(94))];
primary.statements['wdt:P166'] = [bookStatement('wdt:P166', bookId(95), [snak('wdt:P585', date('2015-01-01', 9))])];
primary.statements['rezics:history'] = [
  bookStatement('rezics:history', { language: 'en', document: atlasHistoryDocumentId, digest: history.digest }),
];
// Two editions of one sequel and a separate hardcover of the other.
export const orchardEditions = [
  subject(bookId(9301), 'bf:Instance', 'The Orchard of Returning Ships — English paperback', [
    bookStatement('schema:exampleOfWork', seriesVolumes[1]!.id),
    bookStatement('schema:inLanguage', 'en'),
    bookStatement('wdt:P437', bookId(42)),
  ]),
  subject(bookId(9302), 'bf:Instance', 'Le verger des navires de retour', [
    bookStatement('schema:exampleOfWork', seriesVolumes[1]!.id),
    bookStatement('schema:inLanguage', 'fr'),
    bookStatement('wdt:P437', bookId(43)),
  ]),
];
bookSubjects.push(
  ...orchardEditions,
  subject(bookId(9303), 'bf:Instance', 'The Ferryman’s Almanac — Hardcover', [
    bookStatement('schema:exampleOfWork', seriesVolumes[3]!.id),
    bookStatement('schema:inLanguage', 'en'),
    bookStatement('wdt:P437', bookId(41)),
  ]),
);
export const bookSubjectMap = new Map(bookSubjects.map((item) => [item.id, item]));
/** Keep Book page property and qualifier names available through the page's existing related-label fallback. */
const bookPropertyRelated: SubjectRead['related'] = (() => {
  const entries = new Map<string, SubjectRead['related'][string]>();
  const include = (property: string) => {
    const labels = release.properties[property]?.labels;
    if (labels) entries.set(property, { labels });
  };
  for (const item of bookSubjects) {
    for (const statement of Object.values(item.statements).flat()) {
      include(statement.property.id);
      statement.qualifiers.forEach(({ property }) => include(property.id));
      statement.references.flatMap(({ parts }) => parts).forEach(({ property }) => include(property.id));
    }
  }
  return Object.fromEntries(entries);
})();
for (const item of bookSubjects) {
  item.relationCounts = Object.fromEntries(
    Object.entries(item.statements)
      .filter(([property]) => release.properties[property]!.datatype === 'wikibase-item')
      .map(([property, rows]) => [property, rows.length]),
  );
}
export const isBookShowcase = (id: string | undefined) => id !== undefined && bookSubjectMap.has(id);
// The illustrations carry printed titles. A shared type or author conveys no artwork.
const printedCovers = new Map([
  [bookLong.id, bookCover],
  [bookSeries.id, bookId(72)],
  ...bookEditions.flatMap(({ id }, index) => (editionSpecs[index]?.[1] === 'en' ? [[id, bookId(71)] as const] : [])),
]);
const storyArtwork = new Map<string, Summary['cover']>([
  [bookEditions[0]!.id, illustratedCover('moon')],
  [bookEditions[1]!.id, illustratedCover('bridge')],
  [bookEditions[4]!.id, illustratedCover('bay')],
  [bookEditions[5]!.id, illustratedCover('garden')],
  [bookEditions[6]!.id, illustratedCover('storm')],
  [bookEditions[7]!.id, illustratedCover('mountains')],
  [bookEditions[8]!.id, illustratedCover('bells')],
  [bookEditions[9]!.id, illustratedCover('wave')],
  [bookEditions[10]!.id, illustratedCover('snow')],
  [bookEditions[12]!.id, illustratedCover('fireworks')],
  [bookEditions[13]!.id, illustratedCover('coast')],
  [bookShort.id, illustratedCover('island')],
  [bookId(600), illustratedCover('bay')],
  [bookId(601), discoveryArtwork('0193c100-0001-7000-8000-000000000010', '#e7af36')],
  [bookId(602), discoveryArtwork('0193c100-0005-7000-8000-000000000005', '#832922')],
  [bookId(6801), discoveryArtwork('0193c100-0001-7000-8000-000000000005', '#944032')],
  [bookId(6802), discoveryArtwork('0193c100-0005-7000-8000-000000000006', '#526536')],
  [bookId(6803), discoveryArtwork('0193c100-0005-7000-8000-000000000008', '#674525')],
  [bookId(6804), discoveryArtwork('0193c100-0005-7000-8000-000000000007', '#916691')],
  [bookId(6807), discoveryArtwork('0193c100-0005-7000-8000-000000000002', '#233558')],
  [bookId(6808), discoveryArtwork('0193c100-0005-7000-8000-000000000003', '#c17a53')],
  [bookId(300), discoveryArtwork('0193c100-0001-7000-8000-000000000003', '#29485f')],
  [bookId(301), discoveryArtwork('0193c100-0001-7000-8000-000000000001', '#c3503c')],
  [bookId(302), discoveryArtwork('0193c100-0001-7000-8000-000000000008', '#34473f')],
]);
function printedArtwork(media: string): NonNullable<Summary['cover']> {
  return {
    media,
    width: 640,
    height: 960,
    placeholder: { thumbhash: '3OcRJYB4d3h/iIeHeEh3eIhw+j3A', color: '#213c47' },
    variants: [
      { format: 'webp', width: 320 },
      { format: 'webp', width: 640 },
    ],
    focalPoint: null,
    credit: {
      rightsHolder: 'REZICS story illustration',
      license: 'CC0-1.0',
      obligations: [],
      via: {
        name: 'Book showcase cover artwork',
        url: variantUrl(media, 640),
      },
    },
  };
}

const coverStatement = (media: string, frame: string) =>
  bookStatement('schema:image', media, [snak('rezics:imageRole', 'cover'), snak('rezics:imageAspectRatio', frame)]);
const portrait = coverStatement(bookCover, '2:3');
const landscape = coverStatement(atlasLandscapeCover.media, '16:9');
primary.statements['schema:image'] = [portrait, landscape];
export const atlasCovers = [
  { role: 'cover' as const, cover: { ...printedArtwork(bookCover), statement: portrait.id, aspectRatio: 2 / 3 } },
  { role: 'cover' as const, cover: { ...atlasLandscapeCover, statement: landscape.id } },
];

export function bookSummary(id: string, locale = 'en', ratio = 5 / 7): LabelledSummary {
  const item = bookSubjectMap.get(id)!;
  const language = item.labels[locale] ? locale : 'en';
  const descriptionLanguage = item.descriptions[locale] ? locale : 'en';
  const description = item.descriptions[descriptionLanguage];
  const media = printedCovers.get(id);
  const creativeWork = [
    'schema:Book',
    'schema:BookSeries',
    'bf:Instance',
    'schema:ComicSeries',
    'schema:PublicationVolume',
  ].includes(item.type);
  return {
    id,
    type: item.type,
    types: [item.type, ...(release.types[item.type]?.bases ?? [])],
    label: { value: item.labels[language]!, language },
    ...(description ? { description: { value: description, language: descriptionLanguage } } : {}),
    creativeWork,
    cover:
      (id === bookAuthor.id ? authorAvatar : null) ??
      storyArtwork.get(id) ??
      (id === book.id ? chooseArtwork(atlasCovers, 'cover', ratio)?.cover : null) ??
      (media ? printedArtwork(media) : null),
  };
}
export const ferryman = { id: sideStories[0]!.id, label: sideStories[0]!.labels.en! };
export const ferryImage = {
  alt: 'A paper lantern drifting above a boat at night',
  image: {
    id: '0193c100-0001-7000-8000-000000000001',
    containerId: bookId(2132),
    digest: '283d634884cebb004d2ac2365fc30d020a11e9f04e6ba1b894bb8f9863398dcb',
    width: 320,
    height: 480,
    variants: [{ format: 'webp' as const, width: 320, height: 480 }],
    placeholder: null,
    focalPoint: null,
    credit: null,
  },
};

export const ferrymanIntroduction = { postId: bookId(2122), revisionId: bookId(2143) };
sideStories[0]!.statements['rezics:aboutPost'] = [
  bookStatement('rezics:aboutPost', {
    language: 'en',
    text: `/posts/${ferrymanIntroduction.postId}/revisions/${ferrymanIntroduction.revisionId}`,
  }),
];
export const atlasEditorial = { postId: bookId(2150), revisionId: bookId(2151) };
export const atlasIntroduction = { postId: bookId(2120), revisionId: bookId(2140) };
export const atlasIntroductionChinese = { postId: bookId(2121), revisionId: bookId(2142) };
export function atlasIntroductionFor(locale: string) {
  return locale.startsWith('zh') ? atlasIntroductionChinese : atlasIntroduction;
}
primary.statements['rezics:aboutPost'] = ['en', 'zh-Hans'].map((language) => {
  const { postId, revisionId } = atlasIntroductionFor(language);
  return bookStatement('rezics:aboutPost', {
    language,
    text: `/posts/${postId}/revisions/${revisionId}`,
  });
});

export function bookSubjectRead(
  id: string,
  locale = 'en',
  context = '00000000-0000-8000-8000-000000000000',
): SubjectRead {
  const item = bookSubjectMap.get(id)!;
  const related = Object.fromEntries(
    Object.values(item.statements)
      .flat()
      .flatMap((row) => [row, ...row.qualifiers])
      .flatMap((row) =>
        row.value.type === 'value' && typeof row.value.content === 'string' && bookSubjectMap.has(row.value.content)
          ? [
              [
                row.value.content,
                { ...bookSummary(row.value.content, locale), labels: bookSubjectMap.get(row.value.content)!.labels },
              ],
            ]
          : [],
      ),
  );
  return {
    subject: { ...item, context },
    summary: bookSummary(id, locale),
    related: { ...related, ...bookPropertyRelated },
    account: null,
  };
}

type AuthoredDocument = NonNullable<
  Awaited<ReturnType<ReturnType<KernelClient['documents']>['get']>>['data']
>['document'];
export function atlasBiographyDocument(): AuthoredDocument {
  const candidate = people[0]!.statements['schema:abstract']![0]!;
  return {
    id: atlasBiographyDocumentId,
    subjectId: bookAuthor.id,
    candidateId: candidate.id,
    revision: 1,
    origin: 'account',
    author: bookAuthor.id,
    licence: 'CC0-1.0',
    language: 'en',
    digest: atlasBiographyDigest,
    availability: 'available',
    body: atlasAuthorBiography as NonNullable<AuthoredDocument['body']>,
  };
}

export function bookSynopsisDocument(id: string): AuthoredDocument {
  const candidate = bookSubjectMap.get(id)!.statements['schema:abstract']![0]!;
  return {
    id: bookId(id === bookLong.id ? 91 : 90),
    subjectId: id,
    candidateId: candidate.id,
    revision: 1,
    origin: 'account',
    author: '01a17a3a-20f5-72aa-9f14-f4cc56678188',
    licence: 'CC0-1.0',
    language: 'en',
    digest: synopsis.digest,
    availability: 'available',
    body: synopsis.body as NonNullable<AuthoredDocument['body']>,
  };
}

export function atlasHistoryDocument(): AuthoredDocument {
  return {
    ...bookSynopsisDocument(book.id),
    id: atlasHistoryDocumentId,
    candidateId: primary.statements['rezics:history']![0]!.id,
    digest: history.digest,
    body: history.body as NonNullable<AuthoredDocument['body']>,
  };
}

/** Page reads embed the separately disclosed native documents, keyed by their exact statements. */
export function bookPageSubjectRead(id: string, locale: string, context: string, details = false) {
  const pageRead = bookSubjectRead(id, locale, context);
  if (!pageRead.subject.statements['schema:abstract']?.length) return pageRead;
  const documents = [bookSynopsisDocument(id)];
  if (details && id === book.id) documents.push(atlasHistoryDocument());
  return { ...pageRead, documents: Object.fromEntries(documents.map((doc) => [doc.candidateId, doc])) };
}
