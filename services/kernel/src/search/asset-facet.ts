import { validateFilter, type FilterDocument } from '@rezics/filter';
import type { PublicFilterProjectionMeaning } from '../semantic/index.ts';
import { assetKind, assetTypes, grid, triangles } from './asset-enrollment.ts';
import type { FacetNativePlan } from './facet-discovery-native.ts';
import { codeFacet } from './facets.ts';

const common = [
  'schema:inLanguage',
  assetKind,
  'schema:encodingFormat',
  'rezics:licenseName',
  'rezics:assetSubtype',
] as const;
const model = [...common, 'rezics:skinningMethod', 'rezics:usesRig'] as const;
const sprite = [...common, 'rezics:colorSpace', 'rezics:alphaMode'] as const;
export type AssetFacetProperty = (typeof model)[number] | (typeof sprite)[number];

function supported(property: string, kind: string | undefined): property is AssetFacetProperty {
  const properties: readonly string[] = kind === 'model' ? model : kind === 'sprite' ? sprite : [];
  return properties.includes(property);
}

/** Reconstruct only an admitted public asset operand. The value job never supplies a filter. */
export function assetFacetPlan(
  property: string,
  filter: FilterDocument | undefined,
  meaning: PublicFilterProjectionMeaning,
): (FacetNativePlan & { property: AssetFacetProperty }) | undefined {
  if (!filter || !('and' in filter)) return;
  const { digest, release } = meaning;
  const shared = (key: string) => assetTypes.every((type) => release.types[type]?.facets?.includes(key));
  const types = filter.and.find((leaf) => 'type' in leaf)?.type.in;
  if (!types || types.length !== assetTypes.length || !assetTypes.every((type) => types.includes(type))) return;
  if (!shared(property) || validateFilter(filter, release).length) return;
  const item = (key: string) => key === 'rezics:usesRig';
  const valueField = (key: string) =>
    item(key) ? release.properties[key]?.datatype === 'wikibase-item' : codeFacet(release, key);
  let kind: string | undefined;
  const seen = new Set<string>();
  const ranges = new Set<string>();
  for (const leaf of filter.and) {
    if ('type' in leaf) continue;
    if (!('statement' in leaf)) return;
    const field = leaf.statement;
    const id = field.property;
    if (Object.keys(field).length !== 2 || seen.has(id) || !shared(id)) return;
    seen.add(id);
    if ('in' in field) {
      if (!valueField(id)) return;
      if (id === assetKind && field.in.length === 1) kind = field.in[0];
    } else {
      const range = field.range;
      if (range.type !== 'quantity') return;
      const { unit, gte, lte } = range;
      if (id === triangles) {
        if (unit !== '1' || [gte, lte].some((n) => n !== undefined && !/^\d+$/.test(n))) return;
      } else if (grid.get(id) !== unit || gte === undefined || gte !== lte || !/^[1-9]\d*$/.test(gte)) return;
      ranges.add(id);
    }
  }
  if (filter.and.length !== seen.size + 1 || !supported(property, kind) || !valueField(property)) return;
  for (const id of seen) if (!ranges.has(id) && !supported(id, kind)) return;
  if (
    ranges.size &&
    (kind === 'model'
      ? ranges.size !== 1 || !ranges.has(triangles)
      : ranges.size !== grid.size || ranges.has(triangles))
  )
    return;
  return {
    filterDocument: filter,
    text: undefined,
    property,
    valueKind: item(property) ? 'item' : 'code',
    meaning: { digest, release },
  };
}
