// SPDX-License-Identifier: Apache-2.0
import { assetFacetCost, isAssetList } from './asset-discovery.ts';
import { relatedWorkDirectory } from './related-works.ts';
import canonicalize from 'canonicalize';
import type { PageDocumentRead } from './documents.ts';
import {
  type CompositionDocument,
  type CompositionNode,
  type CompositionRegistry,
  type PageContext,
  type PageRead,
  platformRegistry,
} from './registry.ts';

export const MAX_PAGE_READS = 16;

/** Output slots the distinct reads of one page may return in total. */
export const MAX_PAGE_COST = 128;

// Each themed Collection keeps this many native occurrences, including repeated works.
export const BOOK_THEMED_PREVIEW_LIMIT = 6;

/** Charge dependent rows too. A shared read is counted once, before disclosure can shorten its output. */
export function readCost(read: PageRead): number {
  switch (read.kind) {
    case 'subject':
    case 'reactions':
    case 'account':
      return 1;
    case 'search':
      return read.body.limit;
    case 'bookFeed':
      // New Serials and Updated each return a chapter alongside their one row per Work.
      return read.order === 'updated' ||
        read.order === 'newSerials' ||
        read.order === 'latestChapters' ||
        read.order === 'recentReviews'
        ? 2 * read.limit
        : read.limit;
    case 'bookEditorial':
      if (read.section === 'themed') return read.limit * (1 + BOOK_THEMED_PREVIEW_LIMIT);
      if (read.section === 'guide') return read.limit + read.entries.filter((entry) => entry.chapterId).length;
      if (read.section === 'featured') return read.limit + read.entries.filter((entry) => entry.collectionId).length;
      return read.limit;
    default:
      return read.limit;
  }
}

export interface PageReadPlan {
  reads: Record<string, PageRead>;
  nodes: Record<string, string>;
}

export class PageContinuationError extends Error {
  constructor(readonly field: 'node' | 'cursor') {
    super(`Invalid continuation ${field}`);
  }
}

export class PageReadLimitError extends Error {
  constructor() {
    super(`A page may need at most ${MAX_PAGE_READS} distinct reads and ${MAX_PAGE_COST} slots`);
  }
}

function isNode(value: unknown): value is CompositionNode {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof (value as CompositionNode).type === 'string' &&
    (value as CompositionNode).props !== null &&
    typeof (value as CompositionNode).props === 'object' &&
    !Array.isArray((value as CompositionNode).props) &&
    typeof (value as CompositionNode).props.id === 'string'
  );
}

/** Valid documents only: visit the parent first, then slots in registry order. */
export function* walkNodes(registry: CompositionRegistry, document: CompositionDocument): Generator<CompositionNode> {
  const components = new Map(registry.components.map((component) => [component.type, component]));
  function* visit(nodes: CompositionNode[]): Generator<CompositionNode> {
    for (const node of nodes) {
      yield node;
      if (node.type === 'ListTabs') {
        const children = node.props.children as CompositionNode[];
        yield children.find((child) => child.props.id === node.props.active)!;
        continue;
      }
      for (const slot of components.get(node.type)!.slots) yield* visit(node.props[slot] as CompositionNode[]);
    }
  }
  yield* visit(document.content);
}

/** Configured-list lookup: registered slots in document order; unknown types and malformed slots are skipped. */
export function* walkStructuralContent(registry: CompositionRegistry, content: unknown): Generator<CompositionNode> {
  const components = new Map(registry.components.map((component) => [component.type, component]));
  function* visit(nodes: unknown): Generator<CompositionNode> {
    if (!Array.isArray(nodes)) return;
    for (const item of nodes) {
      if (!isNode(item)) continue;
      const component = components.get(item.type);
      if (!component) continue;
      yield item;
      for (const slot of component.slots) yield* visit(item.props[slot]);
    }
  }
  yield* visit(content);
}

/** A pure role directory can be reduced without touching mixed content or authored layouts. */
function creditDirectory(document: CompositionDocument) {
  return (
    document.content.length > 0 &&
    document.content.every((node) => node.type === 'Credits' && node.props.paged === true)
  );
}

