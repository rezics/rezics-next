DELETE FROM content.interactive_package p
WHERE p.route=:route::integer AND p.package_version_id=:id::uuid AND p.owner_id=:owner::uuid
  AND NOT EXISTS(SELECT 1 FROM content.interactive_submission WHERE route=:route AND package_version_id=:id);
