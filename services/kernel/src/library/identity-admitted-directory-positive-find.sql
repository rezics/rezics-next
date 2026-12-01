WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch
)
SELECT r.proof,r.scope_digest,n.transaction_id::text,n.epoch,n.position::text,
       n.transaction_id IS NOT NULL AS proven
FROM input i JOIN library.identity_epoch_admitted_directory_positive r
  ON (r.partition_no,r.job_id,r.job_epoch)=(i.home,i.job,i.epoch)
LEFT JOIN semantic.identity_epoch_job j
  ON (j.partition_no,j.job_id,j.epoch,j.scope_digest)=(r.partition_no,r.job_id,r.job_epoch,r.scope_digest)
  AND j.state='pending' AND j.prearm_phase='claiming' AND j.cancellation_transaction_id IS NULL
  AND j.recorded_transaction_id::text=r.proof->>'admissionTransaction'
  AND j.prearm_transaction_id::text=r.proof->'admissionSeal'->>'transactionId'
LEFT JOIN semantic.identity_epoch_control control
  ON (control.partition_no,control.pending_job,control.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
LEFT JOIN core.partition own
  ON own.partition_no=control.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(r.partition_no,r.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.xmin=r.xmin
  AND n.epoch=own.epoch AND n.position<=own.position
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid;
