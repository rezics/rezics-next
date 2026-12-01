WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::text scope_digest,
         $5::jsonb proof,$6::uuid transaction_id
)
INSERT INTO library.identity_epoch_admitted_directory_positive
  (partition_no,job_id,job_epoch,scope_digest,proof,transaction_id)
SELECT i.home,i.job,i.epoch,i.scope_digest,i.proof,n.transaction_id
FROM input i JOIN semantic.identity_epoch_job j
  ON (j.partition_no,j.job_id,j.epoch,j.scope_digest)=(i.home,i.job,i.epoch,i.scope_digest)
  AND j.state='pending' AND j.prearm_phase='claiming' AND j.cancellation_transaction_id IS NULL
  AND j.recorded_transaction_id::text=i.proof->>'admissionTransaction'
  AND j.prearm_transaction_id::text=i.proof->'admissionSeal'->>'transactionId'
JOIN semantic.identity_epoch_control control
  ON (control.partition_no,control.pending_job,control.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
JOIN core.partition own ON own.partition_no=control.partition_no AND own.write_state='active' AND own.moved_to IS NULL
JOIN semantic.identity_epoch_step s
  ON (s.partition_no,s.job_id,s.job_epoch,s.scope_digest)=(i.home,i.job,i.epoch,i.scope_digest)
  AND s.transaction_id=(i.proof->'inventory'->>'transactionId')::uuid
  AND s.step='library-private-follow-counts' AND s.state='more' AND s.version=1
  AND jsonb_array_length(s.frontier->'after')=8
  AND jsonb_array_length(i.proof->'consumed') BETWEEN 1 AND 2
  AND s.frontier->>'segment'=jsonb_array_length(i.proof->'consumed')::text
  AND (s.frontier->'after'->>4)::numeric>0
  AND s.frontier->'after'->>0='library-prearm-directory'
  AND s.frontier->'after'->>1=i.proof->>'inputDigest'
  AND s.frontier->'after'->>2='0'
  AND s.frontier->'after'->>4=i.proof->>'tickets'
  AND s.frontier->'after'->>5=i.proof->>'inventoryDigest'
  AND s.frontier->'after'->>7=i.proof->>'inputEndsDigest'
JOIN semantic.identity_epoch_native_commit inventory
  ON (inventory.partition_no,inventory.transaction_id,inventory.epoch,inventory.position)
    =(s.partition_no,s.transaction_id,s.native_epoch,s.native_position)
  AND inventory.purpose=s.step AND inventory.xmin=s.xmin
  AND inventory.epoch=own.epoch AND inventory.position<=own.position
  AND inventory.epoch::text=i.proof->'inventory'->>'epoch'
  AND inventory.position::text=i.proof->'inventory'->>'position'
  AND inventory.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(i.home,i.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.epoch=own.epoch
  AND n.position>inventory.position AND n.xmin=pg_current_xact_id()::xid
ON CONFLICT DO NOTHING
RETURNING transaction_id;
