// SPDX-License-Identifier: Apache-2.0
import { pickText } from './language.ts';
import {
  type AssetBucket,
  type AssetDiscovery,
  type AssetFacets,
  type AssetMatch,
  type AssetRef,
  type AssetSelection,
} from './asset-discovery.ts';

export const ASSET_BUCKET_LIMIT = 32;
export const ASSET_LIST_BUCKET_LIMIT = 12;

/** The native list reserves the category tree and five dynamic menus alongside its result slots. */
export function assetFacetCost(config: AssetDiscovery) {
  return config.categories.length + 5 * ASSET_LIST_BUCKET_LIMIT;
}

export type AssetVersionEvidence = {
  version: AssetRef & { versionLabel?: string };
  formats: { format: string; file?: AssetRef }[];
  licenses: string[];
  targets: (AssetRef & { versionConstraint?: string })[];
};

/** All input rows are independently admitted. Versions belong to this canonical asset only. */
export type AssetEvidence = {
  id: string;
  title: string;
  description?: string;
  kind?: string;
  subtypes: string[];
  authors: AssetRef[];
  versions: AssetVersionEvidence[];
};

type Dimension = 'channels' | 'categories' | 'formats' | 'licenses' | 'compatibility' | 'authors';

const scalar = (value: string): AssetRef => ({ id: value, label: value });
const identity = (row: AssetBucket) => JSON.stringify([row.id, row.versionConstraint]);
const fold = (value: string) => value.normalize('NFKC').toLowerCase();

/** Keep native order. Each root contributes at most once to a facet even if several versions match.
 * Every bucket applies all other dimensions, so a different value remains selectable. */
export function assetResults(
  config: AssetDiscovery,
  input: readonly AssetEvidence[],
  selection: AssetSelection | undefined,
  locale: string,
  complete: boolean,
  bucketLimit = ASSET_BUCKET_LIMIT,
) {
  const categories = new Map(config.categories.map((row) => [row.id, row]));
  const query = selection?.query && fold(selection.query);
  const selected = selection?.compatibleWith;
  const buckets = {
    channels: new Map<string, AssetBucket>(),
    categories: new Map<string, AssetBucket>(),
    formats: new Map<string, AssetBucket>(),
    licenses: new Map<string, AssetBucket>(),
    compatibility: new Map<string, AssetBucket>(),
    authors: new Map<string, AssetBucket>(),
  };
  const matches = new Map<string, AssetMatch>();
  let eligible = 0;
  for (const asset of input) {
    if (
      query &&
      ![asset.title, asset.description, ...asset.authors.map((ref) => ref.label)].some(
        (text) => text && fold(text).includes(query),
      )
    )
      continue;
    const seen = new Set<string>();
    function contribute(group: Dimension, ref: AssetBucket) {
      const key = identity(ref);
      const witness = group + key;
      if (seen.has(witness)) return;
      seen.add(witness);
      const values = buckets[group];
      values.set(key, complete ? { ...ref, count: (values.get(key)?.count ?? 0) + 1 } : ref);
    }
    const included = new Set<string>();
    for (const rule of config.categories) {
      if (!rule.kinds && !rule.subtypes) continue;
      if (rule.kinds && (!asset.kind || !rule.kinds.includes(asset.kind))) continue;
      if (rule.subtypes && !rule.subtypes.some((code) => asset.subtypes.includes(code))) continue;
      for (let key: string | undefined = rule.id; key && !included.has(key); key = categories.get(key)?.parent)
        included.add(key);
    }
    const category = !selection?.category || included.has(selection.category);
    const author = !selection?.author || asset.authors.some((ref) => ref.id === selection.author);
    if (author && category) eligible++;
    for (const candidate of asset.versions.length ? asset.versions : [undefined]) {
      const targets = candidate?.targets ?? [];
      const formats = candidate?.formats ?? [];
      const licenses = candidate?.licenses ?? [];
      const target = targets.find((ref) =>
        selected
          ? ref.id === selected.id &&
            (!selected.versionConstraint || selected.versionConstraint === ref.versionConstraint)
          : !selection?.channel || ref.id === selection.channel,
      );
      const license = licenses.find((code) => !selection?.licenses || selection.licenses.includes(code));
      const file = formats.find(({ format }) => !selection?.formats || selection.formats.includes(format));
      const channel = !selection?.channel || targets.some((ref) => ref.id === selection.channel);
      const compatible = !selected || !!target;
      const licensed = !selection?.licenses || !!license;
      const encoded = !selection?.formats || !!file;
      const version = channel && compatible && licensed && encoded;
      if (author && version)
        for (const id of included)
          contribute('categories', { id, label: pickText(categories.get(id)!.title, locale).text });
      if (category && version) for (const ref of asset.authors) contribute('authors', ref);
      if (!author || !category) continue;
      if (compatible && licensed && encoded) for (const { id, label } of targets) contribute('channels', { id, label });
      if (channel && licensed && encoded) for (const ref of targets) contribute('compatibility', ref);
      if (channel && compatible && encoded) for (const code of licenses) contribute('licenses', scalar(code));
      if (channel && compatible && licensed) for (const ref of formats) contribute('formats', scalar(ref.format));
      if (!version || matches.has(asset.id)) continue;
      const preferred = selection?.category && categories.get(selection.category);
      const subtype =
        (preferred && asset.subtypes.find((code) => preferred.subtypes?.includes(code))) || asset.subtypes[0];
      matches.set(asset.id, {
        ...(asset.kind ? { kind: asset.kind } : {}),
        ...(subtype ? { subtype } : {}),
        ...(candidate ? { version: candidate.version } : {}),
        ...(file ? file : {}),
        ...(license ? { license } : {}),
        ...(target ? { compatibleWith: target } : {}),
        authors: asset.authors,
      });
    }
  }
  const clipped: Exclude<Dimension, 'categories'>[] = [];
  function options(group: Dimension, selected: string[] = []) {
    const all = [...buckets[group].values()];
    if (group === 'categories') return all;
    if (all.length > bucketLimit) clipped.push(group);
    const priority = (item: AssetBucket) =>
      group === 'compatibility' &&
      selection?.compatibleWith?.versionConstraint &&
      selection.compatibleWith.id === item.id &&
      selection.compatibleWith.versionConstraint === item.versionConstraint
        ? 2
        : Number(selected.includes(item.id));
    return all
      .sort((a, b) => priority(b) - priority(a) || a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
      .slice(0, bucketLimit);
  }
  const facets: AssetFacets = {
    ...(complete ? { total: matches.size } : {}),
    categories: options('categories'),
    channels: options('channels', selection?.channel ? [selection.channel] : []),
    formats: options('formats', selection?.formats),
    licenses: options('licenses', selection?.licenses),
    compatibility: options('compatibility', selected ? [selected.id] : []),
    authors: options('authors', selection?.author ? [selection.author] : []),
  };
  if (clipped.length) facets.truncated = clipped;
  return { matches, facets, eligible };
}
