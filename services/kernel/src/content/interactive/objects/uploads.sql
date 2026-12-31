SELECT package_version_id, owner_id, thread_id, target, post_id, state, next_index,
  source_bytes, source_sha256, output_bytes, output_sha256, expires_at,
  (expires_at IS NULL OR expires_at>statement_timestamp()) AS current_upload
FROM content.interactive_package
WHERE owner_id=:owner::uuid AND package_version_id<:before::uuid
  AND post_id IS NULL AND state<>'cancelled'
ORDER BY package_version_id DESC LIMIT 25;
