import { planOpenings } from '@rezics/openings/planner';
import type { AccessClient } from '../request/access.ts';
import { finish, offer, poll } from './lifecycle.ts';
import { notifyReady } from './notices/index.ts';
import { confirmed, planning, polled } from './planning.ts';
import { cohort, publish, type Venue } from './store.ts';

const hour = 3_600_000;

/**
 * One transition per locked venue. Ineligible or unfunded requests can remain
 * dormant indefinitely. Only a change to demand or supply starts a new poll.
 * A successful poll can send terms, but only the operator can book.
 */
export async function advanceAutomatic(
  db: AccessClient,
  head: Venue,
  now: number,
  eligible: boolean,
): Promise<number | null> {
  const { automatic } = head.definition;
  const round = head.current_round;
  if (!automatic || (round && !round.automatic)) return null;
  if (!round) {
    if (!eligible) return null;
    const deadline = now + automatic.pollHours * hour;
    const cutoff = deadline + automatic.confirmHours * hour;
    if (!head.definition.windows.some((window) => window.available && window.start > cutoff)) return null;
    const state = await planning(db, head, await cohort(db, head.id), now, undefined, cutoff);
    if (!(await poll(db, head, state, deadline, true))) return null;
    await publish(db, head, false, false);
    return deadline;
  }

  if (round.deadline > now) return round.deadline;
  const rows = await cohort(db, head.id);
  // Late work never shortens the period that the operator promised.
  const deadline = now + automatic.confirmHours * hour;
  const state = await planning(db, head, rows, now, undefined, round.windowId ? undefined : deadline);
  if (eligible && !round.windowId) {
    const { best } = planOpenings(state.definition, polled(state), now, round.noticeAt);
    if (best) {
      await offer(db, head, rows, best, deadline, now, true);
      await publish(db, head, false, false);
      return deadline;
    }
  }
  if (eligible && round.windowId) {
    const start = state.definition.windows.find((window) => window.id === round.windowId)?.start;
    if (start !== undefined && start > now && confirmed(head, state).feasible) {
      await notifyReady(db, head, now);
      return start;
    }
  }
  // Expired or underfunded offers release the round, never the underlying request.
  await finish(db, head, rows, null, now, state);
  await publish(db, head, false, false);
  return null;
}
