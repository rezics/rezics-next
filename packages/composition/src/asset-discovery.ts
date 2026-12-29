// SPDX-License-Identifier: Apache-2.0
import * as Type from './schema-builders.ts';
import { localizedText, NODE_ID, plainText, PLAIN_TEXT, SUBJECT_ID_PATTERN } from './strings.ts';
import type { CompositionNode } from './registry.ts';

export type AssetCategory = {
  id: string;
  parent?: string;
  title: string | Record<string, string>;
  kinds?: string[];
  subtypes?: string[];
};

export type AssetDiscovery = { kind: 'asset'; categories: AssetCategory[] };
export type AssetSelection = {
  node: string;
  query?: string;
  channel?: string;
  category?: string;
  formats?: string[];
  licenses?: string[];
  compatibleWith?: { id: string; versionConstraint?: string };
  author?: string;
  sort?: 'name' | 'collections';
};

export type AssetRef = { id: string; label: string };
export type AssetMatch = {
  kind?: string;
  subtype?: string;
  version?: AssetRef & { versionLabel?: string };
  file?: AssetRef;
  format?: string;
  license?: string;
  compatibleWith?: AssetRef & { versionConstraint?: string };
  authors: AssetRef[];
};
export type AssetBucket = AssetRef & { count?: number; versionConstraint?: string };
export type AssetFacets = {
  total?: number;
  truncated?: ('channels' | 'authors' | 'formats' | 'licenses' | 'compatibility')[];
  channels: AssetBucket[];
  categories: AssetBucket[];
  formats: AssetBucket[];
  licenses: AssetBucket[];
  compatibility: AssetBucket[];
  authors: AssetBucket[];
};

const closed = { additionalProperties: false };
export const ASSET_CATEGORY_LIMIT = 48;
export const ASSET_SELECTION_LIMIT = 8;
export const ASSET_VALUE_LIMIT = 120;
export const ASSET_QUERY_LIMIT = 80;
const values = () =>
  Type.Array(plainText({ maxLength: ASSET_VALUE_LIMIT }), { minItems: 1, maxItems: 20, uniqueItems: true });
const category = Type.Object(
  {
    id: plainText({ maxLength: 64 }),
    parent: Type.Optional(plainText({ maxLength: 64 })),
    title: localizedText({ maxLength: 120 }),
    kinds: Type.Optional(values()),
    subtypes: Type.Optional(values()),
  },
  closed,
);
export const assetDiscoveryProp = Type.Object(
  {
    kind: Type.Literal('asset'),
    categories: Type.Array(category, { minItems: 1, maxItems: ASSET_CATEGORY_LIMIT }),
  },
  closed,
);

function record(value: unknown): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === null || Object.getPrototypeOf(value) === Object.prototype)
  );
}
function text(value: unknown, limit = ASSET_VALUE_LIMIT): value is string {
  return (
    typeof value === 'string' &&
    !!value &&
    value.trim() === value &&
    value.length <= limit &&
    PLAIN_TEXT.test(value) &&
    !/[\t\n]/u.test(value)
  );
}
const subject = new RegExp(SUBJECT_ID_PATTERN, 'u');
const subjectId = (value: unknown): value is string => typeof value === 'string' && subject.test(value);
const nodeId = (value: unknown): value is string => typeof value === 'string' && NODE_ID.test(value);

export type AssetList = CompositionNode & {
  type: 'TypeList';
  props: {
    discovery: AssetDiscovery;
    types: ['rezics:CreativeAsset'];
    paged: true;
    sort: 'name' | 'collections';
    limit: number;
  };
};

