-- One receiver page. Return only proven empty slots or single native assertions.
-- A missing output address always goes through the full reader.
SELECT wanted.idx, s.type, s.revision, COALESCE(p.link_date_version, 0)::text AS version,
       f.statement_id::text AS candidate_id, f.body #>> '{value,content,time}' AS published_time
FROM jsonb_to_recordset(:points::jsonb) AS wanted(idx integer, route integer, subject_id uuid, slot_id uuid)
JOIN LATERAL (
  SELECT type,
         COALESCE(CASE WHEN pg_current_xact_id_if_assigned() IS NULL THEN current_revision END, (
           SELECT revision FROM semantic.revision
           WHERE route=wanted.route AND subject_id=wanted.subject_id ORDER BY revision DESC LIMIT 1
         )) AS revision
  FROM semantic.subject
  WHERE route=wanted.route AND subject_id=wanted.subject_id AND visibility='visible'
  LIMIT 1
) s ON s.revision IS NOT NULL
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE route=wanted.route AND subject_id=wanted.subject_id ORDER BY sequence DESC LIMIT 1
) moved ON true
LEFT JOIN LATERAL (
  SELECT link_date_version FROM semantic.subject_page_publication
  WHERE route=wanted.route AND subject_id=wanted.subject_id LIMIT 1
) p ON true
LEFT JOIN LATERAL (
  -- Never filter an expand, retract or later assertion out of the head seek.
  SELECT log_seq, operation, kind, property, statement_id, body, recorded_transaction_id FROM semantic.fact
  WHERE route=wanted.route AND subject_id=wanted.subject_id AND slot_id=wanted.slot_id
  ORDER BY log_seq DESC LIMIT 1
) f ON true
LEFT JOIN LATERAL (
  -- The recording transaction index is not unique. A second match needs the full reader.
  SELECT true AS native
  FROM (
    SELECT revision, kind, source_unavailable, source FROM semantic.revision
    WHERE f.log_seq=1 AND route=wanted.route AND subject_id=wanted.subject_id
      AND recorded_transaction_id=f.recorded_transaction_id
    LIMIT 2
  ) r
  HAVING count(*)=1 AND bool_and(r.revision=1 AND r.kind='create' AND NOT r.source_unavailable
    AND (r.source IS NULL OR r.source='null'::jsonb))
) birth ON true
LEFT JOIN LATERAL (
  SELECT true AS retained FROM semantic.subject_page_source
  WHERE birth.native AND route=wanted.route AND subject_id=wanted.subject_id AND candidate_id=f.statement_id
  UNION ALL
  SELECT true AS retained FROM semantic.candidate
  WHERE birth.native AND route=wanted.route AND subject_id=wanted.subject_id AND candidate_id=f.statement_id
  LIMIT 1
) evidence ON true
WHERE wanted.idx IS NOT NULL AND moved.target IS NULL
  AND (f.log_seq IS NULL OR (
    birth.native AND evidence.retained IS NULL AND f.operation='assert' AND f.kind='statement'
    AND f.property=:property::text AND f.statement_id IS NOT NULL
    AND f.body->>'rank' IS DISTINCT FROM 'deprecated' AND f.body #>> '{value,type}'='value'
    AND jsonb_typeof(f.body #> '{value,content,time}')='string'
  ));
