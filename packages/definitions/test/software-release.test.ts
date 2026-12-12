import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';

const application = 'schema:SoftwareApplication';
const release = 'rezics:SoftwareRelease';
const membership = 'rezics:releaseOfSoftware';
const current = 'rezics:currentSoftwareRelease';
const version = 'schema:softwareVersion';
const license = 'rezics:softwareLicense';
const locales = ['de', 'en', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant'];

test('the bundled software profiles keep release identity, precise targets and localized evidence labels', () => {
  const { types, properties } = bundledRelease;
  for (const type of [application, release]) {
    expect(Object.keys(types[type]!.labels).sort()).toEqual(locales);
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
  expect(Object.keys(properties[membership]!.relation!.inverseLabels!).sort()).toEqual(locales);
  expect(properties[current]).toMatchObject({
    datatype: 'wikibase-item',
    multivalued: false,
    targets: [release],
  });
  expect(properties[current]!.relation).toBeUndefined();
  expect(properties[version]).toMatchObject({ datatype: 'string', multivalued: false });
  expect(properties[license]).toMatchObject({ datatype: 'string', multivalued: true });
  for (const id of [membership, current, version, license]) {
    expect(Object.keys(properties[id]!.labels).sort()).toEqual(locales);
    expect(types['wd:Q20631656']!.properties).not.toContain(id);
  }
});
