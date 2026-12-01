-- Owner EOF and terminal disposition were independently read before copying to the job home.
WITH input AS NOT MATERIALIZED (
  SELECT $1::integer AS home,$2::uuid AS job_id,$3::bigint AS job_epoch,$4::integer AS unit,
         $5::uuid AS transaction_id,$6::integer AS owner,$7::integer AS eof_epoch,
         $8::bigint AS eof_position,$9::uuid AS eof_transaction,
         $10::integer AS terminal_epoch,$11::bigint AS terminal_position,$12::uuid AS terminal_transaction,$13::uuid AS copy_transaction
), admitted AS MATERIALIZED (
  SELECT j.partition_no,j.job_id,j.epoch
  FROM semantic.identity_epoch_job j
  JOIN semantic.identity_epoch_control c
    ON (c.partition_no,c.pending_job,c.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
  CROSS JOIN input i
  WHERE (j.partition_no,j.job_id,j.epoch)=(i.home,i.job_id,i.job_epoch) AND j.state='pending'
  FOR UPDATE OF j
)
UPDATE library.identity_epoch_mapping_follow_original_handoff h
SET enrollment_xid=COALESCE(h.enrollment_xid,h.xmin),
    owner_eof_epoch=COALESCE(h.owner_eof_epoch,i.eof_epoch),owner_eof_position=COALESCE(h.owner_eof_position,i.eof_position),
    owner_eof_transaction_id=COALESCE(h.owner_eof_transaction_id,i.eof_transaction),old_target_dispatch_complete=true,new_account_dispatch_complete=true,new_target_dispatch_complete=true,
    owner_follow_epoch=i.terminal_epoch,owner_follow_position=i.terminal_position,owner_follow_transaction_id=i.terminal_transaction,
    owner_follow_copy_transaction_id=i.copy_transaction
FROM admitted j,input i
WHERE (h.partition_no,h.job_id,h.job_epoch,h.unit)=(j.partition_no,j.job_id,j.epoch,i.unit)
  AND h.transaction_id=i.transaction_id AND h.mapping_partition=i.owner AND h.owner_follow_transaction_id IS NULL
  AND i.terminal_epoch=i.eof_epoch AND i.terminal_position>i.eof_position
  AND (h.owner_eof_transaction_id IS NULL OR
       (h.owner_eof_epoch,h.owner_eof_position,h.owner_eof_transaction_id)=(i.eof_epoch,i.eof_position,i.eof_transaction))
RETURNING h.unit;
