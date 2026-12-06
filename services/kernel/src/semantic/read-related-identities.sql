WITH input AS NOT MATERIALIZED (
  SELECT :partition_no::integer AS partition_no
)
SELECT identity.subject_id::text AS id,
       identity.visibility,
       redirect.target::text AS redirect
FROM unnest(:routes::integer[], :subject_ids::uuid[]) AS requested(route, id)
JOIN LATERAL (
  SELECT subject_id, visibility FROM semantic.subject
  CROSS JOIN input
  WHERE route = requested.route AND subject_id = requested.id
    AND route >= input.partition_no * 16
    AND route < (input.partition_no + 1) * 16
  LIMIT 1
) AS identity ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  CROSS JOIN input
  WHERE route = requested.route AND subject_id = requested.id
    AND route >= input.partition_no * 16
    AND route < (input.partition_no + 1) * 16
  ORDER BY sequence DESC
  LIMIT 1
) AS redirect ON true;
