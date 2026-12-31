UPDATE content.interactive_package
SET post_id=:post::uuid, expires_at=NULL
WHERE route=:route::integer AND package_version_id=:id::uuid
  AND state='sealed' AND (post_id IS NULL OR post_id=:post::uuid);
