import { archiveCover } from '../../../../../fixtures/storybook/photos';
import { illustratedCover } from '../../../../../fixtures/storybook/artwork';
import type { SubjectRead } from '@rezics/client';
import type { CollectionMember } from '../../library/reads';
import definitions from '../recorded/definitions-release.json';
import { classicBooks, classicSummary, isClassicBookSubject } from './classic-books';

/** An invented catalogue, shared by list envelopes and the ordinary Subject destinations. */
export const reviewId = (value: number) => `0193c000-0000-7000-8000-${String(value).padStart(12, '0')}`;
export const reviewDate = '2026-11-14T00:00:00Z';
export const reviewCreators = [
  { id: reviewId(201), label: 'Nao Mizuno' },
  { id: reviewId(202), label: 'Leila Haddad' },
  { id: reviewId(203), label: 'Elian Vale' },
  { id: reviewId(204), label: 'Mara Chen' },
  { id: reviewId(205), label: 'Aki Morita' },
] as const;
export const reviewGenres = [
  { id: reviewId(301), label: 'Literary fantasy', labels: { 'zh-Hans': '奇幻文学', 'zh-Hant': '奇幻文學' } },
  { id: reviewId(302), label: 'Journeys and discovery', labels: { 'zh-Hans': '旅行与探索', 'zh-Hant': '旅行與探索' } },
  { id: reviewId(303), label: 'Life by the sea', labels: { 'zh-Hans': '海滨生活', 'zh-Hant': '海濱生活' } },
] as const;

type ReviewType =
  | 'schema:ComicSeries'
  | 'schema:Movie'
  | 'schema:TVSeries'
  | 'schema:SoftwareApplication'
  | 'rezics:AIModel'
  | 'rezics:AIModelFamily'
  | 'rezics:AIModelRelease'
  | 'rezics:VideoWork'
  | 'rezics:Benchmark'
  | 'schema:Book'
  | 'schema:VideoGame'
  | 'rezics:AnimeRelease'
  | 'schema:BookSeries'
  | 'bf:Instance';
type Facts = NonNullable<CollectionMember['facts']>;
type Reference = { id: string; label: string; labels?: Record<string, string> };
export type ReviewItem = {
  id: string;
  type: ReviewType;
  labels: Record<string, string>;
  description: string;
  descriptions?: Record<string, string>;
  creator?: Reference;
  translator?: Reference;
  publisher?: Reference;
  format?: { id: string; labels: Record<string, string> };
  creatorProperty?: 'schema:author' | 'schema:director' | 'wdt:P178';
  year?: number;
  words?: number;
  characters?: number;
  chapters?: number;
  keywords?: readonly (Reference & { scheme: Reference })[];
  exampleOfWork?: { id: string; labels: Record<string, string> };
  language?: string;
  genre?: (typeof reviewGenres)[number];
  art?: number;
  cover?: NonNullable<SubjectRead['summary']>['cover'];
  color: string;
};
const item = (
  number: number,
  title: string,
  description: string,
  options: Omit<ReviewItem, 'id' | 'labels' | 'description'>,
): ReviewItem => ({ id: reviewId(number), labels: { en: title }, description, ...options });

