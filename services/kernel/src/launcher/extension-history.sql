-- unbound: one Global catalogue page in extension_history.
SELECT package_id, id, version, compatibility::text AS compatibility, artifact_url,
       artifact_size::text AS artifact_size, artifact_sha256, requirements::text AS requirements,
       provenance::text AS provenance, artifacts::text AS artifacts, extension::text AS extension, reason, withdrawn_at::text AS withdrawn_at, revoked_at::text AS revoked_at,
       published_at::text AS published_at
FROM launcher.release
WHERE package_id = :package_id::text AND extension IS NOT NULL
  AND (published_at, id) < (:after_time::timestamptz, :after_id::text)
ORDER BY launcher.release.published_at DESC, id DESC
LIMIT :limit::integer;
