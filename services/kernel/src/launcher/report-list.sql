-- unbound: one Global report_queue seek for unresolved reports.
SELECT id::text AS report_id, package_id, release_id, reason, created_at::text AS created_at
FROM launcher.report
WHERE resolved_at IS NULL AND id > :after_id::uuid
ORDER BY id
LIMIT :limit::integer;
