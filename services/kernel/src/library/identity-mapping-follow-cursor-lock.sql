-- Lock only this admitted job. The recipient operation never reads another writer home.
SELECT j.scope_digest,f.after_unit,f.active_unit,f.disposition,f.after_partition,f.after_account::text,
       f.exhausted,f.final_unit,f.completion_epoch,f.completion_position::text,
       f.completion_transaction_id::text,
       EXISTS (SELECT 1 FROM library.identity_epoch_mapping_follow_original_handoff withheld
        WHERE (withheld.partition_no,withheld.job_id,withheld.job_epoch)=(j.partition_no,j.job_id,j.epoch)
          AND (f.foreign_verified_eof IS DISTINCT FROM true OR withheld.unit>f.foreign_verified_after)
       ) AS foreign_pending
FROM semantic.identity_epoch_job j
JOIN semantic.identity_epoch_control control
  ON (control.partition_no,control.pending_job,control.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
JOIN core.partition own ON own.partition_no=j.partition_no AND own.write_state='active' AND own.moved_to IS NULL
LEFT JOIN library.identity_epoch_mapping_follow_cursor f
  ON (f.partition_no,f.job_id,f.job_epoch)=(j.partition_no,j.job_id,j.epoch)
LEFT JOIN semantic.identity_epoch_native_commit saved
  ON (saved.partition_no,saved.transaction_id)=(f.partition_no,f.transaction_id)
   AND saved.xmin=f.xmin AND saved.purpose='library-private-follow-counts'
   AND saved.epoch=own.epoch AND saved.position<=own.position
WHERE (j.partition_no,j.job_id,j.epoch)=($1,$2,$3) AND j.state='pending'
  AND (f.job_id IS NULL OR saved.transaction_id IS NOT NULL)
FOR UPDATE OF j;