export const reviewBooks: ReviewItem[] = [
  item(
    1,
    'The Atlas of Quiet Harbours',
    'An apprentice cartographer follows the changing coastline of a city that remembers every departing ship.',
    {
      type: 'schema:Book',
      creator: reviewCreators[0],
      year: 2014,
      words: 128400,
      genre: reviewGenres[0],
      art: 101,
      color: '#193d47',
    },
  ),
  item(
    2,
    'A Garden for the Rain',
    'Letters between two sisters turn an abandoned railway garden into a record of a changing neighbourhood.',
    {
      type: 'schema:Book',
      creator: reviewCreators[1],
      year: 2018,
      words: 64200,
      genre: reviewGenres[2],
      cover: illustratedCover('garden'),
      color: '#304e39',
    },
  ),
  item(
    3,
    'Night Trains to the Inland Sea',
    'Seven passengers cross a sleeping country, each carrying a different account of the same summer.',
    {
      type: 'schema:Book',
      creator: reviewCreators[2],
      year: 2021,
      words: 96200,
      genre: reviewGenres[1],
      art: 103,
      color: '#292b50',
    },
  ),
  item(
    4,
    'The House of Small Repairs',
    'A patient novel about a repair shop, its regular visitors and the objects they cannot bring themselves to replace.',
    {
      type: 'schema:Book',
      creator: reviewCreators[3],
      year: 2016,
      words: 80100,
      genre: reviewGenres[0],
      cover: illustratedCover('lamp'),
      color: '#934d37',
    },
  ),
  item(
    5,
    'Islands Written in Blue',
    'A translator assembles a lost island dictionary from recipes, weather reports and the margins of borrowed books.',
    {
      type: 'schema:Book',
      creator: reviewCreators[0],
      year: 2024,
      words: 115600,
      genre: reviewGenres[2],
      art: 105,
      color: '#285b75',
    },
  ),
  item(
    6,
    'The Last Lighthouse Keeper',
    'A coastal journey told through the changing duties of a lighthouse keeper and the people who visit her.',
    {
      type: 'schema:Book',
      creator: reviewCreators[4],
      year: 2009,
      words: 53700,
      genre: reviewGenres[1],
      art: 106,
      color: '#414947',
    },
  ),
  item(
    7,
    'Letters from Beyond the Last Tide — A Chronicle of Names, Memory and Returning Home',
    'Three generations trace their family name through the letters left behind at a closing post office.',
    {
      type: 'schema:Book',
      creator: reviewCreators[1],
      year: 2025,
      words: 146000,
      genre: reviewGenres[0],
      art: 107,
      color: '#663f59',
    },
  ),
  item(8, 'A Map Still Unfolding', 'A traveller folds a map along each new road until the paper gives way.', {
    type: 'schema:Book',
    genre: reviewGenres[1],
    color: '#536761',
  }),
];
reviewBooks[0]!.labels.ja = '静かな港の地図帳';
reviewBooks[0]!.labels['zh-Hant'] = '寧靜港灣的地圖集';
reviewBooks[0]!.labels['zh-Hans'] = '宁静港湾的地图集';
reviewBooks[6]!.labels.ja = '最後の潮の向こうからの手紙 — 名前と記憶と帰郷の年代記';

export const classicCatalogueBooks: ReviewItem[] = classicBooks.map((work) => ({
  id: work.id,
  type: 'schema:Book',
  labels: work.title,
  description: work.descriptions.en ?? '',
  creator: { id: work.author.id, label: work.author.label.en ?? '' },
  year: work.year,
  color: '#584231',
}));

export const reviewMedia: ReviewItem[] = [
  item(
    11,
    'Tidebound: The Cartographer’s Journey',
    'A quiet exploration game about charting unfamiliar islands and finding a safe route through the tides.',
    { type: 'schema:VideoGame', year: 2022, genre: reviewGenres[1], cover: illustratedCover('wave'), color: '#243f64' },
  ),
  item(
    12,
    'The Orchard at Dusk',
    'A small cooperative game in which an old orchard changes with the stories its visitors tell.',
    { type: 'schema:VideoGame', year: 2020, genre: reviewGenres[0], art: 112, color: '#684a37' },
  ),
  item(
    13,
    'Lanterns over the Estuary',
    'An animated series following the night ferry crew through one extraordinary summer in a harbour town.',
    {
      type: 'rezics:AnimeRelease',
      creator: reviewCreators[4],
      creatorProperty: 'schema:director',
      year: 2023,
      genre: reviewGenres[2],
      cover: illustratedCover('fireworks'),
      color: '#52456d',
    },
  ),
  item(
    14,
    'When the Paper Boats Return',
    'A hand-drawn animated special about a letter that takes the long way home.',
    {
      type: 'rezics:AnimeRelease',
      creator: reviewCreators[1],
      creatorProperty: 'schema:director',
      year: 2019,
      genre: reviewGenres[1],
      art: 114,
      color: '#577056',
    },
  ),
];
export const reviewLiterary: ReviewItem[] = [
  item(21, 'The Quiet Harbour Library', 'A literary series of independent stories set along one changing coastline.', {
    type: 'schema:BookSeries',
    creator: reviewCreators[0],
    genre: reviewGenres[0],
    art: 101,
    color: '#193d47',
  }),
  item(
    22,
    'The Atlas of Quiet Harbours — Illustrated English Edition',
    'The illustrated English edition of The Atlas of Quiet Harbours; its edition year is distinct from the work.',
    { type: 'bf:Instance', creator: reviewCreators[0], year: 2020, genre: reviewGenres[0], art: 105, color: '#285b75' },
  ),
];
export const reviewItems = [...reviewBooks, ...reviewMedia, ...reviewLiterary];
export const reviewItemMap = new Map(reviewItems.map((entry) => [entry.id, entry]));

const firstArchiveId = 1000;
export const reviewArchiveSize = 240 - reviewBooks.length;
const archiveTitles = [
  'The Weather Ledger',
  '港口、犀牛與藏在觀測站裡的日記',
  'A History of the Harbour in the Years When the Eastern Breakwater Was Still Under Construction',
  'Les Carnets du large',
  '海峡をわたる風の記録',
  'The Mariner’s Almanac',
];

