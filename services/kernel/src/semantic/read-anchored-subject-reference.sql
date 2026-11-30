SELECT subject.subject_id::text AS id, subject.security_revision::text AS revision,
       redirect.target::text AS redirect, owner.epoch, owner.position::text AS position
FROM semantic.subject AS subject
JOIN core.partition AS owner ON owner.partition_no = :partition_no::integer
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE route = subject.route AND subject_id = subject.subject_id
  ORDER BY sequence DESC LIMIT 1
) AS redirect ON true
WHERE subject.route = :route::integer AND subject.subject_id = :subject_id::uuid
  AND subject.visibility = 'visible';
