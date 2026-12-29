// SPDX-License-Identifier: Apache-2.0
import { assetSelection, isAssetList, type AssetSelection } from './asset-discovery.ts';
import { FilterError, type FilterDocument } from '@rezics/filter';
import type { BookFeedProps } from './book-feed-component.ts';
import { parseConfiguredPageFilter, typeListFilter } from './filter.ts';
import type { TypeListSearchOptions } from './geo-type-list.ts';
import { walkNodes } from './reads.ts';
import { platformRegistry, type CompositionDocument, type CompositionNode } from './registry.ts';
import { NODE_ID, SUBJECT_ID_PATTERN } from './strings.ts';

export const MAX_LIST_GROUPS = 16;
export const MAX_BOOK_FILTERS = 16;

type Title = string | Record<string, string>;

type NativeList<Types extends string[]> = {
  type: 'TypeList';
  props: Extract<TypeListSearchOptions, { geo?: never }> & {
    id: string;
    title: Title;
    statisticLabel?: Title;
    types: Types;
    filter?: FilterDocument | string;
    paged?: boolean;
    limit: number;
  };
};

export type BookTypeList = NativeList<['schema:Book']>;
export type ListTab = NativeList<string[]> | { type: 'BookFeed'; props: BookFeedProps };
export type ListTabsProps = { id: string; title: Title; active: string; children: ListTab[] };

export type BookFilter = {
  node: string;
  property: 'schema:keywords' | 'schema:genre';
  scheme: string;
  concept: string;
};

export type ListSelection = { tabs?: Record<string, string>; filters?: BookFilter[]; asset?: AssetSelection };

export class ListSelectionError extends TypeError {
  constructor(readonly field: 'selection' | 'tabs' | 'filters') {
    super(`Invalid list selection (${field})`);
  }
}

const subjectId = new RegExp(SUBJECT_ID_PATTERN, 'u');

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Component validation checks the full list or feed. Group membership additionally excludes geography. */
export function isListTab(node: unknown): node is ListTab {
  if (!record(node) || !record(node.props)) return false;
  if (node.type === 'BookFeed') return true;
  const { types, geo, sort } = node.props;
  return (
    node.type === 'TypeList' &&
    geo === undefined &&
    (sort === 'name' || sort === 'collections') &&
    Array.isArray(types) &&
    types.length > 0
  );
}

export function isBookList(node: unknown): node is BookTypeList {
  if (!isListTab(node) || node.type !== 'TypeList') return false;
  const { types } = node.props;
  return types.length === 1 && types[0] === 'schema:Book';
}

/** Close the request wire before resolving IDs against the current route. */
export function parseListSelection(value: unknown): ListSelection {
  if (!record(value) || Object.keys(value).some((key) => key !== 'tabs' && key !== 'filters' && key !== 'asset'))
    throw new ListSelectionError('selection');

  const result: ListSelection = {};
  if (Object.hasOwn(value, 'asset')) {
    const asset = assetSelection(value.asset);
    if (!asset) throw new ListSelectionError('selection');
    result.asset = asset;
  }
  if (Object.hasOwn(value, 'tabs')) {
    if (!record(value.tabs)) throw new ListSelectionError('tabs');
    const entries = Object.entries(value.tabs);
    if (entries.length > MAX_LIST_GROUPS) throw new ListSelectionError('tabs');
    const tabs = new Map<string, string>();
    for (const [group, node] of entries) {
      if (!NODE_ID.test(group) || typeof node !== 'string' || !NODE_ID.test(node)) throw new ListSelectionError('tabs');
      tabs.set(group, node);
    }
    result.tabs = Object.fromEntries(tabs);
  }

  if (Object.hasOwn(value, 'filters')) {
    if (!Array.isArray(value.filters) || value.filters.length > MAX_BOOK_FILTERS)
      throw new ListSelectionError('filters');
    const filters = new Map<string, BookFilter>();
    for (const filter of value.filters) {
      if (!record(filter) || Object.keys(filter).length !== 4) throw new ListSelectionError('filters');
      const { node, property, scheme, concept } = filter;
      if (
        typeof node !== 'string' ||
        !NODE_ID.test(node) ||
        (property !== 'schema:keywords' && property !== 'schema:genre') ||
        typeof scheme !== 'string' ||
        !subjectId.test(scheme) ||
        typeof concept !== 'string' ||
        !subjectId.test(concept)
      )
        throw new ListSelectionError('filters');
      const key = [node, property, scheme, concept].join('/');
      if (filters.has(key)) throw new ListSelectionError('filters');
      filters.set(key, { node, property, scheme, concept });
    }
    // Equivalent conjunctions must produce the same native list identity.
    result.filters = [...filters.keys()].sort().map((key) => filters.get(key)!);
  }
  return result;
}

function refine(node: BookTypeList, filters: BookFilter[]): void {
  const { types, filter } = node.props;
  try {
    const fixed = filter === undefined ? undefined : parseConfiguredPageFilter(filter);
    const and: FilterDocument[] = fixed ? ('and' in fixed ? [...fixed.and] : [fixed]) : [];
    for (const { property, concept, scheme } of filters)
      and.push({ statement: { property, in: [concept], concept: { scheme } } });
    // Include the mandatory type leaf in aggregate grammar and depth limits.
    typeListFilter(types, { and });
    node.props.filter = { and };
  } catch (error) {
    if (error instanceof FilterError) throw new ListSelectionError('filters');
    throw error;
  }
}

/** Resolve a request against a validated page. Keep the declarations for rendering and release admission. */
export function selectListPage(document: CompositionDocument, selection: unknown = {}): CompositionDocument {
  const { tabs, filters, asset } = parseListSelection(selection);
  let resolvedAsset = !asset;
  const groups = new Map(Object.entries(tabs ?? {}));
  const refinements = new Map<string, BookFilter[]>();
  for (const filter of filters ?? []) {
    const list = refinements.get(filter.node) ?? [];
    list.push(filter);
    refinements.set(filter.node, list);
  }

  const selected = structuredClone(document);
  // The parent is visited before its active child, so sibling groups choose independently.
  for (const node of walkNodes(platformRegistry, selected)) {
    const id = node.props.id;
    if (node.type === 'ListTabs') {
      const children = node.props.children as CompositionNode[];
      const active = groups.get(id) ?? node.props.active;
      if (!children.some((child) => child.props.id === active && isListTab(child)))
        throw new ListSelectionError('tabs');
      node.props.active = active;
      groups.delete(id);
    }
    if (asset && asset.node === id) {
      if (
        !isAssetList(node) ||
        (asset.category && !node.props.discovery.categories.some((entry) => entry.id === asset.category))
      )
        throw new ListSelectionError('selection');
      if (asset.sort) node.props.sort = asset.sort;
      resolvedAsset = true;
    }
    const operands = refinements.get(id);
    if (operands) {
      if (!isBookList(node)) throw new ListSelectionError('filters');
      refine(node, operands);
      refinements.delete(id);
    }
  }
  if (!resolvedAsset) throw new ListSelectionError('selection');
  if (groups.size) throw new ListSelectionError('tabs');
  if (refinements.size) throw new ListSelectionError('filters');
  return selected;
}
