-- Earlier positive rows are a contiguous prefix under the installed job lock.
-- Reopen its tail and the exact admission copy without reading a foreign home.
WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::uuid generation
), tail AS MATERIALIZED (
  SELECT a.partition_no,a.job_id,a.generation,a.sequence,a.copy_transaction_id,a.transaction_id,a.xmin AS ticket_xid
  FROM input i JOIN library.identity_epoch_foreign_consumed_ticket a
    ON (a.partition_no,a.job_id,a.job_epoch,a.generation)=(i.home,i.job,i.epoch,i.generation)
  ORDER BY a.sequence DESC LIMIT 1
)
SELECT a.sequence::text,a.transaction_id::text,a.copy_transaction_id::text,
       n.epoch,n.position::text,
       (n.transaction_id IS NOT NULL AND copied.transaction_id IS NOT NULL) AS proven
FROM tail a
LEFT JOIN core.partition own
  ON own.partition_no=a.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(a.partition_no,a.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.xmin=a.ticket_xid
  AND n.epoch=own.epoch AND n.position<=own.position
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
LEFT JOIN semantic.identity_epoch_prearm_custody c
  ON (c.partition_no,c.job_id,c.generation,c.sequence,c.transaction_id)
    =(a.partition_no,a.job_id,a.generation,a.sequence,a.copy_transaction_id)
  AND NOT c.empty AND c.source_receipt IS NOT NULL
LEFT JOIN semantic.identity_epoch_native_commit copied
  ON (copied.partition_no,copied.transaction_id)=(c.partition_no,c.transaction_id)
  AND copied.purpose IN ('admission','identity-prearm') AND copied.xmin=c.xmin
  AND copied.epoch=own.epoch AND copied.position<n.position
  AND copied.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid;
