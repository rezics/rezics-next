WITH input AS NOT MATERIALIZED (
  SELECT $1::integer AS home,$2::uuid AS job_id,$3::bigint AS job_epoch,$4::uuid AS generation,
         $5::bigint AS sequence,$6::uuid AS copy_transaction,$7::jsonb AS source_finish,$8::jsonb AS source_ready,
         $9::text AS seal_digest,$10::text AS manifest_digest,$11::uuid AS transaction_id,$12::jsonb AS owner_winner
)
INSERT INTO library.identity_epoch_foreign_consumed_ticket
 (partition_no,job_id,job_epoch,generation,sequence,copy_transaction_id,
  source_finish,source_ready,seal_digest,driver_manifest_digest,transaction_id,owner_winner)
SELECT n.partition_no,i.job_id,i.job_epoch,i.generation,i.sequence,i.copy_transaction,
       i.source_finish,i.source_ready,i.seal_digest,i.manifest_digest,n.transaction_id,i.owner_winner
FROM input i,semantic.identity_epoch_native_commit n
WHERE (n.partition_no,n.transaction_id)=(i.home,i.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.xmin=pg_current_xact_id()::xid
  AND i.sequence=1+COALESCE((
    SELECT r.sequence FROM library.identity_epoch_foreign_consumed_ticket r
    WHERE (r.partition_no,r.job_id,r.job_epoch,r.generation)=(i.home,i.job_id,i.job_epoch,i.generation)
    ORDER BY r.sequence DESC LIMIT 1
  ),0)
  AND NOT EXISTS (
    SELECT 1 FROM library.identity_epoch_tombstone_ticket t
    WHERE (t.partition_no,t.job_id,t.job_epoch,t.generation,t.sequence)
      =(i.home,i.job_id,i.job_epoch,i.generation,i.sequence)
  )
RETURNING transaction_id;
