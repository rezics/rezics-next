-- Same-home only. Read one actual copied pre-arm page for this active Source attempt.
-- Its unsafe disposition and Source receipt were copied before the job was promoted.
WITH input AS MATERIALIZED (
  SELECT $1::integer AS home,$2::text AS source_key,$3::text AS scope,$4::uuid AS registration,
         $5::uuid AS job,$6::bigint AS epoch,$7::uuid AS capture,$8::jsonb AS source
), receipt AS MATERIALIZED (
  SELECT r.*,r.xmin AS source_xmin FROM input i JOIN semantic.identity_scope_prearm_receipt r
    ON (r.partition_no,r.source_key,r.scope_id,r.registration,r.job_id,r.job_epoch)
       =(i.home,i.source_key,i.scope,i.registration,i.job,i.epoch)
  ORDER BY r.directory_transaction,r.page_id,r.ordinal,r.disposition LIMIT 1
)
SELECT true AS current
FROM input i
JOIN semantic.identity_scope_summary s
  ON (s.partition_no,s.source_key,s.scope_id,s.registration,s.capture_id)
     =(i.home,i.source_key,i.scope,i.registration,i.capture)
 AND s.source=i.source AND s.active>0 AND s.state='repair' AND s.scan_complete
 AND s.frontier->>'driver'='done' AND s.capture->>'kind'='library'
JOIN semantic.identity_scope_attempt a
  ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
     =(i.home,i.source_key,i.scope,i.registration,i.job,i.epoch) AND a.state='active'
JOIN receipt r ON r.ordinal=0 AND r.disposition='unsafe'
JOIN semantic.identity_epoch_native_commit src
  ON (src.partition_no,src.transaction_id)=(r.partition_no,r.transaction_id)
 AND src.xmin=r.source_xmin AND src.purpose='identity-scope-preparation'
JOIN semantic.identity_epoch_prearm_page p
  ON (p.partition_no,p.page_id)=(i.home,r.page_id::uuid) AND p.job_id=i.job
 AND p.transaction_id=r.directory_transaction AND p.original IS NOT NULL
 AND (p.registration,p.capture_id)=(i.registration::text,i.capture::text)
 AND p.scope=jsonb_build_object('source',i.source,'scopeId',i.scope)
 AND p.source_partition=i.home AND p.source_owner_epoch=src.epoch
JOIN semantic.identity_epoch_native_commit exported
  ON (exported.partition_no,exported.transaction_id)=(p.partition_no,p.transaction_id)
 AND exported.xmin=p.xmin AND exported.purpose='identity-prearm'
JOIN semantic.identity_epoch_prearm_disposition d
  ON (d.partition_no,d.page_id,d.stage)=(i.home,p.page_id,'unsafe')
JOIN semantic.identity_epoch_native_commit disposed
  ON (disposed.partition_no,disposed.transaction_id)=(d.partition_no,d.transaction_id)
 AND disposed.xmin=d.xmin AND disposed.purpose='identity-prearm'
JOIN semantic.identity_epoch_prearm_custody c
  ON (c.partition_no,c.job_id,c.generation,c.sequence)=(i.home,i.job,p.generation,p.sequence)
 AND c.directory_partition=i.home AND c.page_id=p.page_id AND NOT c.empty
 AND c.source_receipt=d.source_receipt
 AND c.source_receipt=jsonb_build_object('partition',i.home,'transactionId',src.transaction_id,
                                       'epoch',src.epoch,'position',src.position::text)
 AND c.directory_receipt=jsonb_build_object('partition',i.home,'transactionId',disposed.transaction_id,
                                           'epoch',disposed.epoch,'position',disposed.position::text)
JOIN semantic.identity_epoch_native_commit copied
  ON (copied.partition_no,copied.transaction_id)=(c.partition_no,c.transaction_id)
 AND copied.xmin=c.xmin AND copied.purpose='identity-prearm'
JOIN semantic.identity_epoch_prearm_directory dir
  ON (dir.partition_no,dir.job_id,dir.job_epoch,dir.generation)=(i.home,i.job,i.epoch,p.generation)
 AND dir.exhausted AND NOT dir.released AND dir.cancel_sequence=0 AND dir.sequence>=p.sequence
 AND dir.attempt_transaction_id::text=a.attempt->>'transactionId'
JOIN semantic.identity_epoch_input inp
  ON (inp.partition_no,inp.job_id,inp.terminal,inp.generation)=(i.home,i.job,dir.terminal,p.generation)
 AND inp.control_partition=i.home AND inp.prearm_transaction_id=dir.sealed_transaction_id
 AND inp.prearm_sequence=dir.sequence
JOIN semantic.identity_epoch_job j
  ON (j.partition_no,j.job_id,j.epoch)=(i.home,i.job,i.epoch)
 AND j.state='pending' AND j.prearm_phase='claiming' AND j.scope_digest=dir.scope_digest
JOIN core.partition o ON o.partition_no=i.home AND o.write_state='active' AND o.moved_to IS NULL
 AND o.epoch=src.epoch AND o.epoch=exported.epoch AND o.epoch=disposed.epoch AND o.epoch=copied.epoch
 AND o.position>=GREATEST(src.position,exported.position,disposed.position,copied.position)
FOR SHARE OF s,a,dir,inp,j,o;
