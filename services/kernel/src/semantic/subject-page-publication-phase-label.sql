-- recorded_transaction_id is the active term head's support transaction.
-- The physical assertion can predate that support. Keep a label without provenance.
SELECT f.language, f.body, support.source
FROM semantic.current_label_fact f
LEFT JOIN LATERAL (
  SELECT r.source FROM semantic.revision r
  WHERE r.route = f.route AND r.subject_id = f.subject_id
    AND r.recorded_transaction_id = f.recorded_transaction_id
  LIMIT 1
) support ON true
WHERE f.route = :route::integer AND f.subject_id = :subject_id::uuid AND f.language = :language::text;
