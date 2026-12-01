SELECT a.sequence::text,a.transaction_id,
       (n.transaction_id IS NOT NULL AND o.partition_no IS NOT NULL) AS proven
FROM (
  SELECT partition_no,sequence,transaction_id,xmin
  FROM library.identity_epoch_foreign_consumed_ticket
  WHERE (partition_no,job_id,job_epoch,generation)=($1,$2,$3,$4)
  ORDER BY sequence DESC LIMIT 1
) a
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(a.partition_no,a.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.xmin=a.xmin
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
LEFT JOIN core.partition o ON o.partition_no=n.partition_no AND o.epoch=n.epoch
  AND o.position>=n.position AND o.write_state='active' AND o.moved_to IS NULL;
