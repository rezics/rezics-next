SELECT report_id, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
FROM content.report_target AS r
WHERE route = :route::integer AND target_kind = :target_kind::text AND target_id = :target_id::uuid
  AND revision_id = :revision_id::uuid
  AND pending AND created_at <= :decided_at::timestamptz
  AND (created_at, report_id) < (:after_at::timestamptz, :after_id::uuid)
ORDER BY r.created_at DESC, r.report_id DESC
LIMIT :limit::integer;
