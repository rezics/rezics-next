import type { AccessClient } from '../request/access.ts';

const awardXp = 25;
const levelXp = 100;

export type CheckInEvidence = Readonly<{ subjectId: string; candidateId: string; adoptionRevision: number }>;
export type CheckInTrackKey = Readonly<{ accountId: string; scopeId: string; day: string }>;

export async function readCheckInXp(client: AccessClient, { accountId, scopeId, day }: CheckInTrackKey) {
  const { rows } = await client.query<{ total: string; subject: string | null }>(
    `SELECT coalesce(t.total_xp, 0)::text AS total, e.subject_id::text AS subject
       FROM (VALUES ($1::uuid, $2::uuid)) AS target(account_id, scope_id)
       LEFT JOIN progression.check_in_xp_total t USING (account_id, scope_id)
       LEFT JOIN progression.check_in_xp_entry e ON e.account_id = target.account_id
         AND e.scope_id = target.scope_id AND e.day = $3::date`,
    [accountId, scopeId, day],
  );
  const { total, subject } = rows[0]!;
  const totalXp = Number(total);
  const level = Math.floor(totalXp / levelXp) + 1;
  return {
    progress: { version: 1 as const, totalXp, level, nextLevelXp: level * levelXp },
    completedSubjectId: subject,
  };
}

export async function readAwardedCheckInCandidates(
  client: AccessClient,
  { accountId, scopeId }: CheckInTrackKey,
  subjectId: string,
  candidateIds: readonly string[],
): Promise<ReadonlySet<string>> {
  const { rows } = await client.query<{ candidateId: string }>(
    `SELECT candidate_id::text AS "candidateId" FROM progression.check_in_xp_entry
     WHERE account_id = $1 AND scope_id = $2 AND subject_id = $3 AND candidate_id = ANY($4::uuid[])`,
    [accountId, scopeId, subjectId, candidateIds],
  );
  return new Set(rows.map(({ candidateId }) => candidateId));
}

/** The caller holds admission and presents the verified native source on this transaction. */
export async function awardCheckInXp(
  client: AccessClient,
  { accountId, scopeId, day }: CheckInTrackKey,
  { subjectId, candidateId, adoptionRevision }: CheckInEvidence,
): Promise<void> {
  await client.query(
    `WITH awarded AS (
       INSERT INTO progression.check_in_xp_entry
         (account_id, scope_id, day, version, entry_id, subject_id, candidate_id, adoption_revision, xp_delta)
       VALUES ($1, $2, $3, 1, $4, $5, $6, $7, $8)
       ON CONFLICT DO NOTHING
       RETURNING account_id, scope_id, xp_delta
     )
     INSERT INTO progression.check_in_xp_total AS current (account_id, scope_id, total_xp)
     SELECT account_id, scope_id, xp_delta FROM awarded
     ON CONFLICT (account_id, scope_id) DO UPDATE SET total_xp = current.total_xp + excluded.total_xp`,
    [accountId, scopeId, day, crypto.randomUUID(), subjectId, candidateId, adoptionRevision, awardXp],
  );
}
