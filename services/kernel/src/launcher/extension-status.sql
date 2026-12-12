-- unbound: one Global exact immutable release key.
SELECT package_id, id, version, compatibility::text AS compatibility, artifact_url,
       artifact_size::text AS artifact_size, artifact_sha256, requirements::text AS requirements,
       provenance::text AS provenance, artifacts::text AS artifacts, extension::text AS extension, reason, withdrawn_at::text AS withdrawn_at, revoked_at::text AS revoked_at
FROM launcher.release
WHERE package_id = :package_id::text AND id = :release_id::text AND extension IS NOT NULL;
