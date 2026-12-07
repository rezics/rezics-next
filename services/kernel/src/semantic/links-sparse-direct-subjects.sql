-- Resolve current redirect heads before dispatch. Native arming locks the admitted write ranges.
SELECT CASE
  WHEN bool_or(home.write_state IS DISTINCT FROM 'active' OR home.epoch IS NULL) THEN 'unavailable'
  WHEN bool_or(redirect.target IS NOT NULL) THEN 'redirected'
  ELSE 'direct'
END AS state,
COALESCE(jsonb_object_agg(home.partition_no, jsonb_build_array(home.epoch, home.generation::text))
  FILTER (WHERE home.partition_no IS NOT NULL), '{}'::jsonb) AS basis,
COALESCE(jsonb_object_agg(wanted.subject_id, COALESCE(redirect.sequence, 0)), '{}'::jsonb) AS redirects
FROM unnest(:subjects::uuid[]) AS wanted(subject_id)
  CROSS JOIN LATERAL (
    SELECT get_byte(uuid_send(wanted.subject_id),10) * 256 + get_byte(uuid_send(wanted.subject_id),11) AS route
  ) AS address
  LEFT JOIN LATERAL (
    SELECT partition_no, epoch, generation, write_state FROM semantic.identity_home
    WHERE partition_no = address.route / 16 LIMIT 1
  ) AS home ON true
  LEFT JOIN LATERAL (
    SELECT redirect.sequence, redirect.target FROM semantic.redirect
    WHERE (redirect.route, redirect.subject_id) = (address.route, wanted.subject_id)
    ORDER BY redirect.sequence DESC LIMIT 1
  ) AS redirect ON true;
