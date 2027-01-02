-- unbound: hold the one Global build approved for this pointer until the change commits.
SELECT id FROM launcher.release
WHERE package_id = :package_id::text AND id = :release_id::text AND artifacts IS NOT NULL
  AND withdrawn_at IS NULL AND revoked_at IS NULL
LIMIT 1 FOR SHARE;
