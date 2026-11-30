SELECT candidate.report_route, candidate.report_id,
       to_char(candidate.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
FROM content.report_target AS candidate
WHERE candidate.route = :route::integer
  AND candidate.target_kind = :target_kind::text
  AND candidate.target_id = :target_id::uuid
  AND candidate.report_id <> :selected_report_id::uuid
ORDER BY candidate.created_at DESC, candidate.report_id DESC
LIMIT :limit::integer;
