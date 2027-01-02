-- unbound: one Global package and exact release. Probe at most four platform records.
SELECT p.subject_id::text AS subject_id, p.publisher,
       r.withdrawn_at IS NOT NULL OR r.revoked_at IS NOT NULL AS retired
FROM launcher.package p
JOIN launcher.release r ON r.package_id = p.id AND r.id = :release_id::text
WHERE p.id = :package_id::text AND p.kind = 'native-game' AND p.subject_id IS NOT NULL
  AND r.artifacts @> jsonb_build_array(jsonb_build_object('platform', :platform::text, 'arch', :arch::text))
LIMIT 1;
