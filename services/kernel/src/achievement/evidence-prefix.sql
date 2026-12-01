-- unbound: earliest bounded distinct observations for this account and source within inclusive UTC dates.
SELECT source_id::text AS "sourceId", profile_safe AS "profileSafe"
FROM achievement.evidence
WHERE account_id = :account_id::uuid AND source = :source
  AND occurred_at >= (:starts_on::text::date::timestamp AT TIME ZONE 'UTC')
  AND occurred_at < ((:ends_on::text::date + 1)::timestamp AT TIME ZONE 'UTC')
ORDER BY occurred_at, source_id LIMIT :items::integer;
