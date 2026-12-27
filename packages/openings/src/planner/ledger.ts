import type {
  OpeningActivity,
  OpeningBlocker,
  OpeningDefinition,
  OpeningPlanSummary,
  OpeningWindow,
} from '../index.ts';

export function ledger(
  definition: OpeningDefinition,
  window: OpeningWindow,
  activities: OpeningActivity[],
  counts: { seats: number; revenue: number }[],
  now: number,
  optimal: boolean,
): OpeningPlanSummary {
  const blockers: OpeningBlocker[] = [];
  if (!window.available) blockers.push({ kind: 'closed' });
  if (window.start <= now) blockers.push({ kind: 'past' });
  const rooms = new Set<string>();
  const required = new Map<string, number>();
  let seats = 0;
  let revenue = 0;
  let activityCost = 0;
  const lines = activities.map((activity, i) => {
    const { id: activityId, cost, min, capacity } = activity;
    const { seats: count, revenue: amount } = counts[i]!;
    const room = activity.room.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
    if (rooms.has(room)) blockers.push({ kind: 'room', activityId });
    rooms.add(room);
    for (const { resourceId, units } of activity.requirements) {
      required.set(resourceId, (required.get(resourceId) ?? 0) + units);
    }
    if (count < min) blockers.push({ kind: 'minimum', activityId, missing: min - count });
    if (count > capacity) blockers.push({ kind: 'capacity', activityId, missing: count - capacity });
    seats += count;
    activityCost += cost;
    revenue += amount;
    return { activityId, seats: count, revenue: amount };
  });
  let resourceCost = 0;
  for (const [resourceId, units] of required) {
    const resource = definition.resources.find((r) => r.id === resourceId);
    if (!resource?.available) blockers.push({ kind: 'resource', resourceId });
    if (resource && resource.capacity < units) {
      blockers.push({ kind: 'capacity', resourceId, missing: units - resource.capacity });
    }
    resourceCost += resource?.cost ?? 0;
  }
  const net = revenue - activityCost - resourceCost - window.cost;
  if (!seats) blockers.push({ kind: 'empty' });
  if (net < 0) blockers.push({ kind: 'shortfall', missing: -net });
  return {
    windowId: window.id,
    activityIds: activities.map((a) => a.id),
    resourceIds: [...required.keys()],
    lines,
    seats,
    revenue,
    activityCost,
    resourceCost,
    windowCost: window.cost,
    net,
    feasible: blockers.length === 0,
    optimal,
    blockers,
  };
}

// A funded plan with missing permissions cannot beat an operable plan with a funding gap.
function rank(plan: OpeningPlanSummary) {
  if (plan.feasible) return 3;
  if (plan.blockers.every((b) => b.kind === 'shortfall')) return 2;
  return plan.blockers.every((b) => b.kind === 'shortfall' || b.kind === 'minimum' || b.kind === 'empty') ? 1 : 0;
}

export function compare(a: OpeningPlanSummary, b: OpeningPlanSummary) {
  return rank(b) - rank(a) || b.net - a.net || b.seats - a.seats;
}
