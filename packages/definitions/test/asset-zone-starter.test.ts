import { expect, test } from 'bun:test';
import { planReads, platformRegistry, selectListPage, validateZoneStarter } from '@rezics/composition';
import assets from '../presentation/asset/zone.json';
import { bundledRelease } from '../src/bundled.ts';

const page = (route: string) => assets.pages.find((candidate) => candidate.route === route)!.document;

test('the personal list intersects Everything with the same four types as the public catalogue', () => {
  const saved = bundledRelease.filters!;
  expect(validateZoneStarter(platformRegistry, assets, { filters: new Set(Object.keys(saved)) })).toEqual([]);
  const types = ['rezics:CreativeAsset', 'rezics:AssetVersion', 'rezics:Package', 'rezics:PackageRelease'];
  expect(assets.scope.map((id) => saved[id]?.filter)).toEqual([
    { type: { in: types.slice(0, 2) } },
    { type: { in: types.slice(2) } },
  ]);
  const { reads } = planReads(platformRegistry, page('my-assets'), { subject: null });
  expect(Object.values(reads)).toEqual([
    {
      kind: 'members',
      source: { kind: 'everything' },
      filter: JSON.stringify({ type: { in: types } }),
      sort: 'id',
      limit: 12,
    },
  ]);
});

test('selecting GLB narrows only the exact version read, even on a continued page', () => {
  const document = selectListPage(page('asset-versions'), { tabs: { formats: 'glb' } });
  const continuation = { node: 'glb', cursor: 'next-page' };
  const { reads } = planReads(platformRegistry, document, { subject: null, continuation });
  expect(Object.values(reads)).toEqual([
    {
      kind: 'search',
      body: {
        filter: {
          and: [
            { type: { in: ['rezics:AssetVersion'] } },
            { statement: { property: 'schema:encodingFormat', in: ['GLB', 'model/gltf-binary'] } },
          ],
        },
        sort: 'name',
        limit: 12,
      },
      cursor: continuation.cursor,
    },
  ]);
});
