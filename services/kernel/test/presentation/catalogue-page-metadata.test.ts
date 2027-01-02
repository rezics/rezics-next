import { expect, test } from 'bun:test';
import { releaseDigest } from '@rezics/definitions';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { facetProperties } from '@rezics/filter';
import {
  cataloguePageMetadata,
  catalogueDetailsMetadata,
  createCataloguePageMetadataReader,
} from '../../src/presentation/catalogue-page-metadata/index.ts';

test('released CreativeWork descendants carry only their current bounded tag and relation definitions', () => {
  for (const type of ['schema:VideoGame', 'schema:Movie', 'schema:TVSeries']) {
    const page = cataloguePageMetadata(bundledRelease, bundledDigest, type);
    expect(page).toMatchObject({ state: 'released', type, digest: bundledDigest });
    expect(page?.definitions?.types[type]).toBeDefined();
    // CreativeWork is a released ancestry base, not a type in the bundled catalogue.
    expect(bundledRelease.types[type]?.bases).toContain('schema:CreativeWork');
    expect(page?.definitions?.types['schema:CreativeWork']).toBeUndefined();
    expect(page?.definitions?.types[type]?.facets).toEqual(bundledRelease.types[type]?.facets);
    for (const property of facetProperties(bundledRelease, [type]))
      expect(page?.definitions?.properties).toHaveProperty(property);
    for (const qualifier of bundledRelease.properties['schema:genre']?.qualifiers ?? [])
      expect(page?.definitions?.properties).toHaveProperty(qualifier);
    expect(page?.directions?.every((entry) => entry.release === bundledDigest)).toBe(true);
    expect(Object.keys(page?.definitions?.types ?? {}).length).toBeLessThan(Object.keys(bundledRelease.types).length);
    expect(Object.keys(page?.definitions?.properties ?? {}).length).toBeLessThan(
      Object.keys(bundledRelease.properties).length,
    );
  }
});

test('standalone catalogue readers receive their released fields without CreativeWork ancestry', () => {
  for (const type of [
    'schema:Event',
    'schema:Recipe',
    'schema:SoftwareApplication',
    'rezics:SoftwareRelease',
    'rezics:Benchmark',
    'rezics:AIModelRelease',
  ]) {
    const page = cataloguePageMetadata(bundledRelease, bundledDigest, type);
    expect(page).toMatchObject({ state: 'released', type, digest: bundledDigest });
    expect(page?.definitions?.types[type]).toBeDefined();
    expect(bundledRelease.types[type]?.bases).not.toContain('schema:CreativeWork');
    expect(page?.definitions?.types['schema:CreativeWork']).toBeUndefined();
    expect(page?.directions?.every((entry) => entry.release === bundledDigest)).toBe(true);
  }
  const event = cataloguePageMetadata(bundledRelease, bundledDigest, 'schema:Event');
  for (const property of ['wdt:P585', 'rezics:approximate', 'rezics:storyWork', 'rezics:revealAt', 'wdt:P710', 'wdt:P3831'])
    expect(event?.definitions?.properties).toHaveProperty(property);
  expect(event?.definitions?.types['schema:Event']?.properties).not.toContain('rezics:revealAt');
  const recipe = cataloguePageMetadata(bundledRelease, bundledDigest, 'schema:Recipe');
  for (const property of [
    'schema:cookTime',
    'schema:suitableForDiet',
    'schema:recipeIngredient',
    'schema:recipeInstructions',
  ])
    expect(recipe?.definitions?.properties).toHaveProperty(property);
});

