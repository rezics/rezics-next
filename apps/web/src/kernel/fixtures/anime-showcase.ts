import type { KernelClient, SubjectRead } from '@rezics/client';
import { bundledRelease } from '@rezics/definitions/bundled';
import { releaseDigest } from '@rezics/definitions';
import synopsis from './anime-synopsis.json';
import variants from './anime-synopsis-choices.json';
import filmSynopsis from './anime-film-synopsis.json';

/** One invented production, shared by every routed showcase entry and locale. */
export const animeId = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
export const anime = { id: animeId(1), label: 'The Last Observatory' };
export const animeDirector = { id: animeId(10), label: 'Aoi Mizuhara' };
export const animeWriter = { id: animeId(11), label: 'Ren Asakura' };
export const animeComposer = { id: animeId(12), label: 'Mika Sen' };
export const animeStudio = { id: animeId(13), label: 'Studio Blue Hour' };
export const animeVoice = { id: animeId(14), label: 'Hana Mori' };
export const animeCoDirector = { id: animeId(15), label: 'Yui Kagawa' };
const dubbedVoice = { id: animeId(16), label: 'Mara Hart' };
const actor = { id: animeId(17), label: 'Kota Fujii' };
const driver = { id: animeId(18), label: 'The night bus driver' };
export const animeCharacter = { id: animeId(20), label: 'Nagi' };
export const animeFriend = { id: animeId(21), label: 'Toma' };
export const animeSpecial = { id: animeId(30), label: 'A Letter to the Morning Star' };
export const animeRealm = animeId(40);
export const animeContext = animeId(41);
export const animeSource = 'https://blue-hour.example/observatory/catalogue';
export const animeRelease = bundledRelease;
export const animeDigest = releaseDigest(animeRelease);
export const animeGlobal = '00000000-0000-8000-8000-000000000000';

type Subject = SubjectRead['subject'];
type Statement = Subject['statements'][string][number];
type Snak = Statement['qualifiers'][number];
type Summary = NonNullable<SubjectRead['summary']>;
type LabelledSummary = Summary & { label: NonNullable<Summary['label']> };
export type AnimeDocument = NonNullable<
  Awaited<ReturnType<ReturnType<KernelClient['documents']>['get']>>['data']
>['document'];

