SELECT revision, assignee_id, offered_to
FROM content.report_triage
WHERE route = :route::integer AND report_id = :report_id::uuid AND revision <= :revision::integer
ORDER BY revision DESC LIMIT 2;
