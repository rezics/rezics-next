-- unbound: latest correction history of the exact owner's award.
SELECT revoked, reason, operator_id::text AS "operatorId",
  to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "occurredAt"
FROM achievement.correction
WHERE account_id = :account_id::uuid AND key = :key ORDER BY sequence DESC LIMIT :items::integer;