const snak = (property: string, content: unknown): Snak => ({
  property: { id: property, data_type: animeRelease.properties[property]!.datatype },
  value: { type: 'value', content },
});
let statementId = 10000;
export function animeStatement(property: string, content: unknown, qualifiers: Snak[] = []): Statement {
  return {
    id: animeId(statementId++),
    rank: 'normal',
    ...snak(property, content),
    qualifiers,
    references: [{ hash: 'observatory-production-register', parts: [snak('schema:url', animeSource)] }],
    rezics: { release: animeDigest, revision: 1 },
  };
}
const date = (value: string, precision = 11) => ({
  time: `+${value}T00:00:00Z`,
  precision,
  calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
});
const quantity = (value: number) => ({ amount: `+${value}`, unit: '1' });
const position = (value: string) => [snak('schema:position', value)];
const spoiler = (level: number) => snak('rezics:spoilerLevel', quantity(level));
function subject(id: string, type: string, label: string, rows: Statement[] = []): Subject {
  return {
    id,
    type,
    revision: 1,
    release: animeDigest,
    context: animeGlobal,
    resolution: {},
    relationCounts: {},
    labels: { en: label },
    descriptions: {},
    aliases: {},
    statements: Object.groupBy(rows, (row) => row.property.id) as Subject['statements'],
    sourceRecords: [],
  };
}
const productionCredits = () => [
  animeStatement('schema:director', animeDirector.id, position('1')),
  animeStatement('wdt:P58', animeWriter.id, position('1')),
  animeStatement('schema:musicBy', animeComposer.id),
  animeStatement('schema:productionCompany', animeStudio.id),
  animeStatement('wdt:P725', animeVoice.id, [
    ...position('1'),
    snak('wdt:P453', animeCharacter.id),
    snak('schema:inLanguage', 'ja'),
  ]),
];
const appearances = () => [
  animeStatement('schema:character', animeCharacter.id),
  animeStatement('schema:character', animeFriend.id, [spoiler(1)]),
];
const series = subject(anime.id, 'schema:TVSeries', anime.label, [
  ...productionCredits(),
  animeStatement('schema:director', animeCoDirector.id, position('2')),
  ...appearances(),
  animeStatement('schema:datePublished', date('2023-00-00', 9)),
  animeStatement('schema:startDate', date('2023-04-00', 10)),
  animeStatement('schema:endDate', date('2025-09-27')),
  animeStatement('schema:inLanguage', 'ja'),
  animeStatement('schema:numberOfEpisodes', quantity(28)),
  animeStatement('schema:genre', animeId(22)),
  animeStatement('schema:keywords', animeId(23)),
  animeStatement('schema:abstract', { language: 'en', document: animeId(90), digest: synopsis.digest }),
]);
series.labels = {
  en: anime.label,
  ja: '最後の天文台',
  'zh-Hant': '最後的天文台',
  'zh-Hans': '最后的天文台',
  ko: '마지막 천문대',
  de: 'Die letzte Sternwarte',
  fr: 'Le dernier observatoire',
  es: 'El último observatorio',
};
series.descriptions = {
  en: 'A quiet coming-of-age anime about a hilltop observatory, the people who keep it open, and a city learning to look up.',
  ja: '閉館が決まった丘の上の天文台。星を見上げる人々と、見習い観測員の季節を描く。',
};
series.aliases = { en: ['Last Light on the Hill', 'Observatory'], ja: ['天文台の最後の季節'] };
series.sourceRecords = [
  {
    name: 'Studio Blue Hour production register',
    url: animeSource,
    attribution: 'REZICS synthetic production catalogue',
    licence: { id: 'CC0-1.0' },
  },
];

