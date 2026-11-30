SELECT pending.subject_id::text AS member_id
FROM unnest(:routes::integer[], :members::uuid[]) AS requested(route, id)
CROSS JOIN LATERAL (
  SELECT s.subject_id FROM semantic.subject s
  WHERE (s.route, s.subject_id) = (requested.route, requested.id)
    AND s.projection_pending
  LIMIT 1
) AS pending;
