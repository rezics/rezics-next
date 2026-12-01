WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::uuid generation,$5::uuid directory_tx,$6::uuid first_apply_tx
)
SELECT r.sequence::text,r.digest,r.positive_ticket_transaction_id::text,r.source_guard,
       n.transaction_id::text,n.epoch,n.position::text,n.transaction_id IS NOT NULL AS proven
FROM input i JOIN library.identity_epoch_directory_writer_custody r
  ON (r.partition_no,r.job_id,r.job_epoch,r.generation)=(i.home,i.job,i.epoch,i.generation)
LEFT JOIN core.partition own
  ON own.partition_no=r.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(r.partition_no,r.transaction_id)
  AND (r.directory_transaction_id,r.first_apply_transaction_id)=(i.directory_tx,i.first_apply_tx)
  AND n.purpose='library-private-follow-counts' AND n.xmin=r.xmin
  AND n.epoch=own.epoch AND n.position<=own.position
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid;
