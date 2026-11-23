SELECT subject.route, subject.subject_id::text AS id, subject.type, subject.visibility,
       subject.security_revision::text AS "securityRevision", redirect.target::text AS redirect,
       COALESCE(state.ready, false) AS ready
FROM unnest(:routes::integer[], :subject_ids::uuid[]) AS wanted(route, id)
JOIN LATERAL (
  SELECT route, subject_id, type, visibility, security_revision
  FROM semantic.search_subject
  WHERE (route, subject_id) = (wanted.route, wanted.id)
  LIMIT 1
) subject ON true
LEFT JOIN LATERAL (
  SELECT ready FROM semantic.search_selection_state
  WHERE (route, subject_id) = (wanted.route, wanted.id)
  LIMIT 1
) state ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE (route, subject_id) = (wanted.route, wanted.id)
  ORDER BY sequence DESC LIMIT 1
) redirect ON true;
