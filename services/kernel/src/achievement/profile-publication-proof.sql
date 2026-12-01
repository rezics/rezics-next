-- unbound: immutable Content locators for an already selected page of profile badges.
SELECT p.key, p.source_id::text AS "postId", e.event_id::text AS "eventId",
  e.publication_epoch AS epoch, e.publication_position::text AS position,
  to_char(e.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "occurredAt"
FROM achievement.proof p JOIN achievement.evidence e USING (account_id, source, source_id)
WHERE p.account_id = :account_id::uuid AND p.key = ANY(:award_keys::text[])
  AND p.source = 'approved-post' AND e.publication_epoch IS NOT NULL AND e.publication_position IS NOT NULL
ORDER BY p.key, p.source_id LIMIT :items::integer;
