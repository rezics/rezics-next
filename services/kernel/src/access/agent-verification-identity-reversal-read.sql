WITH input AS (
 SELECT $1::integer AS route,$2::uuid AS account_id,$3::uuid AS verification_receipt_id,
  $4::uuid AS reversal_receipt_id
)
-- Both arms are unique indexed lookups; neither history nor the account is scanned.
SELECT s.* FROM access.agent_identity_reversal_settlement s
JOIN core.partition p ON p.partition_no=s.partition_no AND p.write_state='active' AND p.moved_to IS NULL
 AND p.epoch=s.owner_epoch AND p.position>=s.position
JOIN core.receipt c ON c.partition_no=s.partition_no AND c.transaction_id=s.transaction_id
 AND c.command_kind='access.agent-verification.reversed'
 AND c.epoch=s.owner_epoch AND c.position=s.position AND c.idempotency_key=s.native_receipt_key
CROSS JOIN dbos.workflow_writer_fence_domain r CROSS JOIN input
WHERE s.route=input.route AND s.account_id=input.account_id AND s.verification_receipt_id=input.verification_receipt_id AND input.reversal_receipt_id IS NULL
 AND r.singleton AND s.verified->>'restoreGeneration'=r.restore_generation::text
 AND s.reversed->>'restoreGeneration'=r.restore_generation::text
UNION ALL
SELECT s.* FROM access.agent_identity_reversal_settlement s
JOIN core.partition p ON p.partition_no=s.partition_no AND p.write_state='active' AND p.moved_to IS NULL
 AND p.epoch=s.owner_epoch AND p.position>=s.position
JOIN core.receipt c ON c.partition_no=s.partition_no AND c.transaction_id=s.transaction_id
 AND c.command_kind='access.agent-verification.reversed'
 AND c.epoch=s.owner_epoch AND c.position=s.position AND c.idempotency_key=s.native_receipt_key
CROSS JOIN dbos.workflow_writer_fence_domain r CROSS JOIN input
WHERE s.route=input.route AND s.account_id=input.account_id AND s.reversal_receipt_id=input.reversal_receipt_id AND input.verification_receipt_id IS NULL
 AND r.singleton AND s.verified->>'restoreGeneration'=r.restore_generation::text
 AND s.reversed->>'restoreGeneration'=r.restore_generation::text;
