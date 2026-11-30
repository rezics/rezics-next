SELECT f.receipt_id AS "receiptId"
FROM access.account a JOIN access.lifecycle_fence_receipt f
  ON f.route=a.route AND f.account_id=a.account_id AND f.receipt_id=a.fence_receipt_id
WHERE a.route=:route AND a.account_id=:account_id AND a.state='active' AND a.kind='actor'
  AND a.operator_account_id IS NULL AND a.minimum_authn_epoch=:minimum_authn_epoch::bigint
  AND f.receipt_id=:receipt_id AND f.barrier_purpose='email-change' AND f.kind='fence';
