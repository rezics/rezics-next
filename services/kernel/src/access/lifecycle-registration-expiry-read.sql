SELECT e.handle, e.transaction_id AS "transactionId", f.receipt_id AS "receiptId"
FROM access.lifecycle_registration_expiry e
JOIN access.account a ON a.route = e.route AND a.account_id = e.account_id
JOIN access.lifecycle_fence_receipt f ON f.route = e.route AND f.account_id = e.account_id
  AND f.receipt_id = a.fence_receipt_id
WHERE e.route = :route AND e.account_id = :account_id AND e.reservation_id = :reservation_id
  AND a.kind = 'actor' AND a.state = 'deleted' AND a.authn_fenced
  AND a.handle IS NULL AND a.registration_id IS NULL AND a.registration_expires_at IS NULL
  AND f.kind = 'tombstone' AND f.minimum_authn_epoch = a.minimum_authn_epoch
  AND f.transaction_id = e.transaction_id AND a.transaction_id = e.transaction_id
LIMIT 1;
