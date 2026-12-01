SELECT r.copy_transaction_id,r.source_finish,r.source_ready,r.seal_digest,r.driver_manifest_digest,
       n.epoch,n.position::text,n.transaction_id,p.partition_no IS NOT NULL AS proven
FROM library.identity_epoch_foreign_consumed_ticket r
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(r.partition_no,r.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.xmin=r.xmin
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
LEFT JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
  AND p.position>=n.position AND p.write_state='active' AND p.moved_to IS NULL
WHERE (r.partition_no,r.job_id,r.job_epoch,r.generation,r.sequence)=($1,$2,$3,$4,$5);
