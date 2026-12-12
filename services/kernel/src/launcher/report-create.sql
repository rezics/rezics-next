-- unbound: one Global extension identity and one account report per release.
WITH target AS (
    SELECT package_id, id FROM launcher.release
    WHERE package_id = :package_id::text AND id = :release_id::text AND extension IS NOT NULL
), submitted AS (
    INSERT INTO launcher.report (id, package_id, release_id, reporter, reason, created_at)
    SELECT :id::uuid, package_id, id, :reporter::uuid, :reason::text, :at::timestamptz FROM target
    ON CONFLICT DO NOTHING
    RETURNING id
)
SELECT EXISTS (SELECT 1 FROM target) AS present, EXISTS (SELECT 1 FROM submitted) AS submitted;
