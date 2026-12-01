SELECT f.binding_digest,f.disposition,f.after_partition,f.after_account::text,f.exhausted,
       n.epoch,n.position::text,n.transaction_id::text
FROM library.identity_epoch_foreign_follow_delivery f
LEFT JOIN core.partition own ON own.partition_no=f.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(f.partition_no,f.transaction_id)
  AND n.xmin=f.xmin AND n.purpose='library-private-follow-counts'
  AND n.epoch=own.epoch AND n.position<=own.position
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
WHERE (f.partition_no,f.job_id,f.job_epoch,f.unit)=($1,$2,$3,$4)
FOR UPDATE OF f;