test('application pages describe only the admitted current release scalars without changing the holder', () => {
  const type = 'schema:SoftwareApplication';
  const release = 'rezics:SoftwareRelease';
  const page = cataloguePageMetadata(bundledRelease, bundledDigest, type);
  for (const id of ['schema:softwareVersion', 'schema:datePublished']) {
    expect(page?.definitions?.properties[id]).toEqual(bundledRelease.properties[id]);
  }
  expect(page?.definitions?.types[type]?.properties).toContain('schema:datePublished');
  expect(page?.definitions?.types[type]?.properties).not.toContain('schema:softwareVersion');
  expect(page?.definitions?.properties['rezics:releaseNotes']).toBeUndefined();
  const changed = structuredClone(bundledRelease);
  const fields = changed.types[release]!.properties;
  fields.splice(fields.indexOf('schema:softwareVersion'), 1);
  const next = cataloguePageMetadata(changed, releaseDigest(changed), type);
  expect(next?.definitions?.properties['schema:softwareVersion']).toBeUndefined();
  expect(next?.definitions?.properties['schema:datePublished']).toBeDefined();
});

test('character page credits carry the exact inverse path through the character qualifier', () => {
  const page = cataloguePageMetadata(bundledRelease, bundledDigest, 'wd:Q95074');
  for (const property of ['wdt:P161', 'wdt:P725']) {
    expect(page?.definitions?.properties[property]).toEqual(bundledRelease.properties[property]);
    expect(page?.directions).toContainEqual(
      expect.objectContaining({ state: 'admitted', property, direction: 'inverse', viaQualifier: 'wdt:P453' }),
    );
  }
});

test('platform pages carry the operator and incoming listings and clients from the pinned release', () => {
  const type = 'rezics:Platform';
  const page = cataloguePageMetadata(bundledRelease, bundledDigest, type);
  expect(page).toMatchObject({ state: 'released', type, digest: bundledDigest });
  expect(page?.definitions?.types[type]?.properties).toContain('rezics:operatedBy');
  for (const [property, direction] of [
    ['rezics:operatedBy', 'forward'],
    ['rezics:distributedOn', 'inverse'],
    ['rezics:clientOf', 'inverse'],
  ] as const) {
    expect(page?.definitions?.properties[property]).toEqual(bundledRelease.properties[property]);
    expect(page?.directions).toContainEqual(
      expect.objectContaining({ state: 'admitted', property, direction, release: bundledDigest }),
    );
  }
  expect(page?.definitions?.properties['rezics:market']).toBeDefined();
  expect(cataloguePageMetadata(undefined, undefined, type)?.state).toBe('unavailable');
});

test('released inheritance admits descendants while an unrelated type remains outside catalogue metadata', () => {
  const release = {
    ...bundledRelease,
    types: {
      ...bundledRelease.types,
      'ex:GameDescendant': {
        ...bundledRelease.types['schema:VideoGame']!,
        bases: ['schema:VideoGame'],
      },
      'ex:Unrelated': {
        ...bundledRelease.types['schema:Place']!,
        bases: ['schema:Thing'],
      },
    },
  };
  const digest = releaseDigest(release);
  const descendant = cataloguePageMetadata(release, digest, 'ex:GameDescendant');
  expect(descendant).toMatchObject({ state: 'released', type: 'ex:GameDescendant', digest });
  expect(descendant?.definitions?.types['schema:VideoGame']).toBeDefined();
  expect(cataloguePageMetadata(release, bundledDigest, 'ex:Unrelated')).toBeUndefined();
  const details = catalogueDetailsMetadata(release, digest, 'ex:Unrelated');
  expect(Object.keys(details?.definitions?.types ?? {})).toEqual(['ex:Unrelated']);
  expect(Object.keys(details?.definitions?.properties ?? {})).toEqual(release.types['ex:Unrelated'].properties);
  expect(details?.definitions?.properties['rezics:history']?.datatype).toBe('document');
  expect(details?.directions).toEqual([]);
});

