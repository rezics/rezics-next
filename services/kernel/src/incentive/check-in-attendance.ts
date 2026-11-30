import type { CheckInXpScope } from '../access/gates/contribution-admission.ts';
import type { CheckInTrackKey } from '../progression/check-in-xp.ts';
import type { AccessClient } from '../request/access.ts';

const globalScopeId = '00000000-0000-0000-0000-000000000000';

export function checkInScopeId(scope: CheckInXpScope): string {
  return scope.kind === 'global' ? globalScopeId : scope.spaceId;
}

export async function currentCheckInKey(
  client: AccessClient,
  accountId: string,
  scope: CheckInXpScope,
): Promise<CheckInTrackKey> {
  const { rows } = await client.query<{ day: string }>(
    "SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day",
  );
  return { accountId, scopeId: checkInScopeId(scope), day: rows[0]!.day };
}

export async function readCheckIn(client: AccessClient, { accountId, scopeId, day }: CheckInTrackKey) {
  const { rows } = await client.query(
    `SELECT 1 FROM incentive.scope_check_in WHERE account_id = $1 AND scope_id = $2 AND day = $3`,
    [accountId, scopeId, day],
  );
  return { day, checkedIn: rows.length === 1 };
}

/** Keep only each recipient's most recent attendance day in the exact scope. */
export async function recordCheckIn(client: AccessClient, { accountId, scopeId, day }: CheckInTrackKey) {
  await client.query(
    `INSERT INTO incentive.scope_check_in AS current (account_id, scope_id, day) VALUES ($1, $2, $3)
     ON CONFLICT (account_id, scope_id) DO UPDATE SET day = excluded.day WHERE current.day < excluded.day`,
    [accountId, scopeId, day],
  );
  return { day, checkedIn: true };
}
