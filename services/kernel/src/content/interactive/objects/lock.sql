SELECT package_version_id, owner_id, thread_id, target, post_id, state, next_index,
  source_bytes, source_sha256, output_bytes, output_sha256, expires_at
FROM content.interactive_package
WHERE route=:route::integer AND package_version_id=:id::uuid
  AND (expires_at IS NULL OR expires_at>statement_timestamp()) FOR UPDATE;
