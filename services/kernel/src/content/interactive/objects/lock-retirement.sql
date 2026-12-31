SELECT package_version_id FROM content.interactive_package
WHERE route=:route::integer AND package_version_id=:id::uuid AND owner_id=:owner::uuid
  AND (NOT :expired::boolean OR expires_at<=statement_timestamp())
FOR UPDATE;
