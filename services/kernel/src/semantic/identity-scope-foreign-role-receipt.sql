SELECT c.foreign_driver_manifest,c.seal,c.version::text,
       n.partition_no,n.transaction_id,n.epoch,n.position::text
FROM semantic.identity_scope_completion c
JOIN semantic.identity_scope_attempt a
  USING(partition_no,source_key,scope_id,registration,job_id,job_epoch)
JOIN semantic.identity_scope_summary s
  USING(partition_no,source_key,scope_id,registration)
JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(a.partition_no,a.transaction_id)
  AND n.purpose='identity-scope-finish' AND n.xmin=a.xmin AND n.xmin=c.xmin
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
  AND p.position>=n.position AND p.write_state='active' AND p.moved_to IS NULL
WHERE (c.partition_no,c.source_key,c.scope_id,c.registration,c.job_id,c.job_epoch)=($1,$2,$3,$4,$5,$6)
  AND c.capture_id=$7 AND s.capture_id=c.capture_id AND c.source_generation=$8
  AND s.source=$9::jsonb AND s.state IN ('repair','ready')
  AND c.complete AND a.state='finished' AND c.attempt=a.attempt
  AND c.seal->'key'->'sourceIdentity'=s.source->'identity'
  AND c.seal->'key'->>'scope'=s.scope_id
  AND c.seal->'key'->'job'=jsonb_build_object('jobId',a.job_id::text,'epoch',a.job_epoch::text)
  AND (a.revision=s.revision OR (s.state='ready' AND a.revision+1=s.revision))
  AND ($10::text IS NULL OR c.foreign_driver_manifest->>'seal'=$10)
  AND ($11::text IS NULL OR EXISTS (
    SELECT 1 FROM semantic.identity_scope_prearm_receipt r
    JOIN semantic.identity_epoch_native_commit prepared
      ON (prepared.partition_no,prepared.transaction_id)=(r.partition_no,r.transaction_id)
      AND prepared.xmin=r.xmin AND prepared.purpose='identity-scope-preparation'
      AND prepared.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
    WHERE (r.partition_no,r.source_key,r.scope_id,r.registration,r.job_id,r.job_epoch)
        =(a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
      AND (r.page_id,r.ordinal,r.disposition)=($11,0,'unsafe')
      AND (prepared.transaction_id,prepared.epoch,prepared.position)=($12,$13,$14)
      AND prepared.epoch=n.epoch AND prepared.position<n.position
  ));
