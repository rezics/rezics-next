SELECT receipt_id AS "receiptId"
FROM access.lifecycle_fence_receipt
WHERE route=:route AND account_id=:account_id AND receipt_id=:receipt_id
  AND kind='fence' AND barrier_purpose='email-change';
