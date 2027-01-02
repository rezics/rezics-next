-- unbound: one Global equality prefix and ordered seek in package_subject_visible.
SELECT id, kind, publisher, title, summary, subject_id::text AS subject_id
FROM launcher.package
WHERE kind = 'native-game' AND live_count > 0 AND subject_id = :subject_id::uuid AND id > :after_id::text
ORDER BY id
LIMIT :limit::integer;
