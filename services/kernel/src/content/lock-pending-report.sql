SELECT report_id FROM content.report
WHERE route = :route::integer AND report_id = :report_id::uuid AND outcome IS NULL
FOR UPDATE;
