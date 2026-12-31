-- Only the subject command that lifted the original reservation's exact fence
-- can retire its reader. An unrelated later account update supplies no proof.
INSERT INTO access.reinstated_fence
  (route,account_id,receipt_id,release_transaction_id,source_continuation,release_continuation)
SELECT f.route,f.account_id,f.receipt_id,a.transaction_id,f.operator_continuation_id,:release_continuation::uuid
FROM access.lifecycle_fence_receipt f JOIN access.account a USING (route,account_id)
WHERE f.route=:route::integer AND f.account_id=:account_id::uuid AND f.receipt_id=:receipt_id::uuid
  AND f.kind='fence' AND f.operator_continuation_id=:source_continuation::uuid
  AND f.operator_account_id=a.operator_account_id AND f.operator_reservation_id=a.operator_reservation_id
  AND f.barrier_purpose IS NULL AND a.state='active' AND NOT a.authn_fenced
  AND a.transaction_id=:transaction_id::uuid AND a.fence_receipt_id=f.receipt_id
  AND a.minimum_authn_epoch>=f.minimum_authn_epoch
RETURNING receipt_id;
