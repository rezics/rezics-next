-- unbound: frozen result for one contribution identity.
SELECT event_id::text AS "eventId"
FROM achievement.evidence
WHERE account_id = :account_id::uuid AND source = :source AND source_id = :source_id::uuid;
