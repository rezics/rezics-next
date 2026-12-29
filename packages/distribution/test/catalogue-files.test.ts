import { expect, test } from 'bun:test';
import { catalogueFileIdentity, catalogueFileSources, type CatalogueFileStatement } from '../src/catalogue-files.ts';

const hash = 'a'.repeat(64);
const github = 'https://github.com/example/harbour/releases/download/v1.0/lantern.glb';
const mirror = 'https://cdn.example/lantern.glb';
const claim = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
const size = (amount: string) => claim('wdt:P3575', { amount, unit: 'http://www.wikidata.org/entity/Q8799' });
const sha = claim('schema:sha256', hash);
const checksum = { ...claim('wdt:P4092', hash.toUpperCase()), qualifiers: [claim('rezics:hashAlgorithm', 'SHA-256')] };
const location = (url: string, ...qualifiers: CatalogueFileStatement[]) => ({
  ...claim('schema:contentUrl', url),
  qualifiers,
});

test('one MediaObject can cite several origins, but independent package files never inherit a sibling checksum', () => {
  const rows = [location(github, claim('schema:encodingFormat', 'glTF')), location(mirror), checksum, size('+31.00')];
  const file = catalogueFileSources('schema:MediaObject', rows);
  expect(file.map((item) => item.source.kind)).toEqual(['github-release', 'https']);
  expect(file.map((item) => [item.status, item.sha256, item.size, item.format])).toEqual([
    ['complete', hash, 31, 'glTF'],
    ['complete', hash, 31, undefined],
  ]);
  const release = catalogueFileSources('rezics:PackageRelease', [
    ...rows.slice(2),
    location(github, sha, size('+31')),
    location(mirror),
  ]);
  expect(release.map((item) => item.status)).toEqual(['complete', 'partial']);
  expect(release[1]!.sha256).toBeUndefined();
});

test('conflicting or imprecise evidence never forms a verified mirror set', () => {
  for (const rows of [
    [location(github, sha, size('+32')), location(mirror), size('+31')],
    [location(github), checksum, size('+31.1')],
    [location(github, sha, size('+31')), location(mirror, claim('schema:sha256', 'b'.repeat(64)), size('+31'))],
    [location(github), checksum, size('+31'), size('+32')],
  ]) {
    const files = catalogueFileSources('schema:MediaObject', rows);
    expect(files.length).toBeGreaterThan(0);
    expect(files.every((file) => file.status === 'ambiguous' && file.sha256 === undefined)).toBe(true);
  }
  const elsewhere = catalogueFileSources('rezics:CreativeAsset', [
    location(github, sha, size('+12')),
    location(mirror, sha, size('+11')),
  ]);
  expect(elsewhere.map((file) => file.status)).toEqual(['ambiguous', 'ambiguous']);
  expect(
    catalogueFileSources('schema:MediaObject', [location(github), size('+31'), claim('wdt:P4092', hash)])[0]?.status,
  ).toBe('partial');
  expect(
    catalogueFileSources('schema:MediaObject', [
      location('http://cdn.example/file'),
      location('https://github.com/example/harbour'),
    ]),
  ).toEqual([]);
});

test('an embedded file can prove byte identity without acquiring a download URL from its package', () => {
  const claims = [checksum, size('+31')];
  expect(catalogueFileSources('schema:MediaObject', claims)).toEqual([]);
  expect(catalogueFileIdentity('schema:MediaObject', claims)).toEqual({ status: 'complete', sha256: hash, size: 31 });
  expect(catalogueFileIdentity('schema:MediaObject', [...claims, size('+32')])).toEqual({ status: 'ambiguous' });
  expect(catalogueFileIdentity('rezics:Package', claims)).toBeUndefined();
});
