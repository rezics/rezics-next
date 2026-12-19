SELECT revision, assignee_id, offered_to, urgent
FROM content.report_triage
WHERE route = :route::integer AND report_id = :report_id::uuid
ORDER BY revision DESC LIMIT 1;
