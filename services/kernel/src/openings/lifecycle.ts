import { openingPrice, type OpeningCommand, type OpeningDefinition } from '@rezics/openings';
import { openingPlanSummary, planOpeningSelection, planOpenings, type OpeningPlan } from '@rezics/openings/planner';
import { jsonArrayParameter, jsonObjectParameter } from '../database/json.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import type { AccessClient } from '../request/access.ts';
import { newId } from '../route/route.ts';
import { confirmed, openingVenueKey, planning, polled, type Planning } from './planning.ts';
import { snapshot } from './projection.ts';
import { cohort, conflict, current, expire, invalid, publish, save, type Participant, type Venue } from './store.ts';
import attemptSql from './attempt.sql';
import activateSql from './activate.sql';
import seatsSql from './commit-seats.sql';
import resolveSql from './resolve.sql';
import bookingSql from './has-booking.sql';
import { notifyPrompt, notifyResolution, notifySettlement } from './notices/index.ts';

export type OrganizerCommand = Extract<
  OpeningCommand,
  { kind: 'revise' | 'poll' | 'invite' | 'release' | 'book' | 'cancel' | 'fulfill' | 'retire' }
>;

// Changes to price and capacity affect the next poll. They never retarget
// an existing request, including one restored after a cancelled booking.
function preserveTerms(previous: OpeningDefinition, next: OpeningDefinition, rows: Participant[]) {
  if (!rows.length) return;
  if (
    previous.venue !== next.venue ||
    previous.region !== next.region ||
    previous.currency !== next.currency ||
    previous.exponent !== next.exponent
  )
    conflict('The venue and currency are part of active requests.');
  const requested = new Set(rows.flatMap((row) => row.preferences.activityIds));
  for (const activity of previous.activities) {
    if (!requested.has(activity.id)) continue;
    const after = next.activities.find((a) => a.id === activity.id);
    if (
      !after ||
      activity.title !== after.title ||
      activity.version !== after.version ||
      activity.subjectId !== after.subjectId
    )
      conflict('Keep requested activities and their versions.');
  }
}

export async function finish(
  db: AccessClient,
  head: Venue,
  rows: Participant[],
  reviewed: OpeningPlan['lines'] | null,
  now: number,
  prepared?: Planning,
) {
  const round = head.current_round!;
  const state = prepared ?? (await planning(db, head, rows, now));
  const plan = round.windowId ? confirmed(head, state) : null;
  const book = reviewed !== null;
  if (book) {
    if (!plan?.feasible) conflict('The confirmed seats no longer support this opening.');
    // The round pins the costs, but replies can change the budget without a
    // venue revision. Never book a different total behind an open dialog.
    if (
      plan.lines.length !== reviewed.length ||
      !plan.lines.every((line) =>
        reviewed.some(
          (prior) =>
            prior.activityId === line.activityId && prior.seats === line.seats && prior.revenue === line.revenue,
        ),
      )
    )
      conflict('The confirmed budget changed. Review the current seats and amounts.');
  }
  const status = book ? 'booked' : 'released';
  const terms = snapshot(head, now, status, plan ? openingPlanSummary(plan) : undefined);
  const params = {
    id: head.id,
    round_id: round.roundId,
    starts: BigInt(terms.window?.start ?? 0),
    ends: BigInt(terms.window?.end ?? 0),
  };
  const snapshotData = { terms, definition: head.definition, round };
  await nativeSourceQuery(db, attemptSql, { ...params, status, snapshot: jsonObjectParameter(snapshotData) });
  const assigned = new Set<string>();
  if (book && plan) {
    const resources = [openingVenueKey(head), ...plan.resourceIds.map((id) => 'resource/' + id)];
    await nativeSourceQuery(db, activateSql, { ...params, host_id: head.owner_id, resources });
    const requests = new Map(rows.map((row) => [row.intent_id, row]));
    const offers = new Map(head.definition.activities.map((activity) => [activity.id, activity]));
    let revenue = 0;
    const booked = plan.assignments.map(({ intentId, activityId }) => {
      const row = requests.get(intentId);
      const offer = offers.get(activityId);
      if (!row || !offer || !row.accepted || row.invited !== activityId) conflict();
      const unitPrice = openingPrice(offer, row.preferences);
      if (unitPrice === null) conflict();
      revenue += unitPrice * row.preferences.seats;
      assigned.add(intentId);
      return { intent_id: intentId, activity_id: activityId, unit_price: unitPrice };
    });
    if (revenue !== plan.revenue || assigned.size !== booked.length) conflict();
    const result = await db.query(
      seatsSql.sql,
      nativeQueryValues(seatsSql, { ...params, booked: jsonArrayParameter(booked) }),
    );
    if (result.rowCount !== booked.length) conflict();
  }
  const changed: Participant[] = [];
  for (const row of rows) {
    if (row.booking || (row.available === null && !row.invited)) continue;
    if (row.invited && row.accepted === null && now >= round.deadline && terms.window)
      row.excluded = [...new Set([...row.excluded, terms.window.start])];
    if (assigned.has(row.intent_id)) row.booking = round.roundId;
    row.available = null;
    row.invited = null;
    row.accepted = null;
    changed.push(row);
  }
  await save(db, head, changed);
  await notifySettlement(db, head, changed, now);
  head.current_round = null;
}

