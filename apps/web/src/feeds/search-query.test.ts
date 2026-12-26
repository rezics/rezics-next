import { expect, test } from 'bun:test';
import { searchLoaderDeps } from '../search/search-params';
import { readSearchFeedQuery, searchFeedQuery } from './search-query';

const resource = '0193ca00-0000-7000-8000-000000000111';

test('a saved search drops only the continuation, including when an embedded source supplies its own scope', () => {
  const state = searchLoaderDeps({
    q: 'architecture -(computer science)',
    syntax: 'advanced',
    language: ['ja', 'en'],
    sort: 'rating',
    ratingPopulation: resource,
    condition: JSON.stringify({ not: { type: { in: ['schema:Movie'] } } }),
    'f.schema:genre': ['fiction', 'history'],
    'r.schema:wordCount': JSON.stringify({ unit: '1', gte: 90000 }),
    cursor: 'opaque+/=',
  });
  const scope = { kind: 'collection' as const, id: resource };
  const query = searchFeedQuery({ ...state, resourceScope: scope })!;
  const filter = JSON.stringify({ collection: { id: resource } });
  expect(readSearchFeedQuery(query)).toEqual({ ...state, cursor: undefined, resourceScope: scope, filter });
  expect(readSearchFeedQuery(query + '&cursor=next')).toBeUndefined();
  expect(readSearchFeedQuery(query + '&retired=value')).toBeUndefined();
  expect(readSearchFeedQuery(query + '&q=other')).toBeUndefined();
  expect(readSearchFeedQuery('q=books&filter=bogus')).toBeUndefined();
  expect(readSearchFeedQuery('sort=rating')).toBeUndefined();
});

test('a distance feed keeps the original location predicate without persisting a result page', () => {
  const geo = { window: { kind: 'radius', center: [139.76, 35.68], radiusMeters: 1500 } };
  const query = searchFeedQuery(searchLoaderDeps({ geo: JSON.stringify(geo), sort: 'distance', cursor: 'later' }))!;
  expect(readSearchFeedQuery(query)).toMatchObject({ geo, sort: 'distance', cursor: undefined });
});
