SELECT report_id
FROM content.report
WHERE route = :route::integer AND report_id = :report_id::uuid
  AND reporter_account_id = :reporter::uuid
FOR UPDATE;
