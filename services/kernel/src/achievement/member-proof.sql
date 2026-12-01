-- unbound: at most 200 frozen evidence references from the exact owner's award.
SELECT p.source, p.source_id::text AS reference,
  to_char(e.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "occurredAt"
FROM achievement.proof p JOIN achievement.evidence e USING (account_id, source, source_id)
WHERE p.account_id = :account_id::uuid AND p.key = :key
ORDER BY e.occurred_at, p.source_id;
