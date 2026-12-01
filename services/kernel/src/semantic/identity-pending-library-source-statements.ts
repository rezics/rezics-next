const source = (lock: boolean) => `WITH input AS MATERIALIZED (
  SELECT $1::integer AS home,$2::text AS source_key,$3::text AS scope,$4::uuid AS registration,
         $5::uuid AS job,$6::bigint AS epoch,$7::uuid AS capture,$8::jsonb AS source,
         $9::jsonb AS attempt,$10::integer AS owner_epoch
), receipt AS MATERIALIZED (
  SELECT r.*,r.xmin AS source_xmin FROM input i JOIN semantic.identity_scope_prearm_receipt r
    ON (r.partition_no,r.source_key,r.scope_id,r.registration,r.job_id,r.job_epoch)
       =(i.home,i.source_key,i.scope,i.registration,i.job,i.epoch)
  ORDER BY r.directory_transaction,r.page_id,r.ordinal,r.disposition LIMIT 1${lock ? ' FOR SHARE OF r' : ''}
)
SELECT r.directory_transaction::text AS exported_transaction,r.page_id,
       jsonb_build_object('partition',i.home,'transactionId',src.transaction_id,
                          'epoch',src.epoch,'position',src.position::text) AS source_receipt
FROM input i
JOIN semantic.identity_scope_summary s
  ON (s.partition_no,s.source_key,s.scope_id,s.registration,s.capture_id)
     =(i.home,i.source_key,i.scope,i.registration,i.capture)
 AND s.source=i.source AND s.active>0 AND s.state='repair' AND s.scan_complete
 AND s.frontier->>'driver'='done' AND s.capture->>'kind'='library'
JOIN semantic.identity_scope_attempt a
  ON (a.partition_no,a.source_key,a.scope_id,a.registration,a.job_id,a.job_epoch)
     =(i.home,i.source_key,i.scope,i.registration,i.job,i.epoch)
 AND a.state='active' AND a.attempt=i.attempt
JOIN receipt r ON r.ordinal=0 AND r.disposition='unsafe'
JOIN semantic.identity_epoch_native_commit src
  ON (src.partition_no,src.transaction_id)=(r.partition_no,r.transaction_id)
 AND src.xmin=r.source_xmin AND src.purpose='identity-scope-preparation'
JOIN semantic.identity_epoch_native_commit started
  ON (started.partition_no,started.transaction_id)=(a.partition_no,a.transaction_id)
 AND started.xmin=a.xmin AND started.purpose='identity-scope-preparation'
JOIN core.partition own ON own.partition_no=i.home AND own.write_state='active' AND own.moved_to IS NULL
 AND own.epoch=i.owner_epoch AND own.epoch=src.epoch AND own.epoch=started.epoch
 AND own.position>=GREATEST(src.position,started.position)
WHERE NOT EXISTS (
  SELECT 1 FROM semantic.identity_scope_consumer_fence f
  WHERE (f.partition_no,f.source_key,f.scope_id)=(i.home,i.source_key,i.scope)
) AND src.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid${lock ? ' FOR SHARE OF s,a,own' : ''}`;

