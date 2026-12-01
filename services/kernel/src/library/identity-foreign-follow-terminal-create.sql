WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::integer unit,$5::uuid delivery_tx,$6::uuid terminal_tx
)
INSERT INTO library.identity_epoch_foreign_follow_terminal
  (partition_no,job_id,job_epoch,unit,delivery_transaction_id,transaction_id)
SELECT d.partition_no,d.job_id,d.job_epoch,d.unit,d.transaction_id,i.terminal_tx
FROM input i
JOIN library.identity_epoch_foreign_follow_delivery d
  ON (d.partition_no,d.job_id,d.job_epoch,d.unit)=(i.home,i.job,i.epoch,i.unit)
  AND d.exhausted AND d.transaction_id=i.delivery_tx
JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(d.partition_no,d.transaction_id)
  AND n.xmin=d.xmin AND n.purpose='library-private-follow-counts'
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch AND own.position>=n.position
  AND own.write_state='active' AND own.moved_to IS NULL
WHERE NOT EXISTS (
  SELECT FROM library.identity_epoch_foreign_follow_recipient r
  WHERE (r.partition_no,r.job_id,r.job_epoch,r.unit)=(i.home,i.job,i.epoch,i.unit)
    AND r.disposition='OLD' AND r.old_target_transaction_id IS NULL
) AND NOT EXISTS (
  SELECT FROM library.identity_epoch_foreign_follow_recipient r
  WHERE (r.partition_no,r.job_id,r.job_epoch,r.unit)=(i.home,i.job,i.epoch,i.unit)
    AND r.disposition='NEW' AND r.new_account_ack_transaction_id IS NULL
)
ON CONFLICT DO NOTHING
RETURNING unit;
