import type { AssetBucket, AssetFacets, AssetRef, AssetSelection } from '@rezics/composition';
import type { ReactNode } from 'react';

export type AssetBranch = AssetRef & { parent?: string };
export type AssetTile = {
  id: string;
  href: string;
  title: string;
  lang?: string | undefined;
  creator?: { label: string; href?: string } | undefined;
  license?: string | undefined;
  format?: string | undefined;
  summary?: string | undefined;
  cover?: ReactNode;
  art?: string | undefined;
  focus?: string | undefined;
  saved?: boolean | undefined;
};

export type AssetScope = {
  locale: string;
  home: string;
  all: string;
  name: string;
  selection: AssetSelection;
  facets: AssetFacets;
  categories: readonly AssetBranch[];
  channels: readonly AssetBucket[];
  href: (selection: AssetSelection) => string;
  /** Selected chips remain removable if the server no longer offers a value. */
  creator?: AssetRef | undefined;
  heading?: string | undefined;
  initial?: boolean | undefined;
  scoped?: boolean | undefined;
};

export function pickBucket(values: readonly AssetBucket[], id: string | undefined) {
  return values.find((item) => item.id === id);
}
export function assetPath(scope: AssetScope) {
  const path: AssetBranch[] = [];
  let id = scope.selection.category;
  while (id && path.length < scope.categories.length) {
    const current = scope.categories.find((item) => item.id === id);
    if (!current) break;
    path.unshift(current);
    id = current.parent;
  }
  return path;
}
export function assetFilter<T extends keyof AssetSelection>(
  active: AssetSelection,
  key: T,
  value: AssetSelection[T] | undefined,
) {
  const next = { ...active };
  if (value === undefined || value === '' || (Array.isArray(value) && !value.length)) delete next[key];
  else next[key] = value;
  return next;
}
export function countFor(scope: AssetScope, row: AssetBranch) {
  return pickBucket(scope.facets.categories, row.id)?.count ?? (scope.facets.total === undefined ? undefined : 0);
}
export function currentTool(scope: AssetScope) {
  return pickBucket(scope.channels, scope.selection.channel);
}
export function bucketLabel(item: AssetBucket) {
  return [item.label, item.versionConstraint].filter(Boolean).join(' ');
}
