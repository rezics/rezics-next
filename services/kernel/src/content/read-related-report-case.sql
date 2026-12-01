SELECT report_id AS id, outcome,
       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
       to_char(resolved_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "resolvedAt"
FROM content.report
WHERE route = :route::integer
  AND report_id = :report_id::uuid
  AND target_kind = :target_kind::text
  AND target_id = :target_id::uuid
  AND created_at = :created_at::timestamptz;
