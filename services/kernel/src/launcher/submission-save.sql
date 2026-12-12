-- unbound: the Global author/package key and one bounded submission_expiration seek.
-- Skip the incoming key so the upsert and expiry work never modify the same tuple.
WITH input AS (
    SELECT :account_id::uuid AS account_id, :package_id::text AS package_id,
           :digest::text AS digest, :at::timestamptz AS at
), expired AS (
    SELECT s.account_id, s.package_id FROM launcher.submission s CROSS JOIN input i
    WHERE s.submitted_at <= i.at - interval '7 days'
      AND (s.account_id, s.package_id) <> (i.account_id, i.package_id)
    ORDER BY s.submitted_at, s.account_id, s.package_id
    LIMIT 16 FOR UPDATE OF s SKIP LOCKED
), removed AS (
    DELETE FROM launcher.submission s USING expired e
    WHERE s.account_id = e.account_id AND s.package_id = e.package_id
)
INSERT INTO launcher.submission (account_id, package_id, digest, submitted_at)
SELECT account_id, package_id, digest, at FROM input
ON CONFLICT (account_id, package_id) DO UPDATE
SET digest = EXCLUDED.digest, submitted_at = EXCLUDED.submitted_at;
