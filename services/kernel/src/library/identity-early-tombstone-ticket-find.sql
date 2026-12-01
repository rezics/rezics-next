WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::uuid generation,$5::bigint sequence
)
SELECT t.copy_transaction_id::text,t.disposition,t.proof,n.transaction_id::text,n.epoch,n.position::text,
       n.transaction_id IS NOT NULL AS proven
FROM input i JOIN library.identity_epoch_early_tombstone_ticket t
  ON (t.partition_no,t.job_id,t.job_epoch,t.generation,t.sequence)=(i.home,i.job,i.epoch,i.generation,i.sequence)
LEFT JOIN core.partition own ON own.partition_no=t.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(t.partition_no,t.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.xmin=t.xmin
  AND n.epoch=own.epoch AND n.position<=own.position
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid;
