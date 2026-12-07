-- Resolve current redirect heads before dispatch. Native arming locks the admitted write ranges.
SELECT CASE
  WHEN bool_or(home.write_state IS DISTINCT FROM 'active') THEN 'unavailable'
  WHEN bool_or(redirect.target IS NOT NULL) THEN 'redirected'
  ELSE 'direct'
END AS state
FROM unnest(:subjects::uuid[]) AS wanted(subject_id)
  CROSS JOIN LATERAL (
    SELECT get_byte(uuid_send(wanted.subject_id),10) * 256 + get_byte(uuid_send(wanted.subject_id),11) AS route
  ) AS address
  LEFT JOIN core.partition AS home ON home.partition_no = address.route / 16
  LEFT JOIN LATERAL (
    SELECT redirect.target FROM semantic.redirect
    WHERE (redirect.route, redirect.subject_id) = (address.route, wanted.subject_id)
    ORDER BY redirect.sequence DESC LIMIT 1
  ) AS redirect ON true;
