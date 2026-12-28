import { catalogueStressVolumeSubject, mangaCatalogueStress } from '../fixtures/book-catalogue-stress';
import { discoveryArtwork } from '../fixtures/manga-anime-discovery-artwork';
import { catalogueExamples, catalogueSummary } from './catalogue-showcase';

// Reuse the published catalogue fixture so each volume opens its own twelve chapters.
// Only these stories enrich its otherwise sparse Subject records with art and credits.
export type ArcInterruption = 'invalid' | 'withheld' | 'unavailable';
type Interruption = ArcInterruption | 'chapters' | 'adaptation';
let visit: { interruption: Interruption | undefined; interrupted: boolean } | undefined;
export function prepareNarrativeShowcase(interruption?: Interruption) {
  const current = { interruption, interrupted: false };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}
const {
  id,
  item,
  fact,
  snak,
  date,
  synopsis,
  routes: catalogueRoutes,
} = catalogueExamples('0193ee01', 'Lantern Press', 'https://lantern-press.example/after-the-last-tram');
const position = (number: number) => snak('schema:position', String(number));
const publication = () => [
  fact('schema:author', id(21)),
  fact('schema:illustrator', id(22)),
  fact('schema:publisher', id(23)),
  fact('schema:inLanguage', 'ja'),
  fact('schema:genre', id(24)),
];
// The extra was published in the serial only. The two collected chapters keep the same Subjects.
const chapters = [
  item(401, 'schema:Chapter', 'The Blue Dots'),
  item(402, 'schema:Chapter', 'A Ticket for Kiri'),
  item(403, 'schema:Chapter', 'Extra · A Night at the Depot'),
];
const season = item(404, 'schema:TVSeason', 'After the Last Tram · Season 1');
const laterChapters = Array.from({ length: 23 }, (_, i) => item(405 + i, 'schema:Chapter', 'Station ' + (i + 3)));
const collected = () =>
  chapters.slice(0, 2).map((chapter, index) => fact('rezics:chapter', chapter.id, [position(index + 1)]));
const series = {
  ...item(1, mangaCatalogueStress.type, mangaCatalogueStress.label, [
    ...publication(),
    date('2021-08-19'),
    fact('rezics:crossMediaCounterpart', season.id),
    ...collected(),
    fact('rezics:chapter', chapters[2]!.id, [snak('schema:position', '2.5')]),
    ...laterChapters.map((chapter, index) => fact('rezics:chapter', chapter.id, [position(index + 3)])),
    fact('wdt:P2635', {
      amount: `+${mangaCatalogueStress.volumeCount * mangaCatalogueStress.chaptersPerVolume}`,
      unit: 'http://www.wikidata.org/entity/Q1980247',
    }),
    fact('schema:keywords', id(25)),
    fact('schema:keywords', id(26)),
    synopsis(
      81,
      'When the last tram leaves town, the route on the station map changes. A new line of blue dots climbs into the mountains and ends at an observatory that closed fifty years ago.\n\nNao boards with a roll of film she found in her grandfather’s desk. Each stop brings one of the photographs into focus. By sunrise she has to choose which of the people in them to bring home.',
    ),
  ]),
  id: mangaCatalogueStress.id,
};
const sparse = item(2, 'schema:ComicSeries', 'Moth Season');
const arc = item(3, 'wd:Q2620972', 'The Observatory Line', [
  fact('rezics:arcPart', chapters[0]!.id, [position(1)]),
  fact('schema:genre', id(24)),
  synopsis(
    82,
    'Nao and Kiri follow a railway that only appears after midnight. The people at each stop have been waiting for a message from the observatory.',
  ),
]);
const volumes = Array.from({ length: mangaCatalogueStress.volumeCount }, (_, index) => {
  const number = index + 1;
  const { id: volume, label } = catalogueStressVolumeSubject(mangaCatalogueStress, number);
  const inArc = index < 4;
  return {
    ...item(10 + index, mangaCatalogueStress.volumeType, label, [
      ...publication(),
      date(`${2021 + Math.floor(index / 2)}-${index % 2 ? '12' : '08'}-19`),
      fact('wdt:P179', series.id, [position(number)]),
      ...(index === 0 ? collected() : []),
      ...(index === 1
        ? laterChapters.slice(10, 22).map((chapter, i) => fact('rezics:chapter', chapter.id, [position(i + 1)]))
        : []),
      ...(index === 0
        ? [
            synopsis(
              83,
              'A photograph of a blue tram leads Nao to a deserted station. The timetable shows a single departure, one minute after midnight.',
            ),
          ]
        : []),
      ...(inArc
        ? [
            fact('rezics:storyArc', arc.id, [
              snak('rezics:firstPart', String(index * mangaCatalogueStress.chaptersPerVolume + 1)),
              snak('rezics:lastPart', String(number * mangaCatalogueStress.chaptersPerVolume)),
            ]),
            fact('schema:character', id(27), [position(1), snak('wdt:P518', arc.id)]),
            fact('schema:character', id(28), [position(2), snak('wdt:P518', arc.id)]),
          ]
        : []),
    ]),
    id: volume,
  };
});
// Evidence belongs to the exact episode. A reference, a concealed use and an uncited
// adaptation exercise the same native page without becoming source suggestions.
const feature = (number: number, role = 'adaptation') =>
  fact('rezics:featuresWork', laterChapters[number - 3]!.id, [
    snak('rezics:workUse', role),
    snak('rezics:chapterLocator', String(number)),
  ]);
