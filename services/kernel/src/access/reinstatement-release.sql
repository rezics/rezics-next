-- unbound: one exact lifted fence and at most two original continuation keys.
-- Preserve the linkage before either a later suspension or deletion changes the account.
INSERT INTO access.reinstated_fence
  (route,account_id,receipt_id,release_receipt_id,release_transaction_id,source_continuation,release_continuation)
SELECT f.route,f.account_id,f.receipt_id,:release_id::uuid,a.transaction_id,s.continuation_id,r.continuation_id
FROM access.lifecycle_fence_receipt f JOIN access.account a USING (route,account_id)
LEFT JOIN access.committed_continuation s ON s.route=f.route AND s.account_id=f.account_id
  AND s.barrier_receipt_id=f.receipt_id
LEFT JOIN access.committed_continuation r ON r.route=f.route AND r.account_id=f.account_id
  AND r.barrier_receipt_id=:release_id::uuid
WHERE f.route=:route::integer AND f.account_id=:account_id::uuid AND f.receipt_id=:receipt_id::uuid
  AND f.kind='fence' AND f.prior_operator_account_id IS NULL AND f.operator_account_id IS NULL
  AND f.barrier_purpose IS NULL AND a.state='active' AND NOT a.authn_fenced
  AND a.transaction_id=:transaction_id::uuid AND a.fence_receipt_id=f.receipt_id
  AND a.minimum_authn_epoch>=f.minimum_authn_epoch
  AND ((s.continuation_id IS NULL AND r.continuation_id IS NULL) OR (
    s.barrier_transaction_id=f.transaction_id AND r.barrier_transaction_id=a.transaction_id
    AND s.minimum_authn_epoch=f.minimum_authn_epoch AND r.minimum_authn_epoch=a.minimum_authn_epoch
    AND jsonb_array_length(s.allowlist)=2 AND jsonb_array_length(r.allowlist)=2
    AND s.allowlist @> jsonb_build_array(
      jsonb_build_object('step','revoke-auth-sessions','target',a.account_id),
      jsonb_build_object('step','operator-responsibility-page','target',a.account_id))
    AND r.allowlist @> jsonb_build_array(
      jsonb_build_object('step','operator-unfence-page','target',a.account_id),
      jsonb_build_object('step','operator-fence-source','target',s.continuation_id,'key',s.command_key_prefix))
  ))
RETURNING receipt_id;
