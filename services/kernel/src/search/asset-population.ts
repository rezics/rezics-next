import { isDeepStrictEqual } from 'node:util';
import { validateDiscoveryFilter, type DiscoveryFilterDocument, type FilterRelease } from '@rezics/filter';
import type { DiscoveryConsumerCaptureInput, DiscoveryRegistry } from './discovery.ts';
import { compileDiscoveryCapture } from './discovery-filter.ts';

const types = ['rezics:CreativeAsset', 'rezics:AssetVersion'];
const kind = 'rezics:assetKind';
const triangles = 'rezics:triangleCount';
const pixel = 'https://rezics.com/vocab/pixel';
const grid = new Map([
  ['rezics:spriteColumns', '1'],
  ['rezics:spriteRows', '1'],
  ['rezics:pixelWidth', pixel],
  ['rezics:pixelHeight', pixel],
]);

export function hasAssetTypes(kinds: readonly string[]) {
  return types.every((type) => kinds.includes(type));
}

function minimum(property: string, unit: string, gte: string): DiscoveryFilterDocument {
  return { statement: { property, range: { type: 'quantity', unit, gte } } };
}

/** One stable compiler closure. Its results are never returned to a visitor. */
export function assetPopulationPlan(
  registry: DiscoveryRegistry,
  release: FilterRelease,
): DiscoveryConsumerCaptureInput | undefined {
  const kinds = new Set(registry.entries.filter((entry) => entry.owner === 'semantic').map((entry) => entry.kind));
  const properties = [kind, triangles, ...grid.keys()];
  if (!types.every((type) => kinds.has(type) && properties.every((id) => release.types[type]?.facets?.includes(id))))
    return;
  const filterDocument: DiscoveryFilterDocument = {
    and: [
      { type: { in: types } },
      {
        or: [
          { and: [{ statement: { property: kind, in: ['model'] } }, minimum(triangles, '1', '0')] },
          {
            and: [
              { statement: { property: kind, in: ['sprite'] } },
              ...Array.from(grid, ([property, unit]) => minimum(property, unit, '1')),
            ],
          },
        ],
      },
    ],
  };
  if (validateDiscoveryFilter(filterDocument, release, kinds).length) return;
  return {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    filterDocument,
    text: undefined,
    sort: 'name',
    size: 3,
    pageSize: 1,
  };
}

/** Only the two ordinary numeric refinements can request this registration. Keep the admitted AST intact. */
function numericAssetFilter(filter: DiscoveryFilterDocument | undefined) {
  if (!filter || !('and' in filter)) return false;
  const leaves = filter.and;
  const selected = leaves.find((node) => 'type' in node)?.type.in;
  if (!selected || selected.length !== types.length || !hasAssetTypes(selected)) return false;
  const values = new Set<string>();
  let assetKind: string | undefined;
  for (const leaf of leaves) {
    if ('type' in leaf) continue;
    if (!('statement' in leaf)) return false;
    const s = leaf.statement;
    if (Object.keys(s).length !== 2) return false;
    if ('in' in s) {
      if (s.property !== kind || s.in.length !== 1) return false;
      assetKind = s.in[0];
    } else {
      if (s.range.type !== 'quantity') return false;
      if (s.property === triangles) {
        if (s.range.unit !== '1' || s.range.lte === undefined || s.range.gte !== undefined) return false;
      } else if (grid.get(s.property) !== s.range.unit || s.range.gte === undefined || s.range.gte !== s.range.lte)
        return false;
      values.add(s.property);
    }
  }
  if (leaves.length !== values.size + 2) return false;
  return assetKind === 'model'
    ? values.size === 1 && values.has(triangles)
    : assetKind === 'sprite' && values.size === grid.size && !values.has(triangles);
}

export function assetCoveragePlan(
  capture: DiscoveryConsumerCaptureInput,
  registry: DiscoveryRegistry,
  release: FilterRelease,
  enrollment: boolean,
) {
  if (
    capture.sort !== 'name' ||
    capture.text !== undefined ||
    capture.textField !== undefined ||
    capture.creditQualifiers !== undefined ||
    capture.boost !== undefined ||
    capture.pageSize === undefined ||
    capture.size !== Math.min(200, 2 * capture.pageSize + 1) ||
    capture.after !== undefined ||
    capture.feedIntroductions !== undefined ||
    (!enrollment && !numericAssetFilter(capture.filterDocument))
  )
    return;
  const plan = assetPopulationPlan(registry, release);
  if (!plan) return;
  const canonical = compileDiscoveryCapture(plan, registry, release);
  if (enrollment && !isDeepStrictEqual(capture, canonical)) return;
  return canonical;
}
