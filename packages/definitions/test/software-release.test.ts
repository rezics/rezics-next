import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';

const application = 'schema:SoftwareApplication';
const release = 'rezics:SoftwareRelease';
const membership = 'rezics:releaseOfSoftware';
const current = 'rezics:currentSoftwareRelease';
const version = 'schema:softwareVersion';
const license = 'rezics:softwareLicense';

test('the bundled software profiles keep release identity, precise targets and version fields', () => {
  const { types, properties } = bundledRelease;
  for (const type of [application, release]) {
    expect(types[type]!.properties).toContain(license);
    expect(types[type]!.properties).not.toContain('schema:version');
  }
  expect(types[application]!.properties).not.toContain(version);
  expect(types[release]!.properties).toContain('schema:datePublished');
  expect(properties[membership]).toMatchObject({
    datatype: 'wikibase-item',
    multivalued: false,
    targets: [application],
    relation: { inverse: 'rezics:softwareReleases', order: 'date' },
  });
  expect(properties[current]).toMatchObject({
    datatype: 'wikibase-item',
    multivalued: false,
    targets: [release],
  });
  expect(properties[current]!.relation).toBeUndefined();
  expect(properties[version]).toMatchObject({ datatype: 'string', multivalued: false });
  expect(properties[license]).toMatchObject({ datatype: 'string', multivalued: true });
  expect(types['wd:Q20631656']!.properties).toContain(version);
  for (const id of [membership, current, license]) {
    expect(types['wd:Q20631656']!.properties).not.toContain(id);
  }
});
