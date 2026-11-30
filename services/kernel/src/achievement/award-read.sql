-- unbound: closed own award result at one exact account and definition key.
SELECT key, version, revoked,
  to_char(earned_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "earnedAt"
FROM achievement.award
WHERE account_id = :account_id::uuid AND key = :key;