test('ordinary Book metadata reuses only the verified release selected by the current page', () => {
  const type = 'schema:Book';
  let propertyReads = 0;
  const opening = new Proxy(bundledRelease, {
    get(target, key, receiver) {
      if (key === 'properties') propertyReads++;
      return Reflect.get(target, key, receiver);
    },
  });
  const changed = structuredClone(bundledRelease);
  changed.types[type]!.labels.en = 'Current Book type';
  const changedDigest = releaseDigest(changed);
  const read = createCataloguePageMetadataReader(
    (release, digest) =>
      (release === opening && digest === bundledDigest) || (release === changed && digest === changedDigest),
  );

  const baseline = JSON.stringify(cataloguePageMetadata(bundledRelease, bundledDigest, type));
  const first = read(opening, bundledDigest, type);
  const firstReads = propertyReads;
  expect(firstReads).toBeGreaterThan(0);
  expect(JSON.stringify(first)).toBe(baseline);
  first!.definitions!.types[type]!.labels.en = 'Local response mutation';
  first!.directions!.length = 0;
  expect(JSON.stringify(read(opening, bundledDigest, type))).toBe(baseline);
  expect(propertyReads).toBe(firstReads);

  const later = read(changed, changedDigest, type);
  expect(later?.definitions?.types[type]?.labels.en).toBe('Current Book type');
  expect(later?.directions?.every(({ release }) => release === changedDigest)).toBe(true);
  expect(JSON.stringify(read(changed, bundledDigest, type))).toBe(
    JSON.stringify(cataloguePageMetadata(changed, bundledDigest, type)),
  );
  expect(JSON.stringify(read(opening, bundledDigest, type))).toBe(baseline);
});

test('agent metadata follows the selected release and type without sharing response state', () => {
  const type = 'schema:Person';
  let verifications = 0;
  const read = createCataloguePageMetadataReader((release, digest) => {
    verifications++;
    return release === bundledRelease && digest === bundledDigest;
  });
  const expected = cataloguePageMetadata(bundledRelease, bundledDigest, type);
  if (!expected) throw new Error('The bundled release lacks person metadata');
  const first = read(bundledRelease, bundledDigest, type)!;
  expect(first).toEqual(expected);
  first.definitions!.types[type]!.labels.en = 'Only this response';
  first.directions!.length = 0;
  expect(read(bundledRelease, bundledDigest, type)).toEqual(expected);
  expect(verifications).toBe(1);

  const book = read(bundledRelease, bundledDigest, 'schema:Book');
  expect(read(bundledRelease, bundledDigest, type)).toEqual(expected);
  expect(verifications).toBe(2);
  expect(read(bundledRelease, bundledDigest, 'schema:SoftwareApplication')).toEqual(
    cataloguePageMetadata(bundledRelease, bundledDigest, 'schema:SoftwareApplication'),
  );
  expect(read(bundledRelease, bundledDigest, 'schema:Book')).toEqual(book);
  expect(read(bundledRelease, bundledDigest, type)).toEqual(expected);
  expect(verifications).toBe(4);

  const foreign = structuredClone(bundledRelease);
  foreign.types[type]!.labels.en = 'Foreign body';
  const foreignExpected = cataloguePageMetadata(foreign, bundledDigest, type);
  expect(read(foreign, bundledDigest, type)).toEqual(foreignExpected);
  expect(read(foreign, bundledDigest, type)).toEqual(foreignExpected);
  expect(read(bundledRelease, bundledDigest, type)).toEqual(expected);
  expect(verifications).toBe(6);
});

test('films and games replace only the last non-Book projection in the same release', () => {
  let verified = 0;
  const read = createCataloguePageMetadataReader((release, digest) => {
    verified++;
    return release === bundledRelease && digest === bundledDigest;
  });
  const visit = (type: string) => {
    const expected = cataloguePageMetadata(bundledRelease, bundledDigest, type);
    const first = read(bundledRelease, bundledDigest, type);
    expect(first).toEqual(expected);
    const second = read(bundledRelease, bundledDigest, type);
    expect(second).toEqual(expected);
    expect(second).not.toBe(first);
  };
  visit('schema:Book');
  visit('schema:Movie');
  visit('schema:VideoGame');
  visit('schema:Book');
  visit('schema:VideoGame');
  expect(verified).toBe(3);
  visit('schema:Movie');
  expect(verified).toBe(4);
});
