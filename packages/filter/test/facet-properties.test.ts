import { expect, test } from 'bun:test';
import {
  admitFilter,
  directBookTagIds,
  facetProperties,
  searchCardProperties,
  workEditionSelection,
  type FilterRelease,
} from '../src/index.ts';

const item = { datatype: 'wikibase-item', qualifiers: [] };
const release: FilterRelease = {
  types: {
    'schema:CreativeWork': { facets: ['schema:genre', 'schema:author', 'schema:inLanguage'] },
    'schema:Book': { bases: ['schema:CreativeWork'], facets: ['schema:author', 'wdt:P179'] },
    'schema:Movie': { bases: ['schema:CreativeWork'], facets: ['schema:director'] },
    'schema:Person': {},
  },
  properties: {
    'schema:genre': { ...item, relation: { group: 'classification' } },
    'schema:author': { ...item, relation: { group: 'credit' } },
    'wdt:P179': { ...item, relation: { group: 'membership' } },
    'schema:director': { ...item, relation: { group: 'credit' } },
    'schema:inLanguage': {
      datatype: 'string',
      qualifiers: [],
      value: { pattern: '^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$' },
    },
  },
};

test("facet properties are the types' own facets, then their bases', without repeats", () => {
  expect(facetProperties(release, ['schema:Book'])).toEqual([
    'schema:author',
    'wdt:P179',
    'schema:genre',
    'schema:inLanguage',
  ]);
  expect(facetProperties(release, ['schema:Book', 'schema:Movie'])).toEqual([
    'schema:author',
    'wdt:P179',
    'schema:genre',
    'schema:inLanguage',
    'schema:director',
  ]);
  expect(facetProperties(release, ['schema:Person'])).toEqual([]);
  expect(facetProperties(release, ['schema:Unknown'])).toEqual([]);
  expect(facetProperties(release, [])).toEqual([]);
});

test('every facet property is admitted as a statement condition on its types', () => {
  for (const types of [['schema:Book'], ['schema:Movie'], ['schema:Book', 'schema:Movie']]) {
    for (const property of facetProperties(release, types)) {
      const filter = {
        and: [
          { type: { in: types } },
          {
            statement: {
              property,
              in: [release.properties[property]?.datatype === 'string' ? 'en' : '00000000-0000-8000-8000-000000000000'],
            },
          },
        ],
      };
      expect(() => admitFilter(filter, release)).not.toThrow();
    }
  }
});

test('an exact holder inherits only legal facets and keeps search-only relations off its cards', () => {
  const types = ['schema:Book'];
  const exact = {
    ...release,
    types: {
      ...release.types,
      'schema:Book': {
        ...release.types['schema:Book'],
        properties: ['schema:author', 'wdt:P179', 'schema:genre'],
        cardFacetCount: 1,
      },
    },
  };
  expect(facetProperties(exact, types)).toEqual(['schema:author', 'wdt:P179', 'schema:genre']);
  expect(searchCardProperties(exact, types).properties).toEqual(['schema:author']);
  expect(() =>
    admitFilter(
      { and: [{ type: { in: types } }, { statement: { property: 'schema:inLanguage', in: ['en'] } }] },
      exact,
    ),
  ).toThrow();
});

test('only editions of one required forward Work replace ordinary identity and count hints', () => {
  const edition = { type: { in: ['bf:Instance'] } };
  const property = 'schema:exampleOfWork';
  const first = '0193cb00-0001-7000-8000-000000000001';
  const second = '0193cb00-0001-7000-8000-000000000002';
  const work = { statement: { property, in: [first] } };
  const other = { statement: { property, in: [second] } };
  const length = { statement: { property: 'schema:wordCount', range: { unit: '1', gte: 100 } } };
  expect(workEditionSelection({ and: [edition, work] })).toBe(true);
  expect(workEditionSelection({ and: [edition, { or: [work, other] }] })).toBe(false);
  expect(workEditionSelection({ and: [edition, { statement: { property, in: [first, second] } }] })).toBe(false);
  expect(workEditionSelection({ and: [edition, { statement: { ...work.statement, inverse: true } }] })).toBe(false);
  expect(workEditionSelection({ and: [edition, work, length] })).toBe(false);
  expect(workEditionSelection({ and: [{ type: { in: ['wd:Q20631656'] } }, work] })).toBe(false);
});

test('Book tag priority takes only required forward keywords, in selection order', () => {
  const first = '0193cb00-0001-7000-8000-000000000001';
  const second = '0193cb00-0001-7000-8000-000000000002';
  const other = { property: 'schema:keywords', in: ['0193cb00-0001-7000-8000-000000000003'] };
  const type = { type: { in: ['schema:Book'] } };
  const scheme = '0193cb00-0001-7000-8000-000000000004';
  expect(
    directBookTagIds({
      and: [
        { not: { statement: other } },
        { or: [type, { statement: other }] },
        { statement: { ...other, inverse: true } },
        { statement: { ...other, concept: { scheme, includeChildren: true } } },
        { statement: { ...other, qualifiers: [{ property: 'rezics:spoilerLevel', in: ['0'] }] } },
        { statement: { ...other, property: 'schema:genre' } },
        { and: [type, { statement: { ...other, in: [second], concept: { scheme } } }] },
        { statement: { ...other, in: [first, second] } },
      ],
    }),
  ).toEqual([second, first]);
});
