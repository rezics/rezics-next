SELECT r.id,r.owner_id,r.subject_id,r.public,r.evidence,r.created_at,a.handle
FROM content.benchmark_report r
JOIN access.account a ON a.route=r.route AND a.account_id=r.owner_id AND a.state='active' AND NOT a.authn_fenced
WHERE r.deleted_at IS NULL AND (r.public OR r.owner_id=:viewer::nullable(uuid)) AND r.id<:before::uuid
  AND (:subject::nullable(uuid) IS NULL OR r.subject_id=:subject::nullable(uuid))
  AND (:release::nullable(jsonb) IS NULL OR (r.evidence->'results') @> :release::nullable(jsonb))
  AND (:id::nullable(uuid) IS NULL OR r.id=:id::nullable(uuid) OR r.id=:against::nullable(uuid))
ORDER BY r.id DESC LIMIT 13;
