WITH input AS NOT MATERIALIZED (
  SELECT :first_home::integer AS first_home, :last_home::integer AS last_home
)
SELECT s.subject_id::text AS id,
       COALESCE(labels.body, '{}'::jsonb) AS labels
FROM unnest(:routes::integer[], :subject_ids::uuid[]) AS requested(route, id)
JOIN LATERAL (
  SELECT subject_id FROM semantic.subject
  CROSS JOIN input
  WHERE route = requested.route AND subject_id = requested.id AND visibility = 'visible'
    AND route >= input.first_home * 16
    AND route < (input.last_home + 1) * 16
  LIMIT 1
) AS s ON true
LEFT JOIN LATERAL (
  SELECT jsonb_object_agg(language, body) AS body
  FROM semantic.current_label_fact
  CROSS JOIN input
  WHERE route = requested.route AND subject_id = requested.id
    AND route >= input.first_home * 16
    AND route < (input.last_home + 1) * 16
) AS labels ON true;
