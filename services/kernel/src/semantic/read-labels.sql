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
  SELECT COALESCE(jsonb_object_agg(language, body), '{}'::jsonb) AS body
  FROM (
    SELECT DISTINCT ON (language) language, body
    FROM (
      SELECT language, body, log_seq FROM semantic.current_term_fact
      CROSS JOIN input
      WHERE route = requested.route AND subject_id = requested.id
        AND kind = 'label' AND operation = 'assert'
        AND route >= input.first_home * 16
        AND route < (input.last_home + 1) * 16
      OFFSET 0
    ) scanned
    ORDER BY language, log_seq DESC
  ) label_rows
) AS labels ON true;
