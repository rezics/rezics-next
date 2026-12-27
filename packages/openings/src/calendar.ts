import { Value } from 'typebox/value';
import {
  isOpeningDefinition,
  OPENING_REQUEST_LIMIT,
  type OpeningDefinition,
  type OpeningPlanSummary,
} from './index.ts';
import { openingPlanSummary, planOpenings, type OpeningRequest } from './planner.ts';

export type OpeningCalendar = {
  openings: OpeningPlanSummary[];
  closed: { windowId: string; reason: 'overlap' | 'no-plan' }[];
  seats: number;
  net: number;
  optimal: false;
};

/**
 * Simulate one venue before invitations. Requests refer to exact activities in this
 * definition. Each greedy choice consumes whole requests and its half-open interval.
 * At most 16 passes visit 16 + 15 + ... + 1 windows. No roster leaves the simulation.
 */
export function planOpeningCalendar(
  definition: OpeningDefinition,
  requests: readonly OpeningRequest[],
  now: number,
  noticeAt = now,
): OpeningCalendar {
  if (!isOpeningDefinition(definition)) throw new RangeError('Invalid opening definition');
  if (requests.length > OPENING_REQUEST_LIMIT) throw new RangeError('Opening request batch too large');
  const remaining = new Map<string, OpeningRequest>();
  for (const request of requests) {
    const previous = remaining.get(request.id);
    if (previous && !Value.Equal(previous, request)) throw new RangeError('Conflicting opening request');
    remaining.set(request.id, request);
  }

  const selected = new Map<string, OpeningPlanSummary>();
  let windows = definition.windows;
  while (windows.length && remaining.size) {
    const { best } = planOpenings({ ...definition, windows }, [...remaining.values()], now, noticeAt);
    if (!best) break;
    selected.set(best.windowId, openingPlanSummary(best));
    for (const { intentId } of best.assignments) remaining.delete(intentId);
    const chosen = windows.find((window) => window.id === best.windowId)!;
    windows = windows.filter((window) => window.end <= chosen.start || window.start >= chosen.end);
  }

  const result: OpeningCalendar = { openings: [], closed: [], seats: 0, net: 0, optimal: false };
  const chronological = [...definition.windows].sort((a, b) => a.start - b.start || a.id.localeCompare(b.id, 'en'));
  for (const window of chronological) {
    const plan = selected.get(window.id);
    if (plan) {
      result.openings.push(plan);
      result.seats += plan.seats;
      result.net += plan.net;
    } else {
      result.closed.push({ windowId: window.id, reason: windows.includes(window) ? 'no-plan' : 'overlap' });
    }
  }
  return result;
}