/** A category is a kind and subtype predicate or a group of named child categories. */
export function isAssetList(node: unknown): node is AssetList {
  if (!record(node) || !record(node.props) || !nodeId(node.props.id)) return false;
  const { types, discovery, paged, sort, geo, limit } = node.props;
  if (
    node.type !== 'TypeList' ||
    !Array.isArray(types) ||
    types.length !== 1 ||
    types[0] !== 'rezics:CreativeAsset' ||
    !record(discovery) ||
    discovery.kind !== 'asset' ||
    !Array.isArray(discovery.categories) ||
    !discovery.categories.length ||
    discovery.categories.length > ASSET_CATEGORY_LIMIT ||
    paged !== true ||
    typeof limit !== 'number' ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 12 ||
    (sort !== 'name' && sort !== 'collections') ||
    geo !== undefined
  )
    return false;
  const parents = new Map<string, string | undefined>();
  const groups: string[] = [];
  for (const row of discovery.categories) {
    if (!record(row) || !nodeId(row.id) || parents.has(row.id) || (row.parent !== undefined && !nodeId(row.parent)))
      return false;
    const titles = record(row.title) ? Object.values(row.title) : [row.title];
    if (!titles.length || !titles.every((entry) => text(entry, 120))) return false;
    for (const options of [row.kinds, row.subtypes]) {
      if (
        options !== undefined &&
        (!Array.isArray(options) ||
          !options.length ||
          options.length > 20 ||
          !options.every((value) => text(value)) ||
          new Set(options).size !== options.length)
      )
        return false;
    }
    if (!row.kinds && !row.subtypes) groups.push(row.id);
    parents.set(row.id, row.parent);
  }
  const targets = new Set(parents.values());
  if (groups.some((group) => !targets.has(group))) return false;
  for (const id of parents.keys()) {
    const path = new Set<string>();
    for (let key: string | undefined = id; key; key = parents.get(key)) {
      if (!parents.has(key) || path.has(key) || path.size >= 4) return false;
      path.add(key);
    }
  }
  return true;
}

/** Only values are selectable. A URL never supplies a predicate, path or population. */
export function assetSelection(value: unknown): AssetSelection | undefined {
  if (
    !record(value) ||
    !nodeId(value.node) ||
    Object.keys(value).some(
      (key) =>
        !['node', 'channel', 'category', 'query', 'author', 'sort', 'formats', 'licenses', 'compatibleWith'].includes(
          key,
        ),
    )
  )
    return;
  const result: AssetSelection = { node: value.node };
  if (Object.hasOwn(value, 'query')) {
    if (!text(value.query, ASSET_QUERY_LIMIT)) return;
    result.query = value.query;
  }
  for (const key of ['channel', 'author'] as const) {
    if (!Object.hasOwn(value, key)) continue;
    if (!subjectId(value[key])) return;
    result[key] = value[key];
  }
  if (Object.hasOwn(value, 'category')) {
    if (!nodeId(value.category)) return;
    result.category = value.category;
  }
  for (const key of ['formats', 'licenses'] as const) {
    if (!Object.hasOwn(value, key)) continue;
    const terms = value[key];
    if (
      !Array.isArray(terms) ||
      !terms.length ||
      terms.length > ASSET_SELECTION_LIMIT ||
      !terms.every((entry) => text(entry)) ||
      new Set(terms).size !== terms.length
    )
      return;
    result[key] = [...terms].sort();
  }
  if (Object.hasOwn(value, 'compatibleWith')) {
    const target = value.compatibleWith;
    if (
      !record(target) ||
      !subjectId(target.id) ||
      Object.keys(target).some((key) => key !== 'id' && key !== 'versionConstraint')
    )
      return;
    result.compatibleWith = { id: target.id };
    if (Object.hasOwn(target, 'versionConstraint')) {
      if (!text(target.versionConstraint)) return;
      result.compatibleWith.versionConstraint = target.versionConstraint;
    }
  }
  if (Object.hasOwn(value, 'sort')) {
    if (value.sort !== 'name' && value.sort !== 'collections') return;
    result.sort = value.sort;
  }
  return result;
}

export {
  ASSET_BUCKET_LIMIT,
  ASSET_LIST_BUCKET_LIMIT,
  assetFacetCost,
  assetResults,
  type AssetVersionEvidence,
  type AssetEvidence,
} from './asset-results.ts';
