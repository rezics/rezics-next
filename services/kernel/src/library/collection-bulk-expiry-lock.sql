SELECT request->>'action' AS action,request->>'collectionId' AS "collectionId",
  confirmed_at IS NOT NULL AS confirmed,acknowledgement_revision AS revision
FROM library.bulk_operation
WHERE route=:route::integer AND operation_id=:operation_id::uuid AND account_id=:account_id::uuid
  AND NOT awaiting_history AND results_expire_at=:expires_at::timestamptz AND results_expire_at<=:now_at::timestamptz
LIMIT 1 FOR UPDATE;
