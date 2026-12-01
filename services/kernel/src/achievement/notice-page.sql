-- unbound: private per-account delivery projection of the one existing award.
SELECT d.key AS id, d.key, d.version, d.title, d.description, a.trigger_id::text AS "triggerId",
  to_char(a.earned_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "earnedAt"
FROM achievement.award a JOIN achievement.definition d USING (key, version)
WHERE a.account_id = :account_id::uuid AND a.show_inbox AND NOT a.revoked
  AND d.inbox_eligible AND NOT d.hidden ORDER BY a.earned_at DESC, a.key LIMIT :items::integer;