/** The paging scenario can reconstruct any result or destination without retaining previous windows. */
export function reviewArchiveBook(index: number): ReviewItem {
  const { art, cover, ...example } = reviewBooks[index % reviewBooks.length]!;
  return {
    ...example,
    cover: art || cover ? archiveCover(index) : null,
    id: reviewId(firstArchiveId + index),
    labels: { en: `${archiveTitles[index % archiveTitles.length]} — ${index + 1}` },
    description: index % 5 === 0 || example.year === undefined ? '' : example.description,
    year: 1900 + ((index * 13) % 126),
  };
}

export function reviewArchiveBookById(id: string) {
  const number = Number(id.slice(-12));
  const index = number - firstArchiveId;
  if (Number.isInteger(index) && index >= 0 && index < reviewArchiveSize && reviewId(number) === id)
    return reviewArchiveBook(index);
}

const coverThumbhashes: Record<number, string> = {
  '101': 'DrcBDQAH2Ih2SbdYqIqWaAeHg3A4',
  '103': 'EgcGDQIGWmSoCLrUWlRZ2QZkYEAG',
  '105': 'maYFFQIIp3aHGceoeIdY1wh2gWAX',
  '106': 'E/gFDQIH2Id4J9eIaHlmiAiHcXAn',
  '107': '1kcCBQAHeIZ2KYd4mIg5eAiFc8+I',
  '112': 'FDkCBQAHiIaGSJeIiIlHWAd6g/+H',
  '114': 'm9gFDQIIl3aHGceoeIdY1wh3gXAX',
};

export function reviewCover(entry: ReviewItem) {
  if (entry.cover !== undefined) return entry.cover;
  return entry.art === undefined
    ? null
    : {
        media: reviewId(entry.art),
        width: 640,
        height: 896,
        placeholder: { thumbhash: coverThumbhashes[entry.art]!, color: entry.color },
        variants: [
          { format: 'webp' as const, width: 320 },
          { format: 'webp' as const, width: 640 },
        ],
        focalPoint: null,
        credit: {
          rightsHolder: 'REZICS synthetic cover artwork',
          via: { name: 'Collection review artwork', url: 'https://rezics.com' },
          license: 'CC0-1.0',
          obligations: [] as string[],
        },
      };
}

export function reviewFacts(entry: ReviewItem): Facts {
  const facts: Facts = {};
  if (entry.creator)
    facts[entry.creatorProperty ?? 'schema:author'] = [
      { kind: 'item', id: entry.creator.id, labels: { en: entry.creator.label } },
    ];
  if (entry.year !== undefined) facts['schema:datePublished'] = [{ kind: 'time', year: entry.year }];
  if (entry.words !== undefined)
    facts['schema:wordCount'] = [{ kind: 'quantity', amount: String(entry.words), unit: '1' }];
  if (entry.characters !== undefined)
    facts['rezics:characterCount'] = [{ kind: 'quantity', amount: String(entry.characters), unit: '1' }];
  if (entry.chapters !== undefined)
    facts['rezics:chapterCount'] = [{ kind: 'quantity', amount: String(entry.chapters), unit: '1' }];
  if (entry.exampleOfWork)
    facts['schema:exampleOfWork'] = [{ kind: 'item', id: entry.exampleOfWork.id, labels: entry.exampleOfWork.labels }];
  if (entry.format) facts['wdt:P437'] = [{ kind: 'item', ...entry.format }];
  if (entry.language) facts['schema:inLanguage'] = [{ kind: 'code', value: entry.language }];
  for (const property of ['translator', 'publisher'] as const) {
    const party = entry[property];
    if (party)
      facts['schema:' + property] = [{ kind: 'item', id: party.id, labels: { en: party.label, ...party.labels } }];
  }
  if (entry.keywords)
    facts['schema:keywords'] = entry.keywords.map(({ id, label, labels }) => ({
      kind: 'item',
      id,
      labels: { en: label, ...labels },
    }));
  if (entry.genre)
    facts['schema:genre'] = [
      { kind: 'item', id: entry.genre.id, labels: { en: entry.genre.label, ...entry.genre.labels } },
    ];
  return facts;
}

export function reviewSummary(entry: ReviewItem, locale = 'en') {
  if (isClassicBookSubject(entry.id)) return classicSummary(entry.id, locale);
  const language = entry.labels[locale] ? locale : 'en';
  const description = entry.descriptions?.[locale];
  return {
    id: entry.id,
    type: entry.type,
    types: [entry.type, ...definitions.release.types[entry.type].bases],
    label: { value: entry.labels[language]!, language },
    ...(description && { description: { value: description, language: locale } }),
    creativeWork: true,
    cover: reviewCover(entry),
  };
}

