import {
  isOpeningDefinition,
  OPENING_REQUEST_LIMIT,
  openingDefinitionSchema,
  openingIntentSchema,
  type OpeningDefinition,
  type OpeningPlanSummary,
} from '@rezics/openings';
import {
  confirmOpening,
  planOpeningSelection,
  planOpenings,
  type OpeningPlan,
  type OpeningRequest,
} from '@rezics/openings/planner';
import type { Static } from 'typebox';
import * as t from 'typebox/type';
import { Value } from 'typebox/value';
import { m } from '../paraglide/messages.js';

const closed = { additionalProperties: false } as const;
const terms = openingDefinitionSchema.properties;
const { id, title, version, room, price, min, capacity, cost } = terms.activities.items.properties;
const { ceiling, bid, noticeHours } = openingIntentSchema.properties;
const activity = t.Object(
  { id, title, version, room, price, min, capacity, cost, authorized: t.Boolean(), ready: t.Boolean() },
  closed,
);
const group = t.Object(
  {
    count: capacity,
    ceiling,
    bid,
    noticeHours,
    missed: t.Integer({ minimum: 0, maximum: OPENING_REQUEST_LIMIT }),
    choices: t.Array(t.Object({ activityId: id, version }, closed), { maxItems: 6 }),
    dates: t.Array(t.Object({ windowId: id, available: t.Boolean() }, closed), { maxItems: 16 }),
  },
  closed,
);
const scenario = t.Object(
  {
    format: t.Literal('rezics-opening-scenario/1'),
    at: terms.windows.items.properties.start,
    title,
    venue: terms.venue,
    region: terms.region,
    timezone: terms.timezone,
    currency: terms.currency,
    exponent: terms.exponent,
    activities: t.Array(activity, { minItems: 1, maxItems: 6 }),
    windows: terms.windows,
    groups: t.Array(group, { maxItems: OPENING_REQUEST_LIMIT }),
  },
  closed,
);

export type Scenario = Static<typeof scenario>;
export type Group = Static<typeof group>;
export type Stage = 'interest' | 'available' | 'confirmed';
export const fileLimit = 8 * 1024 * 1024;

export function population(groups: Group[]) {
  return groups.reduce((sum, g) => sum + g.count, 0);
}

// Only these fields can enter the creation form. Both prerequisites survive as real supply constraints.
export function supply(s: Scenario): OpeningDefinition {
  const resources: OpeningDefinition['resources'] = [];
  const activities = s.activities.map(({ authorized, ready, ...a }, index) => {
    const n = String(index + 1);
    const requirements = [authorized, ready].map((available, i) => {
      const resourceId = crypto.randomUUID();
      const name = m.opening_activity({ n }) + ' · ' + (i ? m.definition_publication_version() : m.access_action());
      resources.push({ id: resourceId, name, available, capacity: 1, cost: 0 });
      return { resourceId, units: 1 };
    });
    return { ...a, requirements };
  });
  return {
    title: s.title,
    venue: s.venue,
    timezone: s.timezone,
    currency: s.currency,
    exponent: s.exponent,
    ...(s.region ? { region: s.region } : {}),
    description: '',
    activities,
    resources,
    windows: s.windows,
  };
}

export function validScenario(input: unknown): input is Scenario {
  if (!Value.Check(scenario, input) || !input.windows.length || population(input.groups) > OPENING_REQUEST_LIMIT)
    return false;
  if (!isOpeningDefinition(supply(input))) return false;
  const activities = new Set(input.activities.map((a) => a.id));
  const dates = new Set(input.windows.map((w) => w.id));
  return input.groups.every(
    (g) =>
      g.missed <= g.count &&
      (g.bid === undefined || g.bid <= g.ceiling) &&
      g.choices.every((c) => activities.has(c.activityId) && c.version.isWellFormed() && !c.version.includes('\0')) &&
      g.dates.every((d) => dates.has(d.windowId)) &&
      new Set(g.choices.map((c) => c.activityId)).size === g.choices.length &&
      new Set(g.dates.map((d) => d.windowId)).size === g.dates.length,
  );
}

