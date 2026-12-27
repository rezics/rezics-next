import {
  confirmOpening,
  eligibleOpeningActivities,
  openingEligibility,
  openingPlanSummary,
  planOpenings,
  type OpeningPlan,
  type OpeningRequest,
} from '@rezics/openings/planner';
import type { OpeningDefinition, OpeningManagement, OpeningParticipation } from '@rezics/openings';
import type { AccessClient } from '../request/access.ts';
import { jsonArrayParameter } from '../database/json.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { activeAccounts, current, type Participant, type Venue } from './store.ts';
import { derivedId } from '../route/route.ts';
import activationsSql from './activations.sql';
import occupiedSql from './occupied.sql';
import overlapsSql from './overlaps.sql';

export type Candidate = {
  row: Participant;
  request: OpeningRequest;
  eligible: string[];
};
export type Planning = {
  definition: OpeningDefinition;
  now: number;
  noticeAt: number;
  candidates: Candidate[];
};

export function openingVenueKey(head: Venue) {
  const place = head.definition.venue.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
  return 'venue/' + derivedId(head.owner_id, place, 0);
}

// Use half-open intervals for both venue commitments and each attendee.
// Late entrants cannot inherit notice given before their request existed.
export async function planning(
  db: AccessClient,
  head: Venue,
  rows: Participant[],
  now: number,
  additionalAccount?: string,
  cutoff?: number,
): Promise<Planning> {
  const noticeAt = head.current_round?.noticeAt ?? now;
  const open = rows.filter((row) => !row.booking && current(row, now));
  const live = await activeAccounts(
    db,
    open.map((row) => row.account_id),
  );
  const accounts = additionalAccount ? [...new Set([...live, additionalAccount])] : [...live];
  const conflicts = new Map<string, Set<string>>();
  const definition = { ...head.definition };
  const round = head.current_round;
  // Keep the same set of start times when the participant opens or answers
  // the poll. A manual poll still needs time for an offer after replies close.
  const confirmationHours = round?.automatic ? (definition.automatic?.confirmHours ?? 0) : 0;
  const confirmationAfter =
    cutoff ?? (round && !round.windowId ? round.deadline + confirmationHours * 3_600_000 : undefined);
  if (definition.windows.length) {
    const windows = jsonArrayParameter(
      definition.windows.map(({ id, start, end }) => ({ id, starts: start, ends: end })),
    );
    const occupied = await db.query<{ id: string }>(
      occupiedSql.sql,
      nativeQueryValues(occupiedSql, { id: head.id, windows }),
    );
    const reserved = new Set(occupied.rows.map((row) => row.id));
    const venueKey = openingVenueKey(head);
    const resources = [venueKey, ...definition.resources.map((r) => 'resource/' + r.id)];
    const activations = await db.query<{ id: string; resource: string }>(
      activationsSql.sql,
      nativeQueryValues(activationsSql, { host_id: head.owner_id, resources, windows }),
    );
    definition.windows = definition.windows.map((window) => {
      const held = new Set(activations.rows.filter((a) => a.id === window.id).map((a) => a.resource));
      if (
        reserved.has(window.id) ||
        held.has(venueKey) ||
        (confirmationAfter !== undefined && window.start <= confirmationAfter)
      )
        return { ...window, available: false };
      const activityIds = window.activityIds.filter(
        (id) =>
          !definition.activities
            .find((a) => a.id === id)
            ?.requirements.some((r) => held.has('resource/' + r.resourceId)),
      );
      return activityIds.length ? { ...window, activityIds } : { ...window, available: false };
    });
    if (accounts.length) {
      const blocked = await db.query<{ account_id: string; id: string }>(
        overlapsSql.sql,
        nativeQueryValues(overlapsSql, { accounts, windows }),
      );
      for (const { account_id, id } of blocked.rows) {
        const ids = conflicts.get(account_id) ?? new Set<string>();
        ids.add(id);
        conflicts.set(account_id, ids);
      }
    }
  }
  if (additionalAccount)
    definition.windows = definition.windows.map((w) =>
      conflicts.get(additionalAccount)?.has(w.id) ? { ...w, available: false } : w,
    );
  const eligibility = openingEligibility(definition, now, noticeAt);
  const candidates: Candidate[] = [];
  for (const row of open) {
    if (!live.has(row.account_id)) continue;
    const request: OpeningRequest = {
      id: row.intent_id,
      intent: row.preferences,
      excludedWindowIds: definition.windows
        .filter(
          (window) =>
            row.excluded.includes(window.start) ||
            conflicts.get(row.account_id)?.has(window.id) ||
            window.start - row.submitted_at < row.preferences.noticeHours * 3_600_000,
        )
        .map((window) => window.id),
    };
    const eligible = definition.windows
      .filter((window) => eligibility(request, window).length)
      .map((window) => window.id);
    candidates.push({ row, request, eligible });
  }
  return { definition, candidates, now, noticeAt };
}

