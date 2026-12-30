SELECT p.job_id::text AS job_id,p.phase
FROM community.account_erasure_progress p
JOIN access.erasure e ON (e.route,e.account_id,e.at) = (p.route,p.account_id,p.erased_at)
WHERE p.route = :route::integer AND p.account_id = :account_id::uuid AND e.version = 1 LIMIT 1;
