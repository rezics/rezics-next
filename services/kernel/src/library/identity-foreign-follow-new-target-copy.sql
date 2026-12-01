WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::integer unit,$5::uuid account_id,
         $6::uuid origin_tx,$7::uuid account_copy_tx,$8::integer account_copy_epoch,$9::bigint account_copy_position,
         $10::integer target_home,$11::integer target_epoch,$12::bigint target_position,$13::uuid target_tx,$14::uuid copy_tx
)
UPDATE library.identity_epoch_foreign_follow_recipient r
SET new_account_copy_xid=r.xmin,new_target_partition=i.target_home,new_target_epoch=i.target_epoch,
    new_target_position=i.target_position,new_target_transaction_id=i.target_tx,new_target_copy_transaction_id=i.copy_tx
FROM input i,semantic.identity_epoch_native_commit n,core.partition own
WHERE (r.partition_no,r.job_id,r.job_epoch,r.unit,r.disposition,r.account_id)
      =(i.home,i.job,i.epoch,i.unit,'NEW',i.account_id)
  AND r.new_target_transaction_id IS NULL AND NOT r.new_account_refresh
  AND (r.transaction_id,r.new_copy_transaction_id)=(i.origin_tx,i.account_copy_tx)
  AND (n.partition_no,n.transaction_id,n.epoch,n.position)
      =(r.partition_no,r.new_copy_transaction_id,i.account_copy_epoch,i.account_copy_position)
  AND n.xmin=r.xmin AND n.purpose='library-private-follow-counts'
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  AND own.partition_no=n.partition_no AND own.epoch=n.epoch AND own.position>=n.position
  AND own.write_state='active' AND own.moved_to IS NULL
RETURNING r.account_id;
