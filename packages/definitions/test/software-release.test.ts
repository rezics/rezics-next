import { expect, test } from 'bun:test';
import { bundledRelease, bundledSources } from '../src/bundled.ts';
import { compileCatalogue } from '../src/compile.ts';

const application = 'schema:SoftwareApplication';
const release = 'rezics:SoftwareRelease';
const membership = 'rezics:releaseOfSoftware';
const current = 'rezics:currentSoftwareRelease';
const version = 'schema:softwareVersion';
const license = 'rezics:softwareLicense';
const locales = ['de', 'en', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant'];

test('the authored and bundled software profiles keep release identity, precise targets and localized evidence labels', async () => {
  const compiled = await compileCatalogue(bundledSources());
  for (const type of [application, release]) {
    expect(compiled.types[type]).toEqual(bundledRelease.types[type]);
    expect(Object.keys(compiled.types[type]!.labels).sort()).toEqual(locales);
    expect(compiled.types[type]!.properties).toContain(license);
    expect(compiled.types[type]!.properties).not.toContain('schema:version');
  }
  expect(compiled.types[application]!.properties).not.toContain(version);
  expect(compiled.types[release]!.properties).toContain('schema:datePublished');
  expect(compiled.properties[membership]).toMatchObject({
    datatype: 'wikibase-item',
    multivalued: false,
    targets: [application],
    relation: { inverse: 'rezics:softwareReleases', order: 'date' },
  });
  expect(Object.keys(compiled.properties[membership]!.relation!.inverseLabels!).sort()).toEqual(locales);
  expect(compiled.properties[current]).toMatchObject({
    datatype: 'wikibase-item',
    multivalued: false,
    targets: [release],
  });
  expect(compiled.properties[current]!.relation).toBeUndefined();
  expect(compiled.properties[version]).toMatchObject({ datatype: 'string', multivalued: false });
  expect(compiled.properties[license]).toMatchObject({ datatype: 'string', multivalued: true });
  for (const id of [membership, current, version, license]) {
    expect(compiled.properties[id]).toEqual(bundledRelease.properties[id]);
    expect(Object.keys(compiled.properties[id]!.labels).sort()).toEqual(locales);
    expect(compiled.types['wd:Q20631656']!.properties).not.toContain(id);
  }
});
