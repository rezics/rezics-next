SELECT part_index, object_id, byte_count, sha256
FROM content.interactive_object
WHERE route=:route::integer AND package_version_id=:id::uuid AND owner_id=:owner::uuid
  AND state='held' AND part_index>=:first_part::integer
ORDER BY part_index LIMIT :take::integer;
