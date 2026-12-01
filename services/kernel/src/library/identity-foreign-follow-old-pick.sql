-- An old split recipient remains pending until its own exact target application is copied.
WITH next AS MATERIALIZED (
  SELECT r.*,r.xmin AS receipt_xid
  FROM library.identity_epoch_foreign_follow_recipient r
  WHERE (r.partition_no,r.job_id,r.job_epoch,r.unit)=($1,$2,$3,$4)
    AND r.disposition='OLD' AND r.old_target_transaction_id IS NULL
  ORDER BY r.account_id LIMIT 1
)
SELECT r.account_id::text,r.transaction_id::text AS source_transaction,
       n.epoch AS source_epoch,n.position::text AS source_position
FROM next r
LEFT JOIN core.partition own ON own.partition_no=r.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(r.partition_no,r.transaction_id)
  AND n.xmin=r.receipt_xid AND n.purpose='library-private-follow-counts'
  AND n.epoch=own.epoch AND n.position<=own.position
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid;
