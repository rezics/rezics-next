-- Each input carries its own routed Subject key on this decision snapshot.
SELECT subject.subject_id::text AS id, subject.visibility, redirect.target::text AS redirect
FROM unnest(:routes::integer[], :subject_ids::uuid[]) AS wanted(route, id)
CROSS JOIN LATERAL (
  SELECT s.subject_id, s.visibility FROM semantic.subject s
  WHERE (s.route, s.subject_id) = (wanted.route, wanted.id) LIMIT 1
) subject
LEFT JOIN LATERAL (
  SELECT r.target FROM semantic.redirect r
  WHERE (r.route, r.subject_id) = (wanted.route, wanted.id)
  ORDER BY r.sequence DESC LIMIT 1
) redirect ON true;
