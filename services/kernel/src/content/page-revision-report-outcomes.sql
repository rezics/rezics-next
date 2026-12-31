SELECT report_id, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
FROM content.report_target
WHERE route = :route::integer AND target_kind = :target_kind::text AND target_id = :target_id::uuid
  AND revision_id = :revision_id::uuid
  AND pending AND created_at <= :decided_at::timestamptz
  AND (created_at, report_id) < (:after_at::timestamptz, :after_id::uuid)
ORDER BY created_at DESC, report_id DESC
LIMIT :limit::integer;
