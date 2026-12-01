WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::integer unit,$5::text binding
)
SELECT r.account_id::text,n.epoch,n.position::text,n.transaction_id::text
FROM input i JOIN library.identity_epoch_foreign_follow_new_ack r
  ON (r.partition_no,r.job_id,r.job_epoch,r.unit,r.binding_digest)=(i.home,i.job,i.epoch,i.unit,i.binding)
LEFT JOIN core.partition own
  ON own.partition_no=r.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(r.partition_no,r.transaction_id)
  AND n.xmin=r.xmin AND n.purpose='library-private-follow-counts'
  AND n.epoch=own.epoch AND n.position<=own.position
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid;
