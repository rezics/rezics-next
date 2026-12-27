import type { OpeningCommand } from '@rezics/openings';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import type { AccessClient } from '../request/access.ts';
import type { Venue } from './store.ts';
import evaluateAt from './evaluate-at.sql';

export async function schedule(
  db: AccessClient,
  head: Pick<Venue, 'id' | 'version'>,
  due: number | null,
  earliest = false,
) {
  await nativeSourceQuery(db, evaluateAt, {
    id: head.id,
    version: head.version,
    due: due === null ? null : BigInt(due),
    earliest,
  });
}

/** Coalesce admissions behind a single due key. Never push a pending check into the future. */
export async function scheduleChange(db: AccessClient, head: Venue, kind: OpeningCommand['kind'], now: number) {
  if (kind === 'revise') return schedule(db, head, head.definition.automatic ? now : null);
  if (!head.definition.automatic) return;
  const round = head.current_round;
  if (head.retired || kind === 'release' || kind === 'poll' || kind === 'invite') return schedule(db, head, null);
  if (!round && ['request', 'convertStanding', 'cancel', 'book', 'fulfill'].includes(kind))
    return schedule(db, head, now, true);
  // A participant can revoke a confirmation right up to booking. Recheck a
  // closed automatic offer whose operator has not yet acted on readiness.
  if (round?.automatic && round.windowId && round.deadline <= now && ['withdraw', 'confirm', 'request'].includes(kind))
    return schedule(db, head, now, true);
}