export function readScenario(text: string): Scenario {
  if (text.length <= fileLimit && new TextEncoder().encode(text).length <= fileLimit) {
    const data: unknown = JSON.parse(text);
    if (validScenario(data)) return data;
  }
  throw new Error('Invalid opening scenario');
}

export function compatible(s: Scenario, g: Group) {
  return s.activities.filter((a) => g.choices.some((c) => a.id === c.activityId && a.version === c.version));
}

export function simulation(s: Scenario) {
  const definition = supply(s);
  const potential: OpeningRequest[] = [];
  const replies: OpeningRequest[] = [];
  const misses = new Map<string, number>();
  for (const [index, g] of s.groups.entries()) {
    const activityIds = compatible(s, g).map((a) => a.id);
    if (!activityIds.length) continue;
    const intent = {
      activityIds,
      seats: 1,
      ceiling: g.ceiling,
      noticeHours: g.noticeHours,
      ...(g.bid !== undefined ? { bid: g.bid } : {}),
    };
    const requested = g.dates.map((d) => d.windowId);
    const availableWindowIds = g.dates.filter((d) => d.available).map((d) => d.windowId);
    for (let i = 0; i < g.count; i++) {
      // Keep the same anonymous seat across stages, dates and residual planning passes.
      const id = String(index).padStart(4, '0') + '-' + String(i).padStart(4, '0');
      potential.push({ id, intent, availableWindowIds: requested });
      replies.push({ id, intent, availableWindowIds });
      if (g.missed) misses.set(id, index);
    }
  }
  return { definition, potential, replies, misses, groups: s.groups, at: s.at };
}

export type Simulation = ReturnType<typeof simulation>;

export function forecast({ definition, potential, replies, misses, groups, at }: Simulation, stage: Stage) {
  const requests = stage === 'interest' ? potential : replies;
  const result = planOpenings(definition, requests, at);
  // Each alternative is a separate hypothetical invitation. Nobody on standby silently fills a dropped seat.
  function confirm(plan: OpeningPlan) {
    if (!misses.size) return plan;
    const remaining = groups.map((g) => g.missed);
    const assignments = plan.assignments.filter(({ intentId }) => {
      const index = misses.get(intentId);
      if (index === undefined || !remaining[index]) return true;
      remaining[index] = remaining[index]! - 1;
      return false;
    });
    const confirmed = confirmOpening(definition, replies, at, { ...plan, assignments });
    return { ...confirmed, optimal: plan.optimal && confirmed.optimal };
  }
  function project(plan: OpeningPlan) {
    return stage === 'confirmed' ? confirm(plan) : plan;
  }
  function counts(plan: OpeningPlanSummary) {
    const interest = planOpeningSelection(definition, potential, at, plan);
    const available = planOpeningSelection(definition, replies, at, plan);
    return { interest: interest.seats, available: available.seats, confirmed: confirm(available).seats };
  }
  const windows = result.windows.map(({ windowId, best, singles }) => {
    const window = definition.windows.find((w) => w.id === windowId)!;
    const candidate = best && project(best);
    // Only the inspected date needs exact alternatives beyond the planner's summary.
    function options() {
      function select(activityIds: string[]) {
        if (
          candidate &&
          candidate.activityIds.length === activityIds.length &&
          activityIds.every((id) => candidate.activityIds.includes(id))
        )
          return candidate;
        return project(planOpeningSelection(definition, requests, at, { windowId, activityIds }));
      }
      const plans = window.activityIds.map((id) => {
        const single = singles.find((p) => p.activityIds[0] === id)!;
        return stage === 'confirmed' ? select(single.activityIds) : single;
      });
      if (window.activityIds.length > 1) plans.unshift(select(window.activityIds));
      if (candidate && candidate.activityIds.length > 1 && candidate.activityIds.length < window.activityIds.length)
        plans.unshift(candidate);
      return plans;
    }
    return { window, candidate, options };
  });
  return { definition, windows, counts, recommended: result.best && project(result.best) };
}
