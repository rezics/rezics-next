WITH requested AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::integer unit,$5::uuid account_id,
         $6::uuid source_transaction,$7::integer source_epoch,$8::bigint source_position,
         $9::integer account_partition,$10::integer account_epoch,$11::bigint account_position,
         $12::uuid account_transaction,$13::bigint revision,$14::boolean eligible,$15::uuid copy_transaction
)
UPDATE library.identity_epoch_foreign_follow_recipient r
SET new_source_xid=COALESCE(r.new_source_xid,r.xmin),new_account_refresh=false,new_account_partition=i.account_partition,new_account_epoch=i.account_epoch,
    new_account_position=i.account_position,new_account_transaction_id=i.account_transaction,
    new_account_revision=i.revision,new_account_eligible=i.eligible,new_copy_transaction_id=i.copy_transaction
FROM requested i,semantic.identity_epoch_native_commit n,core.partition own
WHERE (r.partition_no,r.job_id,r.job_epoch,r.unit,r.disposition,r.account_id)
      =(i.home,i.job,i.epoch,i.unit,'NEW',i.account_id)
  AND (r.new_account_transaction_id IS NULL OR r.new_account_refresh)
  AND r.transaction_id=i.source_transaction
  AND (n.partition_no,n.transaction_id,n.epoch,n.position)=(r.partition_no,r.transaction_id,i.source_epoch,i.source_position)
  AND n.xmin=COALESCE(r.new_source_xid,r.xmin) AND n.purpose='library-private-follow-counts'
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  AND own.partition_no=n.partition_no AND own.epoch=n.epoch AND own.position>=n.position
  AND own.write_state='active' AND own.moved_to IS NULL
RETURNING r.account_id;
