-- unbound: one Global pending author and package key. This does not grant namespace custody.
INSERT INTO launcher.submission (account_id, package_id, digest, submitted_at)
VALUES (:account_id::uuid, :package_id, :digest, :at::timestamptz)
ON CONFLICT (account_id, package_id) DO UPDATE
SET digest = EXCLUDED.digest, submitted_at = EXCLUDED.submitted_at;
