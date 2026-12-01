WITH input AS NOT MATERIALIZED (
  SELECT $1::integer AS home,$2::uuid AS job_id,$3::bigint AS job_epoch,$4::uuid AS generation,$5::bigint AS sequence
)
SELECT r.copy_transaction_id,r.source_finish,r.source_ready,r.seal_digest,r.driver_manifest_digest,r.owner_winner,
       n.epoch,n.position::text,n.transaction_id,p.partition_no IS NOT NULL AS proven
FROM input i
LEFT JOIN library.identity_epoch_foreign_consumed_ticket r
  ON (r.partition_no,r.job_id,r.job_epoch,r.generation,r.sequence)
    =(i.home,i.job_id,i.job_epoch,i.generation,i.sequence)
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(r.partition_no,r.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.xmin=r.xmin
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
LEFT JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
  AND p.position>=n.position AND p.write_state='active' AND p.moved_to IS NULL
-- A retained negative disposition is deliberately unproven to the ordinary consumer.
WHERE r.partition_no IS NOT NULL OR EXISTS (
  SELECT 1 FROM library.identity_epoch_tombstone_ticket t
  WHERE (t.partition_no,t.job_id,t.job_epoch,t.generation,t.sequence)
    =(i.home,i.job_id,i.job_epoch,i.generation,i.sequence)
);
