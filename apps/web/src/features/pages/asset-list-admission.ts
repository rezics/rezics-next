import * as v from 'valibot';
import {
  ASSET_LIST_BUCKET_LIMIT,
  ASSET_CATEGORY_LIMIT,
  ASSET_VALUE_LIMIT,
  type AssetFacets,
  type AssetMatch,
} from '@rezics/composition';

const id = v.pipe(v.string(), v.uuid());
const label = v.pipe(v.string(), v.minLength(1), v.maxLength(512));
const value = v.pipe(v.string(), v.minLength(1), v.maxLength(ASSET_VALUE_LIMIT));
const total = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const ref = v.strictObject({ id, label });
const target = v.strictObject({ id, label, versionConstraint: v.exactOptional(value) });
const witness: v.GenericSchema<AssetMatch> = v.pipe(
  v.strictObject({
    kind: v.exactOptional(value),
    subtype: v.exactOptional(value),
    format: v.exactOptional(value),
    license: v.exactOptional(value),
    version: v.exactOptional(v.strictObject({ id, label, versionLabel: v.exactOptional(value) })),
    file: v.exactOptional(ref),
    compatibleWith: v.exactOptional(target),
    authors: v.pipe(v.array(ref), v.maxLength(32)),
  }),
  v.check((row) => !row.file || !!row.format),
  v.check((row) => !!row.version || (!row.file && !row.format && !row.license && !row.compatibleWith)),
);
const count = v.exactOptional(total);
const names = v.pipe(v.array(v.strictObject({ id, label, count })), v.maxLength(ASSET_LIST_BUCKET_LIMIT));
const terms = v.pipe(v.array(v.strictObject({ id: value, label, count })), v.maxLength(ASSET_LIST_BUCKET_LIMIT));
const facets: v.GenericSchema<AssetFacets> = v.strictObject({
  total: v.exactOptional(total),
  truncated: v.exactOptional(
    v.pipe(v.array(v.picklist(['authors', 'channels', 'compatibility', 'formats', 'licenses'])), v.maxLength(5)),
  ),
  channels: names,
  authors: names,
  compatibility: v.pipe(v.array(v.strictObject({ ...target.entries, count })), v.maxLength(ASSET_LIST_BUCKET_LIMIT)),
  categories: v.pipe(
    v.array(v.strictObject({ id: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,64}$/)), label, count })),
    v.maxLength(ASSET_CATEGORY_LIMIT),
  ),
  formats: terms,
  licenses: terms,
});

export function readAssetMatch(input: unknown) {
  const result = v.safeParse(witness, input);
  return result.success ? result.output : undefined;
}
export function readAssetFacets(input: unknown) {
  const result = v.safeParse(facets, input);
  if (!result.success) return;
  const { output } = result;
  for (const group of [
    output.channels,
    output.authors,
    output.categories,
    output.compatibility,
    output.formats,
    output.licenses,
  ]) {
    const seen = new Set<string>();
    for (const term of group) {
      const key = JSON.stringify([term.id, term.versionConstraint]);
      if (seen.has(key) || (term.count === undefined) !== (output.total === undefined)) return;
      seen.add(key);
    }
  }
  return output;
}
