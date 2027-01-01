import type { CompositionDocument, PageReadPlan } from '@rezics/composition';
import { planReads, platformRegistry } from '@rezics/composition';
import { slug } from '@rezics/definitions/slug';
import type { ReceivedRead, ReceivedZonePage } from './receive.ts';
import { receiveSlotContinuation, withheldSlotRow } from './receive.ts';
import { catalogueStatistic } from './catalogue-statistic.ts';
import { zoneListHref, zoneListMemberHref, zoneMemberHref, zoneVisitHref, type ZoneVisit } from './visit.ts';

export type ZoneSlotProjection = {
  plan: PageReadPlan;
  currentHref: string;
  statistic: ReturnType<typeof catalogueStatistic>;
  readableLists: ReadonlySet<string>;
  multipleLists: boolean;
  listHref: (node: string, cursor?: string) => string | undefined;
  memberHref: (subject: { id: string; label: string }) => string;
  canonicalHref: (subject: { id: string; label: string }) => string;
  reads: Record<string, ReceivedRead>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function uniqueSlotBody(body: unknown, cursor?: string) {
  const continuation = receiveSlotContinuation(body, cursor);
  if (!continuation || !isRecord(body)) return;
  if (Array.isArray(body.subjects)) {
    const seen = new Set<string>();
    const subjects = body.subjects.filter((row) => {
      if (!isRecord(row) || typeof row.id !== 'string') return false;
      const key = row.id.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return {
      ...body,
      subjects: subjects.map((row) => (withheldSlotRow(row) && isRecord(row) ? { ...row, summary: null } : row)),
      next: continuation.next,
    };
  }
  if (Array.isArray(body.members)) {
    const seen = new Set<string>();
    const members = body.members.filter((row) => {
      if (!isRecord(row) || typeof row.subjectId !== 'string') return false;
      const key = row.subjectId.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return {
      ...body,
      members: members.map((row) => (withheldSlotRow(row) && isRecord(row) ? { ...row, summary: null } : row)),
      next: continuation.next,
    };
  }
  return body;
}

// The POST cursor advances the entire page. Never skip a populated sibling or an unresolved slot.
export function emptyZoneWindow(slots: ZoneSlotProjection) {
  let next: string | null = null;
  for (const [key, descriptor] of Object.entries(slots.plan.reads)) {
    if (descriptor.kind !== 'search' && descriptor.kind !== 'members') continue;
    const read = slots.reads[key];
    if (read?.status === 204) continue;
    if (!read || read.status !== 200 || !isRecord(read.body)) return null;
    const rows = descriptor.kind === 'search' ? read.body.subjects : read.body.members;
    if (!Array.isArray(rows) || rows.length !== 0) return null;
    // projectZoneSlots has already checked the shape and the opening cursor.
    const successor = read.body.next;
    if (successor === null) continue;
    if (typeof successor !== 'string' || (next !== null && successor !== next)) return null;
    next = successor;
  }
  return next;
}

/** Project native Zone reads onto existing TypeList/Members slots without a second scope engine. */
export function projectZoneSlots(page: ReceivedZonePage, visit: ZoneVisit): ZoneSlotProjection {
  const plan = planReads(platformRegistry, page.document as CompositionDocument, {
    subject: page.subject ?? null,
  });
  const reads: Record<string, ReceivedRead> = {};
  for (const [key, result] of Object.entries(page.reads)) {
    const descriptor = plan.reads[key];
    if (!descriptor || result.status !== 200) {
      reads[key] = result;
      continue;
    }
    if (descriptor.kind === 'search' || descriptor.kind === 'members') {
      // An unusable continuation cannot authorize the original rows or their controls.
      const body = uniqueSlotBody(result.body, visit.cursor);
      if (body) reads[key] = { ...result, body };
      continue;
    }
    reads[key] = result;
  }
  // Count authored nodes rather than unique reads: two sibling nodes can share one native read.
  const listNodes = Object.entries(plan.nodes).filter(([, key]) => {
    const descriptor = plan.reads[key];
    return descriptor?.kind === 'search' || descriptor?.kind === 'members' || descriptor?.kind === 'eventTimeline';
  });
  const readableLists = new Set(listNodes.filter(([, key]) => reads[key]?.status === 200).map(([id]) => id));
  const route = visit.target.kind === 'route' ? visit.target.route : undefined;
  const singleList =
    route !== undefined &&
    (route !== '' || visit.cursor !== undefined) &&
    listNodes.length === 1 &&
    readableLists.size === 1 &&
    page.zone.id === visit.zoneId
      ? listNodes[0]?.[0]
      : undefined;
  const routeVisit =
    visit.target.kind === 'route' ? visit : { ...visit, target: { kind: 'route' as const, route: '' } };
  const currentHref = zoneVisitHref(visit);
  return {
    plan,
    currentHref,
    statistic: catalogueStatistic(page, visit, plan),
    readableLists,
    multipleLists: listNodes.length > 1,
    listHref: (node, cursor) => {
      if (visit.target.kind !== 'route') return undefined;
      // A routed TypeList is already open. A failed window retries the current route address.
      const key = plan.nodes[node];
      if (cursor === undefined && key && plan.reads[key]?.kind === 'search')
        return reads[key]?.status === 200 ? undefined : currentHref;
      return zoneListHref(routeVisit, cursor);
    },
    memberHref: (subject) =>
      singleList ? zoneListMemberHref({ page, visit }, singleList, subject.id) : zoneMemberHref(visit, subject),
    canonicalHref: (subject) =>
      `/${encodeURIComponent(visit.locale)}/subjects/${encodeURIComponent(subject.id)}/${slug(subject.label)}`,
    reads,
  };
}

/** Search TypeList stays on Global configured pages; Zone lists never become `{ route: '/' }` Search targets. */
export function zoneTypeListTarget(_page: ReceivedZonePage): undefined {
  return undefined;
}
