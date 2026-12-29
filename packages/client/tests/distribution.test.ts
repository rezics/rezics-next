import { expect, test } from 'bun:test';
import { readPackagePlan } from '@rezics/distribution/catalogue';
import { distributionManifest } from '@rezics/distribution/manifest';
import { createKernelClient } from '../src/index.ts';
import { kernelCatalogue } from '../src/distribution.ts';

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
      const type = holder === kit ? 'Package' : holder === asset ? 'CreativeAsset' : 'PackageRelease';
      const record = {
        id: holder,
        type: 'rezics:' + type,
        revision: 1,
        context: 'global',
        release: 'definitions',
        statements: {},
      };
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
