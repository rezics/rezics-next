import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import { bundledDigest, bundledRelease as release } from '@rezics/definitions/bundled';
import type { DiscoveryFilterDocument } from '@rezics/filter';
import { assetCoveragePlan, assetPopulationPlan } from '../../src/search/asset-population.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import {
  compileDiscoveryCapture,
  compileDiscoveryConsumerCapture,
  currentDiscoveryFilter,
} from '../../src/search/discovery-filter.ts';
import { compileCurrentFilter } from '../../src/search/current-filter-plan.ts';
import { holdsCurrentStatements } from '../../src/search/current-leaf.ts';
import type { IndexedStatement } from '../../src/search/source.ts';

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
const format = { statement: { property: 'schema:encodingFormat', in: ['model/gltf-binary'] } };
const licence = { statement: { property: 'rezics:licenseName', in: ['CC-BY-4.0'] } };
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

test('numeric and exact model refinements borrow one exact closure without widening either predicate', () => {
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
      format.statement.property,
      licence.statement.property,
    ]),
  );
  for (const leaves of [
    [types, kind('model'), budget('35000')],
    [types, kind('model'), budget('46080'), format, licence],
    [licence, format, budget('46079'), kind('model'), types],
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

test('only the fixed worker carries additional keys and earlier definitions keep their original meaning', () => {
  const plan = assetPopulationPlan(registry, release);
  assert.ok(plan);
  const parent = compileDiscoveryCapture(plan, registry, release);
  const numeric = parent.overflowProperties!.slice(0, -2);
  const old = { ...parent, overflowProperties: numeric };
  const meaning = { digest: bundledDigest, release };
  expect(compileDiscoveryCapture(old, registry, release)).toEqual(old);
  expect(assetCoveragePlan(old, registry, release, true)).toBeUndefined();
  for (const input of [
    old,
    { ...old, overflowProperties: [...numeric, format.statement.property] },
    { ...parent, overflowProperties: [...parent.overflowProperties!, 'schema:genre'] },
    { ...parent, pageSize: 10, size: 21 },
  ]) {
    for (const context of [registry, undefined]) {
      const { dependencyKeys } = compileDiscoveryConsumerCapture(input, meaning, context);
      const properties = dependencyKeys.flatMap((key) => (key.kind === 'property' ? [key.property] : []));
      expect(new Set(properties)).toEqual(new Set(numeric));
    }
  }
});

test('missing support for one refinement leaves the other released families available', () => {
  const model = visit(types, kind('model'), budget('46080'));
  const exact = visit(types, kind('model'), budget('46080'), format, licence);
  const sprite = visit(types, kind('sprite'), ...sheet);
  const without = (property: string) => ({
    ...release,
    properties: { ...release.properties, [property]: { datatype: 'quantity', units: [] } },
  });
  const noSheet = without('rezics:pixelHeight');
  const noModel = without('rezics:triangleCount');
  expect(assetCoveragePlan(sprite, registry, noSheet, false)).toBeUndefined();
  expect(assetCoveragePlan(exact, registry, noSheet, false)?.overflowProperties).toHaveLength(4);
  expect(assetCoveragePlan(sprite, registry, noModel, false)?.overflowProperties).toHaveLength(5);
  expect(assetCoveragePlan(model, registry, noModel, false)).toBeUndefined();
  for (const code of [format, licence]) {
    const partial = without(code.statement.property);
    const parent = assetCoveragePlan(model, registry, partial, false);
    expect(parent?.overflowProperties).toHaveLength(6);
    expect(assetCoveragePlan(sprite, registry, partial, false)).toEqual(parent);
    expect(assetCoveragePlan(exact, registry, partial, false)).toBeUndefined();
  }
});

test('other public searches cannot join asset enrollment', () => {
  expect(
    assetPopulationPlan(
      { ...registry, entries: registry.entries.filter((e) => e.kind !== 'rezics:AssetVersion') },
      release,
    ),
  ).toBeUndefined();
  const model = visit(types, kind('model'), budget('35000'));
  for (const capture of [
    visit(types, kind('model')),
    visit(types, kind('model'), budget('46080'), format),
    visit(types, kind('model'), budget('46080'), licence),
    visit(types, kind('model'), format, licence),
    visit(types, kind('sprite'), ...sheet, format, licence),
    visit(types, kind('model'), budget('46080'), format, {
      statement: { property: 'rezics:licenseName', in: ['CC-BY-4.0', 'MIT'] },
    }),
    visit(types, kind('model'), budget('46080'), { not: format }, licence),
    visit(types, kind('model'), budget('46080'), { or: [format, licence] }),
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

test('the exact ceiling, format and declared licence must all hold on one current Subject', () => {
  const capture = visit(types, kind('model'), budget('46080'), format, licence);
  assert.ok(assetCoveragePlan(capture, registry, release, false));
  const predicate = currentDiscoveryFilter(capture.filterDocument!, registry, 'rezics:AssetVersion', release);
  assert.ok(typeof predicate !== 'boolean');
  const plan = compileCurrentFilter(predicate);
  const glb = { property: 'schema:encodingFormat', value: 'model/gltf-binary' };
  const ccBy = { property: 'rezics:licenseName', value: 'CC-BY-4.0' };
  const matches = (amount: string, ...codes: IndexedStatement[]) => {
    const statements: IndexedStatement[] = [
      { property: 'rezics:assetKind', value: 'model' },
      { property: 'rezics:triangleCount', value: amount, facet: { kind: 'quantity', amount, unit: '1' } },
      ...codes,
    ];
    return plan.evaluate(
      plan.leaves.map((leaf) => {
        assert.ok(leaf.facet === 'statement');
        return holdsCurrentStatements(statements, leaf);
      }),
    );
  };
  expect(matches('46080', glb, ccBy)).toBe(true);
  expect(matches('46081', glb, ccBy)).toBe(false);
  expect(matches('30048', glb, { ...ccBy, value: 'cc-by-4.0' })).toBe(false);
  expect(matches('30048', { ...glb, value: 'model/gltf+json' }, ccBy)).toBe(false);
  // Each of these two versions holds exactly what its sibling lacks.
  expect([matches('30048', glb), matches('46080', ccBy)]).toEqual([false, false]);
});
