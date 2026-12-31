DELETE FROM content.report_assignment
WHERE route=:route::integer AND account_id=:account_id::uuid AND report_id=:report_id::uuid
RETURNING report_id;
