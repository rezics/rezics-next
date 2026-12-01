SELECT page.scope,page.registration,page.capture_id,page.transaction_id::text,page.source_partition,page.source_owner_epoch,
       page.original::text
FROM semantic.identity_epoch_prearm_page page
WHERE (page.partition_no,page.job_id,page.generation,page.sequence,page.page_id)=($1,$2,$3,$4,$5)
  AND page.original IS NOT NULL;
