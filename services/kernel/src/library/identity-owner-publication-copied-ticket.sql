-- One finished same-home Source ticket and its independently committed job-home copy.
WITH input AS MATERIALIZED (
  SELECT $1::integer AS home, $2::text AS source_key, $3::text AS scope, $4::uuid AS registration,
         $5::uuid AS capture, $6::jsonb AS source, $7::uuid AS job, $8::bigint AS epoch,
         $9::uuid AS directory_transaction, $10::uuid AS page_id, $11::smallint AS ordinal
)
SELECT page.generation::text, page.sequence::text, copied.transaction_id::text AS transaction_id
FROM input i
JOIN semantic.identity_scope_attempt a
  ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
     =(i.home,i.source_key,i.scope,i.registration,i.job,i.epoch) AND a.state='finished'
JOIN semantic.identity_scope_prearm_receipt r
  ON (r.partition_no,r.source_key,r.scope_id,r.registration,r.job_id,r.job_epoch)
     =(a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
 AND r.directory_transaction=i.directory_transaction AND r.page_id=i.page_id::text
 AND r.ordinal=i.ordinal AND r.ordinal=0 AND r.disposition='unsafe'
JOIN semantic.identity_epoch_native_commit prepared
  ON (prepared.partition_no,prepared.transaction_id)=(r.partition_no,r.transaction_id)
 AND prepared.xmin=r.xmin AND prepared.purpose='identity-scope-preparation'
JOIN semantic.identity_epoch_prearm_page page
  ON (page.partition_no,page.page_id)=(i.home,i.page_id) AND page.job_id=i.job
 AND page.transaction_id=i.directory_transaction AND page.original IS NOT NULL
 AND (page.registration,page.capture_id)=(i.registration::text,i.capture::text)
 AND page.scope=jsonb_build_object('source',i.source,'scopeId',i.scope)
 AND page.source_partition=i.home AND page.source_owner_epoch=prepared.epoch
JOIN semantic.identity_epoch_native_commit exported
  ON (exported.partition_no,exported.transaction_id)=(page.partition_no,page.transaction_id)
 AND exported.xmin=page.xmin AND exported.purpose='identity-prearm'
JOIN semantic.identity_epoch_prearm_disposition d
  ON (d.partition_no,d.page_id,d.stage)=(page.partition_no,page.page_id,'unsafe')
JOIN semantic.identity_epoch_native_commit disposed
  ON (disposed.partition_no,disposed.transaction_id)=(d.partition_no,d.transaction_id)
 AND disposed.xmin=d.xmin AND disposed.purpose='identity-prearm'
JOIN semantic.identity_epoch_prearm_custody c
  ON (c.partition_no,c.job_id,c.generation,c.sequence)=(i.home,i.job,page.generation,page.sequence)
 AND c.directory_partition=i.home AND c.page_id=page.page_id AND NOT c.empty
 AND c.source_receipt=d.source_receipt
 AND c.source_receipt=jsonb_build_object('partition',i.home,'transactionId',prepared.transaction_id,
                                       'epoch',prepared.epoch,'position',prepared.position::text)
 AND c.directory_receipt=jsonb_build_object('partition',i.home,'transactionId',disposed.transaction_id,
                                           'epoch',disposed.epoch,'position',disposed.position::text)
JOIN semantic.identity_epoch_native_commit copied
  ON (copied.partition_no,copied.transaction_id)=(c.partition_no,c.transaction_id)
 AND copied.xmin=c.xmin AND copied.purpose='identity-prearm'
JOIN semantic.identity_epoch_prearm_directory dir
  ON (dir.partition_no,dir.job_id,dir.job_epoch,dir.generation)=(i.home,i.job,i.epoch,page.generation)
 AND dir.exhausted AND NOT dir.released AND dir.release_transaction_id IS NULL
 AND dir.cancel_sequence=0 AND dir.cancelled_transaction_id IS NULL AND dir.sequence>=page.sequence
 AND dir.attempt_transaction_id::text=a.attempt->>'transactionId'
JOIN semantic.identity_epoch_input inp
  ON (inp.partition_no,inp.job_id,inp.terminal,inp.generation)=(i.home,i.job,dir.terminal,page.generation)
 AND inp.control_partition=i.home AND inp.prearm_transaction_id=dir.sealed_transaction_id
 AND inp.prearm_sequence=dir.sequence AND inp.prearm_cancelled_transaction_id IS NULL
JOIN semantic.identity_epoch_job j
  ON (j.partition_no,j.job_id,j.epoch)=(i.home,i.job,i.epoch)
 AND j.state='pending' AND j.prearm_phase='claiming' AND j.scope_digest=dir.scope_digest
JOIN semantic.identity_epoch_control control
  ON (control.partition_no,control.pending_job,control.pending_epoch)=(i.home,i.job,i.epoch)
JOIN core.partition o ON o.partition_no=i.home AND o.write_state='active' AND o.moved_to IS NULL
 AND o.epoch=prepared.epoch AND o.epoch=exported.epoch AND o.epoch=disposed.epoch AND o.epoch=copied.epoch
 AND o.position>=GREATEST(prepared.position,exported.position,disposed.position,copied.position)
WHERE copied.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  AND exported.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  AND disposed.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
-- The caller already holds the job. A later control-row lock would invert publication's lock order.
FOR SHARE OF a,r,prepared,page,exported,d,disposed,c,copied,dir,inp,j,o;
