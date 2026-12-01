WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint job_epoch,$4::uuid generation,$5::bigint sequence,
         $6::uuid early_tx,$7::uuid copy_tx,$8::text proof_digest
)
SELECT n.partition_no AS partition,n.epoch,n.position::text,n.transaction_id::text AS "transactionId"
FROM input i
JOIN library.identity_epoch_early_tombstone_adoption w
  ON (w.partition_no,w.job_id,w.job_epoch,w.generation,w.sequence)=(i.home,i.job,i.job_epoch,i.generation,i.sequence)
  AND (w.early_transaction_id,w.copy_transaction_id,w.proof_digest)=(i.early_tx,i.copy_tx,i.proof_digest)
JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(w.partition_no,w.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.xmin=w.xmin
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN core.partition o ON o.partition_no=n.partition_no AND o.epoch=n.epoch
  AND o.position>=n.position AND o.write_state='active' AND o.moved_to IS NULL;