const episodes = Array.from({ length: 21 }, (_, index) => {
  const number = index + 1;
  return item(500 + number, 'schema:Episode', 'Platform ' + number, [
    fact('schema:isPartOf', season.id, [position(number)]),
    fact('schema:episodeNumber', String(number)),
    ...(number === 12
      ? [
          feature(13),
          feature(10),
          feature(14, 'reference'),
          { ...feature(15), references: [] },
          fact('rezics:featuresWork', laterChapters[13]!.id, [
            snak('rezics:workUse', 'adaptation'),
            snak('rezics:chapterLocator', '16'),
            snak('rezics:spoilerLevel', { amount: '+2', unit: '1' }),
          ]),
        ]
      : number === 21
        ? [feature(25)]
        : []),
  ]);
});
const bilingual = item(600, 'schema:PublicationVolume', 'Lantern Press · Bilingual edition', [
  fact('schema:inLanguage', 'en'),
  fact('schema:inLanguage', 'ja'),
  fact('rezics:chapter', laterChapters[10]!.id, [position(7)]),
  fact('rezics:chapter', laterChapters[11]!.id, [position(8)]),
]);
export const mangaSubjects = { series, sparse, volume: volumes[0]!, arc };
const artwork = new Map([
  [series.id, 6],
  [arc.id, 5],
  ...volumes.map((volume, index) => [volume.id, [5, 1, 8, 10, 3, 9, 2, 7][index]!] as const),
]);
const items = [
  series,
  sparse,
  arc,
  ...volumes,
  ...chapters,
  ...laterChapters,
  season,
  ...episodes,
  bilingual,
  item(21, 'schema:Person', 'Rei Miyata'),
  item(22, 'schema:Person', 'Noa Hara'),
  item(23, 'schema:Organization', 'Lantern Press'),
  item(24, 'skos:Concept', 'Fantasy'),
  item(25, 'skos:Concept', 'Night trains'),
  item(26, 'skos:Concept', 'Time travel'),
  item(27, 'wd:Q95074', 'Nao'),
  item(28, 'wd:Q95074', 'Kiri'),
];
export const narrativeSubjects = items;
export const mangaSubjectIds = new Set(items.map((item) => item.id));
export const routes = catalogueRoutes({
  active: () => !!visit,
  items,
  // Recovery visits split the same disclosed works across two pages and interrupt only the first continuation.
  listing: (subject, query) => {
    if (
      visit?.interruption === 'adaptation' &&
      subject === episodes[11] &&
      query.get('property') === 'rezics:featuresWork' &&
      !visit.interrupted
    ) {
      visit.interrupted = true;
      return { status: 503 };
    }
    if (visit?.interruption === 'chapters') {
      if (
        subject === series &&
        query.get('property') === 'rezics:chapter' &&
        query.has('cursor') &&
        !visit.interrupted
      ) {
        visit.interrupted = true;
        return { status: 503 };
      }
      return;
    }
    if (!visit?.interruption || subject !== arc || query.get('property') !== 'rezics:storyArc') return;
    if (query.has('cursor') && !visit.interrupted) {
      visit.interrupted = true;
      return { status: visit.interruption === 'invalid' ? 400 : visit.interruption === 'withheld' ? 404 : 503 };
    }
    return { limit: 2 };
  },
  cover: (subject) => {
    const number = artwork.get(subject.id);
    return number ? discoveryArtwork(`0193c100-0001-7000-8000-${String(number).padStart(12, '0')}`, '#214053') : null;
  },
  conversation: (subject, kind) =>
    subject !== series
      ? undefined
      : kind === 'review'
        ? {
            title: 'Look at the station clocks',
            body: 'I read the first volume twice. The second time I watched the clocks in the corners of the panels and figured out what the conductor was trying to tell Nao.',
          }
        : {
            title: 'Which stops are on the foldout map?',
            body: 'My edition has a map of the first three lines. Did any of the later volumes include a new one?',
          },
});

// The ordinary sample catalogue pages from the beginning. Chapter returns also request the
// rows before the selected placement in reverse order. Keep this example's decimal positions.
routes.unshift({
  method: 'GET',
  path: /^\/v1\/subjects\/([^/]+)\/relations$/,
  story: ({ request, match }) => {
    const query = new URL(request.url).searchParams;
    const holder = items.find((item) => item.id === match?.[1]);
    if (!visit || !holder || query.get('property') !== 'rezics:chapter') return;
    const cursor = query.get('cursor');
    if (!query.has('position') && !cursor?.startsWith('tram:')) return;
    const rows = holder.statements['rezics:chapter'] ?? [];
    const before = query.get('direction') === 'before';
    const index = rows.findIndex((row) => {
      const position = row.qualifiers.find((part) => part.property.id === 'schema:position')?.value;
      return position?.type === 'value' && Number(position.content) >= Number(query.get('position'));
    });
    const anchor = index < 0 ? rows.length : index;
    const start = cursor ? Number(cursor.slice(5)) : before ? rows.length - anchor : anchor;
    const limit = Number(query.get('limit') ?? 20);
    const window = (before ? [...rows].reverse() : rows).slice(start, start + limit);
    return {
      status: 200,
      relations: window.map((statement) => {
        const target = statement.value.type === 'value' && statement.value.content;
        const chapter = items.find((item) => item.id === target)!;
        return {
          target,
          statement,
          label: chapter.labels.en,
          type: chapter.type,
          summary: catalogueSummary(chapter, null),
          related: {},
          external: null,
        };
      }),
      next: start + limit < rows.length ? 'tram:' + (start + limit) : null,
      count: { value: rows.length, exact: true },
      freshness: { consistency: 'eventual', caught_up: true, target_seconds: 10 },
    };
  },
});
