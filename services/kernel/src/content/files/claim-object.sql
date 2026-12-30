UPDATE content.file_object SET state='held',due=NULL,
  owner_id=CASE WHEN :transferable::boolean THEN NULL ELSE owner_id END
WHERE route=:route::integer AND id=:id::uuid AND owner_id=:owner::uuid
  AND state='staged' AND due>statement_timestamp()
  AND size_bytes=:size::integer AND sha256=:sha256::text
RETURNING id;
