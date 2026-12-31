SELECT
  (SELECT due_at::text FROM content.account_erasure_statement s
   WHERE route=:route::integer AND account_id=:account_id::uuid ORDER BY s.due_at,s.decision_id LIMIT 1) AS earliest,
  (SELECT due_at::text FROM content.account_erasure_statement s
   WHERE route=:route::integer AND account_id=:account_id::uuid ORDER BY s.due_at DESC,s.decision_id DESC LIMIT 1) AS latest;
