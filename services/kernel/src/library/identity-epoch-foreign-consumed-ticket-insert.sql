INSERT INTO library.identity_epoch_foreign_consumed_ticket
 (partition_no,job_id,job_epoch,generation,sequence,copy_transaction_id,
  source_finish,seal_digest,driver_manifest_digest,transaction_id)
SELECT n.partition_no,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,n.transaction_id
FROM semantic.identity_epoch_native_commit n
WHERE (n.partition_no,n.transaction_id)=($1,$10)
  AND n.purpose='library-private-follow-counts' AND n.xmin=pg_current_xact_id()::xid
RETURNING transaction_id;
