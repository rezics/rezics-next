import { expect, test } from 'bun:test';
import { publicCatalogueSearchRequest } from '../src/search/search-request';
import { searchLoaderDeps } from '../src/search/search-params';
import {
  searchRequiresCurrentReader,
  searchSessionLifetime,
  searchUsesSession,
} from '../src/search/scoped-search-lifetime';
import { searchSessionOwner } from '../src/search/search-session-owner';
import { refinementKey } from '../src/search/refinement/request';

const realmId = '5a522c45-d94f-4d36-8b2a-3af80d988cff';
const otherRealmId = '438cb7b1-e7a2-4a40-831e-a90b1b143264';

test('session-bound Search lifetime includes the principal, complete basis, locale and read mode', () => {
  const publicState = searchLoaderDeps({ q: 'maps', type: 'schema:Book' });
  const realmState = searchLoaderDeps({ q: 'maps', ratingPopulation: realmId, sort: 'rating' });
  const scopedState = searchLoaderDeps({ q: 'maps', filter: JSON.stringify({ realm: { id: realmId } }) });

  expect(searchRequiresCurrentReader(publicState)).toBe(false);
  expect(searchRequiresCurrentReader(realmState)).toBe(true);
  expect(searchRequiresCurrentReader(scopedState)).toBe(true);
  const ownerA = searchSessionLifetime('en', realmState, '["signed-in","reader-a"]');
  expect(ownerA).not.toBe(searchSessionLifetime('en', realmState, '["signed-in","reader-b"]'));
  expect(ownerA).not.toBe(searchSessionLifetime('zh-Hans', realmState, '["signed-in","reader-a"]'));
  expect(ownerA).not.toBe(
    searchSessionLifetime(
      'en',
      searchLoaderDeps({ q: 'maps', ratingPopulation: otherRealmId, sort: 'rating' }),
      '["signed-in","reader-a"]',
    ),
  );
  expect(ownerA).not.toBe(
    searchSessionLifetime('en', searchLoaderDeps({ q: 'maps', ratingPopulation: realmId }), '["signed-in","reader-a"]'),
  );
  expect(searchSessionLifetime('en', publicState, '["signed-in","reader-a"]')).toBe(
    searchSessionLifetime('en', publicState, '["signed-in","reader-b"]'),
  );
});

test('a portable Work predicate still needs the current Search grants, including on an Edition', () => {
  const basic = searchLoaderDeps({ type: 'bf:Instance', q: 'Atlas' });
  const filtered = { ...basic, facets: { 'schema:exampleOfWork': [realmId] } };
  expect(searchUsesSession(basic)).toBe(false);
  expect(searchUsesSession({ ...basic, syntax: 'advanced', query: 'Atlas -illustrated' })).toBe(true);
  expect(searchUsesSession(searchLoaderDeps({ q: 'Atlas' }))).toBe(true);
  expect(searchRequiresCurrentReader(filtered)).toBe(false);
  expect(searchUsesSession(filtered)).toBe(true);
  expect(searchSessionLifetime('en', filtered, '["signed-out"]')).not.toBe(
    searchSessionLifetime('en', filtered, '["signed-in","reader-a"]'),
  );
});

test('game and application lists preserve the granted reader without changing their Subject filters', () => {
  const works = ['schema:SoftwareApplication', 'schema:VideoGame'];
  const browse = searchLoaderDeps({ 'f.type': works });
  for (const state of [browse, ...works.map((type) => searchLoaderDeps({ type }))]) {
    expect(searchUsesSession(state)).toBe(true);
    expect(searchSessionLifetime('en', state, 'reader-a')).not.toBe(searchSessionLifetime('en', state, 'reader-b'));
    expect(publicCatalogueSearchRequest(state, ['en'])?.filter).toEqual({
      type: { in: state.type ? [state.type] : works },
    });
  }
  for (const state of [
    { ...browse, resourceScope: { kind: 'realm' as const, id: realmId } },
    { ...browse, condition: { saved: 'visual-novel/all' } },
    { ...browse, facets: { ...browse.facets, 'schema:genre': [realmId] } },
    { ...browse, facets: { type: [...works, 'schema:Book'] } },
  ]) {
    expect(searchUsesSession(state)).toBe(true);
    expect(publicCatalogueSearchRequest(state, ['en'])).toBeNull();
  }
});

test('uncertain session state has no owner and facet continuation identity changes with rating basis', () => {
  expect(searchSessionOwner({ state: 'signed-in', subject: 'reader-a' })).toBe('["signed-in","reader-a"]');
  expect(searchSessionOwner({ state: 'signed-out', subject: null })).toBe('["signed-out"]');
  expect(searchSessionOwner({ state: 'unknown', subject: null })).toBeNull();

  const base = {
    principal: '["signed-in","reader-a"]',
    languages: ['en'],
    release: 'release-a',
    source: 'public-global',
    text: 'maps',
  };
  const identity = refinementKey({ ...base, ratingPopulation: realmId, sort: 'rating', mode: 'personal' });
  expect(refinementKey({ ...base, ratingPopulation: otherRealmId, sort: 'rating', mode: 'personal' })).not.toBe(
    identity,
  );
  expect(refinementKey({ ...base, ratingPopulation: realmId, sort: 'relevance', mode: 'personal' })).not.toBe(identity);
  expect(refinementKey({ ...base, ratingPopulation: realmId, sort: 'rating', mode: 'public-anonymous' })).not.toBe(
    identity,
  );
});
