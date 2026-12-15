-- The active term head retains its original support transaction across
-- corrections and restorations. Bound both the label and revision windows.
WITH requested AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id, :languages::text[] AS languages
), labels AS MATERIALIZED (
  SELECT f.route, f.subject_id, f.language, f.body, f.recorded_transaction_id
  FROM requested i
  JOIN semantic.current_label_fact f ON f.route = i.route AND f.subject_id = i.subject_id
  WHERE cardinality(i.languages) = 0 OR f.language = ANY(i.languages)
  ORDER BY f.language LIMIT 512
)
SELECT f.language, f.body, support.source
FROM labels f
CROSS JOIN LATERAL (
  -- A transaction is not a revision id. Account birth can create an
  -- unlabeled node and assign its first native identity in one transaction.
  -- Every other ambiguity, loss of an imported source or missing revision withholds the label.
  SELECT (array_agg(r.source))[1] AS source
  FROM (
    SELECT rev.kind, rev.revision, NULLIF(rev.source, 'null'::jsonb) AS source, rev.source_unavailable
    FROM semantic.revision rev
    WHERE rev.route = f.route AND rev.subject_id = f.subject_id
      AND rev.recorded_transaction_id = f.recorded_transaction_id
    LIMIT 3
  ) r
  HAVING bool_and(NOT r.source_unavailable) AND (
         (count(*) = 1 AND bool_and(r.kind IN ('create','identity','terms')
          AND (r.source IS NULL OR jsonb_typeof(r.source) = 'object')))
      OR (count(*) = 2 AND bool_and(r.source IS NULL)
          AND count(*) FILTER (WHERE r.kind = 'create' AND r.revision = 1) = 1
          AND count(*) FILTER (WHERE r.kind = 'identity' AND r.revision = 2) = 1))
) support;