/** Only a disclosed preview or positive count opens a role by default. An exact address can still resume it. */
export function projectCreditDirectory(
  document: CompositionDocument,
  subject: { statements?: unknown; relationCounts?: unknown } | undefined,
  requested?: string,
): CompositionDocument {
  const statements = subject?.statements;
  if (!creditDirectory(document) || !statements || typeof statements !== 'object' || Array.isArray(statements))
    return document;
  const counts = subject?.relationCounts;
  const content = document.content.filter(({ props }) => {
    if (props.direction !== 'forward' || props.id === requested) return true;
    const property = props.property as string;
    const rows = Object.hasOwn(statements, property) ? (statements as Record<string, unknown>)[property] : undefined;
    if (Array.isArray(rows) && rows.length > 0) return true;
    if (!counts || typeof counts !== 'object' || !Object.hasOwn(counts, property)) return false;
    const count = (counts as Record<string, unknown>)[property];
    return typeof count === 'number' && count > 0;
  });
  return content.length === document.content.length ? document : { ...document, content };
}

/** Reserve capacity for the holder and disclosure guards. Only one window executes above either budget. */
export function singleCreditStream(document: CompositionDocument): boolean {
  return (
    creditDirectory(document) &&
    (document.content.length > MAX_PAGE_READS - 4 ||
      document.content.reduce((slots, { props }) => slots + Math.min(12, props.limit as number), 0) > MAX_PAGE_COST - 4)
  );
}

type Candidate = { cost: number; positions: Set<string> };

function nativeList(read: PageRead) {
  return (
    read.kind === 'search' ||
    read.kind === 'members' ||
    read.kind === 'bookFeed' ||
    read.kind === 'bookEditorial' ||
    read.kind === 'eventTimeline'
  );
}

/**
 * Each distinct read needs one position, either a fixed node or one group that offers it.
 * These matchable sets form a transversal matroid. Adding reads in descending cost order,
 * moving earlier matches when necessary, maximizes both total cost and cardinality.
 * At most one edge per authored read node, independent of the product of the tab counts.
 */
export function allPlansFit(registry: CompositionRegistry, document: CompositionDocument, page: PageContext): boolean {
  const components = new Map(registry.components.map((component) => [component.type, component]));
  const directory = singleCreditStream(document) || !!relatedWorkDirectory(document);
  const groups = new Map<string, string>();
  const candidates = new Map<string, Candidate>();
  const lists = new Set<string>();
  let discovery = false;
  let timeline = false;
  for (const node of walkStructuralContent(registry, document.content)) {
    if (node.type === 'ListTabs') {
      for (const child of node.props.children as CompositionNode[]) groups.set(child.props.id, node.props.id);
      continue;
    }
    const read = components.get(node.type)!.read?.(node.props, page);
    if (!read) continue;
    const key = canonicalize(read)!;
    const position = directory ? document.content[0]!.props.id : (groups.get(node.props.id) ?? node.props.id);
    if (nativeList(read)) lists.add(position);
    if (read.kind === 'eventTimeline') timeline = true;
    const cost = isAssetList(node) ? assetFacetCost(node.props.discovery) : 0;
    if (cost) discovery = true;
    const candidate = candidates.get(key) ?? { cost: 0, positions: new Set<string>() };
    candidate.cost = Math.max(candidate.cost, readCost(read) + cost);
    candidate.positions.add(position);
    candidates.set(key, candidate);
  }

  // Sibling tab choices are exclusive. Distinct native list positions can run together.
  if ((discovery || timeline) && lists.size > 1) return false;
  const matches = new Map<string, Candidate>();
  function place(candidate: Candidate, visited: Set<string>): boolean {
    for (const position of candidate.positions) {
      if (visited.has(position)) continue;
      visited.add(position);
      const previous = matches.get(position);
      if (!previous || place(previous, visited)) {
        matches.set(position, candidate);
        return true;
      }
    }
    return false;
  }
  let cost = 0;
  for (const candidate of [...candidates.values()].sort((a, b) => b.cost - a.cost)) {
    if (!place(candidate, new Set())) continue;
    cost += candidate.cost;
    if (matches.size + Number(discovery) > MAX_PAGE_READS || cost > MAX_PAGE_COST) return false;
  }
  return true;
}

