-- The released scheme inventory supplies each routed primary key exactly once.
SELECT claim.external_id, claim.subject_id::text AS subject_id
FROM jsonb_to_recordset(:requests::jsonb) AS wanted(route integer, external_id text)
CROSS JOIN LATERAL (
  SELECT c.external_id, c.subject_id
  FROM semantic.external_claim c
  WHERE c.route = wanted.route AND c.source = :source::text AND c.external_id = wanted.external_id
    AND c.subject_id IS NOT NULL
  LIMIT 1
) claim;