const seasonSpecs = [
  ['Season One · The Hill of Small Lights', '1', '2023-04-00', 10, 22],
  ['Season Two · Letters Across the Sky', '2', '2025-07-05', 11, 6],
  ['Season Three · An Unwritten Sky', '3', null, null, null],
] as const;
export const animeSeasons = seasonSpecs.map(([title, order, published, precision, count], index) => {
  const item = subject(animeId(100 + index), 'schema:TVSeason', title, [
    // This assertion is the installed inverse reading projection, not a claim of Season write admission.
    animeStatement('schema:isPartOf', anime.id, position(order)),
    ...(published ? [animeStatement('schema:datePublished', date(published, precision))] : []),
    ...(count
      ? [animeStatement('schema:numberOfEpisodes', quantity(count)), ...productionCredits(), ...appearances()]
      : []),
    ...(index === 1 ? [animeStatement('wdt:P155', animeId(100))] : []),
  ]);
  item.descriptions =
    index === 2
      ? {}
      : {
          en:
            index === 0
              ? 'Nagi begins work at the observatory. The city below is changing, and every visitor brings a different reason to watch the night sky.'
              : 'A packet of undelivered letters sends Nagi and Toma beyond the hill, following a constellation of ordinary lives.',
        };
  return item;
});
const episodeTitles = [
  'The Key at the Foot of the Hill',
  'A Window Facing North',
  'The Visitor with Two Umbrellas',
  'Clouds over the Planetarium',
  'A Map of Familiar Streets',
  'The Night Bus Home',
  'The Music in the Dome',
  'A Star Nobody Named',
  'Two Cups on the Windowsill',
  'A Light beyond the Station',
  'When the City Sleeps',
  'The First Clear Evening',
  'A Telescope for Tomorrow',
  'The Quietest Room',
  'A Postcard without an Address',
  'The Long Way up the Hill',
  'The Keeper of the Keys',
  'The Winter Triangle',
  'An Empty Chair under the Stars',
  'Someone Is Still Watching',
  'Before the Doors Close',
  'All the Lights We Leave Behind',
  'A Letter from Another Summer',
  'The Constellation of Small Things',
  'Beyond the Last Train',
  'The Unfinished Star Chart',
  'A City Looking Up',
  'The Morning after the Meteor Shower',
];
export const animeEpisodes = episodeTitles.map((title, index) => {
  const season = index < 22 ? animeSeasons[0]! : animeSeasons[1]!;
  const order = index < 22 ? index + 1 : index - 21;
  const item = subject(animeId(200 + index), 'schema:Episode', title, [
    animeStatement('schema:isPartOf', season.id, position(String(order))),
    animeStatement('schema:episodeNumber', String(order)),
    ...(index === 20 ? [animeStatement('schema:datePublished', date('2023-08-26'))] : []),
    animeStatement('schema:duration', { amount: '+1440', unit: 'http://www.wikidata.org/entity/Q11574' }),
    animeStatement('schema:inLanguage', 'ja'),
    animeStatement('schema:director', animeDirector.id),
    ...(index === 0 ? appearances() : []),
  ]);
  item.descriptions = {
    en:
      index === 0
        ? 'On her first evening as an apprentice observer, Nagi finds a key left beneath a broken telescope. A stranger at the gate is waiting for the sky to clear.'
        : 'An evening at the observatory brings another encounter, another small question, and a new way of seeing the city below.',
  };
  return item;
});
const filmGivenNames = [
  'Elia',
  'Mara',
  'Soren',
  'Tess',
  'Niko',
  'Iona',
  'Kaito',
  'Amina',
  'Luz',
  'Ivo',
  'Mina',
  'Neri',
];
const filmFamilyNames = ['Bay', 'Reed', 'Sato', 'Fen', 'Vale', 'Ishii', 'Lin', 'Bello', 'Solis'];
const filmRoles = [
  'Station clerk',
  'Early passenger',
  'Harbor worker',
  'Bakery assistant',
  'Depot mechanic',
  'Coastal resident',
  'Dispatch voice',
  'Ferry crew',
  'Night shopper',
];
const filmPeople = filmFamilyNames.flatMap((family, group) =>
  filmGivenNames.map((given, index) => {
    const ordinal = group * filmGivenNames.length + index;
    return {
      person: subject(animeId(2000 + ordinal), 'schema:Person', `${given} ${family}`),
      role: subject(animeId(2200 + ordinal), 'wd:Q95074', `${filmRoles[group]} ${index + 1}`),
    };
  }),
);
export const filmCastSize = 3 + filmPeople.length;
export const filmStills = [
  'First stop on the seawall',
  'Lights across the harbor',
  'The morning star',
  'A letter left on the last seat',
  'Morning at the end of the route',
].map((title, index) => ({ id: animeId(75 + index), title }));
export const filmClips = Array.from({ length: 6 }, (_, index) => ({
  id: animeId(9800 + index),
  title: `External sample clip ${index + 1}`,
  href: `https://developer.mozilla.org/shared-assets/videos/flower.mp4#t=${index / 2},${index / 2 + 1}`,
}));

