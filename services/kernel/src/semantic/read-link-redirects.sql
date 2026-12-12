-- Inbound changes already share one serializable receiving command. Only a
-- current, non-null head forwards a credit. A later null restores the source.
SELECT requested.subject_id::text AS subject_id, head.target::text AS target
FROM unnest(:routes::integer[], :subjects::uuid[]) AS requested(route, subject_id)
JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE (route, subject_id) = (requested.route, requested.subject_id)
  ORDER BY sequence DESC LIMIT 1
) AS head ON head.target IS NOT NULL;
