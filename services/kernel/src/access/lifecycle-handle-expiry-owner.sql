SELECT account_id AS "accountId"
FROM access.handle_claim
WHERE route = :route::integer AND normalized_handle = :handle::text
  AND state = 'pending' AND hold_operation_id IS NULL AND account_id IS NOT NULL
FOR UPDATE;
