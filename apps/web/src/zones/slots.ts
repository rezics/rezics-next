import type { CompositionDocument, PageReadPlan } from '@rezics/composition';
import { planReads, platformRegistry } from '@rezics/composition';
import { slug } from '@rezics/definitions/slug';
import type { ReceivedRead, ReceivedZonePage } from './receive.ts';
import { receiveSlotContinuation, withheldSlotRow } from './receive.ts';
import { catalogueStatistic } from './catalogue-statistic.ts';
import { zoneListHref, zoneListMemberHref, zoneMemberHref, zoneVisitHref, type ZoneVisit } from './visit.ts';
import { assetShelfFilter } from '../library/asset-shelf.ts';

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
    return descriptor?.kind === 'search' || descriptor?.kind === 'members';
  });
  const readableLists = new Set(listNodes.filter(([, key]) => reads[key]?.status === 200).map(([id]) => id));
  const route = visit.target.kind === 'route' ? visit.target.route : undefined;
  const singleListSource =
    route !== undefined &&
    (route !== '' || visit.cursor !== undefined) &&
    listNodes.length === 1 &&
    readableLists.size === 1 &&
    page.zone.id === visit.zoneId &&
    page.zone.navigation.some((entry) => entry.route === route)
      ? zoneVisitHref(visit)
      : undefined;
  const routeVisit =
    visit.target.kind === 'route' ? visit : { ...visit, target: { kind: 'route' as const, route: '' } };
  const currentHref = zoneVisitHref(visit);
  const single = listNodes.length === 1 ? listNodes[0] : undefined;
  const source = single && plan.reads[single[1]];
  const shelf = source?.kind === 'members' && assetShelfFilter(source.filter) ? single?.[0] : undefined;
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
    memberHref: (subject) => {
      if (singleListSource && shelf) return zoneListMemberHref({ page, visit }, shelf, subject.id);
      const href = zoneMemberHref(visit, subject);
      return singleListSource ? href + '?' + new URLSearchParams({ via: singleListSource }) : href;
    },
    canonicalHref: (subject) =>
      `/${encodeURIComponent(visit.locale)}/subjects/${encodeURIComponent(subject.id)}/${slug(subject.label)}`,
    reads,
  };
}

/** Search TypeList stays on Global configured pages; Zone lists never become `{ route: '/' }` Search targets. */
export function zoneTypeListTarget(_page: ReceivedZonePage): undefined {
  return undefined;
}
