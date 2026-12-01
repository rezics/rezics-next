-- Exact Source-local observations. Each join is one full-key probe.
SELECT s.revision::text,a.attempt,p.foreign_readback->'ownerWinner' AS owner_winner,
       prepared.transaction_id::text AS prepared_transaction,
       prepared.epoch AS prepared_epoch,prepared.position::text AS prepared_position,
       finished.transaction_id::text AS finish_transaction,
       finished.epoch AS finish_epoch,finished.position::text AS finish_position
FROM library.canonical_source_generation g
JOIN library.identity_scope_plan p ON (p.route,p.collection_id,p.generation)=(g.route,g.collection_id,g.generation)
 AND p.plan_key=g.basis->>'identityPlan' AND p.version=g.version
JOIN library.canonical_source_scope c ON (c.route,c.collection_id,c.source_fence)=(g.route,g.collection_id,$4)
 AND c.logical_owner_id=g.logical_owner_id AND c.capture_id=p.capture_id AND c.identity=p.source_identity
JOIN semantic.identity_scope_summary s
 ON (s.partition_no,s.source_key,s.scope_id)=((p.route >> 4),p.job_writer_fence->>'sourceKey',p.scope)
 AND s.state='ready' AND s.active=0 AND s.scan_complete AND s.capture_id=c.capture_id
 AND s.revision=c.committed_revision AND s.source=jsonb_build_object('kind','library','identity',p.source_identity)
 AND s.registration::text=p.job_writer_fence->>'registration'
JOIN semantic.identity_scope_attempt a
 ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
    =(s.partition_no,s.source_key,s.scope_id,s.registration,p.job_id,p.job_epoch)
JOIN semantic.identity_scope_prearm_receipt r
 ON (r.partition_no,r.source_key,r.scope_id,r.registration,r.job_id,r.job_epoch)
    =(a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
JOIN semantic.identity_scope_completion completion
 ON (completion.partition_no,completion.source_key,completion.scope_id,completion.registration,completion.job_id,completion.job_epoch)
    =(a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
JOIN semantic.identity_epoch_native_commit prepared
 ON (prepared.partition_no,prepared.transaction_id)=(r.partition_no,r.transaction_id)
 AND prepared.xmin=r.xmin AND prepared.purpose='identity-scope-preparation'
JOIN semantic.identity_epoch_native_commit finished
 ON (finished.partition_no,finished.transaction_id)=(a.partition_no,a.transaction_id)
 AND finished.xmin=a.xmin AND finished.xmin=completion.xmin AND finished.purpose='identity-scope-finish'
JOIN core.partition home ON home.partition_no=s.partition_no AND home.write_state='active' AND home.moved_to IS NULL
 AND home.epoch=prepared.epoch AND home.epoch=finished.epoch
 AND home.position>=GREATEST(prepared.position,finished.position)
WHERE (g.route,g.collection_id,g.generation)=($1,$2,$3) AND g.state='working' AND g.serving_basis IS NULL
 AND g.source_exhausted AND g.driver='done' AND g.basis->>'labelReferenceEncoding'=$5
 AND p.plan_key=$6 AND p.state='sealed' AND p.capture_id=$7 AND s.registration=$8
 AND (a.job_id,a.job_epoch)=(p.job_id,p.job_epoch) AND a.state='finished'
 AND (a.revision=s.revision OR a.revision+1=s.revision)
 AND completion.complete AND completion.capture_id=p.capture_id AND completion.attempt=a.attempt
 AND completion.library_pending_claim_digest=p.job_writer_fence->>'claim'
 AND (r.directory_transaction,r.page_id,r.ordinal,r.disposition)=($9,$10,$11,'unsafe')
 AND prepared.position>0 AND finished.position>prepared.position
 AND prepared.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
 AND finished.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid;
