UPDATE content.report SET resolved_by=NULL,resolver_erased=true
WHERE route=:route::integer AND report_id=:report_id::uuid AND resolved_by=:account_id::uuid
RETURNING report_id;
