import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { ProgressionConflictError, type CorrectionReason } from './track.ts';

export type SpaceCheckInXpCorrection = Readonly<{
  accountId: string;
  spaceId: string;
  grantEntryId: string;
  actionId: string;
  reason: CorrectionReason;
}>;

export type SpaceCheckInXpCorrectionReceipt = Readonly<{
  grantEntryId: string;
  actionId: string;
}>;

/** Reverse one exact Space grant inside a transaction holding native Check-in admission. */
export async function applySpaceCheckInXpCorrection(
  client: AccessClient,
  { accountId, spaceId, grantEntryId, actionId, reason }: SpaceCheckInXpCorrection,
): Promise<SpaceCheckInXpCorrectionReceipt> {
  if (routeOf(spaceId) === null) throw new ProgressionConflictError();
  const parameters = [accountId, spaceId, grantEntryId, actionId, reason];
  const applied = await client.query<SpaceCheckInXpCorrectionReceipt>(
    `WITH reversed AS (
       INSERT INTO progression.check_in_xp_correction (grant_entry_id, action_id, reason, xp_delta)
       SELECT award.entry_id, $4, $5, -award.xp_delta
       FROM progression.check_in_xp_entry AS award
       JOIN progression.check_in_xp_total AS total USING (account_id, scope_id)
       WHERE award.account_id = $1 AND award.scope_id = $2 AND award.entry_id = $3
       ON CONFLICT DO NOTHING
       RETURNING grant_entry_id, action_id, xp_delta
     )
     UPDATE progression.check_in_xp_total AS total
     SET total_xp = total.total_xp + reversed.xp_delta
     FROM reversed
     WHERE total.account_id = $1 AND total.scope_id = $2
     RETURNING reversed.grant_entry_id::text AS "grantEntryId", reversed.action_id::text AS "actionId"`,
    parameters,
  );
  if (applied.rows[0]) return applied.rows[0];

  // A new statement observes the committed receipt after a concurrent insert wins.
  const existing = await client.query<SpaceCheckInXpCorrectionReceipt>(
    `SELECT correction.grant_entry_id::text AS "grantEntryId", correction.action_id::text AS "actionId"
     FROM progression.check_in_xp_correction AS correction
     JOIN progression.check_in_xp_entry AS award ON award.entry_id = correction.grant_entry_id
     WHERE award.account_id = $1 AND award.scope_id = $2 AND award.entry_id = $3
       AND correction.action_id = $4 AND correction.reason = $5`,
    parameters,
  );
  if (!existing.rows[0]) throw new ProgressionConflictError();
  return existing.rows[0];
}