const special = subject(animeSpecial.id, 'schema:Movie', animeSpecial.label, [
  animeStatement('rezics:sideStoryOf', anime.id),
  animeStatement('schema:datePublished', date('2024-08-00', 10)),
  animeStatement('schema:duration', { amount: '+4560', unit: 'http://www.wikidata.org/entity/Q11574' }),
  ...['ja', 'en', 'ko', 'tl'].map((language) => animeStatement('schema:inLanguage', language)),
  animeStatement('schema:genre', animeId(22)),
  animeStatement('schema:copyrightNotice', 'Studio Blue Hour, 2024'),
  animeStatement('wdt:P7937', animeId(24)),
  animeStatement('schema:url', 'https://blue-hour.example/observatory/letter'),
  animeStatement('schema:abstract', { language: 'en', document: animeId(94), digest: filmSynopsis.digest }),
  ...productionCredits(),
  animeStatement('schema:director', animeCoDirector.id, position('2')),
  animeStatement('wdt:P161', actor.id, [...position('1'), snak('wdt:P453', driver.id), snak('wdt:P3831', animeId(25))]),
  animeStatement('wdt:P725', dubbedVoice.id, [
    ...position('2'),
    snak('wdt:P453', animeCharacter.id),
    snak('schema:inLanguage', 'en'),
    snak('wdt:P1932', 'M. Hart'),
  ]),
  ...filmPeople.map(({ person, role }, index) =>
    animeStatement('wdt:P725', person.id, [...position(String(index + 3)), snak('wdt:P453', role.id)]),
  ),
  animeStatement('schema:character', driver.id),
  animeStatement('schema:character', animeCharacter.id),
  ...filmStills.map(({ id, title }, index) =>
    animeStatement('rezics:galleryImage', id, [
      ...position(String(index + 1)),
      snak('rezics:galleryImagePurpose', 'screenshot'),
      snak('rezics:galleryCaption', { language: 'en', text: title }),
    ]),
  ),
  ...filmClips.map(({ id, title }, index) =>
    animeStatement('rezics:galleryVideo', id, [
      ...position(String(index + 1)),
      snak('rezics:galleryVideoPurpose', 'clip'),
      snak('rezics:galleryCaption', { language: 'en', text: title }),
      snak('rezics:galleryCredit', 'MDN video example · placeholder footage'),
    ]),
  ),
]);
special.descriptions = {
  en: 'During the observatory’s summer closure, the night bus driver finds an unstamped letter on the last seat and spends a single shift looking for its owner.',
};
special.aliases = { en: ['The Last Seat'] };
special.sourceRecords = [
  { name: 'Blue Hour film programme', url: 'https://blue-hour.example/observatory/letter', licence: { id: 'CC0-1.0' } },
];
const people = [
  subject(animeDirector.id, 'schema:Person', animeDirector.label),
  subject(animeCoDirector.id, 'schema:Person', animeCoDirector.label),
  subject(animeWriter.id, 'schema:Person', animeWriter.label),
  subject(animeComposer.id, 'schema:Person', animeComposer.label),
  subject(animeVoice.id, 'schema:Person', animeVoice.label),
  subject(dubbedVoice.id, 'schema:Person', dubbedVoice.label),
  subject(actor.id, 'schema:Person', actor.label),
  subject(animeStudio.id, 'schema:Organization', animeStudio.label),
];
const characters = [
  subject(animeCharacter.id, 'wd:Q95074', animeCharacter.label),
  subject(animeFriend.id, 'wd:Q95074', animeFriend.label),
  subject(driver.id, 'wd:Q95074', driver.label),
];
characters[0]!.descriptions = {
  en: 'An apprentice observer who knows every path up the hill and is learning to ask for help.',
};
characters[1]!.descriptions = { en: 'A letter carrier who takes the long way home.' };
const concepts = [
  subject(animeId(22), 'skos:Concept', 'Coming of age'),
  subject(animeId(23), 'skos:Concept', 'Astronomy'),
  subject(animeId(24), 'skos:Concept', 'Animated feature'),
  subject(animeId(25), 'skos:Concept', 'Live-action prologue'),
];
export const animeSubjects = [
  ...filmClips.map(({ id, title, href }) =>
    subject(id, 'rezics:VideoWork', title, [animeStatement('rezics:watchUrl', href)]),
  ),
  series,
  ...animeSeasons,
  ...animeEpisodes,
  special,
  ...people,
  ...filmPeople.flatMap(({ person, role }) => [person, role]),
  ...characters,
  ...concepts,
];
for (const item of animeSubjects)
  item.relationCounts = Object.fromEntries(
    Object.entries(item.statements)
      .filter(([property]) => animeRelease.properties[property]!.datatype === 'wikibase-item')
      .map(([property, rows]) => [property, rows.length]),
  );
export const animeSubjectMap = new Map(animeSubjects.map((item) => [item.id, item]));
export const isAnimeShowcase = (id: string | undefined): id is string => id !== undefined && animeSubjectMap.has(id);