export const pendingLibrarySourceSQL = Object.freeze({
  source: source(false),
  hold: source(true),
  copy: `WITH input AS MATERIALIZED (
    SELECT $1::integer AS home,$2::uuid AS job,$3::bigint AS epoch,$4::integer AS directory,
           $5::uuid AS page,$6::jsonb AS source_receipt
  ), saved_inputs AS MATERIALIZED (
    SELECT f.* FROM input i JOIN semantic.identity_epoch_input f
      ON (f.partition_no,f.job_id)=(i.home,i.job) ORDER BY f.terminal LIMIT 3
  )
  SELECT j.recorded_transaction_id::text AS job_transaction_id,j.scope_digest,
    jsonb_build_object('partition',i.home,'transactionId',sealed.transaction_id,
                       'epoch',sealed.epoch,'position',sealed.position::text) AS root_seal,
    c.generation::text,c.sequence::text,c.transaction_id::text AS copy_transaction_id,c.directory_receipt,
    f.terminal::text,f.basis_version::text,f.owner_epoch,f.prearm_sequence::text,
    f.prearm_transaction_id::text,f.prearm_epoch,f.prearm_position::text,
    (SELECT jsonb_agg(jsonb_build_object(
      'home',saved.control_partition,'terminal',saved.terminal,'generation',saved.generation,
      'version',saved.basis_version::text,'ownerEpoch',saved.owner_epoch
    ) ORDER BY saved.terminal) FROM saved_inputs saved) AS inputs
  FROM input i
  JOIN semantic.identity_epoch_control control
    ON (control.partition_no,control.pending_job,control.pending_epoch)=(i.home,i.job,i.epoch)
  JOIN semantic.identity_epoch_job j ON (j.partition_no,j.job_id,j.epoch)=(i.home,i.job,i.epoch)
    AND j.state='pending' AND j.prearm_phase='claiming' AND j.cancellation_transaction_id IS NULL
  JOIN semantic.identity_epoch_native_commit original
    ON (original.partition_no,original.transaction_id)=(i.home,j.recorded_transaction_id)
    AND original.purpose='admission'
  JOIN semantic.identity_epoch_prearm_decision decision
    ON (decision.partition_no,decision.job_id,decision.job_epoch,decision.scope_digest,decision.stage)
       =(i.home,i.job,i.epoch,j.scope_digest,'sealed')
  JOIN semantic.identity_epoch_native_commit sealed
    ON (sealed.partition_no,sealed.transaction_id)=(i.home,decision.transaction_id)
    AND sealed.transaction_id=j.prearm_transaction_id AND sealed.xmin=decision.xmin
    AND sealed.purpose IN ('admission','identity-prearm')
  JOIN semantic.identity_epoch_prearm_custody c
    ON (c.partition_no,c.directory_partition,c.page_id)=(i.home,i.directory,i.page)
    AND c.job_id=i.job AND NOT c.empty AND c.source_receipt=i.source_receipt
    AND c.directory_receipt=jsonb_build_object(
      'partition',i.directory,'transactionId',c.directory_receipt->>'transactionId',
      'epoch',c.directory_receipt->'epoch','position',c.directory_receipt->>'position'
    )
    AND jsonb_typeof(c.directory_receipt->'epoch')='number'
    AND c.directory_receipt->>'epoch' ~ '^[1-9][0-9]{0,9}$'
    AND c.directory_receipt->>'transactionId' ~ '^[0-9a-f-]{36}$'
    AND c.directory_receipt->>'position' ~ '^[1-9][0-9]{0,18}$'
  JOIN semantic.identity_epoch_native_commit copied
    ON (copied.partition_no,copied.transaction_id)=(i.home,c.transaction_id)
    AND copied.xmin=c.xmin AND copied.purpose IN ('admission','identity-prearm')
  JOIN saved_inputs f ON (f.generation,f.control_partition)=(c.generation,i.directory)
    AND f.owner_epoch IS NOT NULL AND f.prearm_epoch=f.owner_epoch
    AND f.prearm_cancelled_transaction_id IS NULL AND f.prearm_position IS NOT NULL
    AND f.prearm_transaction_id IS NOT NULL AND c.sequence BETWEEN 1 AND f.prearm_sequence-1
  JOIN core.partition own ON own.partition_no=i.home AND own.write_state='active' AND own.moved_to IS NULL
    AND own.epoch=original.epoch AND own.epoch=sealed.epoch AND own.epoch=copied.epoch
    AND own.position>=sealed.position AND sealed.position>=GREATEST(original.position,copied.position)
  WHERE (SELECT count(*) FROM saved_inputs) BETWEEN 1 AND 2`,
  retain: `WITH input AS (
    SELECT $1::integer AS home,$2::text AS source_key,$3::text AS scope,$4::uuid AS registration,
           $5::uuid AS job,$6::bigint AS epoch,$7::text AS generation,$8::uuid AS capture,
           $9::jsonb AS attempt,$10::text AS digest,$11::uuid AS transaction_id,$12::boolean AS can_retain
  ), retained AS (
    INSERT INTO semantic.identity_scope_completion AS progress
      (partition_no,source_key,scope_id,registration,job_id,job_epoch,source_generation,capture_id,attempt,
       library_pending_claim_digest,library_pending_claim_transaction_id)
    SELECT home,source_key,scope,registration,job,epoch,generation,capture,attempt,digest,transaction_id FROM input
    WHERE can_retain
    ON CONFLICT(partition_no,source_key,scope_id,registration,job_id,job_epoch) DO UPDATE
      SET library_pending_claim_digest=excluded.library_pending_claim_digest,
          library_pending_claim_transaction_id=excluded.library_pending_claim_transaction_id
      WHERE progress.attempt=excluded.attempt AND progress.capture_id=excluded.capture_id
        AND progress.source_generation=excluded.source_generation
        AND NOT progress.complete AND progress.seal IS NULL AND progress.library_pending_claim_digest IS NULL
    RETURNING true AS changed
  )
  SELECT changed FROM retained
  UNION ALL
  SELECT false FROM input i
  JOIN semantic.identity_scope_completion c
    ON (c.partition_no,c.source_key,c.scope_id,c.registration,c.job_id,c.job_epoch)
       =(i.home,i.source_key,i.scope,i.registration,i.job,i.epoch)
    AND (c.source_generation,c.capture_id,c.attempt,c.library_pending_claim_digest)
       =(i.generation,i.capture,i.attempt,i.digest)
    AND NOT c.complete
  JOIN semantic.identity_epoch_native_commit n
    ON (n.partition_no,n.transaction_id)=(c.partition_no,c.library_pending_claim_transaction_id)
    AND n.xmin=COALESCE(c.library_pending_claim_xid,c.xmin) AND n.purpose='identity-scope-registration'
  JOIN core.partition own ON own.partition_no=i.home AND own.write_state='active' AND own.moved_to IS NULL
    AND own.epoch=n.epoch AND own.position>=n.position
  WHERE NOT EXISTS (SELECT 1 FROM retained)`,
  ticket: `SELECT true AS exact
    FROM semantic.identity_epoch_prearm_page p
    JOIN semantic.identity_epoch_prearm_directory d
      ON (d.partition_no,d.job_id,d.generation)=(p.partition_no,p.job_id,p.generation)
    JOIN semantic.identity_epoch_admission_receipt r
      ON (r.partition_no,r.job_id,r.job_epoch,r.scope_digest,r.stage)
         =(d.partition_no,d.job_id,d.job_epoch,d.scope_digest,'prepared')
      AND r.transaction_id=d.attempt_transaction_id
    JOIN semantic.identity_epoch_native_commit a
      ON (a.partition_no,a.transaction_id,a.epoch,a.position)
         =(r.partition_no,r.transaction_id,r.native_epoch,r.native_position)
      AND a.xmin=r.xmin AND a.purpose='admission'
    WHERE (p.partition_no,p.job_id,p.generation,p.sequence)=($1,$2,$3,$4)
      AND (p.page_id,p.transaction_id) = ($5,$6)
      AND (p.scope_key,p.registration,p.capture_id,p.source_partition,p.source_owner_epoch)=($7,$8,$9,$10,$11)
      AND p.scope=$12::jsonb
      AND (a.transaction_id,a.epoch,a.position)=($13,$14,$15)`,
});