export function polled(state: Planning) {
  return state.candidates.map(({ request, row }) => ({ ...request, availableWindowIds: row.available ?? [] }));
}

export function confirmed(head: Venue, state: Planning): OpeningPlan {
  const { windowId, activityIds } = head.current_round!;
  if (!windowId || !activityIds) throw new Error('Missing opening selection');
  const window = state.definition.windows.find((w) => w.id === windowId)!;
  const assignments = state.candidates.flatMap(({ request, row, eligible }) =>
    row.invited && row.accepted && eligible.includes(windowId) && window.activityIds.includes(row.invited)
      ? [{ intentId: request.id, activityId: row.invited }]
      : [],
  );
  const pinned = {
    ...state.definition,
    windows: [
      {
        ...window,
        activityIds,
        available: window.available && activityIds.every((id) => window.activityIds.includes(id)),
      },
    ],
  };
  return confirmOpening(
    pinned,
    state.candidates.map((c) => c.request),
    state.now,
    { windowId, activityIds, assignments },
    state.noticeAt,
  );
}

export function management(head: Venue, state: Planning): OpeningManagement {
  const round = head.current_round;
  const counts = {
    definition: head.definition,
    requestCount: state.candidates.length,
    responseCount: state.candidates.filter((c) => c.row.available !== null).length,
    invitedCount: state.candidates.filter((c) => c.row.invited).length,
  };
  if (round?.windowId) {
    const plan = confirmed(head, state);
    return { ...counts, confirmedCount: plan.assignments.length, windows: [], best: openingPlanSummary(plan) };
  }
  const plans = planOpenings(
    state.definition,
    round ? polled(state) : state.candidates.map((c) => c.request),
    state.now,
    state.noticeAt,
  );
  return {
    ...counts,
    confirmedCount: 0,
    best: plans.best && openingPlanSummary(plans.best),
    windows: plans.windows.map(({ windowId, best, singles }) => ({
      windowId,
      best: best && openingPlanSummary(best),
      singles,
    })),
  };
}

export function standbyChoices(head: Venue, state: Planning, row: Participant): string[] {
  const round = head.current_round;
  if (!round?.windowId || round.deadline <= state.now || row.invited || row.booking) return [];
  const window = state.definition.windows.find((w) => w.id === round.windowId);
  const candidate = state.candidates.find((c) => c.row.intent_id === row.intent_id);
  if (!window || !candidate) return [];
  const compatible = eligibleOpeningActivities(state.definition, candidate.request, window, state.now, state.noticeAt);
  const held = new Map<string, number>();
  for (const { row: other, eligible } of state.candidates) {
    if (!other.invited || other.accepted === false || !eligible.includes(window.id)) continue;
    held.set(other.invited, (held.get(other.invited) ?? 0) + other.preferences.seats);
  }
  if (!round.activityIds?.every((id) => window.activityIds.includes(id))) return [];
  return state.definition.activities
    .filter(
      (a) =>
        round.activityIds?.includes(a.id) &&
        compatible.includes(a.id) &&
        (held.get(a.id) ?? 0) + row.preferences.seats <= a.capacity,
    )
    .map((a) => a.id);
}

export function participation(head: Venue, state: Planning, row: Participant): OpeningParticipation {
  const candidate = state.candidates.find((c) => c.row.intent_id === row.intent_id);
  return {
    intentId: row.intent_id,
    intent: row.preferences,
    eligibleWindowIds: candidate?.eligible ?? [],
    standbyActivityIds: standbyChoices(head, state, row),
    ...(row.available ? { availableWindowIds: row.available } : {}),
    ...(row.invited ? { invitedActivityId: row.invited } : {}),
    ...(row.accepted !== null ? { accepted: row.accepted } : {}),
    ...(row.booking ? { bookingRoundId: row.booking } : {}),
  };
}
