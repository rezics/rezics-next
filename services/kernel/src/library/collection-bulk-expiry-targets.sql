-- Bound the raw page before inspecting any target or receipt. Blocked keys still advance the scan.
SELECT ordinal FROM library.bulk_target
WHERE route=:route::integer AND operation_id=:operation_id::uuid
  AND account_id=:account_id::uuid AND ordinal>:after_ordinal::bigint
ORDER BY ordinal LIMIT 100 FOR UPDATE;