async function invite(db: AccessClient, head: Venue, input: Extract<OpeningCommand, { kind: 'invite' }>, now: number) {
  const round = head.current_round;
  if (!round || round.roundId !== input.roundId || round.windowId) conflict();
  const rows = await cohort(db, head.id);
  const state = await planning(db, head, rows, now);
  const window = state.definition.windows.find((w) => w.id === input.windowId);
  if (!window || input.deadline <= now || input.deadline >= window.start) invalid();
  if (!window.available || !input.activityIds.every((id) => window.activityIds.includes(id))) conflict();
  const plan = planOpeningSelection(state.definition, polled(state), now, input, round.noticeAt);
  if (!plan.feasible) conflict('The selected bundle no longer has enough compatible replies.');
  await offer(db, head, rows, plan, input.deadline, now, false);
}

export async function offer(
  db: AccessClient,
  head: Venue,
  rows: Participant[],
  plan: OpeningPlan,
  deadline: number,
  now: number,
  automatic: boolean,
) {
  const round = head.current_round!;
  const invitations = new Map(plan.assignments.map((a) => [a.intentId, a.activityId]));
  const changes: Participant[] = [];
  for (const row of rows) {
    const activity = invitations.get(row.intent_id);
    if (activity) changes.push({ ...row, invited: activity });
  }
  await save(db, head, changes);
  head.current_round = { ...round, windowId: plan.windowId, activityIds: plan.activityIds, deadline, automatic };
  await notifyPrompt(
    db,
    head,
    changes.map((row) => row.account_id),
    now,
  );
}

export async function poll(db: AccessClient, head: Venue, state: Planning, deadline: number, automatic: boolean) {
  const plans = planOpenings(
    state.definition,
    state.candidates.map((c) => c.request),
    state.now,
  );
  if (!plans.best) return false;
  head.current_round = { roundId: newId(0), deadline, noticeAt: state.now, automatic };
  await notifyPrompt(
    db,
    head,
    state.candidates.filter((c) => c.eligible.length).map((c) => c.row.account_id),
    state.now,
  );
  return true;
}

export async function organize(db: AccessClient, head: Venue, input: OrganizerCommand, now: number) {
  const { id, current_round: round } = head;
  switch (input.kind) {
    case 'revise': {
      if (round) conflict();
      const stored = await cohort(db, id);
      const rows = stored.filter((row) => current(row, now));
      if (stored.length !== rows.length) await expire(db, id, now);
      preserveTerms(head.definition, input.definition, rows);
      const starts = new Set(input.definition.windows.map((w) => w.start));
      await save(
        db,
        head,
        rows.flatMap((row) => {
          const excluded = row.excluded.filter((start) => starts.has(start));
          return excluded.length === row.excluded.length ? [] : [{ ...row, excluded }];
        }),
      );
      head.definition = input.definition;
      head.listed = input.visibility === 'listed';
      break;
    }
    case 'retire': {
      if (round) conflict();
      const result = await db.query<{ booked: boolean }>(bookingSql.sql, nativeQueryValues(bookingSql, { id }));
      if (result.rows[0]!.booked) conflict('Resolve current bookings before retiring the opening.');
      head.retired = true;
      break;
    }
    case 'poll': {
      if (round) conflict();
      if (input.deadline <= now || !head.definition.windows.some((window) => window.start > input.deadline)) invalid();
      const state = await planning(db, head, await cohort(db, id), now, undefined, input.deadline);
      if (!(await poll(db, head, state, input.deadline, false))) conflict('No current window can support a poll.');
      break;
    }
    case 'invite':
      await invite(db, head, input, now);
      break;
    case 'book':
    case 'release':
      if (!round || input.roundId !== round.roundId) conflict();
      await finish(db, head, await cohort(db, id), input.kind === 'book' ? input.lines : null, now);
      break;
    case 'cancel':
    case 'fulfill': {
      const status = input.kind === 'cancel' ? 'cancelled' : 'fulfilled';
      const result = await db.query(
        resolveSql.sql,
        nativeQueryValues(resolveSql, { id, round_id: input.roundId, status, at: BigInt(now) }),
      );
      if (result.rowCount !== 1) conflict('This booking cannot be resolved at this time.');
      await notifyResolution(db, head, input.roundId, status, now);
      break;
    }
  }
  await publish(db, head, false, input.kind === 'revise' || input.kind === 'retire');
}
