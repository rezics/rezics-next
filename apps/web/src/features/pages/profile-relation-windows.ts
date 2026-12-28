import {
  planReads,
  platformRegistry,
  type CompositionDocument,
  type PageContinuation,
  type SelectedContext,
} from '@rezics/composition';
import { countFromLinks, type Count } from '../count';
import { isRecord } from './reading-values';
import type { ProfileBound, ProfileRelationPage } from './page-model';
import { walk, type Read } from './view-nodes';

/** A relation node in the current composition, including its failed or withheld read state. */
export type ProfileRelationWindow = ProfileRelationPage & {
  node: string;
  /** Opaque current cursor of this node, distinct from its returned next cursor. */
  cursor?: string;
  /** The exact native composition read bound, before any reader projection. */
  limit?: number;
  caughtUp?: boolean;
  /** Optional native fields for this exact inverse work membership window. */
  workReleaseCards?: unknown;
  status?: number;
  valid: boolean;
  count?: Count;
};

type ProfilePage = {
  subject: string | null;
  context?: SelectedContext | undefined;
  continuation?: PageContinuation | undefined;
  streams?: { selected?: string } | undefined;
  account?: { id: string; handle: string } | undefined;
  document: unknown;
  reads: Record<string, Read>;
};

/** Relation rows already disclosed by this composed read. No target hydration or follow-up read is implied. */
export function profileRelationWindows(
  page: ProfilePage,
  options: { includeAliases?: boolean } = {},
): ProfileRelationWindow[] {
  const document = page.document as CompositionDocument;
  const plan = planReads(platformRegistry, document, {
    subject: page.subject,
    account: page.account ?? null,
    ...(page.context ? { context: page.context } : {}),
    ...(page.continuation ? { continuation: page.continuation } : {}),
    ...(page.streams?.selected ? { stream: page.streams.selected } : {}),
  });
  const pages: ProfileRelationWindow[] = [];
  const seenNodes = new Set<string>();
  const seenReads = new Set<string>();
  const continuationRead = page.continuation ? plan.nodes[page.continuation.node] : undefined;
  for (const node of walk(document.content)) {
    const property = typeof node.props.property === 'string' ? node.props.property : undefined;
    if (!property) continue;
    const nodeId = typeof node.props.id === 'string' ? node.props.id : undefined;
    if (nodeId === undefined || seenNodes.has(nodeId)) continue;
    seenNodes.add(nodeId);
    const key = plan.nodes[nodeId];
    if (key === undefined || (!options.includeAliases && seenReads.has(key))) continue;
    seenReads.add(key);
    const planned = plan.reads[key];
    const result = page.reads[key];
    if (!planned || (planned.kind !== 'links' && planned.kind !== 'relations')) continue;
    // Identical native reads may share a plan key. A cursor supplied for one node belongs only to that node.
    const borrowedContinuation =
      page.continuation !== undefined && nodeId !== page.continuation.node && key === continuationRead;
    const body = !borrowedContinuation && result?.status === 200 && isRecord(result.body) ? result.body : undefined;
    const direction = planned.kind === 'links' ? 'inverse' : planned.kind === 'relations' ? 'forward' : undefined;
    const rows = body ? (planned.kind === 'links' ? body.links : body.relations) : undefined;
    const valid = Array.isArray(rows);
    const admittedRows = valid ? rows : [];
    if (!direction) continue;
    const next = body && typeof body.next === 'string' ? body.next : undefined;
    const nativeCount =
      body && isRecord(body.count) && typeof body.count.value === 'number'
        ? countFromLinks({ value: body.count.value, exact: body.count.exact === true }, admittedRows.length)
        : undefined;
    pages.push({
      node: nodeId,
      limit: planned.limit,
      ...(planned.cursor !== undefined ? { cursor: planned.cursor } : {}),
      ...(body && isRecord(body.freshness) && typeof body.freshness.caught_up === 'boolean'
        ? { caughtUp: body.freshness.caught_up }
        : {}),
      property,
      direction,
      rows: admittedRows,
      ...(direction === 'inverse' && property === 'schema:exampleOfWork' && body?.workReleaseCards
        ? { workReleaseCards: body.workReleaseCards }
        : {}),
      ...(borrowedContinuation ? { status: 409 } : result?.status !== undefined ? { status: result.status } : {}),
      valid,
      ...(next ? { next } : {}),
      complete: !!body && valid && body.next === null,
      ...(nativeCount ? { count: nativeCount } : {}),
    });
  }
  return pages;
}

/** Use the same admitted windows for file associations and the first visible bound per property. */
export function profileRelationPages(page: ProfilePage) {
  const relationPages: ProfileRelationPage[] = [];
  const bounds: ProfileBound[] = [];
  const seen = new Set<string>();
  for (const { node: _node, status, valid, count: _count, ...window } of profileRelationWindows(page)) {
    if (status !== 200 || !valid) continue;
    relationPages.push(window);
    const { property, rows, next, complete } = window;
    if (seen.has(property)) continue;
    seen.add(property);
    bounds.push({ property, loaded: rows.length, ...(next ? { next } : {}), complete });
  }
  return { relationPages, bounds };
}
