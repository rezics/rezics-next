-- Each requested key carries its logical partition bound on the same physical snapshot.
SELECT s.subject_id::text AS id,
       s.visibility,
       s.security_revision::text AS security_revision,
       redirect.target::text AS redirect,
       COALESCE(labels.body, '{}'::jsonb) AS labels
FROM unnest(:routes::integer[], :subject_ids::uuid[], :partitions::integer[]) AS requested(route, id, home)
JOIN LATERAL (
  SELECT subject_id, visibility, security_revision FROM semantic.subject
  WHERE route = requested.route AND subject_id = requested.id
    AND route >= requested.home * 16
    AND route < (requested.home + 1) * 16
  LIMIT 1
) AS s ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE route = requested.route AND subject_id = requested.id
    AND route >= requested.home * 16
    AND route < (requested.home + 1) * 16
  ORDER BY sequence DESC
  LIMIT 1
) AS redirect ON true
LEFT JOIN LATERAL (
  SELECT jsonb_object_agg(language, body) AS body
  FROM semantic.current_label_fact
  WHERE route = requested.route AND subject_id = requested.id
    AND route >= requested.home * 16
    AND route < (requested.home + 1) * 16
) AS labels ON true;
