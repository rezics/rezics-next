-- unbound: one Global authenticated proposal. The digest includes the exact game card and artifact identities.
DELETE FROM launcher.submission
WHERE account_id = :account_id::uuid AND package_id = :package_id::text AND digest = :digest::text
  AND submitted_at > :at::timestamptz - interval '7 days'
RETURNING package_id;
