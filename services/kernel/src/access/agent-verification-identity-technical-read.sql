SELECT t.*,p.epoch AS current_epoch,p.position::text AS current_position,
 original.current AS original_current,
 t.xmin::text=pg_current_xact_id()::text AS same_transaction
FROM access.agent_identity_technical_source t
JOIN core.partition p ON p.partition_no=t.source_partition
-- Keep an existing receiver visible when its original custody is stale.
LEFT JOIN LATERAL (
 SELECT true AS current
 FROM core.agent_identity_inventory i
 JOIN dbos.workflow_writer_fence_domain r ON r.singleton AND r.restore_generation=i.restore_generation
 WHERE i.partition_no=t.source_partition
 AND (i.source_route,i.source_account_id,i.source_direction,i.source_receipt_id)=
     (t.route,t.account_id,t.direction,t.receipt_id)
 AND (i.source_digest,i.source_epoch,i.source_position,i.source_transaction_id)=
     (t.source_digest,t.source_epoch,t.source_position,t.source_transaction_id)
 AND i.domain_generation=t.domain_generation
 AND i.state='sealed' AND i.native_writer_state='closed' AND i.receiver_epoch=p.epoch AND i.source_epoch=p.epoch
 AND p.write_state='active' AND p.moved_to IS NULL
 FOR SHARE OF i,r
) original ON true
WHERE t.route=$1 AND t.account_id=$2 AND t.direction=$3 AND t.receipt_id=$4
FOR SHARE OF t,p;
