-- The owner EOF was independently read after releasing the original home.
-- This copy suppresses repeat dispatch. It does not resolve the original handoff.
WITH admitted AS MATERIALIZED (
  SELECT j.partition_no,j.job_id,j.epoch
  FROM semantic.identity_epoch_job j
  JOIN semantic.identity_epoch_control c
    ON (c.partition_no,c.pending_job,c.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
  WHERE (j.partition_no,j.job_id,j.epoch)=($1,$2,$3) AND j.state='pending'
  FOR UPDATE OF j
)
UPDATE library.identity_epoch_mapping_follow_original_handoff h
SET enrollment_xid=COALESCE(h.enrollment_xid,h.xmin),
    owner_eof_epoch=COALESCE(h.owner_eof_epoch,$7),owner_eof_position=COALESCE(h.owner_eof_position,$8),
    owner_eof_transaction_id=COALESCE(h.owner_eof_transaction_id,$9),old_target_dispatch_complete=true
FROM admitted j
WHERE (h.partition_no,h.job_id,h.job_epoch,h.unit)=(j.partition_no,j.job_id,j.epoch,$4)
  AND h.transaction_id=$5 AND h.mapping_partition=$6 AND NOT h.old_target_dispatch_complete
  AND (h.owner_eof_transaction_id IS NULL OR
       (h.owner_eof_epoch,h.owner_eof_position,h.owner_eof_transaction_id)=($7,$8,$9))
RETURNING h.unit;
