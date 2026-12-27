import { isDeepStrictEqual } from 'node:util';
import type { DiscoveryFilterDocument, FilterRelease } from '@rezics/filter';
import { assetEnrollment, assetKind, assetTypes, grid, modelCodes, triangles } from './asset-enrollment.ts';
import type { DiscoveryConsumerCaptureInput, DiscoveryRegistry } from './discovery.ts';
import { compileDiscoveryCapture } from './discovery-filter.ts';

export function hasAssetTypes(kinds: readonly string[]) {
  return assetTypes.every((type) => kinds.includes(type));
}

export function assetPopulationPlan(registry: DiscoveryRegistry, release: FilterRelease) {
  const kinds = registry.entries.filter((entry) => entry.owner === 'semantic').map((entry) => entry.kind);
  return hasAssetTypes(kinds) ? assetEnrollment(release) : undefined;
}

/** Only recognize the admitted flat conjunction. All values stay on the reader's own predicate. */
function assetRefinement(filter: DiscoveryFilterDocument | undefined) {
  if (!filter || !('and' in filter)) return false;
  const selected = filter.and.find((node) => 'type' in node)?.type.in;
  if (!selected || selected.length !== assetTypes.length || !hasAssetTypes(selected)) return false;
  const seen = new Set<string>();
  let kind: string | undefined;
  for (const leaf of filter.and) {
    if ('type' in leaf) continue;
    if (!('statement' in leaf)) return false;
    const s = leaf.statement;
    if (Object.keys(s).length !== 2 || seen.has(s.property)) return false;
    seen.add(s.property);
    if ('in' in s) {
      if (s.in.length !== 1) return false;
      if (s.property === assetKind) kind = s.in[0];
      else if (!modelCodes.includes(s.property)) return false;
    } else {
      if (s.range.type !== 'quantity') return false;
      if (s.property === triangles) {
        if (s.range.unit !== '1' || s.range.lte === undefined || s.range.gte !== undefined) return false;
      } else if (grid.get(s.property) !== s.range.unit || s.range.gte === undefined || s.range.gte !== s.range.lte)
        return false;
    }
  }
  if (filter.and.length !== seen.size + 1) return false;
  if (kind === 'model' && seen.has(triangles)) {
    if (seen.size === 2 || (seen.size === 4 && modelCodes.every((property) => seen.has(property)))) return seen;
  } else if (
    kind === 'sprite' &&
    seen.size === grid.size + 1 &&
    [...grid.keys()].every((property) => seen.has(property))
  )
    return seen;
  return false;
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
    capture.populationCoverage !== undefined
  )
    return;
  const required = enrollment ? [] : assetRefinement(capture.filterDocument);
  if (!required) return;
  const plan = assetPopulationPlan(registry, release);
  if (!plan || ![...required].every((id) => plan.overflowProperties?.includes(id))) return;
  const canonical = compileDiscoveryCapture(plan, registry, release);
  if (enrollment && !isDeepStrictEqual(capture, canonical)) return;
  return canonical;
}
