-- unbound: already selected safe badges plus admitted native owner, no proof or source metadata.
SELECT d.key, d.title, d.description,
  to_char(a.earned_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "earnedAt"
FROM achievement.award a JOIN achievement.definition d USING (key, version)
WHERE a.account_id = :account_id::uuid AND a.show_profile AND NOT a.revoked AND a.profile_safe
  AND d.profile_eligible AND NOT d.hidden ORDER BY a.key LIMIT :items::integer;
