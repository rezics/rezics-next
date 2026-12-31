SELECT manifest FROM content.interactive_package
WHERE route=:route::integer AND package_version_id=:id::uuid AND owner_id=:owner::uuid
  AND state='sealed' AND (expires_at IS NULL OR expires_at>statement_timestamp());
