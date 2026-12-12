// SPDX-License-Identifier: Apache-2.0
import { FilterError, type FilterDocument } from '@rezics/filter';
import type { BookFeedProps } from './book-feed-component.ts';
import { parseConfiguredPageFilter, typeListFilter } from './filter.ts';
import type { TypeListSearchOptions } from './geo-type-list.ts';
import { walkNodes } from './reads.ts';
import { platformRegistry, type CompositionDocument, type CompositionNode } from './registry.ts';
import { NODE_ID, SUBJECT_ID_PATTERN } from './strings.ts';

export const MAX_BOOK_GROUPS = 16;
export const MAX_BOOK_FILTERS = 16;

type Title = string | Record<string, string>;

export type BookTypeList = {
  type: 'TypeList';
  props: TypeListSearchOptions & {
    id: string;
    title: Title;
    statisticLabel?: Title;
    types: ['schema:Book'];
    filter?: FilterDocument | string;
    paged?: boolean;
    limit: number;
  };
};

export type BookTab = BookTypeList | { type: 'BookFeed'; props: BookFeedProps };
export type BookTabsProps = { id: string; title: Title; active: string; children: BookTab[] };

export type BookFilter = {
  node: string;
  property: 'schema:keywords' | 'schema:genre';
  scheme: string;
  concept: string;
};

export type BookSelection = { tabs?: Record<string, string>; filters?: BookFilter[] };

export class BookSelectionError extends TypeError {
  constructor(readonly field: 'selection' | 'tabs' | 'filters') {
    super(`Invalid book selection (${field})`);
  }
}

const subjectId = new RegExp(SUBJECT_ID_PATTERN, 'u');

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isBookList(node: unknown): node is BookTypeList {
  if (!record(node) || node.type !== 'TypeList' || !record(node.props)) return false;
  const types = node.props.types;
  return Array.isArray(types) && types.length === 1 && types[0] === 'schema:Book';
}

export function isBookTab(node: unknown): node is BookTab {
  return isBookList(node) || (record(node) && node.type === 'BookFeed' && record(node.props));
}

/** Close the request wire before resolving IDs against the current route. */
export function parseBookSelection(value: unknown): BookSelection {
  if (!record(value) || Object.keys(value).some((key) => key !== 'tabs' && key !== 'filters'))
    throw new BookSelectionError('selection');

  const result: BookSelection = {};
  if (Object.hasOwn(value, 'tabs')) {
    if (!record(value.tabs)) throw new BookSelectionError('tabs');
    const entries = Object.entries(value.tabs);
    if (entries.length > MAX_BOOK_GROUPS) throw new BookSelectionError('tabs');
    const tabs = new Map<string, string>();
    for (const [group, node] of entries) {
      if (!NODE_ID.test(group) || typeof node !== 'string' || !NODE_ID.test(node)) throw new BookSelectionError('tabs');
      tabs.set(group, node);
    }
    result.tabs = Object.fromEntries(tabs);
  }

  if (Object.hasOwn(value, 'filters')) {
    if (!Array.isArray(value.filters) || value.filters.length > MAX_BOOK_FILTERS)
      throw new BookSelectionError('filters');
    const filters = new Map<string, BookFilter>();
    for (const filter of value.filters) {
      if (!record(filter) || Object.keys(filter).length !== 4) throw new BookSelectionError('filters');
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
        throw new BookSelectionError('filters');
      const key = [node, property, scheme, concept].join('/');
      if (filters.has(key)) throw new BookSelectionError('filters');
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
    if (error instanceof FilterError) throw new BookSelectionError('filters');
    throw error;
  }
}

/** Resolve a request against a validated page. Keep the declarations for rendering and release admission. */
export function selectBookPage(document: CompositionDocument, selection: unknown = {}): CompositionDocument {
  const { tabs, filters } = parseBookSelection(selection);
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
    if (node.type === 'BookTabs') {
      const children = node.props.children as CompositionNode[];
      const active = groups.get(id) ?? node.props.active;
      if (!children.some((child) => child.props.id === active && isBookTab(child)))
        throw new BookSelectionError('tabs');
      node.props.active = active;
      groups.delete(id);
    }
    const operands = refinements.get(id);
    if (operands) {
      if (!isBookList(node)) throw new BookSelectionError('filters');
      refine(node, operands);
      refinements.delete(id);
    }
  }
  if (groups.size) throw new BookSelectionError('tabs');
  if (refinements.size) throw new BookSelectionError('filters');
  return selected;
}
