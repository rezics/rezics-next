SELECT account_id AS "accountId", reservation_id AS "reservationId",
       transaction_id AS "transactionId", expires_at::text AS "expiresAt"
FROM access.handle_claim
WHERE route = :route AND normalized_handle = :handle AND state = 'pending'
  AND hold_operation_id IS NULL AND hold_expected_handle IS NULL AND former_until IS NULL;
