SELECT pending.subject_id::text AS member_id
FROM unnest(:routes::integer[], :members::uuid[], :partition_nos::integer[])
     WITH ORDINALITY AS requested(route, id, partition_no, ordinal)
JOIN LATERAL (
  SELECT subject_id FROM semantic.subject
  WHERE route = requested.route AND subject_id = requested.id
    AND route >= requested.partition_no * 16
    AND route < (requested.partition_no + 1) * 16
    AND projection_pending
  LIMIT 1
) AS pending ON true
ORDER BY requested.ordinal;
