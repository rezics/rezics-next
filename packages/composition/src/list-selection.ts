// SPDX-License-Identifier: Apache-2.0
import { assetSelection, isAssetList, type AssetSelection } from './asset-discovery.ts';
import {
  BOOK_CHARACTER_BANDS,
  bookCharacterFilter,
  isBookCharacterBand,
  eventCriteriaFor,
  parseEventSelection,
  FilterError,
  type EventScope,
  type EventSelection,
  type BookCharacterBand,
  type FilterDocument,
} from '@rezics/filter';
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

export type ListSelection = {
  tabs?: Record<string, string>;
  filters?: BookFilter[];
  characterBands?: Record<string, BookCharacterBand[]>;
  asset?: AssetSelection;
  events?: EventSelection;
};

export class ListSelectionError extends TypeError {
  constructor(readonly field: 'selection' | 'tabs' | 'filters' | 'characterBands') {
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
  if (
    !record(value) ||
    Object.keys(value).some(
      (key) => key !== 'tabs' && key !== 'filters' && key !== 'characterBands' && key !== 'asset' && key !== 'events',
    )
  )
    throw new ListSelectionError('selection');

  const result: ListSelection = {};
  if (Object.hasOwn(value, 'events')) {
    // One timeline consumes the route's only native continuation.
    if (Object.keys(value).length !== 1) throw new ListSelectionError('selection');
    try {
      return { events: parseEventSelection(value.events) };
    } catch (error) {
      if (error instanceof FilterError) throw new ListSelectionError('selection');
      throw error;
    }
  }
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

  if (Object.hasOwn(value, 'characterBands')) {
    if (!record(value.characterBands)) throw new ListSelectionError('characterBands');
    const entries = Object.entries(value.characterBands);
    if (!entries.length || entries.length > MAX_LIST_GROUPS) throw new ListSelectionError('characterBands');
    const bands = new Map<string, BookCharacterBand[]>();
    for (const [node, choices] of entries) {
      if (
        !NODE_ID.test(node) ||
        !Array.isArray(choices) ||
        !choices.length ||
        choices.length > BOOK_CHARACTER_BANDS.length ||
        !choices.every(isBookCharacterBand)
      )
        throw new ListSelectionError('characterBands');
      const selected = BOOK_CHARACTER_BANDS.filter((band) => choices.includes(band));
      if (selected.length !== choices.length) throw new ListSelectionError('characterBands');
      bands.set(node, selected);
    }
    result.characterBands = Object.fromEntries([...bands.keys()].sort().map((node) => [node, bands.get(node)!]));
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

export function bookRefinements(
  filters: readonly BookFilter[],
  bands: readonly BookCharacterBand[] = [],
): FilterDocument[] {
  const clauses: FilterDocument[] = filters.map(({ property, concept, scheme }) => ({
    statement: { property, in: [concept], concept: { scheme } },
  }));
  const characters = bookCharacterFilter(bands);
  if (characters) clauses.push(characters);
  return clauses;
}

function refine(node: BookTypeList, filters: BookFilter[], bands?: BookCharacterBand[]): void {
  const { types, filter } = node.props;
  try {
    const fixed = filter === undefined ? undefined : parseConfiguredPageFilter(filter);
    const and: FilterDocument[] = fixed ? ('and' in fixed ? [...fixed.and] : [fixed]) : [];
    and.push(...bookRefinements(filters, bands));
    // Include the mandatory type leaf in aggregate grammar and depth limits.
    typeListFilter(types, { and });
    node.props.filter = { and };
  } catch (error) {
    if (error instanceof FilterError) throw new ListSelectionError(bands?.length ? 'characterBands' : 'filters');
    throw error;
  }
}

/** Resolve a request against a validated page. Keep the declarations for rendering and release admission. */
export function selectListPage(document: CompositionDocument, selection: unknown = {}): CompositionDocument {
  const { tabs, filters, characterBands, asset, events } = parseListSelection(selection);
  if (events) {
    for (const node of walkNodes(platformRegistry, document)) {
      if (node.type !== 'EventTimeline') continue;
      try {
        // Leave the immutable source and disclosure policy in the disclosed document.
        eventCriteriaFor(node.props.scope as EventScope, events);
        return structuredClone(document);
      } catch (error) {
        if (error instanceof FilterError) throw new ListSelectionError('selection');
        throw error;
      }
    }
    throw new ListSelectionError('selection');
  }
  let resolvedAsset = !asset;
  const groups = new Map(Object.entries(tabs ?? {}));
  const bands = new Map(Object.entries(characterBands ?? {}));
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
    if (operands || bands.has(id)) {
      if (!isBookList(node)) throw new ListSelectionError(operands ? 'filters' : 'characterBands');
      refine(node, operands ?? [], bands.get(id));
      bands.delete(id);
      refinements.delete(id);
    }
  }
  if (!resolvedAsset) throw new ListSelectionError('selection');
  if (groups.size) throw new ListSelectionError('tabs');
  if (bands.size) throw new ListSelectionError('characterBands');
  if (refinements.size) throw new ListSelectionError('filters');
  return selected;
}
