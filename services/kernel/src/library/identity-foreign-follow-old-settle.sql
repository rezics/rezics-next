-- The target receipt was read in an independent command. Update only its exact source recipient.
UPDATE library.identity_epoch_foreign_follow_recipient r
SET source_xid=r.xmin,old_target_partition=$9,old_target_epoch=$10,old_target_position=$11,old_target_transaction_id=$12,old_copy_transaction_id=$13
FROM semantic.identity_epoch_native_commit n,core.partition own
WHERE (r.partition_no,r.job_id,r.job_epoch,r.unit,r.disposition,r.account_id)=($1,$2,$3,$4,'OLD',$5)
  AND r.old_target_transaction_id IS NULL
  AND r.transaction_id=$6 AND (n.partition_no,n.transaction_id,n.epoch,n.position)=(r.partition_no,r.transaction_id,$7,$8)
  AND n.xmin=r.xmin AND n.purpose='library-private-follow-counts'
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  AND own.partition_no=n.partition_no AND own.epoch=n.epoch AND own.position>=n.position
  AND own.write_state='active' AND own.moved_to IS NULL
RETURNING r.account_id;
