import { expect, test } from 'bun:test';
import { createFilterConstruction, searchCardProperties } from '@rezics/filter';
import { bundledRelease } from '../src/bundled.ts';

const filters = createFilterConstruction(bundledRelease);
const target = '0193cb00-0001-7000-8000-000000000001';
const where = (type: string, property: string) => ({
  and: [{ type: { in: [type] } }, { statement: { property, in: [target] } }],
});

test('public relation filters agree with the exact descriptor on every bundled holder', () => {
  for (const [id, type] of Object.entries(bundledRelease.types)) {
    expect(filters.facetProperties([id]), id).toEqual(type.facets);
    for (const property of type.properties) {
      const field = bundledRelease.properties[property]!;
      if (!field.relation || field.disclosure) continue;
      expect(filters.validateFilter(where(id, property)), `${id} · ${property}`).toEqual([]);
    }
  }
});

test('a component can be found by tag and versioned part together without exposing unrelated fields', () => {
  const type = 'rezics:SoftwareComponent';
  const part = 'rezics:softwarePart';
  const filter = {
    and: [
      ...where(type, 'schema:keywords').and,
      {
        statement: {
          property: part,
          in: ['0193cb00-0001-7000-8000-000000000002'],
          qualifiers: [{ property: 'rezics:versionConstraint', in: ['>=1.4'] }],
        },
      },
    ],
  };
  expect(filters.validateFilter(filter)).toEqual([]);
  expect(filters.validateFilter(where('schema:SoftwareApplication', part))).toEqual([]);
  expect(filters.validateFilter(where('schema:MusicAlbum', 'schema:track'))).toEqual([]);
  expect(filters.validateFilter(where('schema:MusicEvent', 'schema:performer'))).toEqual([]);
  for (const [holder, property] of [
    ['schema:Book', part],
    ['schema:Person', 'rezics:penNameOf'],
    ['schema:SoftwareApplication', 'rezics:currentSoftwareRelease'],
    [type, 'wdt:P642'],
  ] as const) {
    expect(filters.validateFilter(where(holder, property)), property).toMatchObject([
      { pointer: '/and/1/statement/property', code: 'unsupported' },
    ]);
  }
});

test('additional filters preserve empty, single and ordered card defaults', () => {
  for (const [type, properties] of Object.entries({
    'rezics:SoftwareComponent': [],
    'rezics:Platform': ['rezics:operatedBy'],
    'schema:MediaObject': ['schema:encodingFormat', 'wdt:P3575'],
    'schema:MusicRecording': ['schema:byArtist', 'schema:recordingOf', 'schema:datePublished'],
    'schema:MusicRelease': ['schema:releaseOf', 'schema:byArtist', 'schema:datePublished'],
    'rezics:PackageRelease': ['rezics:versionLabel', 'rezics:releaseOfPackage', 'schema:datePublished'],
    'rezics:AssetVersion': ['schema:encodingFormat', 'rezics:versionLabel', 'schema:datePublished'],
  })) {
    expect(searchCardProperties(bundledRelease, [type]).properties, type).toEqual(properties);
  }
});