export function animeSummary(id: string, locale = 'en'): LabelledSummary {
  const item = animeSubjectMap.get(id)!;
  const language = item.labels[locale] ? locale : 'en';
  const type = animeRelease.types[item.type]!;
  const creativeWork = item.type === 'schema:TVSeries' || type.bases.includes('schema:CreativeWork');
  const seasonIndex = animeSeasons.findIndex((season) => season.id === id);
  const isEpisode = item.type === 'schema:Episode';
  const media = animeId(id === animeSpecial.id ? 73 : isEpisode ? 74 : seasonIndex >= 0 ? 71 + seasonIndex : 70);
  const sparse = id === animeSeasons[2]!.id;
  return {
    id,
    type: item.type,
    types: [item.type, ...type.bases],
    creativeWork,
    label: { value: item.labels[language]!, language },
    cover:
      creativeWork && !sparse
        ? {
            media,
            width: 640,
            height: isEpisode ? 360 : 960,
            placeholder: { thumbhash: '', color: isEpisode ? '#233e50' : '#183545' },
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
                name: 'Authored Observatory artwork',
                url: 'https://github.com/rezics/rezics-next/tree/main/apps/web/.storybook/media',
              },
            },
          }
        : null,
  };
}
export function animeRelated(statements: readonly Statement[], locale: string): SubjectRead['related'] {
  return Object.fromEntries(
    statements.flatMap((statement) => {
      const parts = [statement, ...statement.qualifiers];
      return parts.flatMap((part) =>
        part.value.type === 'value' && typeof part.value.content === 'string' && animeSubjectMap.has(part.value.content)
          ? [
              [
                part.value.content,
                {
                  ...animeSummary(part.value.content, locale),
                  labels: animeSubjectMap.get(part.value.content)!.labels,
                },
              ],
            ]
          : [],
      );
    }),
  );
}

export const animeSynopsisChoices = variants.map(({ language, body, digest }, index) => {
  const id = animeId(91 + index);
  const statement = animeStatement('schema:abstract', { language, document: id, digest });
  statement.references = [
    { hash: `observatory-${language}-programme`, parts: [snak('schema:url', `${animeSource}/${language}/programme`)] },
  ];
  const document: AnimeDocument = {
    ...animeSynopsisDocument(),
    id,
    candidateId: statement.id,
    language,
    digest,
    body: body as NonNullable<AnimeDocument['body']>,
  };
  return { statement, document };
});

export function animeSubjectRead(id: string, locale = 'en', context = animeGlobal, withSynopses = false): SubjectRead {
  const item = animeSubjectMap.get(id)!;
  const statements: typeof item.statements =
    id === animeSpecial.id
      ? { ...item.statements, 'wdt:P725': item.statements['wdt:P725']!.slice(0, 12) }
      : { ...item.statements };
  if (withSynopses && id === anime.id)
    statements['schema:abstract'] = [
      ...item.statements['schema:abstract']!,
      ...animeSynopsisChoices.map(({ statement }) => statement),
    ];
  const related = animeRelated(Object.values(statements).flat(), locale);
  return { subject: { ...item, context, statements }, summary: animeSummary(id, locale), related, account: null };
}
export function animeSynopsisDocument(id = anime.id): AnimeDocument {
  const isFilm = id === animeSpecial.id;
  const authored = isFilm ? filmSynopsis : synopsis;
  const statement = (isFilm ? special : series).statements['schema:abstract']![0]!;
  return {
    id: animeId(isFilm ? 94 : 90),
    subjectId: id,
    candidateId: statement.id,
    revision: 1,
    origin: 'account',
    author: '01a17a3a-20f5-72aa-9f14-f4cc56678188',
    licence: 'CC0-1.0',
    language: 'en',
    digest: authored.digest,
    availability: 'available',
    body: authored.body as NonNullable<AnimeDocument['body']>,
  };
}
export function animePageSubjectRead(id: string, locale: string, context: string, withSynopses = false) {
  const read = animeSubjectRead(id, locale, context, withSynopses);
  if (id !== anime.id && id !== animeSpecial.id) return read;
  const document = animeSynopsisDocument(id);
  const documents: Record<string, AnimeDocument> = { [document.candidateId]: document };
  if (withSynopses && id === anime.id)
    for (const { document: choice } of animeSynopsisChoices) documents[choice.candidateId] = choice;
  return { ...read, documents };
}