/** Plan code-owned reads for a valid document without executing them or changing the document. */
export function planReads(
  registry: CompositionRegistry,
  document: CompositionDocument,
  page: PageContext,
): PageReadPlan {
  const components = new Map(registry.components.map((component) => [component.type, component]));
  const keys = new Map<string, string>();
  const reads: Record<string, PageRead> = {};
  const nodes = new Map<string, string>();
  let continued = false;
  let discovery = false;
  let timeline = false;
  let lists = 0;
  let cost = 0;
  const selected =
    singleCreditStream(document) || relatedWorkDirectory(document)
      ? (page.stream ?? page.continuation?.node ?? document.content[0]!.props.id)
      : undefined;
  for (const node of walkNodes(registry, document)) {
    if (selected !== undefined && node.props.id !== selected) continue;
    let read = components.get(node.type)!.read?.(node.props, page);
    if (page.continuation?.node === node.props.id) {
      if (
        (node.type !== 'TypeList' && node.props.paged !== true) ||
        !read ||
        (read.kind !== 'links' &&
          read.kind !== 'relations' &&
          read.kind !== 'relatedWorks' &&
          read.kind !== 'subjectThreads' &&
          read.kind !== 'members' &&
          read.kind !== 'search') ||
        (read.kind === 'search' && node.type !== 'TypeList')
      )
        throw new PageContinuationError('node');
      if (!page.continuation.cursor || (read.kind === 'subjectThreads' && page.continuation.cursor.length > 4096))
        throw new PageContinuationError('cursor');
      read = { ...read, cursor: page.continuation.cursor };
      continued = true;
    }
    if (read === undefined || read === null) continue;
    if (nativeList(read)) lists++;
    if (read.kind === 'eventTimeline') timeline = true;
    if (isAssetList(node)) {
      discovery = true;
      cost += assetFacetCost(node.props.discovery);
    }
    if ((discovery || timeline) && lists > 1) throw new PageReadLimitError();
    const canonical = canonicalize(read)!;
    let key = keys.get(canonical);
    if (key === undefined) {
      // A cursor or a refinement can split two reads that were identical at publication.
      cost += readCost(read);
      if (keys.size + Number(discovery) >= MAX_PAGE_READS || cost > MAX_PAGE_COST) throw new PageReadLimitError();
      key = `r${keys.size}`;
      keys.set(canonical, key);
      reads[key] = read;
    }
    nodes.set(node.props.id, key);
  }
  if (page.continuation && !continued) throw new PageContinuationError('node');
  return { reads, nodes: Object.fromEntries(nodes) };
}

/** Properties handled by Statements on a valid platform document, once in document order. */
export function shownProperties(document: CompositionDocument): string[] {
  const properties = new Set<string>();
  for (const node of walkNodes(platformRegistry, document)) {
    if (node.type === 'Statements') {
      for (const property of node.props.properties as string[]) properties.add(property);
    }
  }
  return [...properties];
}

/** Code-owned dependent read for the statement surfaces this configuration actually renders. */
export function documentRead(
  document: CompositionDocument,
  subject: string | null,
  available: readonly string[],
  context?: string,
): PageDocumentRead | null {
  if (subject === null) return null;
  const selected = new Set(shownProperties(document));
  if ([...walkNodes(platformRegistry, document)].some((node) => node.type === 'Summary'))
    selected.add('schema:abstract');
  if ([...walkNodes(platformRegistry, document)].some((node) => node.type === 'MoreStatements')) {
    for (const property of available) selected.add(property);
  }
  return selected.size
    ? { kind: 'documents', id: subject, ...(context ? { context } : {}), properties: [...selected].sort() }
    : null;
}