/** Occurrence IDs are independent from Subject IDs, including repeated Subjects. */
export function reviewMember(
  entry: ReviewItem,
  occurrence: number,
  locale = 'en',
  note = entry.description,
): CollectionMember & { target: { family: 'subject'; id: string } } {
  return {
    target: { family: 'subject', id: entry.id },
    id: reviewId(occurrence),
    subjectId: entry.id,
    subject: reviewSummary(entry, locale),
    facts: reviewFacts(entry),
    addedAt: reviewDate,
    note,
  };
}
export function readingGroupMembers(locale: string) {
  const atlas = reviewBooks[0]!;
  return [
    reviewMember(
      atlas,
      711,
      locale,
      'Start with the map inside the front cover. Where would you catch the last ferry home? Trace the route from the clock tower to the boatyard. Bring your map to the screening so we can compare the two versions of the harbour.',
    ),
    reviewMember(
      reviewMedia[2]!,
      712,
      locale,
      'Watch the first episode before we meet. Follow the ferry lights as the tide turns.',
    ),
    reviewMember(
      atlas,
      713,
      locale,
      'Read the final chapter again after the screening. Which stop is missing from the map? Look at the passenger list on the final page. Who could have boarded after the ferry left the boatyard?',
    ),
    reviewMember(reviewBooks[2]!, 714, locale, 'For next week, follow the railway inland.'),
  ];
}

export const bookReviewMembers = (locale = 'en') =>
  reviewBooks.map((entry, index) => reviewMember(entry, 401 + index, locale));
export const mediaReviewMembers = (locale = 'en') => [
  reviewMember(
    reviewBooks[0]!,
    501,
    locale,
    'Start with the map inside the front cover. Keep a finger on the little red pier.',
  ),
  reviewMember(
    reviewMedia[0]!,
    502,
    locale,
    'Sail east at low tide. You can walk to that same pier before the water returns.',
  ),
  reviewMember(
    reviewMedia[2]!,
    503,
    locale,
    'Watch the first episode with the sound up. The ferry bell tells you when the tide changes.',
  ),
  reviewMember(
    reviewBooks[1]!,
    504,
    locale,
    'Take the railway inland for a night. Read the sisters’ letters in the order they were sent.',
  ),
  reviewMember(reviewMedia[1]!, 505, locale, 'Play this one with a friend. Compare the names you gave the trees.'),
  reviewMember(
    reviewMedia[3]!,
    506,
    locale,
    'A good place to pause. Stay through the closing credits for the view from the water.',
  ),
  reviewMember(reviewBooks[4]!, 507, locale, 'Find the island word for home. Leave a bookmark here.'),
  reviewMember(
    reviewBooks[0]!,
    508,
    locale,
    'Open the atlas again. This time, look for the name of the pier in the index.',
  ),
  reviewMember(reviewBooks[7]!, 509, locale, 'Trace the folds on the map. Which road disappears first?'),
  reviewMember(
    reviewBooks[2]!,
    510,
    locale,
    'Start this on the train. By the third passenger, you’ll recognize the station.',
  ),
  reviewMember(reviewBooks[3]!, 511, locale, 'Look for a little brass bell on the shop shelf.'),
  reviewMember(
    reviewBooks[5]!,
    512,
    locale,
    'Read the last entry in the log twice. The keeper writes down the wind, the names of three ships and the time the lamp went out. On the facing page a child has drawn the same ships with three little lines leading out to sea. Hold this page up to the map in the atlas. Look for the lighthouse on the far shore. Who left the lamp burning?',
  ),
  reviewMember(reviewMedia[0]!, 513, locale, 'Return to your saved game at night and steer toward the lighthouse.'),
  reviewMember(
    reviewMedia[2]!,
    514,
    locale,
    'Finish the series now. Look back across the deck when the last ferry leaves.',
  ),
  reviewMember(
    reviewBooks[6]!,
    515,
    locale,
    'Close with the letter to the keeper. Then go back to the word you marked in the dictionary.',
  ),
];

