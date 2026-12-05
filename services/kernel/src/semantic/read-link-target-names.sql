WITH input AS NOT MATERIALIZED (SELECT :partition_no::integer AS home)
SELECT s.subject_id::text AS id, s.type, COALESCE(labels.body, '{}'::jsonb) AS labels
FROM unnest(:routes::integer[], :subject_ids::uuid[]) AS requested(route, id)
CROSS JOIN input
JOIN LATERAL (
  SELECT route, subject_id, type
  FROM semantic.subject
  WHERE (route, subject_id) = (requested.route, requested.id)
    AND visibility = 'visible'
  LIMIT 1
) AS s ON true
LEFT JOIN LATERAL (
  SELECT jsonb_object_agg(language, body) AS body
  FROM semantic.current_label_fact
  WHERE (route, subject_id) = (s.route, s.subject_id)
) AS labels ON true
WHERE requested.route >= input.home * 16 AND requested.route < (input.home + 1) * 16;
