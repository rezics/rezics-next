-- Read only at the released input home. The job-home copy is checked separately.
WITH input AS MATERIALIZED (
  SELECT $1::integer AS home,$2::uuid AS job,$3::bigint AS epoch,$4::text AS scope_digest,
         $5::integer AS job_home,$6::uuid AS job_transaction,$7::jsonb AS root_seal,
         $8::uuid AS generation,$9::uuid AS terminal,$10::bigint AS basis_version,
         $11::integer AS owner_epoch,$12::bigint AS final_sequence,$13::uuid AS final_transaction,
         $14::integer AS final_epoch,$15::bigint AS final_position,$16::bigint AS sequence
)
SELECT page.page_id::text, page.original IS NULL AS empty,
       disposed.transaction_id::text AS disposition_transaction_id,
       disposed.epoch AS disposition_epoch, disposed.position::text AS disposition_position,
       v.source_receipt,
       encode(sha256(convert_to(jsonb_build_array(
         page.generation,page.sequence::text,page.page_id,page.original,page.scope,page.registration,
         page.capture_id,page.source_partition,page.source_owner_epoch,exported.transaction_id,
         disposed.transaction_id,v.source_receipt
       )::text,'UTF8')),'hex') AS digest
FROM input i
JOIN semantic.identity_epoch_prearm_directory d
  ON (d.partition_no,d.job_id,d.job_epoch,d.generation,d.terminal,d.basis_version,d.owner_epoch,d.scope_digest)
     =(i.home,i.job,i.epoch,i.generation,i.terminal,i.basis_version,i.owner_epoch,i.scope_digest)
 AND d.exhausted AND NOT d.released AND d.release_transaction_id IS NULL
 AND d.cancel_sequence=0 AND d.cancelled_transaction_id IS NULL
 AND d.sequence=i.final_sequence AND d.sealed_transaction_id=i.final_transaction
JOIN semantic.identity_epoch_group g
  ON (g.partition_no,g.terminal,g.owner_epoch,g.pending_job,g.pending_epoch)
     =(i.home,i.terminal,i.owner_epoch,i.job,i.epoch)
 AND ((g.generation,g.version)=(i.generation,i.basis_version)
      OR (g.generation<>i.generation AND g.version-i.basis_version=1 AND EXISTS (
        SELECT 1 FROM semantic.identity_epoch_mapping_generation old_generation
        WHERE (old_generation.partition_no,old_generation.generation,old_generation.job_id,old_generation.terminal)
              =(i.home,i.generation,i.job,i.terminal)
      )))
JOIN semantic.identity_epoch_prearm_bridge b
  ON (b.partition_no,b.generation,b.job_id,b.job_epoch,b.scope_digest,b.terminal,b.basis_version,b.owner_epoch)
     =(i.home,i.generation,i.job,i.epoch,i.scope_digest,i.terminal,i.basis_version,i.owner_epoch)
JOIN semantic.identity_epoch_admission_attempt a
  ON (a.partition_no,a.job_id,a.job_epoch,a.scope_digest)=(i.home,i.job,i.epoch,i.scope_digest)
 AND a.state='acquired'
JOIN semantic.identity_epoch_prearm_claim claim
  ON (claim.partition_no,claim.job_id,claim.job_epoch,claim.scope_digest)=(i.home,i.job,i.epoch,i.scope_digest)
 AND claim.seal=i.root_seal
JOIN semantic.identity_epoch_native_commit claimed
  ON (claimed.partition_no,claimed.transaction_id)=(claim.partition_no,claim.transaction_id)
 AND claimed.xmin=claim.xmin AND claimed.purpose IN ('identity-prearm','admission')
JOIN semantic.identity_epoch_native_commit sealed
  ON (sealed.partition_no,sealed.transaction_id,sealed.epoch,sealed.position)
     =(i.home,i.final_transaction,i.final_epoch,i.final_position)
 AND sealed.purpose IN ('identity-prearm','admission') AND sealed.xmin=d.xmin
JOIN semantic.identity_epoch_prearm_page page
  ON (page.partition_no,page.job_id,page.generation,page.sequence)=(i.home,i.job,i.generation,i.sequence)
JOIN semantic.identity_epoch_native_commit exported
  ON (exported.partition_no,exported.transaction_id)=(page.partition_no,page.transaction_id)
 AND exported.xmin=page.xmin AND exported.purpose IN ('identity-prearm','admission')
JOIN semantic.identity_epoch_prearm_disposition v
  ON (v.partition_no,v.page_id,v.stage)=(page.partition_no,page.page_id,'unsafe')
JOIN semantic.identity_epoch_native_commit disposed
  ON (disposed.partition_no,disposed.transaction_id)=(v.partition_no,v.transaction_id)
 AND disposed.xmin=v.xmin AND disposed.purpose IN ('identity-prearm','admission')
JOIN core.partition o ON o.partition_no=i.home AND o.epoch=d.owner_epoch
 AND o.write_state='active' AND o.moved_to IS NULL
 AND o.epoch=claimed.epoch AND o.epoch=sealed.epoch AND o.epoch=exported.epoch AND o.epoch=disposed.epoch
 AND o.position>=claimed.position AND exported.position<=disposed.position
 AND disposed.position<=sealed.position AND sealed.position<=claimed.position
WHERE i.sequence BETWEEN 1 AND i.final_sequence
  AND (i.home=i.job_home OR EXISTS(
    SELECT 1 FROM semantic.identity_epoch_admission_handoff h
    WHERE (h.partition_no,h.job_id,h.job_epoch,h.scope_digest,h.job_home,h.source_transaction_id)
          =(i.home,i.job,i.epoch,i.scope_digest,i.job_home,i.job_transaction)
      AND EXISTS(SELECT 1 FROM jsonb_to_recordset(
        CASE WHEN jsonb_array_length(h.inputs) BETWEEN 1 AND 2 THEN h.inputs ELSE '[]'::jsonb END
      ) f(terminal uuid,generation uuid,basis_version bigint,owner_epoch integer)
      WHERE (f.terminal,f.generation,f.basis_version,f.owner_epoch)=(i.terminal,i.generation,i.basis_version,i.owner_epoch))
  ))
  AND (CASE WHEN page.original IS NULL THEN v.source_receipt IS NULL
       ELSE jsonb_typeof(page.scope)='object' AND octet_length(page.scope::text)<=4096
         AND EXISTS(SELECT 1 FROM semantic.identity_epoch_original original
           WHERE (original.partition_no,original.generation,original.original,original.terminal)
                 =(i.home,i.generation,page.original,i.terminal))
         AND octet_length(page.registration) BETWEEN 1 AND 256 AND octet_length(page.capture_id) BETWEEN 1 AND 256
         AND v.source_receipt=jsonb_build_object(
           'partition',page.source_partition,'epoch',page.source_owner_epoch,
           'transactionId',v.source_receipt->>'transactionId','position',v.source_receipt->>'position'
         )
         AND page.source_partition IS NOT NULL AND page.source_owner_epoch IS NOT NULL
         AND v.source_receipt->>'transactionId' ~ '^[0-9a-f-]{36}$'
         AND v.source_receipt->>'position' ~ '^[1-9][0-9]{0,18}$'
       END) IS TRUE;
