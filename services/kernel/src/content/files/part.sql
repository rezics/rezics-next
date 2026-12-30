SELECT o.id,o.sha256,o.size_bytes AS size,v.category
FROM content.drive_part p JOIN content.file_object o ON o.id=p.object_id AND o.state='held'
JOIN content.drive_version v ON v.id=p.version_id
WHERE p.version_id=:id::uuid AND p.part_index=:index::integer;
