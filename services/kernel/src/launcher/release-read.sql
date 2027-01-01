-- unbound: one Global exact immutable release key.
SELECT package_id, id, version, channel, changes, compatibility::text AS compatibility, artifact_url,
       artifact_mirrors::text AS artifact_mirrors,
       artifact_size::text AS artifact_size, artifact_sha256, requirements::text AS requirements,
       provenance::text AS provenance, artifacts::text AS artifacts, extension::text AS extension
FROM launcher.release
WHERE package_id = :package_id::text AND id = :release_id::text AND withdrawn_at IS NULL AND revoked_at IS NULL;
