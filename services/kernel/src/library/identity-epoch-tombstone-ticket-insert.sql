-- unbound: negative disposition can occupy the next unresolved slot, never extend a live Source prefix.
WITH input AS NOT MATERIALIZED (
 SELECT $1::integer AS home,$2::uuid AS job_id,$3::bigint AS job_epoch,$4::uuid AS generation,
        $5::bigint AS sequence,$6::uuid AS copy_transaction,$7::jsonb AS source_finish,$8::jsonb AS fence,
        $9::bigint AS scope_version,$10::text AS seal_digest,$11::text AS manifest_digest,
        $12::text AS proof_digest,$13::uuid AS transaction_id
)
INSERT INTO library.identity_epoch_tombstone_ticket
 (partition_no,job_id,job_epoch,generation,sequence,copy_transaction_id,source_finish,tombstone_fence,
  scope_version,seal_digest,driver_manifest_digest,proof_digest,transaction_id)
SELECT i.home,i.job_id,i.job_epoch,i.generation,i.sequence,i.copy_transaction,i.source_finish,i.fence,
       i.scope_version,i.seal_digest,i.manifest_digest,i.proof_digest,n.transaction_id
FROM input i
JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(i.home,i.transaction_id)
 AND n.purpose='library-private-follow-counts' AND n.xmin=pg_current_xact_id()::xid
JOIN semantic.identity_epoch_job j ON (j.partition_no,j.job_id,j.epoch)=(i.home,i.job_id,i.job_epoch)
 AND j.state='pending'
JOIN semantic.identity_epoch_prearm_custody copy
 ON (copy.partition_no,copy.job_id,copy.generation,copy.sequence)=(i.home,i.job_id,i.generation,i.sequence)
 AND copy.transaction_id=i.copy_transaction AND NOT copy.empty
JOIN semantic.identity_epoch_input admitted
 ON (admitted.partition_no,admitted.job_id,admitted.generation)=(i.home,i.job_id,i.generation)
 AND admitted.control_partition=copy.directory_partition
 AND admitted.prearm_cancelled_transaction_id IS NULL AND copy.sequence<admitted.prearm_sequence
WHERE i.sequence=1+COALESCE((
  SELECT r.sequence FROM library.identity_epoch_foreign_consumed_ticket r
  WHERE (r.partition_no,r.job_id,r.job_epoch,r.generation)=(i.home,i.job_id,i.job_epoch,i.generation)
  ORDER BY r.sequence DESC LIMIT 1
),0)
RETURNING transaction_id;
