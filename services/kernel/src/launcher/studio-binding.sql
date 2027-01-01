-- unbound: a single Global metadata correction guarded by the reviewed package, build and last binding.
UPDATE launcher.package p SET subject_id = :subject_id::uuid
WHERE p.id = :package_id::text AND p.kind = 'native-game'
  AND p.subject_id IS NOT DISTINCT FROM :previous_subject_id::nullable(uuid)
  AND EXISTS (SELECT 1 FROM launcher.release r WHERE r.package_id = p.id AND r.id = :release_id::text AND r.artifacts IS NOT NULL)
RETURNING p.id;
