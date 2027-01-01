import { GREGORIAN_CALENDAR } from '../../subject/time-presentation';
import { game, gameSparse, gameSummary } from '../fixtures/game-showcase';
import { platformSearch } from './platform-search';
import { catalogueExamples, catalogueSummary } from './catalogue-showcase';

const {
  id,
  item,
  fact,
  snak,
  date,
  synopsis,
  routes: examples,
} = catalogueExamples('0193ee02', 'The Quay Almanac', 'https://almanac.example/north-quay');
const place = item(
  1,
  'schema:Place',
  'West Pier',
  [fact('schema:containedInPlace', id(8))],
  'A covered pier at the mouth of the harbour. The old customs shed is now a hall for winter markets and concerts.',
);
const event = item(
  2,
  'schema:Event',
  'West Pier Lantern Festival',
  [
    date('2026-12-18', 'schema:startDate'),
    date('2026-12-20', 'schema:endDate'),
    fact('schema:location', place.id),
    fact('wdt:P710', id(9), [snak('wdt:P3831', id(17))]),
  ],
  'For three evenings in December, neighbours light paper lanterns along the pier. The lantern makers open their workshops each afternoon before the procession.',
);
export const referenceOperator = item(
  9,
  'schema:Organization',
  'Lantern Cooperative',
  [],
  'A developer-owned cooperative that runs Lantern Arcade and hosts local multiplayer events.',
);
const platform = item(
  3,
  'rezics:Platform',
  'Lantern Arcade',
  [fact('rezics:operatedBy', referenceOperator.id)],
  'A distribution platform for independent games with short runs and local multiplayer.',
);
const concept = item(
  4,
  'skos:Concept',
  'Coastal folklore',
  [fact('skos:broader', id(10))],
  'Stories passed down around fishing harbours, from tales of lights on the water to legends about the names of islands.',
);
const recipe = item(
  5,
  'schema:Recipe',
  'Ginger pear compote',
  [
    fact('schema:author', id(11)),
    fact('schema:cookTime', { amount: '+20', unit: 'http://www.wikidata.org/entity/Q7727' }),
    fact('schema:recipeYield', { amount: '+4', unit: '1' }),
    ...['4 ripe pears', '2 thin slices of fresh ginger', '1 tablespoon of lemon juice', '120 ml water'].map((text) =>
      fact('schema:recipeIngredient', { language: 'en', text }),
    ),
    synopsis(
      82,
      'Peel and core the pears, then cut them into quarters.\n\nBring the water, ginger and lemon juice to a simmer. Add the pears, cover and cook gently for twenty minutes.\n\nRemove the ginger. Serve the pears warm with their syrup.',
      'schema:recipeInstructions',
      ['prepare-pears', 'gap-one', 'simmer', 'gap-two', 'serve'],
    ),
    fact('rezics:recipeStep', id(16), [snak('schema:position', '2'), snak('rezics:chapterLocator', 'step:en:simmer')]),
    fact('rezics:relatedRecipe', id(15), [snak('rezics:chapterLocator', 'step:en:serve')]),
  ],
  'A winter market breakfast served warm with porridge. Choose pears that are just ripe enough to hold their shape as they cook.',
);
const sparse = item(6, 'schema:Place', 'North Quay Breakwater');
const generic = item(
  7,
  'schema:ProductModel',
  'Breakwater Field Radio',
  [],
  'A small portable radio designed for listening to the local harbour broadcast.',
);
const story = item(
  18,
  'schema:Event',
  'The tide gate opens',
  [
    fact('rezics:storyWork', id(19), [
      snak('rezics:revealAt', { amount: '+19', unit: '1' }),
      snak('rezics:storyPosition', { amount: '+7', unit: '1' }),
      snak('rezics:storyDate', '02-29'),
      snak('rezics:storyPeriod', 'evening'),
    ]),
    fact('schema:location', place.id),
    fact('wdt:P710', id(20), [snak('wdt:P3831', id(21))]),
  ],
  'A flashback shows who opened the harbour gate before the last ferry departed.',
);
const earlyFestival = item(
  22,
  'schema:Event',
  'First lantern procession',
  [
    fact('wdt:P585', { time: '-0300-00-00T00:00:00Z', precision: 9, calendarmodel: GREGORIAN_CALENDAR }, [
      snak('rezics:approximate', 'circa'),
    ]),
    fact('wdt:P921', concept.id),
    fact('schema:location', place.id),
  ],
  'The almanac dates the first procession to around 300 BCE. The month and day are unknown.',
);
export const referenceSubjects = { place, event, story, earlyFestival, platform, concept, recipe, sparse, generic };
const client = item(
  12,
  'schema:SoftwareApplication',
  'Lantern Desktop',
  [fact('rezics:clientOf', platform.id)],
  'The desktop client for browsing and launching games on Lantern Arcade.',
);
const published = (year: number) =>
  fact('schema:datePublished', {
    time: `+${year}-00-00T00:00:00Z`,
    precision: 9,
    calendarmodel: GREGORIAN_CALENDAR,
  });
export const encyclopediaEntries = {
  novel: item(
    13,
    'schema:Book',
    'Dune',
    [published(1965)],
    'A science fiction novel by Frank Herbert, set on the desert planet Arrakis.',
  ),
  film: item(
    14,
    'schema:Movie',
    'Dune',
    [published(1984)],
    'The 1984 film adaptation of Frank Herbert’s novel, directed by David Lynch.',
  ),
  author: item(
    11,
    'schema:Person',
    'Ena Lin',
    [],
    'A food writer who collects recipes from families at West Pier market.',
  ),
  concept,
};
export const routes = examples({
  items: [
    ...Object.values(referenceSubjects),
    item(17, 'skos:Concept', 'Organiser'),
    item(19, 'schema:Book', 'The Lantern Ferry'),
    item(20, 'wd:Q95074', 'Mira'),
    item(21, 'skos:Concept', 'Gatekeeper'),
    item(16, 'rezics:RecipeStep', 'Poach the pears', [], 'Keep the syrup below a boil so that the pears stay whole.'),
    item(15, 'schema:Recipe', 'Oat porridge', [], 'A simple porridge to serve with stewed fruit.'),
    item(8, 'schema:Place', 'North Quay'),
    referenceOperator,
    item(10, 'skos:Concept', 'Folklore'),
    encyclopediaEntries.author,
    encyclopediaEntries.novel,
    encyclopediaEntries.film,
    client,
  ],
  cover: () => null,
  conversation: (subject, kind) =>
    subject === event && kind === 'discussion'
      ? { title: 'Where does the lantern walk start?', body: 'Is the first stop the customs shed this year?' }
      : undefined,
});

routes.push(
  ...platformSearch([platform], (property, _id, locale) =>
    property === 'rezics:clientOf'
      ? [{ summary: catalogueSummary(client, null), descriptions: client.descriptions }]
      : [game, gameSparse].map(({ id }) => ({ summary: gameSummary(id, locale) })),
  ).routes,
);
