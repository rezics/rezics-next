WITH input AS NOT MATERIALIZED (
  SELECT $1::integer AS home,$2::text AS source_key,$3::text AS scope_id,$4::uuid AS registration,
         $5::uuid AS job_id,$6::bigint AS job_epoch,$7::uuid AS capture_id,$8::text AS source_generation,
         $9::jsonb AS source,$10::text AS seal_digest,$11::text AS page_id,
         $12::uuid AS prepared_transaction,$13::integer AS prepared_epoch,$14::bigint AS prepared_position
)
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
CROSS JOIN input i
WHERE (c.partition_no,c.source_key,c.scope_id,c.registration,c.job_id,c.job_epoch)=
      (i.home,i.source_key,i.scope_id,i.registration,i.job_id,i.job_epoch)
  AND c.capture_id=i.capture_id AND s.capture_id=c.capture_id AND c.source_generation=i.source_generation
  AND s.source=i.source AND s.state IN ('repair','ready')
  AND c.complete AND a.state='finished' AND c.attempt=a.attempt
  AND c.seal->'key'->'sourceIdentity'=s.source->'identity'
  AND c.seal->'key'->>'scope'=s.scope_id
  AND c.seal->'key'->'job'=jsonb_build_object('jobId',a.job_id::text,'epoch',a.job_epoch::text)
  AND (a.revision=s.revision OR (s.state='ready' AND a.revision+1=s.revision))
  AND (i.seal_digest IS NULL OR c.foreign_driver_manifest->>'seal'=i.seal_digest)
  AND (i.page_id IS NULL OR EXISTS (
    SELECT 1 FROM semantic.identity_scope_prearm_receipt r
    JOIN semantic.identity_epoch_native_commit prepared
      ON (prepared.partition_no,prepared.transaction_id)=(r.partition_no,r.transaction_id)
      AND prepared.xmin=r.xmin AND prepared.purpose='identity-scope-preparation'
      AND prepared.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
    WHERE (r.partition_no,r.source_key,r.scope_id,r.registration,r.job_id,r.job_epoch)
        =(a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
      AND (r.page_id,r.ordinal,r.disposition)=(i.page_id,0,'unsafe')
      AND (prepared.transaction_id,prepared.epoch,prepared.position)=(i.prepared_transaction,i.prepared_epoch,i.prepared_position)
      AND prepared.epoch=n.epoch AND prepared.position<n.position
  ));
