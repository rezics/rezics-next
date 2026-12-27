-- Structural order uses the terminal's first native label. A missing point
-- must leave a gap in the ordered response. Only a proved row may yield null.
SELECT wanted.id::text AS id, observed.visibility, label.title
FROM unnest(:routes::integer[], :terminals::uuid[]) WITH ORDINALITY AS wanted(route, id, ordinal)
JOIN LATERAL (
  SELECT epoch FROM core.partition
  WHERE partition_no = wanted.route / 16 AND write_state = 'active' AND moved_to IS NULL AND epoch > 0
  LIMIT 1
) home ON true
JOIN LATERAL (
  SELECT route, subject_id, visibility FROM semantic.search_subject
  WHERE (route, subject_id) = (wanted.route, wanted.id)
  LIMIT 1
) observed ON true
JOIN LATERAL (
  SELECT ready FROM semantic.search_selection_state
  WHERE (route, subject_id) = (observed.route, observed.subject_id) AND ready
  LIMIT 1
) selection ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE (route, subject_id) = (observed.route, observed.subject_id)
  ORDER BY sequence DESC LIMIT 1
) redirect ON true
JOIN LATERAL (
  SELECT CASE WHEN observed.visibility = 'visible' THEN s.canonical_name END AS title
  FROM semantic.subject s
  WHERE (s.route, s.subject_id) = (observed.route, observed.subject_id)
  LIMIT 1
) label ON true
WHERE redirect.target IS NULL
  AND (label.title IS NULL OR octet_length(label.title) <= :max_bytes::integer)
ORDER BY wanted.ordinal;
