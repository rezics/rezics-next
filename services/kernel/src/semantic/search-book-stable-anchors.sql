SELECT home.partition_no AS home, home.epoch, home.position::text AS position,
       subject.route, subject.subject_id::text AS id, subject.type, subject.visibility,
       subject.security_revision::text AS "securityRevision", redirect.target::text AS redirect
FROM unnest(:routes::integer[], :subject_ids::uuid[], :epochs::integer[], :positions::bigint[])
     WITH ORDINALITY AS wanted(route, id, epoch, position, ordinal)
JOIN LATERAL (
  SELECT partition_no, epoch, position
  FROM core.partition
  WHERE partition_no = (wanted.route >> 4) AND write_state = 'active'
    AND epoch = wanted.epoch AND position = wanted.position
  LIMIT 1
) home ON true
JOIN LATERAL (
  SELECT route, subject_id, type, visibility, security_revision
  FROM semantic.search_subject
  WHERE (route, subject_id) = (wanted.route, wanted.id) AND type = :subject_type::text
  LIMIT 1
) subject ON true
JOIN LATERAL (
  SELECT ready FROM semantic.search_selection_state
  WHERE (route, subject_id) = (subject.route, subject.subject_id) AND ready
  LIMIT 1
) state ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE (route, subject_id) = (subject.route, subject.subject_id)
  ORDER BY sequence DESC LIMIT 1
) redirect ON true
ORDER BY wanted.ordinal;
