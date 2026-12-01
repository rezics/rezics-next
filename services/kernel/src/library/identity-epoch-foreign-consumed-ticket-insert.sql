INSERT INTO library.identity_epoch_foreign_consumed_ticket
 (partition_no,job_id,job_epoch,generation,sequence,copy_transaction_id,
  source_finish,source_ready,seal_digest,driver_manifest_digest,transaction_id)
SELECT n.partition_no,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,n.transaction_id
FROM semantic.identity_epoch_native_commit n
WHERE (n.partition_no,n.transaction_id)=($1,$11)
  AND n.purpose='library-private-follow-counts' AND n.xmin=pg_current_xact_id()::xid
  AND $5::bigint=1+COALESCE((
    SELECT r.sequence FROM library.identity_epoch_foreign_consumed_ticket r
    WHERE (r.partition_no,r.job_id,r.job_epoch,r.generation)=($1,$2,$3,$4)
    ORDER BY r.sequence DESC LIMIT 1
  ),0)
RETURNING transaction_id;
