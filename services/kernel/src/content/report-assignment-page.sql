SELECT report_id FROM content.report_assignment
WHERE route = :route::integer AND account_id = :account_id::uuid AND active AND report_id > :after_id::uuid
ORDER BY report_id LIMIT :page_size::integer;
