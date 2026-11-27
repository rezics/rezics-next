WITH input AS NOT MATERIALIZED (
  SELECT :partition_no::integer AS partition_no
),
page AS MATERIALIZED (
  SELECT s.route, s.subject_id
  FROM semantic.subject AS s
  CROSS JOIN input
  WHERE s.route >= input.partition_no * 16
    AND s.route < (input.partition_no + 1) * 16
    AND (s.route, s.subject_id) > (:after_route::integer, :after_id::uuid)
  ORDER BY s.route, s.subject_id
  LIMIT :limit::integer
)
SELECT page.route,
       page.subject_id::text AS id,
       COALESCE(labels.body, '{}'::jsonb) AS body
FROM page
LEFT JOIN LATERAL (
  SELECT jsonb_object_agg(language, body) AS body
  FROM semantic.current_label_fact
  CROSS JOIN input
  WHERE route = page.route AND subject_id = page.subject_id
    AND route >= input.partition_no * 16
    AND route < (input.partition_no + 1) * 16
) AS labels ON true
ORDER BY page.route, page.subject_id;
