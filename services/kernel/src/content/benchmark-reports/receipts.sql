SELECT r.id, r.created_at, r.subject_id, r.evidence
FROM content.benchmark_report r
JOIN access.account a ON a.route=r.route AND a.account_id=r.owner_id AND a.state='active' AND NOT a.authn_fenced
WHERE r.route=:route AND r.owner_id=:owner AND r.deleted_at IS NULL AND r.id<:before::uuid
ORDER BY r.id DESC LIMIT 13;