type Subject = SubjectRead['subject'];
type Statement = Subject['statements'][string][number];
function statement(property: string, content: unknown, index: number): Statement {
  return {
    id: reviewId(10000 + index),
    property: {
      id: property,
      data_type: definitions.release.properties[property as keyof typeof definitions.release.properties]!
        .datatype as Statement['property']['data_type'],
    },
    value: { type: 'value', content },
    rank: 'normal',
    qualifiers: [],
    references: [],
    rezics: { release: definitions.digest, revision: 1 },
  };
}
export function reviewSubjectRead(
  id: string,
  locale = 'en',
  entry = reviewItemMap.get(id),
  catalogue: readonly ReviewItem[] = [],
): SubjectRead | undefined {
  const creators = [
    ...reviewCreators,
    ...catalogue.flatMap((item) => item.creator ?? []),
    ...catalogue.flatMap((item) => item.translator ?? []),
  ];
  const tags = catalogue.flatMap((item) => item.keywords ?? []);
  const tag = tags.find((row) => row.id === id);
  const references = [
    ...creators.map((row) => ({ ...row, type: 'schema:Person' })),
    ...catalogue.flatMap((item) => (item.publisher ? [{ ...item.publisher, type: 'schema:Organization' }] : [])),
    ...catalogue.flatMap(({ format }) =>
      format ? [{ ...format, label: format.labels.en ?? '', type: 'skos:Concept' }] : [],
    ),
    ...[...reviewGenres, ...tags].map((row) => ({ ...row, type: 'skos:Concept' })),
    ...tags.map(({ scheme }) => ({ ...scheme, type: 'skos:ConceptScheme' })),
  ];
  const reference = references.find((row) => row.id === id);
  if (!entry && !reference) return;
  const type = entry?.type ?? reference!.type;
  const rows: Statement[] = [];
  if (tag) rows.push(statement('skos:inScheme', tag.scheme.id, rows.length));
  if (entry?.creator) rows.push(statement(entry.creatorProperty ?? 'schema:author', entry.creator.id, rows.length));
  if (entry?.year !== undefined)
    rows.push(
      statement(
        'schema:datePublished',
        {
          time: `+${entry.year}-00-00T00:00:00Z`,
          precision: 9,
          calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
        },
        rows.length,
      ),
    );
  if (entry?.words !== undefined)
    rows.push(statement('schema:wordCount', { amount: `+${entry.words}`, unit: '1' }, rows.length));
  if (entry?.characters !== undefined)
    rows.push(statement('rezics:characterCount', { amount: '+' + entry.characters, unit: '1' }, rows.length));
  if (entry?.chapters !== undefined)
    rows.push(statement('rezics:chapterCount', { amount: '+' + entry.chapters, unit: '1' }, rows.length));
  for (const keyword of entry?.keywords ?? []) rows.push(statement('schema:keywords', keyword.id, rows.length));
  if (entry?.exampleOfWork) rows.push(statement('schema:exampleOfWork', entry.exampleOfWork.id, rows.length));
  if (entry?.language) rows.push(statement('schema:inLanguage', entry.language, rows.length));
  if (entry?.translator) rows.push(statement('schema:translator', entry.translator.id, rows.length));
  if (entry?.publisher) rows.push(statement('schema:publisher', entry.publisher.id, rows.length));
  if (entry?.format) rows.push(statement('wdt:P437', entry.format.id, rows.length));
  if (entry?.genre) rows.push(statement('schema:genre', entry.genre.id, rows.length));
  const credit = reviewItems.find((item) => item.creator?.id === id);
  const description =
    entry?.description ??
    (credit && `${credit.creatorProperty === 'schema:director' ? 'Director' : 'Author'} of ${credit.labels.en}`);
  const genre = reviewGenres.find((item) => item.id === id);
  const labels: Record<string, string> = entry?.labels ?? {
    en: reference!.label,
    ...('labels' in reference! && reference.labels),
    ...genre?.labels,
    ...tag?.labels,
  };
  const language = labels[locale] ? locale : 'en';
  return {
    subject: {
      id,
      type,
      labels,
      descriptions: { ...(description && { en: description }), ...entry?.descriptions },
      aliases: {},
      revision: 1,
      release: definitions.digest,
      context: '00000000-0000-8000-8000-000000000000',
      resolution: {},
      relationCounts: {},
      sourceRecords: [],
      statements: Object.groupBy(rows, (row) => row.property.id) as Subject['statements'],
    },
    summary: entry
      ? reviewSummary(entry, locale)
      : {
          id,
          type,
          types: [type],
          label: { value: labels[language]!, language },
          creativeWork: false,
          cover: null,
        },
    account: null,
    related: Object.fromEntries([
      ...references.map((row) => [
        row.id,
        { labels: { en: row.label, ...('labels' in row && row.labels) }, type: row.type },
      ]),
      ...(entry?.exampleOfWork
        ? [[entry.exampleOfWork.id, { labels: entry.exampleOfWork.labels, type: 'schema:Book' }]]
        : []),
    ]),
  };
}
