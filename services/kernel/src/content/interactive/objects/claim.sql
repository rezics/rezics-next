UPDATE content.interactive_object SET state='held',due=NULL
WHERE route=:route::integer AND object_id=:object_id::uuid AND package_version_id=:id::uuid
  AND owner_id=:owner::uuid AND part_index=:part_index::integer AND byte_count=:byte_count::integer
  AND sha256=:sha256::text AND state='staged' AND due>statement_timestamp()
RETURNING object_id;
