SELECT actor_id, revision, note,
       to_char(changed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS written_at
FROM content.report_triage
WHERE route = :route::integer AND report_id = :report_id::uuid AND note IS NOT NULL
ORDER BY revision DESC LIMIT 10;
