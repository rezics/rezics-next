import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';

test('a visual novel and its releases by platform and language are catalogue profiles', () => {
  const { types, properties } = bundledRelease;
  const visualNovel = types['wd:Q689445'];
  const release = types['wd:Q20631656'];

  expect(visualNovel?.properties).toEqual(
    expect.arrayContaining([
      'schema:alternateName',
      'schema:character',
      'schema:genre',
      'schema:inLanguage',
      'schema:keywords',
      'wdt:P179',
      'wdt:P3180',
    ]),
  );
  expect(release?.properties).toEqual(
    expect.arrayContaining([
      'schema:datePublished',
      'schema:exampleOfWork',
      'schema:gamePlatform',
      'schema:inLanguage',
      'schema:publisher',
      'wdt:P178',
      'wdt:P2899',
      'wdt:P31',
      'wdt:P437',
    ]),
  );
  expect(properties['schema:exampleOfWork']).toMatchObject({
    datatype: 'wikibase-item',
    targets: ['schema:CreativeWork'],
  });
  for (const credit of ['wdt:P178', 'schema:publisher'])
    expect(properties[credit]?.qualifiers).toEqual(
      expect.arrayContaining(['wdt:P1932', 'schema:position', 'wdt:P3831']),
    );
  expect(properties['schema:gamePlatform']).toMatchObject({
    datatype: 'wikibase-item',
    multivalued: true,
    mappings: ['wd:P400'],
  });
  expect(properties['schema:inLanguage']).toMatchObject({ datatype: 'string', multivalued: true });
  expect(properties['wdt:P2899']).toMatchObject({
    datatype: 'quantity',
    units: ['http://www.wikidata.org/entity/Q577'],
  });
  expect(properties['wdt:P31']).toMatchObject({ datatype: 'wikibase-item', multivalued: true });
  expect(properties['wdt:P437']).toMatchObject({ datatype: 'wikibase-item', multivalued: true });
});
