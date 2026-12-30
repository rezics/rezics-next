SELECT size_bytes::text,sha256,next_index,hash_state
FROM content.drive_version
WHERE id=:id::uuid AND owner_id=:owner::uuid AND state='staged' AND due>:at::text::timestamptz FOR UPDATE;
