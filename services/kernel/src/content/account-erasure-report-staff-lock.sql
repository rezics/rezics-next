SELECT report_id FROM content.report
WHERE route=:route::integer AND report_id=:report_id::uuid
LIMIT 1 FOR UPDATE;
