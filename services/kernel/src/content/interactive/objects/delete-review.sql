DELETE FROM content.interactive_submission s
WHERE s.route=:route::integer AND s.package_version_id=:id::uuid AND s.approval_id=:approval::uuid
  AND NOT EXISTS(SELECT 1 FROM content.interactive_decision WHERE route=:route AND approval_id=:approval);
