-- unbound: one Global membership and package lookup. Keep revocation ordered with approval.
SELECT m.role
FROM launcher.studio_member m
LEFT JOIN launcher.package p ON p.id = :package_id::text
WHERE m.account_id = :account_id::uuid AND m.subject_id = :subject_id::uuid AND m.publisher = :publisher::text
  AND (p.id IS NULL OR (p.kind = 'native-game' AND p.subject_id = m.subject_id AND p.publisher = m.publisher))
LIMIT 1 FOR SHARE OF m;
