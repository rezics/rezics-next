import { expect, test } from 'bun:test';
import { bundledCollectionProfile } from '../src/bundled-display.ts';
import { bundledRelease } from '../src/bundled.ts';
import { validateRelease } from '../src/index.ts';
import {
  COLLECTION_CAPABILITIES,
  COLLECTION_MEMBER,
  COLLECTION_TYPE,
  collectionProfile,
  isCollectionMembership,
} from '../src/portable.ts';
import { compareReleases } from '../src/publication-workspace.ts';
import { checkSubjectInput } from '../src/validate.ts';

test('typed collections reuse their statements in the declared direction while retaining other streams', () => {
  for (const type of ['schema:MusicAlbum', 'schema:MusicRelease'])
    expect(collectionProfile(bundledRelease, type)).toEqual({
      property: 'schema:track',
      direction: 'forward',
      capabilities: ['playlist', 'album'],
    });
  expect(collectionProfile(bundledRelease, 'schema:BookSeries')).toEqual({
    property: 'wdt:P179',
    direction: 'inverse',
    capabilities: ['series', 'reading'],
  });
  expect(collectionProfile(bundledRelease, 'schema:TVSeason')).toMatchObject({
    property: 'schema:isPartOf',
    direction: 'inverse',
  });
  expect(collectionProfile(bundledRelease, 'schema:ComicSeries')?.property).toBe('wdt:P179');
  expect(isCollectionMembership(bundledRelease, 'schema:ComicSeries', 'rezics:chapter', 'forward')).toBe(true);
  expect(isCollectionMembership(bundledRelease, 'schema:BookSeries', 'rezics:chapter', 'forward')).toBe(false);
  expect(isCollectionMembership(bundledRelease, 'schema:MusicAlbum', 'schema:byArtist', 'forward')).toBe(false);
  for (const [type, definition] of Object.entries(bundledRelease.types))
    expect(bundledCollectionProfile(type)).toEqual(definition.collection);
});

test('only Library manages the mixed resource stream', () => {
  expect(collectionProfile(bundledRelease, COLLECTION_TYPE)).toEqual({
    property: COLLECTION_MEMBER,
    direction: 'forward',
    capabilities: COLLECTION_CAPABILITIES,
  });
  expect(isCollectionMembership(bundledRelease, COLLECTION_TYPE, COLLECTION_MEMBER, 'inverse')).toBe(false);
  expect(isCollectionMembership(bundledRelease, 'schema:MusicAlbum', COLLECTION_MEMBER, 'forward')).toBe(false);
  const subject = { type: COLLECTION_TYPE, labels: { en: 'Mixed media' } };
  expect(checkSubjectInput(subject, bundledRelease).violations).toEqual([{ pointer: '/type', code: 'unsupported' }]);
});

test('publication surfaces changes to membership and rejects a reversed track list or reserved property', () => {
  const next = structuredClone(bundledRelease);
  next.types['schema:MusicAlbum']!.collection!.direction = 'inverse';
  expect(compareReleases(bundledRelease, next).changedTypes).toEqual(['schema:MusicAlbum']);
  next.properties[COLLECTION_MEMBER] = {
    ...next.properties['schema:track']!,
    iri: 'https://rezics.com/vocab/member',
  };
  const errors = validateRelease(next);
  expect(errors).toContainEqual({ pointer: '/types/schema:MusicAlbum/collection', code: 'invalid' });
  expect(errors).toContainEqual({ pointer: '/properties/rezics:member', code: 'invalid' });
});
