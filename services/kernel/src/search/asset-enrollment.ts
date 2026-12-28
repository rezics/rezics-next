import { isDeepStrictEqual } from 'node:util';
import { validateDiscoveryFilter, type DiscoveryFilterDocument, type FilterRelease } from '@rezics/filter';
import type { DiscoveryConsumerCaptureInput } from './discovery.ts';
import { codeFacet } from './facets.ts';

export const assetTypes = ['rezics:CreativeAsset', 'rezics:AssetVersion'] as const;
export const assetKind = 'rezics:assetKind';
export const triangles = 'rezics:triangleCount';
const modelCodeProperties = ['schema:encodingFormat', 'rezics:licenseName'] as const;
export const modelCodes: readonly string[] = modelCodeProperties;
const commonFacetProperties = ['schema:inLanguage', assetKind, ...modelCodeProperties, 'rezics:assetSubtype'] as const;
export const modelFacetProperties = [...commonFacetProperties, 'rezics:skinningMethod', 'rezics:usesRig'] as const;
export const spriteFacetProperties = [...commonFacetProperties, 'rezics:colorSpace', 'rezics:alphaMode'] as const;
const pixel = 'https://rezics.com/vocab/pixel';
export const grid: ReadonlyMap<string, string> = new Map([
  ['rezics:spriteColumns', '1'],
  ['rezics:spriteRows', '1'],
  ['rezics:pixelWidth', pixel],
  ['rezics:pixelHeight', pixel],
]);

/** One registration covers the released families. Codes invalidate it without restricting its candidates. */
export function assetEnrollment(release: FilterRelease): DiscoveryConsumerCaptureInput | undefined {
  const available = (id: string) => assetTypes.every((type) => release.types[type]?.facets?.includes(id));
  if (!available(assetKind)) return;
  const types = { type: { in: assetTypes } };
  const arms: DiscoveryFilterDocument[] = [];
  const overflowProperties = [assetKind];
  function family(kind: string, measurements: ReadonlyMap<string, string>, gte: string) {
    if (![...measurements.keys()].every(available)) return;
    const arm: DiscoveryFilterDocument = {
      and: [
        { statement: { property: assetKind, in: [kind] } },
        ...Array.from(measurements, ([property, unit]) => ({
          statement: { property, range: { type: 'quantity' as const, unit, gte } },
        })),
      ],
    };
    if (validateDiscoveryFilter({ and: [types, arm] }, release, new Set(assetTypes)).length) return;
    arms.push(arm);
    overflowProperties.push(...measurements.keys());
  }
  family('model', new Map([[triangles, '1']]), '0');
  family('sprite', grid, '1');
  if (!arms.length) return;
  if (overflowProperties.includes(triangles) && modelCodes.every((id) => available(id) && codeFacet(release, id)))
    overflowProperties.push(...modelCodes);
  return {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    filterDocument: { and: [types, arms.length === 1 ? arms[0]! : { or: arms }] },
    overflowProperties,
    text: undefined,
    sort: 'name',
    size: 3,
    pageSize: 1,
  };
}

/** Rebuild the entire fixed root on both sides of custody. Earlier numeric-only definitions keep their keys. */
export function assetEnrollmentCodes(input: DiscoveryConsumerCaptureInput, release: FilterRelease): readonly string[] {
  const properties = input.overflowProperties;
  if (
    input.size !== 3 ||
    input.pageSize !== 1 ||
    !Array.isArray(properties) ||
    !modelCodes.every((id) => properties.includes(id))
  )
    return [];
  const { filter: _compiled, ...root } = input;
  return isDeepStrictEqual(root, assetEnrollment(release)) ? modelCodes : [];
}
