import { expect, test } from 'bun:test';
import { admitFilter } from '@rezics/filter';
import { bundledRelease } from '@rezics/definitions/bundled';
import { newId } from '../../src/route/route.ts';
import { assetListScopeFilter } from '../../src/zones/membership.ts';

test('an asset version must belong to its Zone and to the admitted parent window', () => {
  const scopes = ['catalogue/assets', 'catalogue/packages'];
  const version = { type: { in: ['rezics:AssetVersion'] } };
  const parent = { statement: { property: 'rezics:versionOfAsset', in: [newId(1), newId(2)] } };
  const predicate = { and: [version, parent] };
  const combined = assetListScopeFilter(scopes, predicate)!;
  expect(admitFilter(combined, bundledRelease)).toMatchObject({
    and: [version, parent, { or: scopes.map((id) => bundledRelease.filters![id]!.filter) }],
  });
  expect(assetListScopeFilter([], predicate)).toBeNull();
  expect(assetListScopeFilter(scopes, parent)).toBeNull();
});
