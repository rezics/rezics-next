SELECT v.*, a.handle FROM content.benchmark_version v
JOIN access.account a ON a.route=v.route AND a.account_id=v.owner_id AND a.state='active' AND NOT a.authn_fenced
WHERE v.deleted_at IS NULL AND v.id=:id::uuid AND (v.public OR v.owner_id=:viewer::nullable(uuid));
