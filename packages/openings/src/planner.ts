import {
  OPENING_REQUEST_LIMIT,
  openingPrice,
  type OpeningActivity,
  type OpeningDefinition,
  type OpeningIntent,
  type OpeningPlanSummary,
  type OpeningWindow,
} from './index.ts';
import { allocator, unconstrained } from './planner/allocation.ts';
import { compare, ledger } from './planner/ledger.ts';

export type OpeningRequest = {
  id: string;
  intent: OpeningIntent;
  excludedWindowIds?: readonly string[];
  /** Omit at initial discovery. An empty availability reply rules out every window. */
  availableWindowIds?: readonly string[];
};
export type OpeningAssignment = { intentId: string; activityId: string };
export type OpeningPlan = OpeningPlanSummary & { assignments: OpeningAssignment[] };
type Selection = { windowId: string; activityIds: readonly string[] };
type Pinned = Selection & { assignments: readonly OpeningAssignment[] };
type Choice = { windowId: string; best: OpeningPlan | null; singles: OpeningPlanSummary[] };

function byId(a: { id: string }, b: { id: string }) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function batch(requests: readonly OpeningRequest[]) {
  if (requests.length > OPENING_REQUEST_LIMIT) throw new RangeError('Opening request batch too large');
  const sorted = [...requests].sort(byId);
  if (sorted.some((r, i) => i && r.id === sorted[i - 1]!.id)) throw new RangeError('Duplicate opening request');
  return sorted;
}

function fits(request: OpeningRequest, window: OpeningWindow, noticeAt: number) {
  const { intent, availableWindowIds, excludedWindowIds } = request;
  return (
    !excludedWindowIds?.includes(window.id) &&
    (!availableWindowIds || availableWindowIds.includes(window.id)) &&
    (intent.from === undefined || intent.from <= window.start) &&
    (intent.until === undefined || window.end <= intent.until) &&
    window.start - noticeAt >= intent.noticeHours * 3_600_000
  );
}

function price(intent: OpeningIntent, activity: OpeningActivity) {
  if (!intent.activityIds.includes(activity.id) || intent.seats > activity.capacity) return null;
  return openingPrice(activity, intent);
}

function offered(definition: OpeningDefinition, window: OpeningWindow, now: number) {
  if (!window.available || window.start <= now) return [];
  const resources = new Map(definition.resources.map((r) => [r.id, r]));
  return definition.activities.filter(
    (a) =>
      window.activityIds.includes(a.id) &&
      a.requirements.every(({ resourceId, units }) => {
        const resource = resources.get(resourceId);
        return resource?.available && resource.capacity >= units;
      }),
  );
}

function matches(request: OpeningRequest, window: OpeningWindow, noticeAt: number, supply: OpeningActivity[]) {
  if (!fits(request, window, noticeAt)) return [];
  return supply.filter((a) => price(request.intent, a) !== null).map((a) => a.id);
}

export function eligibleOpeningActivities(
  definition: OpeningDefinition,
  request: OpeningRequest,
  window: OpeningWindow,
  now: number,
  noticeAt = now,
): string[] {
  return matches(request, window, noticeAt, offered(definition, window, now));
}

/** Reuse one immutable supply snapshot across a whole batch of time checks. */
export function openingEligibility(definition: OpeningDefinition, now: number, noticeAt = now) {
  const supply = new Map(definition.windows.map((window) => [window.id, offered(definition, window, now)]));
  return (request: OpeningRequest, window: OpeningWindow) =>
    matches(request, window, noticeAt, supply.get(window.id) ?? []);
}

function select(definition: OpeningDefinition, selection: Selection) {
  const window = definition.windows.find((w) => w.id === selection.windowId);
  if (!window) throw new RangeError('Unknown opening window');
  const activities = definition.activities.filter(
    (a) => window.activityIds.includes(a.id) && selection.activityIds.includes(a.id),
  );
  if (!activities.length || activities.length !== selection.activityIds.length) {
    throw new RangeError('Invalid opening activity selection');
  }
  return { window, activities: activities.sort(byId) };
}

