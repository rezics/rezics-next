import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';

test('titles, same-as links and Wikidata targets have catalogue terms', () => {
  const { types, properties } = bundledRelease;
  expect(properties['schema:name']).toMatchObject({ datatype: 'monolingualtext', multivalued: true });
  expect(properties['schema:sameAs']).toMatchObject({ datatype: 'url', multivalued: true, mappings: ['wd:P2888'] });
  for (const [id, type] of Object.entries(types)) {
    expect(type.properties, id).toEqual(expect.arrayContaining(['schema:name', 'schema:sameAs']));
  }
  for (const id of ['schema:author', 'schema:translator', 'schema:exampleOfWork', 'schema:publisher'])
    expect(properties[id]?.qualifiers, id).toContain('schema:sameAs');
});

test('imported records cite their key, revision and last modification', () => {
  const { types, properties } = bundledRelease;
  expect(properties['schema:version']).toMatchObject({ datatype: 'string', multivalued: false });
  expect(properties['schema:dateModified']).toMatchObject({
    datatype: 'time',
    multivalued: false,
    mappings: ['wd:P5017'],
  });
  expect(properties['wdt:P648']).toMatchObject({ datatype: 'external-id' });
  for (const [id, type] of Object.entries(types))
    expect(
      type.properties.filter((p) => p === 'schema:version' || p === 'schema:dateModified'),
      id,
    ).toEqual([]);
});
