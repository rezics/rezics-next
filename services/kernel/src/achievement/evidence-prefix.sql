-- unbound: earliest bounded distinct observations for this account and source.
SELECT source_id::text AS "sourceId", profile_safe AS "profileSafe"
FROM achievement.evidence
WHERE account_id = :account_id::uuid AND source = :source
ORDER BY occurred_at, source_id LIMIT :items::integer;
