-- One exact sequence from the current same-home input directory and its independent job-home copy.
WITH input AS MATERIALIZED (
  SELECT $1::integer AS home, $2::uuid AS job, $3::uuid AS generation, $4::bigint AS sequence,
         $5::uuid AS terminal
)
SELECT page.original IS NULL AS empty,
       copied.transaction_id::text AS copy_transaction_id,
       disposed.transaction_id::text AS disposition_transaction_id,
       disposed.epoch AS disposition_epoch, disposed.position::text AS disposition_position,
       encode(sha256(convert_to(jsonb_build_array(
         page.generation,page.sequence::text,page.page_id,page.original,page.scope,page.registration,
         page.capture_id,page.source_partition,page.source_owner_epoch,exported.transaction_id,
         disposed.transaction_id,copied.transaction_id,c.source_receipt
       )::text,'UTF8')),'hex') AS digest
FROM input i
JOIN semantic.identity_epoch_prearm_page page
  ON (page.partition_no,page.job_id,page.generation,page.sequence)=(i.home,i.job,i.generation,i.sequence)
JOIN semantic.identity_epoch_native_commit exported
  ON (exported.partition_no,exported.transaction_id)=(page.partition_no,page.transaction_id)
 AND exported.xmin=page.xmin AND exported.purpose IN ('admission','identity-prearm')
JOIN semantic.identity_epoch_prearm_disposition d
  ON (d.partition_no,d.page_id,d.stage)=(page.partition_no,page.page_id,'unsafe')
JOIN semantic.identity_epoch_native_commit disposed
  ON (disposed.partition_no,disposed.transaction_id)=(d.partition_no,d.transaction_id)
 AND disposed.xmin=d.xmin AND disposed.purpose IN ('admission','identity-prearm')
JOIN semantic.identity_epoch_prearm_custody c
  ON (c.partition_no,c.job_id,c.generation,c.sequence)=(i.home,i.job,i.generation,i.sequence)
 AND c.directory_partition=i.home AND c.page_id=page.page_id AND c.empty=(page.original IS NULL)
 AND c.source_receipt IS NOT DISTINCT FROM d.source_receipt
 AND c.directory_receipt=jsonb_build_object('partition',i.home,'transactionId',disposed.transaction_id,
                                           'epoch',disposed.epoch,'position',disposed.position::text)
JOIN semantic.identity_epoch_native_commit copied
  ON (copied.partition_no,copied.transaction_id)=(c.partition_no,c.transaction_id)
 AND copied.xmin=c.xmin AND copied.purpose IN ('admission','identity-prearm')
JOIN core.partition o ON o.partition_no=i.home AND o.write_state='active' AND o.moved_to IS NULL
 AND o.epoch=exported.epoch AND o.epoch=disposed.epoch AND o.epoch=copied.epoch
 AND o.position>=GREATEST(exported.position,disposed.position,copied.position)
 AND exported.position<=disposed.position AND disposed.position<=copied.position
WHERE exported.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  AND disposed.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  AND copied.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  AND (CASE WHEN page.original IS NULL THEN c.source_receipt IS NULL
       ELSE jsonb_typeof(page.scope)='object' AND octet_length(page.scope::text)<=4096
         AND EXISTS(SELECT 1 FROM semantic.identity_epoch_original original
           WHERE (original.partition_no,original.generation,original.original,original.terminal)
                 =(i.home,i.generation,page.original,i.terminal))
         AND octet_length(page.registration) BETWEEN 1 AND 256 AND octet_length(page.capture_id) BETWEEN 1 AND 256
         AND page.source_partition IS NOT NULL AND page.source_owner_epoch IS NOT NULL
         AND jsonb_typeof(c.source_receipt->'partition')='number'
         AND jsonb_typeof(c.source_receipt->'epoch')='number'
         AND jsonb_typeof(c.source_receipt->'position')='string'
         AND c.source_receipt->>'partition'=page.source_partition::text
         AND c.source_receipt->>'epoch'=page.source_owner_epoch::text
         AND c.source_receipt->>'transactionId' ~ '^[0-9a-f-]{36}$'
         AND c.source_receipt->>'position' ~ '^[1-9][0-9]{0,18}$'
       END) IS TRUE
FOR SHARE OF page,exported,d,disposed,c,copied,o;
