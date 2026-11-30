import { expect, test } from 'bun:test';
import { admitDiscoveryFilter, parseDiscoveryFilter } from '@rezics/filter';
import recording from '../src/kernel/recorded/definitions-release.json';
import { conditionMetadata } from '../src/search/condition-editor-model';
import { searchLoaderDeps } from '../src/search/search-params';
import { discoveryRequest, workCatalogueSearchRequest } from '../src/search/search-request';
import { availableWorkRoles, catalogueWorkScope, sharedWorkRoles } from '../src/search/work-filter-roles';

const release = recording.release;
const metadata = conditionMetadata(release);
const person = '0193a000-0000-7000-8000-000000000070';

test('published work pages and positive sidebar zones read one bounded catalogue window with their exact type intersection', () => {
  const request = (fields: Record<string, unknown>) => workCatalogueSearchRequest(searchLoaderDeps(fields), ['en']);
  for (const type of [
    'schema:Book',
    'schema:BookSeries',
    'bf:Instance',
    'schema:Movie',
    'schema:TVSeries',
    'schema:VideoGame',
  ]) {
    expect(request({ type, q: 'night', cursor: 'next' })).toEqual({
      filter: { type: { in: [type] } },
      languages: ['en'],
      descriptions: true,
      limit: 20,
      text: 'night',
      cursor: 'next',
    });
  }
  const screen = ['schema:Movie', 'schema:TVSeries'];
  const condition = JSON.stringify({ type: { in: screen } });
  expect(request({ condition })?.filter).toEqual({ type: { in: screen } });
  expect(request({ condition, type: screen[1] })?.filter).toEqual({ type: { in: [screen[1]] } });
  expect(request({ condition, type: 'schema:Book' })).toBeNull();
  for (const authored of [
    { condition: JSON.stringify({ not: { type: { in: screen } } }) },
    { condition: JSON.stringify({ type: { in: ['schema:Person', ...screen] } }) },
    { [`f.schema:author`]: person },
    { 'r.schema:datePublished': JSON.stringify({ type: 'time', gte: '2010' }) },
    { kinds: 'account' },
    { sort: 'rating' },
    { filter: JSON.stringify({ realm: { id: person } }) },
  ])
    expect(request({ type: 'schema:Movie', ...authored })).toBeNull();
});

test('work credits offer only roles searchable for the chosen domain, including inherited facets', () => {
  expect(availableWorkRoles(metadata, 'schema:Book')[0]).toBe('schema:author');
  expect(availableWorkRoles(metadata, 'schema:Book')).not.toContain('wdt:P725');
  expect(availableWorkRoles(metadata, 'schema:TVSeries')).toContain('wdt:P725');
  expect(availableWorkRoles(metadata, 'schema:Movie')).toContain('schema:director');
  expect(availableWorkRoles(metadata, 'schema:VideoGame')).toContain('wdt:P178');
  expect(availableWorkRoles(metadata, 'schema:Person')).toEqual([]);
  expect(availableWorkRoles(metadata, undefined)).toEqual([]);
});

test('each offered role retains its type, exact person and other predicates through URL intake and native admission', () => {
  for (const type of ['schema:Book', 'schema:TVSeries', 'schema:Movie', 'schema:VideoGame']) {
    for (const role of availableWorkRoles(metadata, type)) {
      const query = searchLoaderDeps({
        q: 'night',
        type,
        [`f.${role}`]: person,
        'r.schema:datePublished': '{"type":"time","gte":"2010"}',
      });
      const request = discoveryRequest(query, ['en']);
      expect(request.text).toBe('night');
      const filter = parseDiscoveryFilter(request.filter);
      expect(admitDiscoveryFilter(filter, release, new Set())).toEqual(filter);
      expect(filter).toEqual({
        and: [
          { type: { in: [type] } },
          { statement: { property: role, in: [person] } },
          { statement: { property: 'schema:datePublished', range: { type: 'time', gte: '2010' } } },
        ],
      });
    }
  }
});

test('opening Filters from Film & TV and Games preserves the Zone and offers its common credits immediately', () => {
  const screen = ['schema:Movie', 'schema:TVSeries'];
  const screenScope = catalogueWorkScope({ type: { in: screen } });
  expect(sharedWorkRoles(metadata, screenScope!)).toContain('wdt:P725');
  expect(sharedWorkRoles(metadata, catalogueWorkScope({ type: { in: ['schema:VideoGame'] } })!)).toContain('wdt:P178');
  expect(catalogueWorkScope({ not: { type: { in: screen } } })).toBeUndefined();
  expect(catalogueWorkScope({ type: { in: screen } }, ['schema:Movie'])).toEqual(['schema:Movie']);
});
