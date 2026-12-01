-- unbound: the committed Access tombstone and finished Source evidence for one admitted ticket.
WITH input AS NOT MATERIALIZED (
 SELECT $1::integer AS route,$2::uuid AS collection,$3::integer AS owner_route,$4::uuid AS owner,
        $5::integer AS home,$6::text AS source_key,$7::uuid AS registration,$8::uuid AS job,
        $9::bigint AS job_epoch,$10::uuid AS capture,$11::jsonb AS source,$12::text AS plan_key,
        $13::text AS page,$14::uuid AS directory_transaction,$15::uuid AS preparation_transaction,
        $16::integer AS owner_epoch,$17::bigint AS preparation_position
)
SELECT fence.receipt_id AS tombstone_receipt,fence.transaction_id AS tombstone_transaction,
       fence.minimum_authn_epoch::text AS authn_epoch,finish.transaction_id AS finish_transaction,
       finish.position::text AS finish_position,c.version::text,
       c.foreign_driver_manifest,c.seal
FROM input i
JOIN core.partition home ON home.partition_no=i.home AND home.epoch=i.owner_epoch
 AND home.write_state='active' AND home.moved_to IS NULL
JOIN access.account owner ON (owner.route,owner.account_id)=(i.owner_route,i.owner)
 AND owner.state='deleted' AND owner.authn_fenced
JOIN access.lifecycle_fence_receipt fence
 ON (fence.route,fence.account_id,fence.receipt_id)=(owner.route,owner.account_id,owner.fence_receipt_id)
 AND fence.kind='tombstone' AND fence.minimum_authn_epoch=owner.minimum_authn_epoch
 AND fence.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN access.erasure erasure ON (erasure.route,erasure.account_id,erasure.version)=(owner.route,owner.account_id,1)
JOIN semantic.identity_scope_summary s
 ON (s.partition_no,s.source_key,s.scope_id,s.registration)=(i.home,i.source_key,'collection-source',i.registration)
 AND s.capture_id=i.capture AND s.source=jsonb_build_object('kind','library','identity',i.source)
 AND s.scan_complete AND s.active=0 AND s.state IN ('repair','ready','retiring','retired')
JOIN semantic.identity_scope_attempt a
 ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
   =(s.partition_no,s.source_key,s.scope_id,s.registration,i.job,i.job_epoch)
 AND a.state='finished' AND a.revision<=s.revision
JOIN semantic.identity_scope_completion c
 ON (c.partition_no,c.source_key,c.scope_id,c.registration,c.job_id,c.job_epoch)
   =(a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
JOIN semantic.identity_scope_prearm_receipt r
 ON (r.partition_no,r.source_key,r.scope_id,r.registration,r.job_id,r.job_epoch)
   =(a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
JOIN semantic.identity_epoch_native_commit prepared
 ON (prepared.partition_no,prepared.transaction_id)=(r.partition_no,r.transaction_id)
 AND prepared.purpose='identity-scope-preparation' AND prepared.xmin=r.xmin
 AND prepared.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN semantic.identity_epoch_native_commit finish
 ON (finish.partition_no,finish.transaction_id)=(a.partition_no,a.transaction_id)
 AND finish.purpose='identity-scope-finish' AND finish.xmin=a.xmin AND finish.xmin=c.xmin
 AND finish.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN library.identity_scope_plan plan
 ON (plan.route,plan.collection_id,plan.plan_key)=(i.route,i.collection,i.plan_key)
 AND (plan.account_id,plan.job_id,plan.job_epoch,plan.capture_id)=(i.owner,i.job,i.job_epoch,i.capture)
 AND plan.source_identity=i.source AND plan.scope=s.scope_id
 AND plan.state='sealed' AND plan.phase='raw' AND plan.driver='done'
 AND plan.foreign_readback->>'state'='matched' AND plan.foreign_readback->'frontier'=plan.frontier
JOIN library.identity_scope_seal seal
 ON (seal.route,seal.collection_id,seal.plan_key,seal.version,seal.generation)
   =(plan.route,plan.collection_id,plan.plan_key,plan.version,plan.generation)
 AND seal.transaction_id=plan.seal_transaction_id AND seal.xmin=plan.xmin
 AND seal.frontier=plan.frontier AND seal.capture_frontier=plan.capture_frontier
JOIN semantic.identity_epoch_native_commit sealed
 ON (sealed.partition_no,sealed.transaction_id)=(i.home,seal.transaction_id)
 AND sealed.xmin=seal.xmin AND sealed.purpose='library-private-follow-counts'
 AND sealed.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN library.canonical_source_generation g
 ON (g.route,g.collection_id,g.generation,g.version)=(plan.route,plan.collection_id,plan.generation,plan.version)
 AND g.state='working' AND g.source_exhausted AND g.driver='done' AND g.serving_basis IS NULL
 AND g.logical_owner_id=i.owner AND g.basis->>'identityPlan'=plan.plan_key
WHERE c.capture_id=i.capture AND c.complete AND c.attempt=a.attempt
 AND c.source_generation=i.source->>'generation'
 AND c.library_pending_claim_digest=plan.job_writer_fence->>'claim'
 AND c.seal->'key'->'sourceIdentity'=i.source AND c.seal->'key'->>'scope'=s.scope_id
 AND c.seal->'key'->'job'=jsonb_build_object('jobId',i.job::text,'epoch',i.job_epoch::text)
 AND c.seal->>'generation'=seal.generation::text AND c.seal->>'version'=seal.version::text
 AND c.seal->'frontier'=seal.frontier
 AND c.seal->'receipt'=jsonb_build_object('partition',i.home,'epoch',sealed.epoch,
    'position',sealed.position::text,'transactionId',sealed.transaction_id::text)
 AND (r.directory_transaction,r.page_id,r.ordinal,r.disposition)=(i.directory_transaction,i.page,0,'unsafe')
 AND (prepared.transaction_id,prepared.epoch,prepared.position)=(i.preparation_transaction,i.owner_epoch,i.preparation_position)
 AND prepared.position>0 AND sealed.epoch=home.epoch AND sealed.position>prepared.position
 AND finish.epoch=home.epoch AND finish.position>sealed.position AND home.position>=finish.position
 AND NOT EXISTS (
   SELECT 1 FROM library.canonical_source_head h
   WHERE (h.route,h.collection_id,h.generation)=(g.route,g.collection_id,g.generation)
 )
 AND NOT EXISTS (
   SELECT 1 FROM access.erasure_acknowledgement k
   WHERE (k.route,k.account_id,k.participant)=(owner.route,owner.account_id,'library')
 );
