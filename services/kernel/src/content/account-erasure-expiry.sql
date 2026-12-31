SELECT
  (SELECT due_at::text FROM content.account_erasure_statement
   WHERE route=:route::integer AND account_id=:account_id::uuid ORDER BY due_at,decision_id LIMIT 1) AS earliest,
  (SELECT due_at::text FROM content.account_erasure_statement
   WHERE route=:route::integer AND account_id=:account_id::uuid ORDER BY due_at DESC,decision_id DESC LIMIT 1) AS latest;
