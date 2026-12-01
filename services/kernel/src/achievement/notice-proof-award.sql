-- unbound: exact currently selected Inbox award from the recipient's award primary key.
SELECT d.key, d.version, d.title, d.description, a.trigger_id::text AS "triggerId",
  to_char(a.earned_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "earnedAt"
FROM achievement.award a JOIN achievement.definition d USING (key, version)
WHERE a.account_id = :account_id::uuid AND a.key = :key AND a.version = :version::integer
  AND a.show_inbox AND NOT a.revoked AND d.inbox_eligible AND NOT d.hidden
LIMIT 1;
