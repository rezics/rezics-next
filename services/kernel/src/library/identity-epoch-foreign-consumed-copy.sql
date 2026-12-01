SELECT c.transaction_id::text
FROM semantic.identity_epoch_prearm_custody c
JOIN semantic.identity_epoch_input i USING(partition_no,job_id,generation)
JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(c.partition_no,c.transaction_id)
  AND n.xmin=c.xmin AND n.purpose IN ('admission','identity-prearm')
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN core.partition o ON o.partition_no=c.partition_no AND o.epoch=n.epoch
  AND o.position>=n.position AND o.write_state='active' AND o.moved_to IS NULL
WHERE (c.partition_no,c.job_id,c.generation,c.sequence)=($1,$2,$3,$4)
  AND (c.directory_partition,c.page_id)=(i.control_partition,$5)
  AND i.prearm_cancelled_transaction_id IS NULL AND c.sequence<i.prearm_sequence
  AND NOT c.empty AND c.directory_receipt=$6::jsonb AND c.source_receipt=$7::jsonb;
