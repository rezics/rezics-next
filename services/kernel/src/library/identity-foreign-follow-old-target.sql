SELECT r.target_id::text,n.epoch,n.position::text,n.transaction_id::text
FROM library.identity_epoch_foreign_follow_old_target r
LEFT JOIN core.partition own ON own.partition_no=r.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(r.partition_no,r.transaction_id)
  AND n.xmin=r.xmin AND n.purpose='library-private-follow-counts'
  AND n.epoch=own.epoch AND n.position<=own.position
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
WHERE (r.partition_no,r.job_id,r.job_epoch,r.unit,r.binding_digest)=($1,$2,$3,$4,$5);
