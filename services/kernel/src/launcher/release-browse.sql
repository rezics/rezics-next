-- unbound: one Global catalogue page in release_visible.
SELECT package_id, id, version, channel, changes, compatibility::text AS compatibility, artifact_url,
       artifact_mirrors::text AS artifact_mirrors,
       artifact_size::text AS artifact_size, artifact_sha256, requirements::text AS requirements,
       provenance::text AS provenance, artifacts::text AS artifacts, extension::text AS extension,
       published_at::text AS published_at
FROM launcher.release
WHERE package_id = :package_id::text AND withdrawn_at IS NULL AND revoked_at IS NULL
  AND (published_at, id) < (:after_time::timestamptz, :after_id::text)
ORDER BY launcher.release.published_at DESC, id DESC
LIMIT :limit::integer;