function choices(
  definition: OpeningDefinition,
  allocateWindow: ReturnType<typeof allocator>,
  requests: OpeningRequest[],
  now: number,
  window: OpeningWindow,
  noticeAt: number,
  selectedIds?: readonly string[],
): Choice {
  // Keep the same mask identities and tie breaks when the operator invites
  // the exact selection previously evaluated in a full-window comparison.
  const activities = definition.activities;
  const supply = offered(definition, window, now);
  const parties = requests.map((request, index) => {
    let mask = 0;
    const available = fits(request, window, noticeAt);
    const prices = activities.map((activity, i) => {
      const amount = available && supply.includes(activity) ? price(request.intent, activity) : null;
      if (amount !== null) mask |= 1 << i;
      return amount ?? -1;
    });
    return {
      id: request.id,
      index,
      prices,
      mask,
      size: request.intent.seats,
      explicit: request.intent.bid !== undefined,
    };
  });
  const allocate = allocateWindow(parties);
  const singles: OpeningPlanSummary[] = [];
  const allowed = selectedIds ?? window.activityIds;
  const full = activities.reduce((mask, a, i) => (allowed.includes(a.id) ? mask | (1 << i) : mask), 0);
  const candidates: { mask: number; bound?: { possible: boolean; net: number; seats: number } }[] = [];
  if (selectedIds) candidates.push({ mask: full });
  else {
    const ceiling = unconstrained(activities, parties);
    const independent = activities.map((_, i) =>
      full & (1 << i) ? allocate(1 << i).rooms[i]! : { seats: 0, revenue: 0 },
    );
    for (let mask = 1; mask <= full; mask++) {
      if (mask & ~full) continue;
      if (!(mask & (mask - 1))) {
        candidates.push({ mask });
        continue;
      }
      // Independent packs may count the same party twice. They supply an
      // upper bound only, never the roster or budget shown to the operator.
      const selected = (_: unknown, i: number) => Boolean(mask & (1 << i));
      const included = activities.filter(selected);
      const separate = ledger(definition, window, included, independent.filter(selected), now, true);
      const upper = ceiling(mask);
      const net = separate.net - Math.max(0, separate.revenue - upper.revenue);
      const seats = Math.min(
        upper.seats,
        included.reduce((n, a) => n + a.capacity, 0),
      );
      candidates.push({ mask, bound: { possible: separate.feasible && net >= 0, net, seats } });
    }
    candidates.sort((a, b) => {
      if (!a.bound || !b.bound) return Number(!!a.bound) - Number(!!b.bound);
      return (
        Number(b.bound.possible) - Number(a.bound.possible) ||
        b.bound.net - a.bound.net ||
        b.bound.seats - a.bound.seats
      );
    });
  }
  let winner: OpeningPlanSummary | null = null;
  let winningMask = 0;
  let placements: ReturnType<typeof allocate>['rooms'] = [];
  let optimal = true;
  for (const { mask, bound } of candidates) {
    if (bound && winner?.feasible) {
      const improvement = bound.net - winner.net || bound.seats - winner.seats || winningMask - mask;
      if (!bound.possible || improvement <= 0) continue;
    }
    const allocation = allocate(mask);
    const selected = (_: unknown, i: number) => Boolean(mask & (1 << i));
    const candidate = ledger(
      definition,
      window,
      activities.filter(selected),
      allocation.rooms.filter(selected),
      now,
      allocation.optimal,
    );
    if (candidate.activityIds.length === 1) singles.push(candidate);
    if (!candidate.optimal) optimal = false;
    if (!winner || (compare(candidate, winner) || mask - winningMask) < 0) {
      winner = candidate;
      winningMask = mask;
      placements = allocation.rooms;
    }
  }

  const assignments: OpeningAssignment[] = [];
  for (const [index, { ids }] of placements.entries()) {
    const activityId = activities[index]!.id;
    for (const intentId of ids) assignments.push({ intentId, activityId });
  }
  return { windowId: window.id, best: winner && { ...winner, optimal, assignments }, singles };
}

/** Each window includes a diagnostic alternative. Only a feasible choice beats waiting. */
export function planOpenings(
  definition: OpeningDefinition,
  requests: readonly OpeningRequest[],
  now: number,
  noticeAt = now,
): { best: OpeningPlan | null; windows: Choice[] } {
  const ordered = batch(requests);
  const scope = { ...definition, activities: [...definition.activities].sort(byId) };
  const allocateWindow = allocator(scope.activities);
  const windows = [...definition.windows]
    .sort((a, b) => a.start - b.start || byId(a, b))
    .map((window) => choices(scope, allocateWindow, ordered, now, window, noticeAt));
  let best: OpeningPlan | null = null;
  let optimal = true;
  for (const choice of windows) {
    const plan = choice.best;
    if (!plan) continue;
    if (!plan.optimal) optimal = false;
    if (plan.feasible && (!best || compare(plan, best) < 0)) best = plan;
  }
  return { best: best && { ...best, optimal }, windows };
}

/** Allocate the operator's exact bundle even when another combination ranked higher. */
export function planOpeningSelection(
  definition: OpeningDefinition,
  requests: readonly OpeningRequest[],
  now: number,
  selection: Selection,
  noticeAt = now,
): OpeningPlan {
  const { window } = select(definition, selection);
  const scope = { ...definition, activities: [...definition.activities].sort(byId) };
  return choices(scope, allocator(scope.activities), batch(requests), now, window, noticeAt, selection.activityIds)
    .best!;
}

/** Caller supplies the pinned definition, immutable requests and accepted invitations from the same revision. */
export function confirmOpening(
  definition: OpeningDefinition,
  requests: readonly OpeningRequest[],
  now: number,
  pinned: Pinned,
  noticeAt = now,
): OpeningPlan {
  const { window, activities } = select(definition, pinned);
  const remaining = new Map(batch(requests).map((r) => [r.id, r]));
  const counts = activities.map(() => ({ seats: 0, revenue: 0 }));
  const assignments = pinned.assignments.map(({ intentId, activityId }) => {
    const request = remaining.get(intentId);
    const i = activities.findIndex((a) => a.id === activityId);
    const amount = request && i >= 0 ? price(request.intent, activities[i]!) : null;
    if (!request || amount === null || !fits(request, window, noticeAt)) {
      throw new RangeError('Invalid opening confirmation');
    }
    remaining.delete(intentId);
    counts[i]!.seats += request.intent.seats;
    counts[i]!.revenue += amount * request.intent.seats;
    return { intentId, activityId };
  });
  return { ...ledger(definition, window, activities, counts, now, true), assignments };
}

/** Only aggregate counts and budget terms may leave the planner. */
export function openingPlanSummary(plan: OpeningPlan): OpeningPlanSummary {
  return {
    windowId: plan.windowId,
    activityIds: plan.activityIds,
    resourceIds: plan.resourceIds,
    lines: plan.lines,
    seats: plan.seats,
    revenue: plan.revenue,
    activityCost: plan.activityCost,
    resourceCost: plan.resourceCost,
    windowCost: plan.windowCost,
    net: plan.net,
    feasible: plan.feasible,
    optimal: plan.optimal,
    blockers: plan.blockers,
  };
}
