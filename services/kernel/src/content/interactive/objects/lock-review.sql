SELECT approval_id FROM content.interactive_submission
WHERE route=:route::integer AND package_version_id=:id::uuid
ORDER BY approval_id LIMIT 1 FOR UPDATE;
