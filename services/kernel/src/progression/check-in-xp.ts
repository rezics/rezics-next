import type { AccessClient } from '../request/access.ts';

export const GLOBAL_CHECK_IN_SCOPE_ID = '00000000-0000-0000-0000-000000000000';

// Each scope kind has its own immutable policy history, ordered by version.
const globalPolicies = [{ version: 1, awardXp: 25, levelXp: 100 }] as const;
const spacePolicies = [{ version: 1, awardXp: 25, levelXp: 100 }] as const;

function policyForScope(scopeId: string, version: number | null) {
  const policies = scopeId === GLOBAL_CHECK_IN_SCOPE_ID ? globalPolicies : spacePolicies;
  const policy = version === null ? policies.at(-1) : policies.find((candidate) => candidate.version === version);
  if (!policy) throw new Error('Unknown scoped Check-in XP policy version');
  return policy;
}

export type CheckInEvidence = Readonly<{ subjectId: string; candidateId: string; adoptionRevision: number }>;
export type CheckInTrackKey = Readonly<{ accountId: string; scopeId: string; day: string }>;
type CheckInPolicyVersion = ReturnType<typeof policyForScope>['version'];

export async function readCheckInXp(client: AccessClient, { accountId, scopeId, day }: CheckInTrackKey) {
  const { rows } = await client.query<{ total: string; subject: string | null; policyVersion: number | null }>(
    `SELECT coalesce(t.total_xp, 0)::text AS total, e.subject_id::text AS subject,
            checkpoint.version AS "policyVersion"
       FROM (VALUES ($1::uuid, $2::uuid)) AS target(account_id, scope_id)
       LEFT JOIN progression.check_in_xp_total t USING (account_id, scope_id)
       LEFT JOIN progression.check_in_xp_entry e ON e.account_id = target.account_id
         AND e.scope_id = target.scope_id AND e.day = $3::date
       LEFT JOIN LATERAL (
         SELECT award.version
         FROM progression.check_in_xp_entry AS award
         WHERE award.account_id = target.account_id AND award.scope_id = target.scope_id
         ORDER BY award.day DESC
         LIMIT 1
       ) AS checkpoint ON true`,
    [accountId, scopeId, day],
  );
  const { total, subject, policyVersion } = rows[0]!;
  const policy = policyForScope(scopeId, policyVersion);
  const totalXp = Number(total);
  const level = Math.floor(totalXp / policy.levelXp) + 1;
  return {
    progress: { version: policy.version, totalXp, level, nextLevelXp: level * policy.levelXp },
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
  checkpointVersion: CheckInPolicyVersion,
): Promise<void> {
  const policy = policyForScope(scopeId, checkpointVersion);
  await client.query(
    `WITH awarded AS (
       INSERT INTO progression.check_in_xp_entry
         (account_id, scope_id, day, version, entry_id, subject_id, candidate_id, adoption_revision, xp_delta)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT DO NOTHING
       RETURNING account_id, scope_id, xp_delta
     )
     INSERT INTO progression.check_in_xp_total AS current (account_id, scope_id, total_xp)
     SELECT account_id, scope_id, xp_delta FROM awarded
     ON CONFLICT (account_id, scope_id) DO UPDATE SET total_xp = current.total_xp + excluded.total_xp`,
    [
      accountId,
      scopeId,
      day,
      policy.version,
      crypto.randomUUID(),
      subjectId,
      candidateId,
      adoptionRevision,
      policy.awardXp,
    ],
  );
}
