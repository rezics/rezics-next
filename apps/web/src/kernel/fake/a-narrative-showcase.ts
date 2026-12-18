import { catalogueStressVolumeSubject, mangaCatalogueStress } from '../fixtures/book-catalogue-stress';
import { discoveryArtwork } from '../fixtures/manga-anime-discovery-artwork';
import { catalogueExamples } from './catalogue-showcase';

// Reuse the published catalogue fixture so each volume opens its own twelve chapters.
// Only these stories enrich its otherwise sparse Subject records with art and credits.
let visit: object | undefined;
export function prepareNarrativeShowcase() {
  const current = {};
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
const series = {
  ...item(1, mangaCatalogueStress.type, mangaCatalogueStress.label, [
    ...publication(),
    date('2021-08-19'),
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
export const mangaSubjects = { series, sparse, volume: volumes[0]!, arc };
const artwork = new Map([
  [series.id, 6],
  [arc.id, 5],
  ...volumes.map((volume, index) => [volume.id, [5, 1, 8, 10, 3, 9, 2, 7][index]!] as const),
]);
export const routes = catalogueRoutes({
  active: () => !!visit,
  items: [
    series,
    sparse,
    arc,
    ...volumes,
    item(21, 'schema:Person', 'Rei Miyata'),
    item(22, 'schema:Person', 'Noa Hara'),
    item(23, 'schema:Organization', 'Lantern Press'),
    item(24, 'skos:Concept', 'Fantasy'),
    item(25, 'skos:Concept', 'Night trains'),
    item(26, 'skos:Concept', 'Time travel'),
    item(27, 'wd:Q95074', 'Nao'),
    item(28, 'wd:Q95074', 'Kiri'),
  ],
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
