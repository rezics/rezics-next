import type { AccessClient } from '../request/access.ts';
import type { CheckInTrackKey } from './check-in-xp.ts';
import type { CorrectionReason } from './track.ts';

export const CHECK_IN_XP_HISTORY_LIMIT = 12;

export type CheckInXpHistoryRow = Readonly<
  { day: string; xpDelta: number } & ({ kind: 'award' } | { kind: 'correction'; reason: CorrectionReason })
>;

type StoredActivity = Readonly<
  { day: string; xpDelta: number } & (
    | { kind: 'award'; reason: null }
    | { kind: 'correction'; reason: CorrectionReason }
  )
>;

/** Both sources seek the exact recipient and scope before the bounded merge. */
export async function readCheckInXpHistory(
  client: AccessClient,
  { accountId, scopeId }: Pick<CheckInTrackKey, 'accountId' | 'scopeId'>,
): Promise<{ rows: CheckInXpHistoryRow[] }> {
  const { rows } = await client.query<StoredActivity>(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day, kind, xp_delta AS "xpDelta", reason
       FROM (
         (SELECT day, day::timestamp AT TIME ZONE 'UTC' AS happened_at, entry_id AS tie_id,
                 'award' AS kind, xp_delta, NULL::text AS reason
            FROM progression.check_in_xp_entry
           WHERE account_id = $1 AND scope_id = $2
           ORDER BY day DESC LIMIT $3)
         UNION ALL
         (SELECT (recorded_at AT TIME ZONE 'UTC')::date AS day, recorded_at AS happened_at, grant_entry_id AS tie_id,
                 'correction' AS kind, xp_delta, reason
            FROM progression.check_in_xp_correction
           WHERE account_id = $1 AND scope_id = $2
           ORDER BY recorded_at DESC, grant_entry_id DESC LIMIT $3)
       ) AS activity
       ORDER BY happened_at DESC, kind, tie_id DESC LIMIT $3`,
    [accountId, scopeId, CHECK_IN_XP_HISTORY_LIMIT],
  );
  return {
    rows: rows.map(({ day, kind, xpDelta, reason }) =>
      kind === 'award' ? { day, kind, xpDelta } : { day, kind, xpDelta, reason },
    ),
  };
}
