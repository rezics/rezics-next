WITH limits AS (SELECT :property_limit::integer AS candidate_limit)
SELECT selected.route, selected.subject_id::text AS subject_id, selected.slot_id::text AS slot_id,
       selected.candidate_id::text AS candidate_id, selected.property, selected.ordinal, selected.rank,
       selected.body, selected.release,
       selected.candidate_count
FROM unnest(:routes::integer[], :subject_ids::uuid[]) AS wanted(route, id)
CROSS JOIN LATERAL (
  SELECT head.*, count(*) OVER () AS candidate_count
  FROM (
    SELECT s.route, s.subject_id, s.slot_id, s.candidate_id, s.property, s.ordinal, s.rank, s.body, s.release
    FROM unnest(:properties::text[]) AS property(id)
    CROSS JOIN LATERAL (
      SELECT current.*
      FROM semantic.search_selected current
      WHERE (current.route, current.subject_id, current.property) = (wanted.route, wanted.id, property.id)
        AND current.active AND current.relation IS FALSE
      ORDER BY current.slot_id, current.candidate_id LIMIT (SELECT candidate_limit FROM limits)
    ) s
  ) head
) selected
WHERE NOT EXISTS (
  SELECT 1 FROM semantic.hidden_candidate h
  WHERE (h.route, h.subject_id, h.candidate_id) = (selected.route, selected.subject_id, selected.candidate_id)
  UNION ALL
  SELECT 1 FROM semantic.record_lifecycle l
  WHERE (l.route, l.subject_id, l.candidate_id) = (selected.route, selected.subject_id, selected.candidate_id)
    AND l.state IN ('deleted', 'purging', 'purged')
  UNION ALL
  SELECT 1 FROM semantic.retraction r
  WHERE (r.route, r.subject_id, r.candidate_id) = (selected.route, selected.subject_id, selected.candidate_id)
  UNION ALL
  SELECT 1 FROM semantic.statement_disclosure d
  WHERE (d.route, d.subject_id, d.candidate_id) = (selected.route, selected.subject_id, selected.candidate_id)
    AND NOT d.disclosed
)
OR selected.candidate_count >= (SELECT candidate_limit FROM limits)
ORDER BY selected.route, selected.subject_id, selected.property COLLATE "C", selected.ordinal, selected.slot_id;
