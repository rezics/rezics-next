import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { catalogueSnapshot, readPackagePlan, readCatalogueFiles, type CatalogueRecord } from '../src/catalogue.ts';
import { kernelCatalogue } from '../src/kernel.ts';
import { distributionManifest } from '../src/manifest.ts';

function entry(id: string, type: string, links: Record<string, string> = {}): CatalogueRecord {
  const statements = Object.fromEntries(
    Object.entries(links).map(([term, content]) => {
      const key = 'rezics:' + term;
      return [
        key,
        [
          {
            id: id + '-' + term,
            rank: 'normal',
            property: { id: key, data_type: 'wikibase-item' },
            value: { type: 'value', content },
          },
        ],
      ];
    }),
  );
  return { id, label: id, type: 'rezics:' + type, context: 'global', release: 'definitions', revision: 1, statements };
}
const kit = entry('kit', 'Package', { requires: 'game' });
const edition = entry('kit-2', 'PackageRelease', { releaseOfPackage: 'kit' });
const game = entry('game', 'Game');

test('manifest review follows sparse contents beyond the Subject preview and reports a stalled relation', async () => {
  const kit = '018943aa-abcd-4abc-9abc-0123456789ab';
  const id = '018943aa-abcd-4abc-9abc-0123456789ac';
  const asset = '018943aa-abcd-4abc-9abc-0123456789ad';
  const platform = '018943aa-abcd-4abc-9abc-0123456789ae';
  const queries: string[] = [];
  let stalled = false;
  const fetcher = (async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const holder = url.pathname.split('/')[3]!;
    const property = url.searchParams.get('property');
    if (!property) {
      const record = entry(holder, holder === kit ? 'Package' : holder === asset ? 'CreativeAsset' : 'PackageRelease');
      return Response.json({ subject: { ...record, labels: { en: holder }, relationCounts: {} } });
    }
    queries.push(property);
    const after = url.searchParams.get('cursor');
    const later = holder === id && property === 'rezics:includesAsset';
    const listing = holder === asset && property === 'rezics:distributedOn';
    const target =
      holder === id && property === 'rezics:releaseOfPackage'
        ? kit
        : later && after
          ? asset
          : listing
            ? platform
            : null;
    const statement = {
      id: property,
      rank: 'normal',
      property: { id: property, data_type: 'wikibase-item' },
      value: { type: 'value', content: target },
      rezics: { release: 'definitions' },
      qualifiers: listing
        ? [{ property: { id: 'rezics:purchaseUrl' }, value: { type: 'value', content: 'https://store.example/kit' } }]
        : [],
    };
    return Response.json({
      relations: target ? [{ target, summary: { id: target }, statement }] : [],
      next: later && (!after || stalled) ? 'following' : null,
      freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
    });
  }) as typeof fetch;
  const source = kernelCatalogue(createKernelClient('https://kernel.invalid', { fetch: fetcher }));
  const plan = await readPackagePlan(source, { ids: [id] });
  expect(plan.entries.find((row) => row.id === id)?.contentsPartial).toBe(true);
  expect(queries).not.toContain('rezics:includesAsset');
  const review = await distributionManifest(source, plan);
  expect(review.omissions).toEqual([]);
  expect(review.links).toEqual([{ from: id, property: 'rezics:includesAsset', to: asset }]);
  expect(review.nodes.find((row) => row.id === asset)?.rights.listings).toMatchObject([{ platformId: platform }]);
  stalled = true;
  expect((await distributionManifest(source, plan)).omissions).toEqual([id]);
});

test('only exact release facts enter the lock, and missing or foreign facts cannot prove a solution', async () => {
  const solve = (...rows: CatalogueRecord[]) =>
    readPackagePlan(catalogueSnapshot([kit, ...rows], true), { ids: ['kit'] });
  expect((await solve(game)).result.status).toBe('blocked');
  expect((await solve(edition, game)).result.status).toBe('resolved');
  for (const row of [
    { ...edition, context: 'foreign' },
    { ...edition, incomplete: ['rezics:requires'] },
    { ...edition, release: 'other' },
  ]) {
    const plan = await solve(row);
    expect(plan.result.status).toBe('incomplete');
    expect(plan.result.lock).toBeUndefined();
  }
});

test('a recommended release with missing external evidence cannot displace the mandatory selection', async () => {
  const required = entry('kit-2', 'PackageRelease', { releaseOfPackage: 'kit', recommends: 'extra' });
  const extra = entry('extra', 'Package');
  const dlc = entry('extra-1', 'PackageRelease', { releaseOfPackage: 'extra', requires: 'game' });
  const source = catalogueSnapshot([kit, required, extra, dlc, game], true);
  const skipped = await readPackagePlan(source, { ids: ['kit'], optional: 'recommended' });
  expect(skipped.result.lock?.releases).toEqual([{ packageId: 'kit', releaseId: 'kit-2' }]);
  expect(skipped.result.skipped.some((issue) => issue.code === 'missing-external')).toBe(true);
  const missing = await readPackagePlan(source, { ids: ['kit', 'extra'] });
  expect(missing.result.status).toBe('incomplete');
  expect(missing.result.lock).toBeUndefined();
  const resolved = await readPackagePlan(source, { ids: ['kit', 'extra'], external: [{ packageId: 'game' }] });
  expect(resolved.result.lock?.releases).toHaveLength(2);
});

test('file manifests detect revision changes and retain uncertainty about a linked file', async () => {
  const release = entry('kit-2', 'PackageRelease', { releaseOfPackage: 'kit', hasFile: 'file' });
  const file = { ...entry('file', 'File'), type: 'schema:MediaObject', incomplete: ['wdt:P4092'] };
  const source = catalogueSnapshot([kit, release, file], true);
  const plan = await readPackagePlan(source, { ids: ['kit'] });
  expect((await readCatalogueFiles(source, release)).partial).toBe(true);
  const manifest = await distributionManifest(source, plan);
  expect(manifest.omissions).toEqual(['file']);
  expect(manifest.nodes.find((row) => row.id === 'file')?.artifacts).toEqual([]);
  const edited = catalogueSnapshot([kit, { ...release, revision: 2 }, file], true);
  await expect(distributionManifest(edited, plan)).rejects.toThrow('changed');
});
