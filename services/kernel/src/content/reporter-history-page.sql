SELECT report_route, report_id,
       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
FROM content.report_reporter r
WHERE route = :route::integer AND reporter_account_id = :reporter::uuid
  AND created_at IS NOT NULL
  AND (created_at, report_id) < (:at::timestamptz, :id::uuid)
ORDER BY r.created_at DESC, r.report_id DESC
LIMIT 21;
