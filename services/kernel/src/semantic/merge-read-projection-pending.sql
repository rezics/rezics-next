SELECT pending.subject_id::text AS member_id
FROM unnest(:routes::integer[], :members::uuid[])
     WITH ORDINALITY AS requested(route, id, ordinal)
JOIN LATERAL (
  -- Use the holder's exact primary key. A redundant home range can select
  -- a route-only index and filter every unrelated holder on that route.
  SELECT subject_id, projection_pending FROM semantic.subject
  WHERE (route, subject_id) = (requested.route, requested.id)
  LIMIT 1
) AS pending ON pending.projection_pending
ORDER BY requested.ordinal;
