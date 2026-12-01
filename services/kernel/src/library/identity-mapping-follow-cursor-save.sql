INSERT INTO library.identity_epoch_mapping_follow_cursor AS held
  (partition_no,job_id,job_epoch,final_unit,completion_epoch,completion_position,
   completion_transaction_id,after_unit,active_unit,disposition,after_partition,after_account,exhausted,transaction_id)
VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
ON CONFLICT (partition_no,job_id,job_epoch) DO UPDATE SET
   after_unit=excluded.after_unit,active_unit=excluded.active_unit,disposition=excluded.disposition,
   after_partition=excluded.after_partition,after_account=excluded.after_account,
   exhausted=excluded.exhausted,transaction_id=excluded.transaction_id
WHERE (held.final_unit,held.completion_epoch,held.completion_position,held.completion_transaction_id)=
      (excluded.final_unit,excluded.completion_epoch,excluded.completion_position,excluded.completion_transaction_id)
  AND held.after_unit<=excluded.after_unit AND NOT held.exhausted
RETURNING job_id;
