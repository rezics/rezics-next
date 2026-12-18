import { catalogueExamples } from './catalogue-showcase';

const {
  id,
  item,
  fact,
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
  [date('2026-12-18', 'schema:startDate'), date('2026-12-20', 'schema:endDate'), fact('schema:location', place.id)],
  'For three evenings in December, neighbours light paper lanterns along the pier. The lantern makers open their workshops each afternoon before the procession.',
);
const platform = item(
  3,
  'rezics:Platform',
  'Lantern Arcade',
  [fact('rezics:operatedBy', id(9))],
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
    ),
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
export const referenceSubjects = { place, event, platform, concept, recipe, sparse, generic };
export const routes = examples({
  items: [
    ...Object.values(referenceSubjects),
    item(8, 'schema:Place', 'North Quay'),
    item(9, 'schema:Organization', 'Lantern Cooperative'),
    item(10, 'skos:Concept', 'Folklore'),
    item(11, 'schema:Person', 'Ena Lin'),
  ],
  cover: () => null,
  conversation: (subject, kind) =>
    subject === event && kind === 'discussion'
      ? { title: 'Where does the lantern walk start?', body: 'Is the first stop the customs shed this year?' }
      : undefined,
});
