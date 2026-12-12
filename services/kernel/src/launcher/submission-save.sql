-- unbound: the Global author/package key and one bounded submission_expiration seek.
-- Skip the incoming key so the upsert and expiry work never modify the same tuple.
WITH expired AS (
    SELECT account_id, package_id FROM launcher.submission
    WHERE submitted_at <= :at::timestamptz - interval '7 days'
      AND (account_id, package_id) <> (:account_id::uuid, :package_id::text)
    ORDER BY submitted_at, account_id, package_id
    LIMIT 16 FOR UPDATE SKIP LOCKED
), removed AS (
    DELETE FROM launcher.submission s USING expired e
    WHERE s.account_id = e.account_id AND s.package_id = e.package_id
)
INSERT INTO launcher.submission (account_id, package_id, digest, submitted_at)
VALUES (:account_id::uuid, :package_id, :digest, :at::timestamptz)
ON CONFLICT (account_id, package_id) DO UPDATE
SET digest = EXCLUDED.digest, submitted_at = EXCLUDED.submitted_at;
