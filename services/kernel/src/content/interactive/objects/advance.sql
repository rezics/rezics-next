UPDATE content.interactive_package SET next_index=next_index+1
WHERE route=:route::integer AND package_version_id=:id::uuid AND state='uploading'
  AND next_index=:part_index::integer AND expires_at>statement_timestamp()
RETURNING package_version_id;
