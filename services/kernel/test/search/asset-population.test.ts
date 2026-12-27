import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import { bundledDigest, bundledRelease as release } from '@rezics/definitions/bundled';
import type { DiscoveryFilterDocument } from '@rezics/filter';
import { assetCoveragePlan, assetPopulationPlan } from '../../src/search/asset-population.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { compileDiscoveryCapture, compileDiscoveryConsumerCapture } from '../../src/search/discovery-filter.ts';

const noRead = async (): Promise<never> => {
  throw new Error('Compiling a registration must not read candidates');
};
const registry = createDiscoveryRegistry({
  release,
  semantic: {
    source: { read: noRead, count: noRead },
    hydrate: noRead,
    icons: Object.fromEntries(Object.keys(release.types).map((type) => [type, 'catalogue'])),
  },
  accounts: {
    source: { read: noRead, count: noRead, page: noRead },
    hydrate: noRead,
    labels: { en: 'Accounts' },
    icon: 'account',
  },
});
const types = { type: { in: ['rezics:CreativeAsset', 'rezics:AssetVersion'] } };
const kind = (value: string) => ({ statement: { property: 'rezics:assetKind', in: [value] } });
const budget = (lte: string) =>
  ({ statement: { property: 'rezics:triangleCount', range: { type: 'quantity', unit: '1', lte } } }) as const;
const cell = (key: string, value: string, unit = '1') =>
  ({ statement: { property: 'rezics:' + key, range: { type: 'quantity', unit, gte: value, lte: value } } }) as const;
const px = 'https://rezics.com/vocab/pixel';
const sheet = [
  cell('spriteColumns', '4'),
  cell('spriteRows', '2'),
  cell('pixelWidth', '128', px),
  cell('pixelHeight', '64', px),
];
const visit = (...and: DiscoveryFilterDocument[]) =>
  compileDiscoveryCapture(
    {
      representation: 'discovery-v1',
      comparator: 'mixed-public-v1',
      filterDocument: { and },
      text: undefined,
      sort: 'name',
      size: 21,
      pageSize: 10,
    },
    registry,
    release,
  );

test('both numeric refinements borrow one exact closure without widening either predicate', () => {
  const plan = assetPopulationPlan(registry, release);
  assert.ok(plan);
  const parent = compileDiscoveryCapture(plan, registry, release);
  expect(assetCoveragePlan(parent, registry, release, true)).toEqual(parent);
  const meaning = { digest: bundledDigest, release };
  const keys = compileDiscoveryConsumerCapture(parent, meaning, registry).dependencyKeys;
  expect(compileDiscoveryConsumerCapture(parent, meaning, undefined).dependencyKeys).toEqual(keys);
  expect(new Set(parent.overflowProperties)).toEqual(
    new Set([
      'rezics:assetKind',
      'rezics:triangleCount',
      'rezics:pixelWidth',
      'rezics:pixelHeight',
      'rezics:spriteColumns',
      'rezics:spriteRows',
    ]),
  );
  for (const leaves of [
    [types, kind('model'), budget('35000')],
    [types, budget('0'), kind('model')],
    [types, kind('sprite'), ...sheet],
  ]) {
    const reader = visit(...leaves);
    expect(assetCoveragePlan(reader, registry, release, false)).toEqual(parent);
    expect(reader.filterDocument).toEqual({ and: leaves });
    expect(reader.overflowProperties).toHaveLength(leaves.length - 1);
    for (const key of compileDiscoveryConsumerCapture(reader, meaning, undefined).dependencyKeys)
      expect(keys).toContainEqual(key);
  }
});

test('unavailable fields and other public searches cannot join numeric asset enrollment', () => {
  const properties = { ...release.properties, 'rezics:pixelHeight': { datatype: 'quantity', units: ['1'] } };
  expect(assetPopulationPlan(registry, { ...release, properties })).toBeUndefined();
  expect(
    assetPopulationPlan(
      { ...registry, entries: registry.entries.filter((e) => e.kind !== 'rezics:AssetVersion') },
      release,
    ),
  ).toBeUndefined();
  const model = visit(types, kind('model'), budget('35000'));
  for (const capture of [
    visit(types, kind('model')),
    visit(types, kind('sprite'), ...sheet.slice(1)),
    visit(types, kind('sprite'), budget('35000')),
    visit(types, kind('model'), { not: budget('35000') }),
    visit(types, kind('model'), cell('triangleCount', '35000')),
    visit({ type: { in: ['rezics:AssetVersion'] } }, kind('model'), budget('35000')),
    { ...model, size: 20 },
    { ...model, after: ['name', 'id'] },
    { ...model, text: { kind: 'term' as const, value: 'lantern' } },
    { ...model, sort: 'id' as const },
  ])
    expect(assetCoveragePlan(capture, registry, release, false)).toBeUndefined();
  expect(assetCoveragePlan(model, registry, release, true)).toBeUndefined();
});
