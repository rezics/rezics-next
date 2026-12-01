-- Unfinished Access-tombstoned Sources retain their original attempt and OLD custody.
WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::integer route,$3::uuid collection,$4::integer owner_route,$5::uuid owner,
         $6::integer owner_epoch,$7::text source_key,$8::uuid registration,$9::uuid job,
         $10::bigint job_epoch,$11::uuid capture,$12::jsonb source,$13::text plan_key,
         $14::uuid directory_tx,$15::text page,$16::uuid preparation_tx,$17::bigint preparation_position
)
SELECT CASE WHEN p.state='sealed' THEN 'seal-wins' ELSE 'tombstone-wins' END AS disposition,
       fence.receipt_id::text,fence.transaction_id::text AS tombstone_transaction,
       fence.minimum_authn_epoch::text AS authn_epoch,a.state AS attempt_state,
       CASE WHEN p.plan_key IS NOT NULL THEN jsonb_build_object(
           'generation',p.generation,'version',p.version::text,'phase',p.phase,'frontier',p.frontier,
           'oldHead',p.old_head,'hasOldState',p.old_state IS NOT NULL) END AS plan,
       CASE WHEN p.state='sealed' THEN jsonb_build_object('partition',i.home,'epoch',sealed.epoch,
           'position',sealed.position::text,'transactionId',sealed.transaction_id) END AS seal
FROM input i
JOIN core.partition home ON home.partition_no=i.home AND home.epoch=i.owner_epoch
  AND home.write_state='active' AND home.moved_to IS NULL
JOIN access.account owner ON (owner.route,owner.account_id)=(i.owner_route,i.owner)
  AND owner.state='deleted' AND owner.authn_fenced
JOIN access.lifecycle_fence_receipt fence
  ON (fence.route,fence.account_id,fence.receipt_id)=(owner.route,owner.account_id,owner.fence_receipt_id)
  AND fence.kind='tombstone' AND fence.minimum_authn_epoch=owner.minimum_authn_epoch
  AND fence.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN access.erasure e ON (e.route,e.account_id,e.version)=(owner.route,owner.account_id,1)
JOIN semantic.identity_scope_summary s
  ON (s.partition_no,s.source_key,s.scope_id,s.registration)=(i.home,i.source_key,'collection-source',i.registration)
  AND s.capture_id=i.capture AND s.source=jsonb_build_object('kind','library','identity',i.source)
  AND s.scan_complete AND s.state IN ('repair','ready','retiring')
JOIN semantic.identity_scope_attempt a
  ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
    =(s.partition_no,s.source_key,s.scope_id,s.registration,i.job,i.job_epoch)
  AND a.state='active' AND a.revision<=s.revision
JOIN semantic.identity_scope_prearm_receipt r
  ON (r.partition_no,r.source_key,r.scope_id,r.registration,r.job_id,r.job_epoch)
    =(a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
  AND (r.directory_transaction,r.page_id,r.ordinal,r.disposition)=(i.directory_tx,i.page,0,'unsafe')
JOIN semantic.identity_epoch_native_commit prepared
  ON (prepared.partition_no,prepared.transaction_id,prepared.epoch,prepared.position)
    =(r.partition_no,i.preparation_tx,i.owner_epoch,i.preparation_position)
  AND r.transaction_id=prepared.transaction_id AND prepared.purpose='identity-scope-preparation' AND prepared.xmin=r.xmin
  AND prepared.position>0 AND prepared.position<=home.position
  AND prepared.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN library.native_source_capture capture
  ON (capture.route,capture.capture_id,capture.collection_id,capture.account_id,capture.owner_epoch)
    =(i.route,i.capture,i.collection,i.owner,i.owner_epoch)
  AND capture.complete AND capture.scope='private_builtin'
  AND capture.incarnation=i.source->>'incarnation' AND capture.generation::text=i.source->>'generation'
JOIN library.native_source_hold hold ON (hold.route,hold.capture_id,hold.hold_id)=(capture.route,capture.capture_id,i.registration)
  AND NOT hold.released AND hold.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN library.native_source_receipt captured
  ON (captured.route,captured.capture_id,captured.transaction_id)=(capture.route,capture.capture_id,hold.transaction_id)
  AND captured.xmin=capture.xmin AND captured.owner_epoch=home.epoch
  AND captured.position>0 AND captured.position<prepared.position
  AND captured.native_xid IS DISTINCT FROM pg_current_xact_id_if_assigned()
LEFT JOIN library.identity_scope_plan p
  ON (p.route,p.collection_id,p.plan_key)=(i.route,i.collection,i.plan_key)
LEFT JOIN library.identity_scope_seal seal
  ON (seal.route,seal.collection_id,seal.plan_key)=(i.route,i.collection,i.plan_key)
LEFT JOIN semantic.identity_epoch_native_commit sealed
  ON (sealed.partition_no,sealed.transaction_id)=(i.home,seal.transaction_id)
  AND sealed.xmin=seal.xmin AND sealed.xmin=p.xmin AND sealed.purpose='library-private-follow-counts'
  AND sealed.epoch=home.epoch AND sealed.position>prepared.position AND sealed.position<=home.position
  AND sealed.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
WHERE (p.plan_key IS NULL OR (
    (p.account_id,p.job_id,p.job_epoch,p.capture_id,p.scope,p.source_identity)
      =(i.owner,i.job,i.job_epoch,i.capture,'collection-source',i.source)))
  AND ((seal.plan_key IS NULL AND p.seal_transaction_id IS NULL
        AND (p.plan_key IS NULL OR p.state IN ('building','invalidated'))) OR
       (p.state='sealed' AND p.phase='raw' AND p.driver='done' AND sealed.transaction_id IS NOT NULL
        AND (p.generation,p.version,p.frontier,p.capture_frontier,p.seal_transaction_id)
          =(seal.generation,seal.version,seal.frontier,seal.capture_frontier,seal.transaction_id)
        AND p.foreign_readback->>'state'='matched' AND p.foreign_readback->'frontier'=p.frontier))
  AND NOT EXISTS (
    SELECT 1 FROM access.erasure_acknowledgement k
    WHERE (k.route,k.account_id,k.participant)=(owner.route,owner.account_id,'library')
  )
FOR SHARE OF owner,fence,capture,hold,captured,a,r,prepared FOR UPDATE OF s;
