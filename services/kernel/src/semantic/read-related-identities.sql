SELECT identity.subject_id::text AS id,
       identity.visibility,
       redirect.target::text AS redirect
FROM unnest(:routes::integer[], :subject_ids::uuid[], :partition_nos::integer[])
     WITH ORDINALITY AS requested(route, id, partition_no, ordinal)
JOIN LATERAL (
  SELECT subject_id, visibility FROM semantic.subject
  WHERE route = requested.route AND subject_id = requested.id
    AND requested.route >= requested.partition_no * 16
    AND requested.route < (requested.partition_no + 1) * 16
  LIMIT 1
) AS identity ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE route = requested.route AND subject_id = requested.id
    AND requested.route >= requested.partition_no * 16
    AND requested.route < (requested.partition_no + 1) * 16
  ORDER BY sequence DESC
  LIMIT 1
) AS redirect ON true
ORDER BY requested.ordinal;
