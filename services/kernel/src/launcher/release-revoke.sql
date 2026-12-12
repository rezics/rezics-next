-- unbound: lock one exact extension version even if already withdrawn.
WITH target AS MATERIALIZED (
    SELECT package_id, id, withdrawn_at, revoked_at FROM launcher.release
    WHERE package_id = :package_id::text AND id = :release_id::text AND extension IS NOT NULL
    FOR UPDATE
), changed AS (
    UPDATE launcher.release AS r SET revoked_at = :at::timestamptz, reason = :reason::text
    FROM target AS t
    WHERE r.package_id = t.package_id AND r.id = t.id AND t.revoked_at IS NULL
    RETURNING r.id
)
SELECT EXISTS (SELECT 1 FROM target) AS present,
       EXISTS (SELECT 1 FROM changed) AS changed,
       EXISTS (SELECT 1 FROM target WHERE withdrawn_at IS NULL) AS visible;
