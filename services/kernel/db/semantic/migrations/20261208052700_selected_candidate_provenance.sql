-- migrate:up
-- A compact fact can retain imported provenance independently of its expanded proposal.
CREATE FUNCTION semantic.selected_candidate_provenance(integer, uuid, uuid, uuid)
RETURNS TABLE(source jsonb, revision integer)
LANGUAGE sql STABLE ROWS 1
AS $$
  SELECT COALESCE(proposed.source, recorded.source), COALESCE(proposed.revision, recorded.revision)
  FROM (VALUES (1)) point(present)
  LEFT JOIN LATERAL (
    SELECT NULLIF(r.source, 'null'::jsonb) AS source, r.revision FROM semantic.candidate c
    JOIN semantic.revision r
      ON r.route = c.route AND r.subject_id = c.subject_id AND r.revision = c.revision
    WHERE c.route = $1 AND c.subject_id = $2 AND c.candidate_id = $3
    LIMIT 1
  ) proposed ON true
  LEFT JOIN LATERAL (
    SELECT NULLIF(r.source, 'null'::jsonb) AS source, r.revision FROM (
      (SELECT route, subject_id, recorded_transaction_id FROM semantic.fact
       WHERE proposed.source IS NULL AND $4 IS NOT NULL
         AND route = $1 AND subject_id = $2 AND slot_id = $4
         AND statement_id = $3 AND statement_id IS NOT NULL
         AND kind = 'statement' AND operation = 'assert'
       ORDER BY log_seq DESC LIMIT 1)
      UNION ALL
      (SELECT route, subject_id, recorded_transaction_id FROM semantic.fact
       WHERE proposed.source IS NULL AND $4 IS NULL
         AND route = $1 AND subject_id = $2
         AND statement_id = $3 AND statement_id IS NOT NULL
         AND kind = 'statement' AND operation = 'assert'
       ORDER BY log_seq DESC LIMIT 1)
    ) f
    JOIN LATERAL (
      SELECT r.source, r.revision FROM semantic.revision r
      WHERE r.route = f.route AND r.subject_id = f.subject_id AND r.recorded_transaction_id = f.recorded_transaction_id
      LIMIT 1
    ) r ON true
    LIMIT 1
  ) recorded ON true;
$$;

-- migrate:down
DROP FUNCTION semantic.selected_candidate_provenance(integer, uuid, uuid, uuid);
